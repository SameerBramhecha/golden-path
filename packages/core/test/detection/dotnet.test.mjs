import { afterEach, describe, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createFixture } from "../helpers/create-fixtures.mjs";
import { createDotnetDetector, scanDirectory } from "../../dist/detection/index.js";

const cleanups = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function detectFixture(fixtureName) {
  const fixture = await createFixture(fixtureName);
  cleanups.push(fixture.cleanup);

  const context = await scanDirectory(fixture.rootDirectory);
  const detector = createDotnetDetector();
  const results = await detector.detect(context);

  return {
    fixture,
    results,
  };
}

describe("createDotnetDetector", () => {
  it("detects a standalone C# project and reads global.json SDK metadata", async () => {
    const { fixture, results } = await detectFixture("dotnet-single-csharp");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "dotnet",
      projectRoot: fixture.rootDirectory,
      confidence: "high",
      metadata: {
        buildTool: "dotnet",
        projectFile: "Program.csproj",
        projectType: "csproj",
        projectSdk: "Microsoft.NET.Sdk",
        targetFrameworks: "net8.0",
        sdkVersion: "8.0.405",
        projectCount: 1,
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "Program.csproj", kind: "file" },
        { path: "global.json", kind: "file" },
      ]),
    );
  });

  it("groups projects referenced by a traditional solution", async () => {
    const { fixture, results } = await detectFixture("dotnet-solution-multi");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "dotnet",
      projectRoot: fixture.rootDirectory,
      confidence: "high",
      metadata: {
        buildTool: "dotnet",
        solutionFile: "Sample.sln",
        projectCount: 2,
        projectTypes: "csproj;fsproj",
        targetFrameworks: "net8.0",
        sdkVersion: "8.0.405",
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "Sample.sln", kind: "file" },
        { path: "global.json", kind: "file" },
        { path: "src/Web/Web.csproj", kind: "file" },
        { path: "src/Worker/Worker.fsproj", kind: "file" },
      ]),
    );
  });

  it("recognises solution files using the .slnx format", async () => {
    const { fixture, results } = await detectFixture("dotnet-slnx-multi");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "dotnet",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "dotnet",
        solutionFile: "Sample.slnx",
        projectCount: 2,
        projectTypes: "csproj;vbproj",
        targetFrameworks: "net8.0;net9.0",
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "Sample.slnx", kind: "file" },
        { path: "src/Api/Api.csproj", kind: "file" },
        { path: "src/Tools/Tools.vbproj", kind: "file" },
      ]),
    );
  });

  it("handles missing or invalid optional metadata", async () => {
    const fixture = await createFixture("dotnet-minimal");
    cleanups.push(fixture.cleanup);

    const detector = createDotnetDetector();

    // First verify detection when global.json is absent.
    let context = await scanDirectory(fixture.rootDirectory);
    let results = await detector.detect(context);

    expect(results).toHaveLength(1);
    expect(results[0].metadata).not.toHaveProperty("sdkVersion");
    expect(results[0].markers).not.toContainEqual({
      path: "global.json",
      kind: "file",
    });

    // Now verify malformed optional metadata does not stop detection.
    await writeFile(join(fixture.rootDirectory, "global.json"), '{"sdk":', "utf8");

    context = await scanDirectory(fixture.rootDirectory);
    results = await detector.detect(context);

    expect(results).toHaveLength(1);
    expect(results[0].metadata).not.toHaveProperty("sdkVersion");
    expect(results[0].markers).toContainEqual({
      path: "global.json",
      kind: "file",
    });
  });
  it("does not create standalone results for projects already grouped in a solution", async () => {
    const { results } = await detectFixture("dotnet-solution-multi");

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.projectCount).toBe(2);
  });

  it("does not misclassify unrelated XML or text files", async () => {
    const { results } = await detectFixture("dotnet-unrelated");

    expect(results).toEqual([]);
  });

  it("does not modify project files during detection", async () => {
    const fixture = await createFixture("dotnet-single-csharp");
    cleanups.push(fixture.cleanup);

    const projectPath = join(fixture.rootDirectory, "Program.csproj");
    const originalContent = await readFile(projectPath, "utf8");

    const context = await scanDirectory(fixture.rootDirectory);
    const detector = createDotnetDetector();

    await detector.detect(context);

    expect(await readFile(projectPath, "utf8")).toBe(originalContent);
  });
});
