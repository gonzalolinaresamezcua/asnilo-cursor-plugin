import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeProject, validateSlug } from "../src/project.js";

const created: string[] = [];

async function projectDir(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "asnilo-project-"));
  created.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(created.splice(0).map((directory) => rm(directory, { recursive: true })));
});

describe("analyzeProject", () => {
  it("detecta una aplicación Node y sus scripts", async () => {
    const root = await projectDir();
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({
        scripts: { build: "vite build", start: "node server.js" },
        dependencies: { express: "latest" },
      }),
    );

    const result = await analyzeProject(root);

    expect(result.runtime).toBe("node");
    expect(result.manifest.build).toBe("npm ci && npm run build");
    expect(result.manifest.start).toBe("npm run start");
  });

  it("da prioridad a asnilo.yaml", async () => {
    const root = await projectDir();
    await writeFile(
      path.join(root, "asnilo.yaml"),
      [
        "version: 1",
        "runtime: python",
        "build: pip install -r requirements.txt",
        "start: python custom.py",
        "persistentPath: /data",
      ].join("\n"),
    );

    const result = await analyzeProject(root);

    expect(result.runtime).toBe("python");
    expect(result.manifest.start).toBe("python custom.py");
    expect(result.evidence).toEqual(["asnilo.yaml"]);
  });
});

describe("validateSlug", () => {
  it("normaliza nombres para URL", () => {
    expect(validateSlug("Mi Aplicación Útil")).toBe("mi-aplicacion-util");
  });
});
