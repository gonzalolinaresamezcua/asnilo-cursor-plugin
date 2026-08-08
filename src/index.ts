import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { AsniloApiError, AsniloClient } from "./api-client.js";
import { packProject } from "./archive.js";
import { analyzeProject, validateSlug } from "./project.js";
import type { Deployment, Project } from "./types.js";

const VERSION = "0.1.0";
const API_URL = process.env.ASNILO_API_URL || "https://api.asnilo.com";
const API_KEY = process.env.ASNILO_API_KEY || "";

const server = new McpServer({
  name: "asnilo",
  version: VERSION,
});

function client(): AsniloClient {
  if (!API_KEY) {
    throw new Error(
      "Falta ASNILO_API_KEY. Contrata un plan en https://asnilo.com, crea una API key y configura el plugin en Cursor.",
    );
  }
  return new AsniloClient(API_URL, API_KEY);
}

function success(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
    structuredContent:
      typeof value === "object" && value !== null
        ? (value as Record<string, unknown>)
        : { value },
  };
}

async function execute(action: () => Promise<unknown>) {
  try {
    return success(await action());
  } catch (error) {
    const details =
      error instanceof AsniloApiError
        ? { error: error.message, status: error.status, details: error.details }
        : { error: error instanceof Error ? error.message : String(error) };
    return {
      content: [
        { type: "text" as const, text: JSON.stringify(details, null, 2) },
      ],
      structuredContent: details,
      isError: true,
    };
  }
}

async function waitForDeployment(
  api: AsniloClient,
  deploymentId: string,
  timeoutMs = 180_000,
): Promise<Deployment> {
  const deadline = Date.now() + timeoutMs;
  let deployment = await api.getDeployment(deploymentId);
  while (
    !["healthy", "failed", "superseded"].includes(deployment.state) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    deployment = await api.getDeployment(deploymentId);
  }
  return deployment;
}

async function findProject(
  api: AsniloClient,
  projectId: string | undefined,
  slug: string,
): Promise<Project | undefined> {
  if (projectId) {
    const project = await api.getProject(projectId);
    return project as unknown as Project;
  }
  const { projects } = await api.listProjects();
  return projects.find((project) => project.slug === slug);
}

server.registerTool(
  "asnilo_account_status",
  {
    description:
      "Comprueba la cuenta, suscripción, tenant y salud de ASNILO. Úsala antes del primer despliegue o para diagnosticar autenticación.",
    inputSchema: z.object({}),
  },
  () =>
    execute(async () => {
      const api = client();
      const [health, account, storage] = await Promise.all([
        api.health(),
        api.account(),
        api.storage(),
      ]);
      return { health, account, storage, apiUrl: API_URL };
    }),
);

server.registerTool(
  "asnilo_detect_project",
  {
    description:
      "Detecta localmente si un proyecto usa PHP, Node.js o Python y propone su manifiesto ASNILO. No sube archivos.",
    inputSchema: z.object({
      projectPath: z
        .string()
        .min(1)
        .describe("Ruta absoluta al directorio del proyecto"),
    }),
  },
  ({ projectPath }) => execute(() => analyzeProject(projectPath)),
);

server.registerTool(
  "asnilo_validate_project",
  {
    description:
      "Valida y empaqueta localmente un proyecto como lo haría un despliegue, sin enviarlo a ASNILO. Informa runtime, archivos, tamaño y checksum.",
    inputSchema: z.object({
      projectPath: z.string().min(1),
      includeFiles: z
        .boolean()
        .default(false)
        .describe("Incluir la lista completa de archivos en la respuesta"),
    }),
  },
  ({ projectPath, includeFiles }) =>
    execute(async () => {
      const analysis = await analyzeProject(projectPath);
      const packed = await packProject(analysis.root);
      return {
        analysis,
        package: {
          checksum: packed.checksum,
          fileCount: packed.fileCount,
          sourceBytes: packed.bytes,
          zipBytes: packed.buffer.length,
          ...(includeFiles ? { files: packed.files } : {}),
        },
      };
    }),
);

server.registerTool(
  "asnilo_deploy",
  {
    description:
      "Publica o actualiza un proyecto local en ASNILO. Solo debe invocarse cuando el usuario haya pedido explícitamente desplegar o publicar.",
    inputSchema: z.object({
      projectPath: z.string().min(1).describe("Ruta absoluta del proyecto"),
      name: z.string().min(1).describe("Nombre visible de la aplicación"),
      slug: z
        .string()
        .min(1)
        .optional()
        .describe("Segmento URL; se genera desde name si se omite"),
      projectId: z
        .string()
        .uuid()
        .optional()
        .describe("Proyecto existente; si se omite se busca por slug"),
      waitForHealthy: z.boolean().default(true),
      confirm: z
        .literal(true)
        .describe("Debe ser true tras la confirmación explícita del usuario"),
    }),
  },
  ({ projectPath, name, slug: requestedSlug, projectId, waitForHealthy }) =>
    execute(async () => {
      const api = client();
      const analysis = await analyzeProject(projectPath);
      const slug = validateSlug(requestedSlug || name);
      let project = await findProject(api, projectId, slug);
      if (project && project.runtime !== analysis.runtime) {
        throw new Error(
          `El proyecto remoto usa ${project.runtime}, pero el proyecto local se detectó como ${analysis.runtime}. Crea otro slug o corrige asnilo.yaml.`,
        );
      }
      if (!project) {
        const created = await api.createProject({
          name,
          slug,
          runtime: analysis.runtime,
        });
        project = { ...created, name, runtime: analysis.runtime };
      }

      const packed = await packProject(analysis.root);
      const queued = await api.deploy(
        project.id,
        packed.buffer,
        analysis.manifest,
      );
      const deployment = waitForHealthy
        ? await waitForDeployment(api, queued.deploymentId)
        : undefined;
      const logs =
        deployment?.state === "failed"
          ? await api.getLogs(queued.deploymentId)
          : undefined;

      return {
        project,
        deployment: deployment ?? queued,
        package: {
          checksum: packed.checksum,
          fileCount: packed.fileCount,
          sourceBytes: packed.bytes,
          zipBytes: packed.buffer.length,
        },
        warnings: analysis.warnings,
        ...(logs ? { logs: logs.logs } : {}),
        dashboardUrl: "https://asnilo.com/dashboard",
      };
    }),
);

server.registerTool(
  "asnilo_list_apps",
  {
    description:
      "Lista las aplicaciones del cliente en ASNILO y su información básica.",
    inputSchema: z.object({}),
  },
  () => execute(() => client().listProjects()),
);

server.registerTool(
  "asnilo_get_app",
  {
    description: "Obtiene una aplicación y su despliegue activo.",
    inputSchema: z.object({ projectId: z.string().uuid() }),
  },
  ({ projectId }) => execute(() => client().getProject(projectId)),
);

server.registerTool(
  "asnilo_get_deployments",
  {
    description: "Lista el historial de despliegues de una aplicación.",
    inputSchema: z.object({ projectId: z.string().uuid() }),
  },
  ({ projectId }) => execute(() => client().listDeployments(projectId)),
);

server.registerTool(
  "asnilo_get_logs",
  {
    description: "Obtiene los logs redactados de un despliegue.",
    inputSchema: z.object({ deploymentId: z.string().uuid() }),
  },
  ({ deploymentId }) => execute(() => client().getLogs(deploymentId)),
);

server.registerTool(
  "asnilo_rollback",
  {
    description:
      "Solicita volver a un despliegue anterior. Requiere confirmación explícita del usuario.",
    inputSchema: z.object({
      deploymentId: z.string().uuid(),
      confirm: z.literal(true),
    }),
  },
  ({ deploymentId }) => execute(() => client().rollback(deploymentId)),
);

server.registerTool(
  "asnilo_delete_app",
  {
    description:
      "Elimina una aplicación de ASNILO. Es destructivo y requiere confirmación explícita del usuario.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      confirm: z.literal(true),
    }),
  },
  ({ projectId }) => execute(() => client().deleteProject(projectId)),
);

server.registerTool(
  "asnilo_storage_usage",
  {
    description: "Consulta almacenamiento contratado, usado y disponible.",
    inputSchema: z.object({}),
  },
  () => execute(() => client().storage()),
);

server.registerTool(
  "asnilo_add_custom_domain",
  {
    description:
      "Solicita conectar o registrar un dominio propio para una aplicación. Puede generar un cargo anual y requiere confirmación explícita.",
    inputSchema: z.object({
      hostname: z.string().min(3),
      projectId: z.string().uuid(),
      mode: z.enum(["register", "bring"]),
      confirm: z.literal(true),
    }),
  },
  ({ hostname, projectId, mode }) =>
    execute(() => client().createDomain({ hostname, projectId, mode })),
);

server.registerTool(
  "asnilo_domain_status",
  {
    description: "Consulta el estado DNS, TLS y verificación de un dominio.",
    inputSchema: z.object({ domainId: z.string().uuid() }),
  },
  ({ domainId }) => execute(() => client().getDomain(domainId)),
);

server.registerTool(
  "asnilo_remove_custom_domain",
  {
    description:
      "Elimina la configuración de un dominio propio. Requiere confirmación explícita.",
    inputSchema: z.object({
      domainId: z.string().uuid(),
      confirm: z.literal(true),
    }),
  },
  ({ domainId }) => execute(() => client().deleteDomain(domainId)),
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`ASNILO MCP ${VERSION} conectado a ${API_URL}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
