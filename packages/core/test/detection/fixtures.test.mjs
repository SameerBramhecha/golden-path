import { afterEach, describe, expect, it } from "vitest";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

import { createFixture } from "../helpers/create-fixtures.mjs";
import { scanDirectory } from "../../dist/detection/index.js";

const cleanups = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

describe("Detection fixtures", () => {
  it("scans a minimal Node.js application without executing scripts", async () => {
    const fixture = await createFixture("minimal-node-app");
    cleanups.push(fixture.cleanup);

    const packageJsonPath = join(fixture.rootDirectory, "package.json");
    const originalPackageJson = await readFile(packageJsonPath, "utf8");

    const result = await scanDirectory(fixture.rootDirectory);

    expect(result.entries).toContainEqual({
      path: "package.json",
      kind: "file",
    });

    expect(result.entries).toContainEqual({
      path: "src/index.js",
      kind: "file",
    });

    expect(result.entries).toContainEqual({
      path: "src",
      kind: "directory",
    });

    // The scanner must leave project files unchanged.
    expect(await readFile(packageJsonPath, "utf8")).toBe(
      originalPackageJson,
    );

    expect(JSON.parse(originalPackageJson).scripts.build).toBe(
      "echo fixture-build-script-must-not-run",
    );
  });
});