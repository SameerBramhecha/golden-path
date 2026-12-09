import { afterEach, describe, expect, it } from "vitest";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createFixture } from "../helpers/create-fixtures.mjs";
import { createNodeDetector, scanDirectory } from "../../dist/detection/index.js";

const cleanups = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function detectFixture(fixtureName) {
  const fixture = await createFixture(fixtureName);
  cleanups.push(fixture.cleanup);

  const context = await scanDirectory(fixture.rootDirectory);
  const detector = createNodeDetector();
  const results = await detector.detect(context);

  return {
    fixture,
    results,
  };
}

describe("createNodeDetector", () => {
  it("detects an npm backend and captures package metadata", async () => {
    const { fixture, results } = await detectFixture("node-npm-backend");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "node",
      projectRoot: fixture.rootDirectory,
      confidence: "high",
      metadata: {
        buildTool: "node",
        packageJsonValid: true,
        packageName: "node-npm-backend",
        packageVersion: "1.2.3",
        packageType: "module",
        nodeEngine: ">=24",
        mainEntry: "dist/server.js",
        packageManager: "npm",
        packageManagerSource: "lockfile",
        lockfiles: "package-lock.json",
        scriptCount: 2,
      },
    });

    expect(JSON.parse(results[0].metadata.scripts)).toEqual({
      build: "node -e \"require('node:fs').writeFileSync('script-ran.txt','executed')\"",
      start: "node dist/server.js",
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "package.json", kind: "file" },
        { path: "package-lock.json", kind: "file" },
      ]),
    );
  });

  it("recognises pnpm lockfiles and package manager metadata", async () => {
    const { results } = await detectFixture("node-pnpm-backend");

    expect(results).toHaveLength(1);
    expect(results[0].metadata).toMatchObject({
      packageName: "node-pnpm-backend",
      packageManager: "pnpm@9.15.0",
      packageManagerSource: "package.json",
      lockfiles: "pnpm-lock.yaml",
    });

    expect(results[0].markers).toContainEqual({
      path: "pnpm-lock.yaml",
      kind: "file",
    });
  });

  it("recognises Yarn lockfiles and package manager metadata", async () => {
    const { results } = await detectFixture("node-yarn-backend");

    expect(results).toHaveLength(1);
    expect(results[0].metadata).toMatchObject({
      packageName: "node-yarn-backend",
      packageManager: "yarn@4.5.0",
      packageManagerSource: "package.json",
      lockfiles: "yarn.lock",
    });

    expect(results[0].markers).toContainEqual({
      path: "yarn.lock",
      kind: "file",
    });
  });

  it("recognises Bun lockfiles, including both supported names", async () => {
    const { results } = await detectFixture("node-bun-backend");

    expect(results).toHaveLength(1);
    expect(results[0].metadata).toMatchObject({
      packageName: "node-bun-backend",
      packageManager: "bun@1.1.0",
      packageManagerSource: "package.json",
      lockfiles: "bun.lock;bun.lockb",
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "bun.lock", kind: "file" },
        { path: "bun.lockb", kind: "file" },
      ]),
    );
  });

  it("does not classify React projects as generic Node.js backends", async () => {
    const { results } = await detectFixture("node-react-frontend");

    expect(results).toEqual([]);
  });

  it("returns an actionable diagnostic for malformed package.json", async () => {
    const fixture = await createFixture("node-minimal-metadata");
    cleanups.push(fixture.cleanup);

    await writeFile(join(fixture.rootDirectory, "package.json"), '{"name":', "utf8");

    const context = await scanDirectory(fixture.rootDirectory);
    const detector = createNodeDetector();
    const results = await detector.detect(context);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "node",
      projectRoot: fixture.rootDirectory,
      confidence: "low",
      metadata: {
        buildTool: "node",
        packageJsonValid: false,
      },
    });

    expect(results[0].metadata.diagnostic).toContain("package.json could not be parsed");

    expect(results[0].markers).toContainEqual({
      path: "package.json",
      kind: "file",
    });
  });

  it("handles missing or malformed optional package metadata", async () => {
    const { results } = await detectFixture("node-minimal-metadata");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "node",
      confidence: "high",
      metadata: {
        buildTool: "node",
        packageJsonValid: true,
        scriptCount: 0,
      },
    });

    expect(results[0].metadata).not.toHaveProperty("packageName");
    expect(results[0].metadata).not.toHaveProperty("nodeEngine");
    expect(results[0].metadata).not.toHaveProperty("packageManager");
    expect(results[0].metadata).not.toHaveProperty("scripts");
  });

  it("does not report projects without package.json", async () => {
    const { results } = await detectFixture("node-unrelated-files");

    expect(results).toEqual([]);
  });

  it("does not execute package scripts during detection", async () => {
    const { fixture, results } = await detectFixture("node-npm-backend");

    expect(results).toHaveLength(1);

    const filesAfterDetection = await readdir(fixture.rootDirectory);

    expect(filesAfterDetection).not.toContain("script-ran.txt");
  });
});
