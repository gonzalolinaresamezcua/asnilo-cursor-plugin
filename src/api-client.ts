import type {
  AsniloManifest,
  Deployment,
  Project,
  Runtime,
  StorageUsage,
} from "./types.js";

export class AsniloApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AsniloApiError";
  }
}

export class AsniloClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly apiKey: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${this.apiKey}`);
    headers.set("Accept", "application/json");

    if (init.body && !(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }

    let response: Response;
    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(60_000),
      });
    } catch (error) {
      throw new AsniloApiError(
        `No se pudo conectar con ASNILO: ${error instanceof Error ? error.message : String(error)}`,
        0,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const message =
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
          ? body.error
          : `ASNILO respondió con HTTP ${response.status}`;
      throw new AsniloApiError(message, response.status, body);
    }

    return body as T;
  }

  health(): Promise<{ ok: boolean; service: string }> {
    return this.request("/health");
  }

  account(): Promise<Record<string, unknown>> {
    return this.request("/v1/account");
  }

  listProjects(): Promise<{ projects: Project[] }> {
    return this.request("/v1/projects");
  }

  getProject(id: string): Promise<Record<string, unknown>> {
    return this.request(`/v1/projects/${encodeURIComponent(id)}`);
  }

  createProject(input: {
    name: string;
    slug: string;
    runtime: Runtime;
  }): Promise<{ id: string; slug: string }> {
    return this.request("/v1/projects", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  deleteProject(id: string): Promise<Record<string, unknown>> {
    return this.request(`/v1/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  async deploy(
    projectId: string,
    artifact: Buffer,
    manifest: AsniloManifest,
  ): Promise<{ deploymentId: string; state: string; checksum: string }> {
    const form = new FormData();
    form.append(
      "artifact",
      new Blob([new Uint8Array(artifact)], { type: "application/zip" }),
      "project.zip",
    );
    form.append("manifest", JSON.stringify(manifest));

    return this.request(
      `/v1/projects/${encodeURIComponent(projectId)}/deployments`,
      { method: "POST", body: form, signal: AbortSignal.timeout(5 * 60_000) },
    );
  }

  listDeployments(projectId: string): Promise<{ deployments: Deployment[] }> {
    return this.request(
      `/v1/projects/${encodeURIComponent(projectId)}/deployments`,
    );
  }

  getDeployment(id: string): Promise<Deployment> {
    return this.request(`/v1/deployments/${encodeURIComponent(id)}`);
  }

  getLogs(id: string): Promise<{ logs: string }> {
    return this.request(`/v1/deployments/${encodeURIComponent(id)}/logs`);
  }

  rollback(id: string): Promise<{ ok: boolean; state: string }> {
    return this.request(`/v1/deployments/${encodeURIComponent(id)}/rollback`, {
      method: "POST",
    });
  }

  storage(): Promise<StorageUsage> {
    return this.request("/v1/storage");
  }

  createDomain(input: {
    hostname: string;
    projectId: string;
    mode: "register" | "bring";
  }): Promise<{
    id: string;
    status: string;
    dnsRecords?: Array<Record<string, unknown>>;
  }> {
    return this.request("/v1/domains", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getDomain(id: string): Promise<Record<string, unknown>> {
    return this.request(`/v1/domains/${encodeURIComponent(id)}`);
  }

  deleteDomain(id: string): Promise<Record<string, unknown>> {
    return this.request(`/v1/domains/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }
}
