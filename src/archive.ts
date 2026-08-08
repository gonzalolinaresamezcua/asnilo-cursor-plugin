import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { zipSync } from "fflate";
import ignore, { type Ignore } from "ignore";
import type { PackedProject } from "./types.js";

const DEFAULT_IGNORES = [
  ".git/",
  ".svn/",
  ".hg/",
  ".DS_Store",
  "node_modules/",
  ".venv/",
  "venv/",
  "__pycache__/",
  ".pytest_cache/",
  ".mypy_cache/",
  "coverage/",
  ".coverage",
  ".next/",
  ".nuxt/",
  "dist/",
  "build/",
  "*.log",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "id_rsa*",
  ".env",
  ".env.*",
  "!.env.example",
  "!.env.sample",
];

const MAX_FILES = 20_000;
const MAX_SOURCE_BYTES = 512 * 1024 * 1024;

async function loadIgnore(root: string): Promise<Ignore> {
  const matcher = ignore().add(DEFAULT_IGNORES);
  for (const name of [".gitignore", ".asniloignore"]) {
    try {
      matcher.add(await readFile(path.join(root, name), "utf8"));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw error;
    }
  }
  return matcher;
}

async function collectFiles(
  root: string,
  matcher: Ignore,
): Promise<{ absolute: string; relative: string; size: number }[]> {
  const files: { absolute: string; relative: string; size: number }[] = [];
  let sourceBytes = 0;

  async function walk(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join("/");
      const ignored = matcher.ignores(
        entry.isDirectory() ? `${relative}/` : relative,
      );
      if (ignored) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(absolute);
        continue;
      }
      if (!entry.isFile()) continue;

      const info = await stat(absolute);
      sourceBytes += info.size;
      if (sourceBytes > MAX_SOURCE_BYTES) {
        throw new Error(
          "El proyecto supera el límite local de empaquetado de 512 MB. Amplía .asniloignore o elimina artefactos generados.",
        );
      }
      files.push({ absolute, relative, size: info.size });
      if (files.length > MAX_FILES) {
        throw new Error(
          `El proyecto supera el límite de ${MAX_FILES.toLocaleString("es-ES")} archivos.`,
        );
      }
    }
  }

  await walk(root);
  if (files.length === 0) throw new Error("El proyecto no contiene archivos publicables.");
  return files.sort((a, b) => a.relative.localeCompare(b.relative));
}

export async function packProject(root: string): Promise<PackedProject> {
  const matcher = await loadIgnore(root);
  const files = await collectFiles(root, matcher);
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    entries[file.relative] = await readFile(file.absolute);
  }
  const buffer = Buffer.from(zipSync(entries, { level: 9 }));
  return {
    buffer,
    checksum: createHash("sha256").update(buffer).digest("hex"),
    fileCount: files.length,
    bytes: files.reduce((sum, file) => sum + file.size, 0),
    files: files.map((file) => file.relative),
  };
}
