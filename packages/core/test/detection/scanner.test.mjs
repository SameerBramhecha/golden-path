import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chmod, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { scanDirectory } from "../../dist/detection/index.js";

describe("scanDirectory", () => {
  let rootDirectory;

  beforeEach(async () => {
    rootDirectory = await mkdtemp(join(tmpdir(), "golden-path-detection-"));
  });

  afterEach(async () => {
    await rm(rootDirectory, { recursive: true, force: true });
  });

  it("returns no entries for an empty directory", async () => {
    const result = await scanDirectory(rootDirectory);

    expect(result).toEqual({
      rootDirectory: resolve(rootDirectory),
      entries: [],
    });
  });

  it("discovers nested files and directories", async () => {
    await mkdir(join(rootDirectory, "src", "nested"), {
      recursive: true,
    });

    await writeFile(join(rootDirectory, "package.json"), "{}");
    await writeFile(join(rootDirectory, "src", "index.ts"), "");
    await writeFile(join(rootDirectory, "src", "nested", "README.md"), "");

    const result = await scanDirectory(rootDirectory);

    expect(result.entries).toEqual([
      { path: "package.json", kind: "file" },
      { path: "src", kind: "directory" },
      { path: "src/index.ts", kind: "file" },
      { path: "src/nested", kind: "directory" },
      { path: "src/nested/README.md", kind: "file" },
    ]);
  });

  it("excludes default generated and dependency directories", async () => {
    const ignoredDirectories = [".git", "node_modules", "bin", "obj", "dist", "build"];

    for (const directory of ignoredDirectories) {
      const ignoredPath = join(rootDirectory, directory);

      await mkdir(ignoredPath);
      await writeFile(join(ignoredPath, "ignored.txt"), "");
    }

    await mkdir(join(rootDirectory, "src"));
    await writeFile(join(rootDirectory, "src", "index.ts"), "");

    const result = await scanDirectory(rootDirectory);

    expect(result.entries).toEqual([
      { path: "src", kind: "directory" },
      { path: "src/index.ts", kind: "file" },
    ]);
  });

  it("supports additional ignored directory names", async () => {
    await mkdir(join(rootDirectory, "vendor"));
    await writeFile(join(rootDirectory, "vendor", "dependency.txt"), "");

    const result = await scanDirectory(rootDirectory, {
      ignoreDirectories: ["vendor"],
    });

    expect(result.entries).toEqual([]);
  });

  it("rejects an empty root path", async () => {
    await expect(scanDirectory("")).rejects.toMatchObject({
      code: "SCAN_INVALID_ROOT",
    });
  });

  it("rejects a nonexistent root directory", async () => {
    await expect(scanDirectory(join(rootDirectory, "missing"))).rejects.toMatchObject({
      code: "SCAN_ROOT_NOT_FOUND",
    });
  });

  it("rejects a file supplied as the root directory", async () => {
    const filePath = join(rootDirectory, "file.txt");

    await writeFile(filePath, "");

    await expect(scanDirectory(filePath)).rejects.toMatchObject({
      code: "SCAN_ROOT_NOT_DIRECTORY",
    });
  });

  it("does not modify scanned files", async () => {
    const filePath = join(rootDirectory, "package.json");

    await writeFile(filePath, '{"name":"fixture"}');

    const before = await readdir(rootDirectory);

    await scanDirectory(rootDirectory);

    const after = await readdir(rootDirectory);

    expect(after).toEqual(before);
    expect(
      await import("node:fs/promises").then(({ readFile }) => readFile(filePath, "utf8")),
    ).toBe('{"name":"fixture"}');
  });

  it("skips symbolic links", async () => {
    const targetDirectory = join(rootDirectory, "target");
    const linkPath = join(rootDirectory, "linked");

    await mkdir(targetDirectory);
    await writeFile(join(targetDirectory, "secret.txt"), "");

    try {
      await symlink(
        targetDirectory,
        linkPath,
        process.platform === "win32" ? "junction" : "dir",
      );
    } catch (error) {
      // Some Windows configurations do not permit creating symbolic links.
      if (["EPERM", "EACCES", "ENOTSUP", "UNKNOWN"].includes(error.code)) {
        return;
      }

      throw error;
    }

    const result = await scanDirectory(rootDirectory);

    expect(result.entries).toEqual([
      { path: "target", kind: "directory" },
      { path: "target/secret.txt", kind: "file" },
    ]);
  });

  it("reports unreadable nested directories", async () => {
    const blockedDirectory = join(rootDirectory, "blocked");

    await mkdir(blockedDirectory);
    await chmod(blockedDirectory, 0);

    try {
      // Skip the assertion if the current process has elevated privileges
      // and can still read a directory with permissions set to zero.
      try {
        await readdir(blockedDirectory);
        return;
      } catch {
        // The directory is unreadable; verify the scanner's error.
      }

      await expect(scanDirectory(rootDirectory)).rejects.toMatchObject({
        code: "SCAN_DIRECTORY_UNREADABLE",
      });
    } finally {
      await chmod(blockedDirectory, 0o700);
    }
  });
});
