import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { packProject } from "../src/archive.js";

const created: string[] = [];

afterEach(async () => {
  await Promise.all(created.splice(0).map((directory) => rm(directory, { recursive: true })));
});

describe("packProject", () => {
  it("excluye secretos, dependencias y reglas personalizadas", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "asnilo-archive-"));
    created.push(root);
    await mkdir(path.join(root, "src"));
    await mkdir(path.join(root, "node_modules"));
    await writeFile(path.join(root, "src", "index.js"), "console.log('ok')");
    await writeFile(path.join(root, ".env"), "TOKEN=secret");
    await writeFile(path.join(root, "private.txt"), "private");
    await writeFile(path.join(root, ".asniloignore"), "private.txt\n");
    await writeFile(path.join(root, "node_modules", "dependency.js"), "ignored");

    const packed = await packProject(root);

    expect(packed.files).toContain("src/index.js");
    expect(packed.files).toContain(".asniloignore");
    expect(packed.files).not.toContain(".env");
    expect(packed.files).not.toContain("private.txt");
    expect(packed.files).not.toContain("node_modules/dependency.js");
    expect(packed.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(packed.buffer.length).toBeGreaterThan(0);
  });
});
