export type Runtime = "node" | "php" | "python";

export type DeploymentState =
  | "created"
  | "uploaded"
  | "scanning"
  | "building"
  | "deploying"
  | "healthy"
  | "failed"
  | "superseded"
  | "rollback";

export interface AsniloManifest {
  version: 1;
  runtime: Runtime;
  build?: string;
  start: string;
  healthPath?: string;
  persistentPath?: string;
}

export interface Project {
  id: string;
  tenantId?: string;
  name: string;
  slug: string;
  runtime: Runtime;
  createdAt?: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  state: DeploymentState;
  artifactChecksum?: string | null;
  manifest?: AsniloManifest;
  errorMessage?: string | null;
  isActive?: boolean;
  createdAt?: string;
  finishedAt?: string | null;
}

export interface StorageUsage {
  contractedGb: number;
  usedGb: number;
  availableGb: number;
}

export interface ProjectAnalysis {
  root: string;
  runtime: Runtime;
  manifest: AsniloManifest;
  evidence: string[];
  warnings: string[];
}

export interface PackedProject {
  buffer: Buffer;
  checksum: string;
  fileCount: number;
  bytes: number;
  files: string[];
}
