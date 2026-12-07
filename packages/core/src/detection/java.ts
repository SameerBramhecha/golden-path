import { readFile } from "node:fs/promises";
import { posix, resolve } from "node:path";

import type {
  ApplicationDetectionResult,
  ApplicationDetector,
  DetectionContext,
  DetectionMarker,
} from "./types.js";

interface MavenProject {
  readonly root: string;
  readonly pomFile: string;
  readonly modules: readonly string[];
}

interface GradleProject {
  readonly root: string;
  readonly buildFile: string | undefined;
  readonly settingsFile: string | undefined;
  readonly modules: readonly string[];
  readonly hasJavaEvidence: boolean;
}

const MAVEN_WRAPPER_FILES = [
  "mvnw",
  "mvnw.cmd",
  ".mvn/wrapper/maven-wrapper.properties",
  ".mvn/wrapper/maven-wrapper.jar",
] as const;

const GRADLE_WRAPPER_FILES = [
  "gradlew",
  "gradlew.bat",
  "gradle/wrapper/gradle-wrapper.properties",
  "gradle/wrapper/gradle-wrapper.jar",
] as const;

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function directoryOf(filePath: string): string {
  return posix.dirname(filePath) === "." ? "" : posix.dirname(filePath);
}

function joinRelative(directory: string, child: string): string {
  return directory.length === 0 ? child : `${directory}/${child}`;
}

function getFilesNamed(
  context: DetectionContext,
  fileNames: readonly string[],
): readonly string[] {
  const names = new Set(fileNames);

  return context.entries
    .filter((entry) => entry.kind === "file" && names.has(posix.basename(entry.path)))
    .map((entry) => entry.path)
    .sort(compareStrings);
}

function getFileAtRoot(
  context: DetectionContext,
  root: string,
  fileNames: readonly string[],
): string | undefined {
  return fileNames
    .map((fileName) => joinRelative(root, fileName))
    .find((path) =>
      context.entries.some((entry) => entry.kind === "file" && entry.path === path),
    );
}

async function readProjectFile(
  context: DetectionContext,
  relativePath: string,
): Promise<string> {
  const absolutePath = resolve(context.rootDirectory, ...relativePath.split("/"));

  try {
    return await readFile(absolutePath, "utf8");
  } catch {
    // An unreadable metadata file must not stop detection of other projects.
    return "";
  }
}

function resolveModuleDirectory(
  parentDirectory: string,
  modulePath: string,
): string | undefined {
  const normalizedModulePath = modulePath.trim().replaceAll("\\", "/");

  if (normalizedModulePath.length === 0) {
    return undefined;
  }

  const resolvedPath = posix.normalize(posix.join(parentDirectory, normalizedModulePath));

  if (
    resolvedPath === ".." ||
    resolvedPath.startsWith("../") ||
    resolvedPath.startsWith("/")
  ) {
    return undefined;
  }

  return resolvedPath === "." ? "" : resolvedPath;
}

function parseMavenModules(pomContent: string): readonly string[] {
  const withoutComments = pomContent.replace(/<!--[\s\S]*?-->/g, "");
  const modulesContent = withoutComments.match(
    /<modules\b[^>]*>([\s\S]*?)<\/modules>/i,
  )?.[1];

  if (modulesContent === undefined) {
    return [];
  }

  return [...modulesContent.matchAll(/<module\b[^>]*>([\s\S]*?)<\/module>/gi)]
    .map((match) => (match[1] ?? "").trim())
    .filter((modulePath) => modulePath.length > 0);
}

function parseGradleModules(settingsContent: string): readonly string[] {
  const withoutComments = settingsContent
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const modules = new Set<string>();

  const includeExpressions = /\binclude\s*\(([^)]*)\)|\binclude\s+([^\r\n;]+)/g;

  for (const match of withoutComments.matchAll(includeExpressions)) {
    const argumentsText = match[1] ?? match[2] ?? "";

    for (const argument of argumentsText.matchAll(/["']([^"']+)["']/g)) {
      const capturedPath = argument[1];

      if (capturedPath === undefined) {
        continue;
      }

      const modulePath = capturedPath.trim().replace(/^:+/, "").replaceAll(":", "/");

      if (modulePath.length > 0) {
        modules.add(modulePath);
      }
    }
  }

  return [...modules].sort(compareStrings);
}

function hasJavaSources(context: DetectionContext, projectRoot: string): boolean {
  const sourcePrefix = joinRelative(projectRoot, "src/main/java");

  return context.entries.some(
    (entry) =>
      entry.kind === "file" &&
      entry.path.startsWith(`${sourcePrefix}/`) &&
      entry.path.endsWith(".java"),
  );
}

function hasJavaGradlePlugin(buildContent: string): boolean {
  const javaPluginIds =
    "(?:java|java-library|application|org\\.springframework\\.boot|org\\.jetbrains\\.kotlin\\.jvm)";

  const pluginIdPattern = new RegExp(`\\bid\\s*\\(?\\s*["']${javaPluginIds}["']`);

  const legacyGroovyPattern = new RegExp(
    `\\bapply\\s+plugin\\s*:\\s*["']${javaPluginIds}["']`,
  );

  const legacyKotlinPattern = new RegExp(
    `\\bapply\\s*\\(\\s*plugin\\s*=\\s*["']${javaPluginIds}["']`,
  );

  if (
    pluginIdPattern.test(buildContent) ||
    legacyGroovyPattern.test(buildContent) ||
    legacyKotlinPattern.test(buildContent)
  ) {
    return true;
  }

  const pluginsBlock = buildContent.match(/\bplugins\s*\{([\s\S]*?)\}/)?.[1];

  if (!pluginsBlock) {
    return false;
  }

  return /\b(?:java|javaLibrary|application)\b/.test(pluginsBlock);
}

function collectDescendants(
  root: string,
  childrenByRoot: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  const visited = new Set<string>();

  function visit(parent: string): void {
    for (const child of childrenByRoot.get(parent) ?? []) {
      if (visited.has(child)) {
        continue;
      }

      visited.add(child);
      visit(child);
    }
  }

  visit(root);

  return [...visited].sort(compareStrings);
}

function createMarkers(
  context: DetectionContext,
  paths: readonly string[],
): readonly DetectionMarker[] {
  const filePaths = new Set(
    context.entries.filter((entry) => entry.kind === "file").map((entry) => entry.path),
  );

  return [...new Set(paths)]
    .filter((path) => filePaths.has(path))
    .sort(compareStrings)
    .map((path) => ({
      path,
      kind: "file" as const,
    }));
}

async function detectMavenProjects(
  context: DetectionContext,
): Promise<readonly ApplicationDetectionResult[]> {
  const pomFiles = getFilesNamed(context, ["pom.xml"]);

  const projects: MavenProject[] = await Promise.all(
    pomFiles.map(async (pomFile) => {
      const root = directoryOf(pomFile);
      const content = await readProjectFile(context, pomFile);

      const modules = parseMavenModules(content)
        .map((modulePath) => resolveModuleDirectory(root, modulePath))
        .filter((modulePath): modulePath is string => modulePath !== undefined);

      return {
        root,
        pomFile,
        modules,
      };
    }),
  );

  const projectsByRoot = new Map(projects.map((project) => [project.root, project]));

  const childrenByRoot = new Map<string, string[]>();
  const declaredModuleRoots = new Set<string>();

  for (const project of projects) {
    const children = project.modules.filter((moduleRoot) =>
      projectsByRoot.has(moduleRoot),
    );

    childrenByRoot.set(project.root, children);

    for (const child of children) {
      declaredModuleRoots.add(child);
    }
  }

  const results: ApplicationDetectionResult[] = [];

  for (const project of projects) {
    if (declaredModuleRoots.has(project.root)) {
      continue;
    }

    const descendants = collectDescendants(project.root, childrenByRoot);
    const projectAndModules = [project.root, ...descendants];

    const pomMarkers = projectAndModules
      .map((moduleRoot) => projectsByRoot.get(moduleRoot)?.pomFile)
      .filter((path): path is string => path !== undefined);

    const wrapperFiles = MAVEN_WRAPPER_FILES.map((fileName) =>
      joinRelative(project.root, fileName),
    );

    const markers = createMarkers(context, [...pomMarkers, ...wrapperFiles]);

    results.push({
      family: "java",
      projectRoot: resolve(
        context.rootDirectory,
        ...project.root.split("/").filter(Boolean),
      ),
      markers,
      confidence: "high",
      metadata: {
        buildTool: "maven",
        buildFile: "pom.xml",
        hasWrapper: wrapperFiles.some((path) =>
          context.entries.some((entry) => entry.kind === "file" && entry.path === path),
        ),
        moduleCount: descendants.length,
      },
    });
  }

  return results;
}

async function detectGradleProjects(
  context: DetectionContext,
): Promise<readonly ApplicationDetectionResult[]> {
  const buildFiles = getFilesNamed(context, ["build.gradle", "build.gradle.kts"]);

  const settingsFiles = getFilesNamed(context, [
    "settings.gradle",
    "settings.gradle.kts",
  ]);

  const roots = new Set([
    ...buildFiles.map(directoryOf),
    ...settingsFiles.map(directoryOf),
  ]);

  const projects: GradleProject[] = await Promise.all(
    [...roots].sort(compareStrings).map(async (root) => {
      const buildFile = getFileAtRoot(context, root, [
        "build.gradle",
        "build.gradle.kts",
      ]);

      const settingsFile = getFileAtRoot(context, root, [
        "settings.gradle",
        "settings.gradle.kts",
      ]);

      const buildContent = buildFile ? await readProjectFile(context, buildFile) : "";

      const settingsContent = settingsFile
        ? await readProjectFile(context, settingsFile)
        : "";

      const modules = parseGradleModules(settingsContent)
        .map((modulePath) => resolveModuleDirectory(root, modulePath))
        .filter((modulePath): modulePath is string => modulePath !== undefined);

      return {
        root,
        buildFile,
        settingsFile,
        modules,
        hasJavaEvidence:
          hasJavaGradlePlugin(buildContent) || hasJavaSources(context, root),
      };
    }),
  );

  const projectsByRoot = new Map(projects.map((project) => [project.root, project]));

  const childrenByRoot = new Map<string, string[]>();
  const declaredModuleRoots = new Set<string>();

  for (const project of projects) {
    const children = project.modules.filter(
      (moduleRoot) =>
        projectsByRoot.has(moduleRoot) || hasJavaSources(context, moduleRoot),
    );

    childrenByRoot.set(project.root, children);

    for (const child of children) {
      if (projectsByRoot.has(child)) {
        declaredModuleRoots.add(child);
      }
    }
  }

  const results: ApplicationDetectionResult[] = [];

  for (const project of projects) {
    if (declaredModuleRoots.has(project.root)) {
      continue;
    }

    const descendants = collectDescendants(project.root, childrenByRoot);
    const hasJavaModule = descendants.some(
      (moduleRoot) =>
        projectsByRoot.get(moduleRoot)?.hasJavaEvidence === true ||
        hasJavaSources(context, moduleRoot),
    );

    if (!project.hasJavaEvidence && !hasJavaModule) {
      continue;
    }

    const projectAndModules = [project.root, ...descendants];

    const projectBuildFiles = projectAndModules
      .map((moduleRoot) => projectsByRoot.get(moduleRoot)?.buildFile)
      .filter((path): path is string => path !== undefined);

    const projectSettingsFiles = projectAndModules
      .map((moduleRoot) => projectsByRoot.get(moduleRoot)?.settingsFile)
      .filter((path): path is string => path !== undefined);

    const wrapperFiles = GRADLE_WRAPPER_FILES.map((fileName) =>
      joinRelative(project.root, fileName),
    );

    const markers = createMarkers(context, [
      ...projectBuildFiles,
      ...projectSettingsFiles,
      ...wrapperFiles,
    ]);

    const metadata: Record<string, string | number | boolean> = {
      buildTool: "gradle",
      hasWrapper: wrapperFiles.some((path) =>
        context.entries.some((entry) => entry.kind === "file" && entry.path === path),
      ),
      moduleCount: descendants.length,
    };

    if (project.buildFile) {
      metadata.buildFile = posix.basename(project.buildFile);
    }

    results.push({
      family: "java",
      projectRoot: resolve(
        context.rootDirectory,
        ...project.root.split("/").filter(Boolean),
      ),
      markers,
      confidence: project.hasJavaEvidence ? "high" : "medium",
      metadata,
    });
  }

  return results;
}

/**
 * Detects Java projects that use Maven or Gradle.
 *
 * Detection reads build metadata and source file paths only. It never
 * executes Maven, Gradle, wrapper scripts, or project build tasks.
 */
export function createJavaDetector(): ApplicationDetector {
  return {
    id: "java",

    async detect(
      context: DetectionContext,
    ): Promise<readonly ApplicationDetectionResult[]> {
      const [mavenResults, gradleResults] = await Promise.all([
        detectMavenProjects(context),
        detectGradleProjects(context),
      ]);

      return [...mavenResults, ...gradleResults].sort((left, right) =>
        compareStrings(left.projectRoot, right.projectRoot),
      );
    },
  };
}
