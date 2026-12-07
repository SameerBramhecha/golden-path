import { readFile } from "node:fs/promises";
import { posix, resolve } from "node:path";

import type {
  ApplicationDetectionResult,
  ApplicationDetector,
  DetectionContext,
  DetectionMarker,
} from "./types.js";

const DOTNET_PROJECT_EXTENSIONS = new Set([".csproj", ".fsproj", ".vbproj"]);
const DOTNET_SOLUTION_EXTENSIONS = new Set([".sln", ".slnx"]);

interface DotnetProject {
  readonly path: string;
  readonly root: string;
  readonly extension: string;
  readonly targetFrameworks: readonly string[];
  readonly projectSdk: string | undefined;
}

interface DotnetSolution {
  readonly path: string;
  readonly root: string;
  readonly projects: readonly DotnetProject[];
}

interface GlobalJsonInfo {
  readonly path: string;
  readonly sdkVersion: string | undefined;
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function directoryOf(filePath: string): string {
  return posix.dirname(filePath) === "." ? "" : posix.dirname(filePath);
}

function getFilesByExtension(
  context: DetectionContext,
  extensions: ReadonlySet<string>,
): readonly string[] {
  return context.entries
    .filter(
      (entry) =>
        entry.kind === "file" && extensions.has(posix.extname(entry.path).toLowerCase()),
    )
    .map((entry) => entry.path)
    .sort(compareStrings);
}

function hasFile(context: DetectionContext, path: string): boolean {
  return context.entries.some((entry) => entry.kind === "file" && entry.path === path);
}

function toAbsolutePath(context: DetectionContext, relativePath: string): string {
  return resolve(context.rootDirectory, ...relativePath.split("/"));
}

async function readProjectFile(
  context: DetectionContext,
  relativePath: string,
): Promise<string> {
  try {
    return await readFile(toAbsolutePath(context, relativePath), "utf8");
  } catch {
    // Missing or unreadable optional metadata must not stop detection.
    return "";
  }
}

function resolveScannedPath(
  parentDirectory: string,
  referencedPath: string,
): string | undefined {
  const normalizedReference = referencedPath.trim().replaceAll("\\", "/");

  if (normalizedReference.length === 0) {
    return undefined;
  }

  const normalizedPath = posix.normalize(
    posix.join(parentDirectory, normalizedReference),
  );

  // Do not allow a solution reference to escape the scanned repository root.
  if (
    normalizedPath === ".." ||
    normalizedPath.startsWith("../") ||
    normalizedPath.startsWith("/")
  ) {
    return undefined;
  }

  return normalizedPath;
}

function parseSolutionProjectPaths(
  solutionPath: string,
  solutionContent: string,
): readonly string[] {
  const extension = posix.extname(solutionPath).toLowerCase();
  const references = new Set<string>();

  if (extension === ".sln") {
    const projectExpression =
      /^Project\("[^"]+"\)\s*=\s*"[^"]*"\s*,\s*"([^"]+\.(?:csproj|fsproj|vbproj))"/gim;

    for (const match of solutionContent.matchAll(projectExpression)) {
      const reference = match[1];

      if (reference !== undefined) {
        references.add(reference);
      }
    }
  } else if (extension === ".slnx") {
    const withoutComments = solutionContent.replace(/<!--[\s\S]*?-->/g, "");
    const projectExpression =
      /<Project\b[^>]*\bPath\s*=\s*["']([^"']+\.(?:csproj|fsproj|vbproj))["'][^>]*\/?>/gi;

    for (const match of withoutComments.matchAll(projectExpression)) {
      const reference = match[1];

      if (reference !== undefined) {
        references.add(reference);
      }
    }
  }

  const solutionDirectory = directoryOf(solutionPath);

  return [...references]
    .map((reference) => resolveScannedPath(solutionDirectory, reference))
    .filter((path): path is string => path !== undefined)
    .sort(compareStrings);
}

function parseProjectSdk(projectContent: string): string | undefined {
  const withoutComments = projectContent.replace(/<!--[\s\S]*?-->/g, "");
  const projectTag = withoutComments.match(/<Project\b([^>]*)>/i)?.[1];

  if (projectTag === undefined) {
    return undefined;
  }

  return projectTag.match(/\bSdk\s*=\s*["']([^"']+)["']/i)?.[1];
}

function parseTargetFrameworks(projectContent: string): readonly string[] {
  const withoutComments = projectContent.replace(/<!--[\s\S]*?-->/g, "");
  const frameworks = new Set<string>();

  const frameworkExpression =
    /<(TargetFrameworks?|TargetFrameworkVersion)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;

  for (const match of withoutComments.matchAll(frameworkExpression)) {
    const value = (match[2] ?? "").trim();

    if (value.length === 0) {
      continue;
    }

    for (const framework of value.split(";")) {
      const normalizedFramework = framework.trim();

      if (normalizedFramework.length > 0) {
        frameworks.add(normalizedFramework);
      }
    }
  }

  return [...frameworks].sort(compareStrings);
}

async function createDotnetProject(
  context: DetectionContext,
  projectPath: string,
): Promise<DotnetProject> {
  const content = await readProjectFile(context, projectPath);

  return {
    path: projectPath,
    root: directoryOf(projectPath),
    extension: posix.extname(projectPath).toLowerCase(),
    targetFrameworks: parseTargetFrameworks(content),
    projectSdk: parseProjectSdk(content),
  };
}

function findNearestGlobalJson(
  context: DetectionContext,
  projectRoot: string,
): string | undefined {
  let currentDirectory = projectRoot;

  while (true) {
    const candidate =
      currentDirectory.length === 0 ? "global.json" : `${currentDirectory}/global.json`;

    if (hasFile(context, candidate)) {
      return candidate;
    }

    if (currentDirectory.length === 0) {
      return undefined;
    }

    const parentDirectory = posix.dirname(currentDirectory);
    currentDirectory = parentDirectory === "." ? "" : parentDirectory;
  }
}

async function readGlobalJson(
  context: DetectionContext,
  globalJsonPath: string,
): Promise<GlobalJsonInfo> {
  const content = await readProjectFile(context, globalJsonPath);

  try {
    const parsed: unknown = JSON.parse(content);

    if (typeof parsed !== "object" || parsed === null || !("sdk" in parsed)) {
      return {
        path: globalJsonPath,
        sdkVersion: undefined,
      };
    }

    const sdk = parsed.sdk;

    if (
      typeof sdk !== "object" ||
      sdk === null ||
      !("version" in sdk) ||
      typeof sdk.version !== "string"
    ) {
      return {
        path: globalJsonPath,
        sdkVersion: undefined,
      };
    }

    return {
      path: globalJsonPath,
      sdkVersion: sdk.version,
    };
  } catch {
    // An invalid global.json is still a useful marker, but has no SDK metadata.
    return {
      path: globalJsonPath,
      sdkVersion: undefined,
    };
  }
}

async function getGlobalJsonInfo(
  context: DetectionContext,
  projectRoots: readonly string[],
): Promise<readonly GlobalJsonInfo[]> {
  const paths = new Set<string>();

  for (const root of projectRoots) {
    const globalJsonPath = findNearestGlobalJson(context, root);

    if (globalJsonPath !== undefined) {
      paths.add(globalJsonPath);
    }
  }

  return Promise.all(
    [...paths].sort(compareStrings).map((path) => readGlobalJson(context, path)),
  );
}

function addGlobalMetadata(
  metadata: Record<string, string | number | boolean>,
  globalJsonInfo: readonly GlobalJsonInfo[],
): void {
  const sdkVersions = [
    ...new Set(
      globalJsonInfo
        .map((info) => info.sdkVersion)
        .filter((version): version is string => version !== undefined),
    ),
  ].sort(compareStrings);

  if (sdkVersions.length === 1) {
    metadata.sdkVersion = sdkVersions[0]!;
  } else if (sdkVersions.length > 1) {
    metadata.sdkVersions = sdkVersions.join(";");
  }
}

function createMarkers(
  context: DetectionContext,
  paths: readonly string[],
): readonly DetectionMarker[] {
  return [...new Set(paths)]
    .filter((path) => hasFile(context, path))
    .sort(compareStrings)
    .map((path) => ({
      path,
      kind: "file" as const,
    }));
}

function toAbsoluteProjectRoot(context: DetectionContext, relativeRoot: string): string {
  return resolve(context.rootDirectory, ...relativeRoot.split("/").filter(Boolean));
}

function createSolutionResult(
  context: DetectionContext,
  solution: DotnetSolution,
  globalJsonInfo: readonly GlobalJsonInfo[],
): ApplicationDetectionResult {
  const metadata: Record<string, string | number | boolean> = {
    buildTool: "dotnet",
    solutionFile: posix.basename(solution.path),
    projectCount: solution.projects.length,
  };

  const projectTypes = [
    ...new Set(solution.projects.map((project) => project.extension.slice(1))),
  ].sort(compareStrings);

  const targetFrameworks = [
    ...new Set(solution.projects.flatMap((project) => project.targetFrameworks)),
  ].sort(compareStrings);

  const projectSdks = [
    ...new Set(
      solution.projects
        .map((project) => project.projectSdk)
        .filter((sdk): sdk is string => sdk !== undefined),
    ),
  ].sort(compareStrings);

  if (projectTypes.length > 0) {
    metadata.projectTypes = projectTypes.join(";");
  }

  if (targetFrameworks.length > 0) {
    metadata.targetFrameworks = targetFrameworks.join(";");
  }

  if (projectSdks.length > 0) {
    metadata.projectSdks = projectSdks.join(";");
  }

  addGlobalMetadata(metadata, globalJsonInfo);

  return {
    family: "dotnet",
    projectRoot: toAbsoluteProjectRoot(context, solution.root),
    markers: createMarkers(context, [
      solution.path,
      ...solution.projects.map((project) => project.path),
      ...globalJsonInfo.map((info) => info.path),
    ]),
    confidence: "high",
    metadata,
  };
}

function createStandaloneProjectResult(
  context: DetectionContext,
  project: DotnetProject,
  globalJsonInfo: readonly GlobalJsonInfo[],
): ApplicationDetectionResult {
  const metadata: Record<string, string | number | boolean> = {
    buildTool: "dotnet",
    projectFile: posix.basename(project.path),
    projectType: project.extension.slice(1),
    projectCount: 1,
  };

  if (project.targetFrameworks.length > 0) {
    metadata.targetFrameworks = project.targetFrameworks.join(";");
  }

  if (project.projectSdk !== undefined) {
    metadata.projectSdk = project.projectSdk;
  }

  addGlobalMetadata(metadata, globalJsonInfo);

  return {
    family: "dotnet",
    projectRoot: toAbsoluteProjectRoot(context, project.root),
    markers: createMarkers(context, [
      project.path,
      ...globalJsonInfo.map((info) => info.path),
    ]),
    confidence: "high",
    metadata,
  };
}

/**
 * Detects .NET projects and solutions without invoking the .NET CLI.
 *
 * Detection reads project XML, solution files, and global.json metadata only.
 * It never runs dotnet restore, build, test, or other project commands.
 */
export function createDotnetDetector(): ApplicationDetector {
  return {
    id: "dotnet",

    async detect(
      context: DetectionContext,
    ): Promise<readonly ApplicationDetectionResult[]> {
      const projectPaths = getFilesByExtension(context, DOTNET_PROJECT_EXTENSIONS);

      const solutionPaths = getFilesByExtension(context, DOTNET_SOLUTION_EXTENSIONS);

      const projects = await Promise.all(
        projectPaths.map((path) => createDotnetProject(context, path)),
      );

      const projectsByPath = new Map(projects.map((project) => [project.path, project]));

      const solutions: DotnetSolution[] = await Promise.all(
        solutionPaths.map(async (path) => {
          const content = await readProjectFile(context, path);
          const referencedPaths = parseSolutionProjectPaths(path, content);

          const solutionProjects = referencedPaths
            .map((projectPath) => projectsByPath.get(projectPath))
            .filter((project): project is DotnetProject => project !== undefined)
            .sort((left, right) => compareStrings(left.path, right.path));

          return {
            path,
            root: directoryOf(path),
            projects: solutionProjects,
          };
        }),
      );

      const projectsInSolutions = new Set(
        solutions.flatMap((solution) => solution.projects.map((project) => project.path)),
      );

      const results: ApplicationDetectionResult[] = [];

      for (const solution of solutions) {
        const globalJsonInfo = await getGlobalJsonInfo(context, [
          solution.root,
          ...solution.projects.map((project) => project.root),
        ]);

        results.push(createSolutionResult(context, solution, globalJsonInfo));
      }

      for (const project of projects) {
        if (projectsInSolutions.has(project.path)) {
          continue;
        }

        const globalJsonInfo = await getGlobalJsonInfo(context, [project.root]);

        results.push(createStandaloneProjectResult(context, project, globalJsonInfo));
      }

      return results.sort((left, right) =>
        compareStrings(left.projectRoot, right.projectRoot),
      );
    },
  };
}
