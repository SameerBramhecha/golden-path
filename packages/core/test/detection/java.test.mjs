import { afterEach, describe, expect, it } from "vitest";

import { createFixture } from "../helpers/create-fixtures.mjs";
import { createJavaDetector, scanDirectory } from "../../dist/detection/index.js";

const cleanups = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function detectFixture(fixtureName) {
  const fixture = await createFixture(fixtureName);
  cleanups.push(fixture.cleanup);

  const context = await scanDirectory(fixture.rootDirectory);
  const detector = createJavaDetector();
  const results = await detector.detect(context);

  return {
    fixture,
    results,
  };
}

describe("createJavaDetector", () => {
  it("detects a Maven project and reports its wrapper", async () => {
    const { fixture, results } = await detectFixture("java-maven-single");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "java",
      projectRoot: fixture.rootDirectory,
      confidence: "high",
      metadata: {
        buildTool: "maven",
        buildFile: "pom.xml",
        hasWrapper: true,
        moduleCount: 0,
      },
    });

    expect(results[0].markers).toContainEqual({
      path: "pom.xml",
      kind: "file",
    });

    expect(results[0].markers).toContainEqual({
      path: "mvnw",
      kind: "file",
    });

    expect(results[0].markers).toContainEqual({
      path: ".mvn/wrapper/maven-wrapper.properties",
      kind: "file",
    });
  });

  it("groups Maven modules under their declared parent project", async () => {
    const { fixture, results } = await detectFixture("java-maven-multi");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "java",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "maven",
        moduleCount: 2,
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "pom.xml", kind: "file" },
        { path: "service-a/pom.xml", kind: "file" },
        { path: "service-b/pom.xml", kind: "file" },
      ]),
    );
  });

  it("detects Gradle projects using the Groovy DSL", async () => {
    const { fixture, results } = await detectFixture("java-gradle-groovy");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "java",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "gradle",
        buildFile: "build.gradle",
        hasWrapper: true,
        moduleCount: 2,
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "settings.gradle", kind: "file" },
        { path: "app/build.gradle", kind: "file" },
        { path: "library/build.gradle", kind: "file" },
        { path: "gradlew", kind: "file" },
        {
          path: "gradle/wrapper/gradle-wrapper.properties",
          kind: "file",
        },
      ]),
    );
  });

  it("detects Gradle projects using the Kotlin DSL", async () => {
    const { fixture, results } = await detectFixture("java-gradle-kotlin");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      family: "java",
      projectRoot: fixture.rootDirectory,
      metadata: {
        buildTool: "gradle",
        buildFile: "build.gradle.kts",
        hasWrapper: true,
      },
    });

    expect(results[0].markers).toEqual(
      expect.arrayContaining([
        { path: "build.gradle.kts", kind: "file" },
        { path: "settings.gradle.kts", kind: "file" },
        { path: "gradlew.bat", kind: "file" },
      ]),
    );
  });

  it("does not report Gradle child modules as independent projects", async () => {
    const { results } = await detectFixture("java-gradle-groovy");

    expect(results.map((result) => result.projectRoot)).toHaveLength(1);
    expect(results[0].metadata?.moduleCount).toBe(2);
  });

  it("does not misclassify unrelated XML or Gradle files", async () => {
    const { results } = await detectFixture("java-unrelated-files");

    expect(results).toEqual([]);
  });

  it("does not execute Gradle build scripts", async () => {
    const { results } = await detectFixture("java-gradle-groovy");

    expect(results).toHaveLength(1);

    // The fixture deliberately contains a top-level throw statement.
    // Detection must read the build file, not execute it.
    expect(results[0].metadata?.buildTool).toBe("gradle");
  });
});
