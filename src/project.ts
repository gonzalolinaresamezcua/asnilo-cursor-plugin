import { access, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { AsniloManifest, ProjectAnalysis, Runtime } from "./types.js";

const manifestSchema = z.object({
  version: z.literal(1),
  runtime: z.enum(["node", "php", "python"]),
  build: z.string().min(1).optional(),
  start: z.string().min(1),
  healthPath: z.string().startsWith("/").optional(),
  persistentPath: z.string().startsWith("/").optional(),
});

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readText(file: string): Promise<string> {
  return readFile(file, "utf8");
}

async function loadManifest(root: string): Promise<AsniloManifest | null> {
  for (const name of ["asnilo.yaml", "asnilo.yml"]) {
    const file = path.join(root, name);
    if (await exists(file)) {
      return manifestSchema.parse(
        parseYaml(await readText(file)),
      ) as AsniloManifest;
    }
  }
  return null;
}

async function detectNode(
  root: string,
): Promise<Omit<ProjectAnalysis, "root"> | null> {
  const packageFile = path.join(root, "package.json");
  if (!(await exists(packageFile))) return null;

  const pkg = JSON.parse(await readText(packageFile)) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const allDependencies = {
    ...pkg.devDependencies,
    ...pkg.dependencies,
  };
  const scripts = pkg.scripts ?? {};
  const warnings: string[] = [];

  let start = scripts.start ? "npm run start" : "";
  if (!start && allDependencies.vite && scripts.preview) {
    start = "npm run preview -- --host 0.0.0.0 --port ${PORT}";
  }
  if (!start && allDependencies.next) {
    start = "npm run start";
    warnings.push("Comprueba que package.json contiene un script start para Next.js.");
  }
  if (!start) {
    for (const candidate of ["server.js", "index.js", "src/index.js"]) {
      if (await exists(path.join(root, candidate))) {
        start = `node ${candidate}`;
        break;
      }
    }
  }
  if (!start) {
    start = "npm run start";
    warnings.push(
      "No se encontró un comando de inicio. Añade scripts.start o crea asnilo.yaml.",
    );
  }

  return {
    runtime: "node",
    manifest: {
      version: 1,
      runtime: "node",
      ...(scripts.build ? { build: "npm ci && npm run build" } : { build: "npm ci" }),
      start,
      healthPath: "/",
      persistentPath: "/data",
    },
    evidence: ["package.json"],
    warnings,
  };
}

async function detectPython(
  root: string,
): Promise<Omit<ProjectAnalysis, "root"> | null> {
  const evidence = [];
  for (const name of ["pyproject.toml", "requirements.txt", "Pipfile"]) {
    if (await exists(path.join(root, name))) evidence.push(name);
  }
  if (evidence.length === 0) return null;

  const warnings: string[] = [];
  let start = "";
  const appFile = path.join(root, "app.py");
  const mainFile = path.join(root, "main.py");

  if (await exists(appFile)) {
    const source = await readText(appFile);
    if (source.includes("FastAPI(")) {
      start = "uvicorn app:app --host 0.0.0.0 --port ${PORT}";
    } else if (source.includes("Flask(")) {
      start = "gunicorn --bind 0.0.0.0:${PORT} app:app";
    } else {
      start = "python app.py";
    }
  } else if (await exists(mainFile)) {
    const source = await readText(mainFile);
    start = source.includes("FastAPI(")
      ? "uvicorn main:app --host 0.0.0.0 --port ${PORT}"
      : "python main.py";
  } else {
    start = "python app.py";
    warnings.push(
      "No se encontró app.py o main.py. Define el comando start en asnilo.yaml.",
    );
  }

  const build = evidence.includes("requirements.txt")
    ? "pip install --no-cache-dir -r requirements.txt"
    : "pip install --no-cache-dir .";

  return {
    runtime: "python",
    manifest: {
      version: 1,
      runtime: "python",
      build,
      start,
      healthPath: "/",
      persistentPath: "/data",
    },
    evidence,
    warnings,
  };
}

async function detectPhp(
  root: string,
): Promise<Omit<ProjectAnalysis, "root"> | null> {
  const evidence = [];
  for (const name of ["composer.json", "index.php", "public/index.php"]) {
    if (await exists(path.join(root, name))) evidence.push(name);
  }
  if (evidence.length === 0) return null;

  const publicDir = evidence.includes("public/index.php") ? "public" : ".";
  return {
    runtime: "php",
    manifest: {
      version: 1,
      runtime: "php",
      ...(evidence.includes("composer.json")
        ? { build: "composer install --no-dev --prefer-dist --no-interaction" }
        : {}),
      start: `php -S 0.0.0.0:\${PORT} -t ${publicDir}`,
      healthPath: "/",
      persistentPath: "/data",
    },
    evidence,
    warnings: [],
  };
}

export async function resolveProjectRoot(input: string): Promise<string> {
  const resolved = await realpath(path.resolve(input));
  const info = await stat(resolved);
  if (!info.isDirectory()) throw new Error("projectPath debe ser un directorio.");
  return resolved;
}

export async function analyzeProject(projectPath: string): Promise<ProjectAnalysis> {
  const root = await resolveProjectRoot(projectPath);
  const explicit = await loadManifest(root);
  if (explicit) {
    return {
      root,
      runtime: explicit.runtime,
      manifest: explicit,
      evidence: ["asnilo.yaml"],
      warnings: [],
    };
  }

  const detectors: Array<
    (root: string) => Promise<Omit<ProjectAnalysis, "root"> | null>
  > = [detectNode, detectPython, detectPhp];

  for (const detect of detectors) {
    const result = await detect(root);
    if (result) return { root, ...result };
  }

  throw new Error(
    "No se pudo detectar el runtime. Añade package.json, requirements.txt, pyproject.toml, composer.json, index.php o asnilo.yaml.",
  );
}

export function validateSlug(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("El nombre no produce un slug válido.");
  return slug.slice(0, 63);
}

export function isRuntime(value: string): value is Runtime {
  return value === "node" || value === "php" || value === "python";
}
