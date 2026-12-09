import { afterEach, describe, expect, it } from "vitest";
import { readdir } from "node:fs/promises";

import { createFixture } from "../helpers/create-fixtures.mjs";
import {
  createNodeDetector,
  createReactDetector,
  scanDirectory,
} from "../../dist/detection/index.js";

const cleanups = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function detectFixture(fixtureName) {
  const fixture = await createFixture(fixtureName);
  cleanups.push(fixture.cleanup);

  const context = await scanDirectory(fixture.rootDirectory);

  return {
    fixture,
    context,
    reactResults: await createReactDetector().detect(context),
    nodeResults: await createNodeDetector().detect(context),
  };
}

describe("createReactDetector", () => {
  it("detects a Vite React application and captures build metadata", async () => {
    const { fixture, reactResults, nodeResults } = await detectFixture("react-vite");

    expect(reactResults).toHaveLength(1);
    expect(reactResults[0]).toMatchObject({
      family: "react",
      projectRoot: fixture.rootDirectory,
      confidence: "high",
      metadata: {
        buildTool: "vite",
        packageName: "react-vite-app",
        packageVersion: "1.0.0",
        reactVersion: "^19.0.0",
        reactDomVersion: "^19.0.0",
        packageManager: "npm",
        packageManagerSource: "lockfile",
        lockfiles: "package-lock.json",
        renderingModel: "not-inferred",
        devCommand: "vite",
        previewCommand: "vite preview",
        scriptCount: 3,
      },
    });

    expect(reactResults[0].metadata.buildCommand).toContain("writeFileSync");

    expect(reactResults[0].markers).toEqual(
      expect.arrayContaining([
        { path: "package.json", kind: "file" },
        { path: "package-lock.json", kind: "file" },
      ]),
    );

    expect(reactResults[0].metadata).not.toHaveProperty("staticHostingCompatible");
    expect(nodeResults).toEqual([]);
  });

  it("recognises Create React App projects", async () => {
    const { fixture, reactResults, nodeResults } = await detectFixture("react-cra");

    expect(reactResults).toHaveLength(1);
    expect(reactResults[0]).toMatchObject({
      family: "react",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "create-react-app",
        packageName: "react-cra-app",
        packageManager: "yarn@1.22.22",
        packageManagerSource: "package.json",
        renderingModel: "not-inferred",
        buildCommand: "react-scripts build",
        startCommand: "react-scripts start",
      },
    });

    expect(nodeResults).toEqual([]);
  });

  it("recognises Next.js as a server-rendered-capable React framework", async () => {
    const { fixture, reactResults, nodeResults } = await detectFixture("react-next");

    expect(reactResults).toHaveLength(1);
    expect(reactResults[0]).toMatchObject({
      family: "react",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "next",
        framework: "next",
        renderingModel: "server-rendered-capable",
        packageManager: "pnpm@9.15.0",
        packageManagerSource: "package.json",
        buildCommand: "next build",
        devCommand: "next dev",
        startCommand: "next start",
      },
    });

    expect(reactResults[0].metadata).not.toHaveProperty("staticHostingCompatible");
    expect(nodeResults).toEqual([]);
  });

  it("recognises Gatsby as a framework-managed React application", async () => {
    const { reactResults, nodeResults } = await detectFixture("react-gatsby");

    expect(reactResults).toHaveLength(1);
    expect(reactResults[0].metadata).toMatchObject({
      buildTool: "gatsby",
      framework: "gatsby",
      renderingModel: "framework-managed",
      packageManager: "bun@1.1.0",
      packageManagerSource: "package.json",
    });

    expect(nodeResults).toEqual([]);
  });

  it("does not classify a React-only library as a frontend application", async () => {
    const { reactResults, nodeResults } = await detectFixture("react-only-library");

    expect(reactResults).toEqual([]);
    expect(nodeResults).toHaveLength(1);
    expect(nodeResults[0].metadata?.packageName).toBe("react-only-library");
  });

  it("does not classify unrelated Node.js projects as React applications", async () => {
    const { reactResults, nodeResults } = await detectFixture("react-unrelated");

    expect(reactResults).toEqual([]);
    expect(nodeResults).toHaveLength(1);
    expect(nodeResults[0].metadata?.packageName).toBe("unrelated-node-project");
  });

  it("does not execute React build or development scripts", async () => {
    const { fixture, reactResults } = await detectFixture("react-vite");

    expect(reactResults).toHaveLength(1);

    const filesAfterDetection = await readdir(fixture.rootDirectory);

    expect(filesAfterDetection).not.toContain("script-ran.txt");
  });
});
