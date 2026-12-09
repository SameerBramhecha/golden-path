import { readFile } from "node:fs/promises";
import { posix, resolve } from "node:path";

import type {
  ApplicationDetectionResult,
  ApplicationDetector,
  DetectionContext,
  DetectionMarker,
} from "./types.js";

const PACKAGE_MANIFEST = "package.json";

const LOCKFILE_MANAGERS = {
  "package-lock.json": "npm",
  "pnpm-lock.yaml": "pnpm",
  "yarn.lock": "yarn",
  "bun.lock": "bun",
  "bun.lockb": "bun",
} as const;

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

type PackageManifest = Record<string, unknown>;

interface ReactFramework {
  readonly name: string;
  readonly buildTool: string;
  readonly renderingModel: string;
}

interface PackageManagerInfo {
  readonly packageManager: string | undefined;
  readonly source: string;
}

const REACT_FRAMEWORKS: readonly ReactFramework[] = [
  {
    name: "next",
    buildTool: "next",
    renderingModel: "server-rendered-capable",
  },
  {
    name: "gatsby",
    buildTool: "gatsby",
    renderingModel: "framework-managed",
  },
  {
    name: "remix",
    buildTool: "remix",
    renderingModel: "server-rendered-capable",
  },
] as const;

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function directoryOf(filePath: string): string {
  return posix.dirname(filePath) === "." ? "" : posix.dirname(filePath);
}

function joinRelative(directory: string, fileName: string): string {
  return directory.length === 0 ? fileName : `${directory}/${fileName}`;
}

function hasFile(context: DetectionContext, path: string): boolean {
  return context.entries.some((entry) => entry.kind === "file" && entry.path === path);
}

function getPackageManifestPaths(context: DetectionContext): readonly string[] {
  return context.entries
    .filter(
      (entry) => entry.kind === "file" && posix.basename(entry.path) === PACKAGE_MANIFEST,
    )
    .map((entry) => entry.path)
    .sort(compareStrings);
}

async function readProjectFile(
  context: DetectionContext,
  relativePath: string,
): Promise<string> {
  const absolutePath = resolve(context.rootDirectory, ...relativePath.split("/"));

  try {
    return await readFile(absolutePath, "utf8");
  } catch {
    return "";
  }
}

function parsePackageManifest(content: string): PackageManifest | undefined {
  try {
    const parsed: unknown = JSON.parse(content);

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return undefined;
    }

    return parsed as PackageManifest;
  } catch {
    return undefined;
  }
}

function getString(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }

  return value.trim();
}

function getStringProperty(
  manifest: PackageManifest,
  property: string,
): string | undefined {
  return getString(manifest[property]);
}

function getDependencyNames(manifest: PackageManifest): ReadonlySet<string> {
  const names = new Set<string>();

  for (const section of DEPENDENCY_SECTIONS) {
    const dependencies = manifest[section];

    if (
      typeof dependencies !== "object" ||
      dependencies === null ||
      Array.isArray(dependencies)
    ) {
      continue;
    }

    for (const name of Object.keys(dependencies)) {
      names.add(name);
    }
  }

  return names;
}

function identifyFramework(
  dependencies: ReadonlySet<string>,
): ReactFramework | undefined {
  return REACT_FRAMEWORKS.find((framework) => {
    if (framework.name === "remix") {
      return dependencies.has("@remix-run/react");
    }

    return dependencies.has(framework.name);
  });
}

function isReactApplication(manifest: PackageManifest): boolean {
  const dependencies = getDependencyNames(manifest);

  if (!dependencies.has("react")) {
    return false;
  }

  return dependencies.has("react-dom") || identifyFramework(dependencies) !== undefined;
}

function identifyBuildTool(
  dependencies: ReadonlySet<string>,
  framework: ReactFramework | undefined,
): string {
  if (framework !== undefined) {
    return framework.buildTool;
  }

  if (dependencies.has("vite") || dependencies.has("@vitejs/plugin-react")) {
    return "vite";
  }

  if (dependencies.has("react-scripts")) {
    return "create-react-app";
  }

  if (dependencies.has("parcel") || dependencies.has("@parcel/core")) {
    return "parcel";
  }

  if (dependencies.has("webpack")) {
    return "webpack";
  }

  return "custom";
}

function getScripts(manifest: PackageManifest): Readonly<Record<string, string>> {
  const scripts = manifest.scripts;

  if (typeof scripts !== "object" || scripts === null || Array.isArray(scripts)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(scripts)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .sort(([left], [right]) => compareStrings(left, right)),
  );
}

function getLockfiles(context: DetectionContext, projectRoot: string): readonly string[] {
  return Object.keys(LOCKFILE_MANAGERS)
    .filter((fileName) => hasFile(context, joinRelative(projectRoot, fileName)))
    .sort(compareStrings);
}

function inferPackageManager(
  manifest: PackageManifest,
  lockfiles: readonly string[],
): PackageManagerInfo {
  const declaredPackageManager = getStringProperty(manifest, "packageManager");

  if (declaredPackageManager !== undefined) {
    return {
      packageManager: declaredPackageManager,
      source: "package.json",
    };
  }

  const managers = [
    ...new Set(
      lockfiles.map(
        (fileName) => LOCKFILE_MANAGERS[fileName as keyof typeof LOCKFILE_MANAGERS],
      ),
    ),
  ].sort(compareStrings);

  if (managers.length === 1) {
    return {
      packageManager: managers[0],
      source: "lockfile",
    };
  }

  if (managers.length > 1) {
    return {
      packageManager: "mixed",
      source: "lockfile",
    };
  }

  return {
    packageManager: undefined,
    source: "unknown",
  };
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

function createReactResult(
  context: DetectionContext,
  manifestPath: string,
  manifest: PackageManifest,
): ApplicationDetectionResult | undefined {
  if (!isReactApplication(manifest)) {
    return undefined;
  }

  const projectRoot = directoryOf(manifestPath);
  const dependencies = getDependencyNames(manifest);
  const framework = identifyFramework(dependencies);
  const buildTool = identifyBuildTool(dependencies, framework);
  const scripts = getScripts(manifest);
  const lockfiles = getLockfiles(context, projectRoot);
  const packageManager = inferPackageManager(manifest, lockfiles);

  const metadata: Record<string, string | number | boolean> = {
    buildTool,
    packageJsonValid: true,
    scriptCount: Object.keys(scripts).length,
    renderingModel: framework?.renderingModel ?? "not-inferred",
  };

  const packageName = getStringProperty(manifest, "name");
  const packageVersion = getStringProperty(manifest, "version");
  const reactVersion = getDependencyVersion(manifest, "react");
  const reactDomVersion = getDependencyVersion(manifest, "react-dom");

  if (packageName !== undefined) {
    metadata.packageName = packageName;
  }

  if (packageVersion !== undefined) {
    metadata.packageVersion = packageVersion;
  }

  if (reactVersion !== undefined) {
    metadata.reactVersion = reactVersion;
  }

  if (reactDomVersion !== undefined) {
    metadata.reactDomVersion = reactDomVersion;
  }

  if (framework !== undefined) {
    metadata.framework = framework.name;
  }

  if (packageManager.packageManager !== undefined) {
    metadata.packageManager = packageManager.packageManager;
    metadata.packageManagerSource = packageManager.source;
  }

  if (lockfiles.length > 0) {
    metadata.lockfiles = lockfiles.join(";");
  }

  const buildCommand = scripts.build;
  const devCommand = scripts.dev;
  const startCommand = scripts.start;
  const previewCommand = scripts.preview;

  if (buildCommand !== undefined) {
    metadata.buildCommand = buildCommand;
  }

  if (devCommand !== undefined) {
    metadata.devCommand = devCommand;
  }

  if (startCommand !== undefined) {
    metadata.startCommand = startCommand;
  }

  if (previewCommand !== undefined) {
    metadata.previewCommand = previewCommand;
  }

  if (Object.keys(scripts).length > 0) {
    metadata.scripts = JSON.stringify(scripts);
  }

  const lockfilePaths = lockfiles.map((fileName) => joinRelative(projectRoot, fileName));

  return {
    family: "react",
    projectRoot: resolve(
      context.rootDirectory,
      ...projectRoot.split("/").filter(Boolean),
    ),
    markers: createMarkers(context, [manifestPath, ...lockfilePaths]),
    confidence: "high",
    metadata,
  };
}

function getDependencyVersion(
  manifest: PackageManifest,
  dependencyName: string,
): string | undefined {
  for (const section of DEPENDENCY_SECTIONS) {
    const dependencies = manifest[section];

    if (
      typeof dependencies !== "object" ||
      dependencies === null ||
      Array.isArray(dependencies)
    ) {
      continue;
    }

    const version = getString((dependencies as Record<string, unknown>)[dependencyName]);

    if (version !== undefined) {
      return version;
    }
  }

  return undefined;
}

/**
 * Detects React frontend applications using package manifest metadata.
 *
 * React frameworks with server-rendering capabilities are identified
 * separately. Static-hosting compatibility is never inferred.
 *
 * Detection reads package manifests and lockfile paths only. It never
 * executes package scripts, installs dependencies, or invokes package
 * managers.
 */
export function createReactDetector(): ApplicationDetector {
  return {
    id: "react",

    async detect(
      context: DetectionContext,
    ): Promise<readonly ApplicationDetectionResult[]> {
      const manifestPaths = getPackageManifestPaths(context);
      const results: ApplicationDetectionResult[] = [];

      for (const manifestPath of manifestPaths) {
        const content = await readProjectFile(context, manifestPath);
        const manifest = parsePackageManifest(content);

        if (manifest === undefined) {
          continue;
        }

        const result = createReactResult(context, manifestPath, manifest);

        if (result !== undefined) {
          results.push(result);
        }
      }

      return results.sort((left, right) =>
        compareStrings(left.projectRoot, right.projectRoot),
      );
    },
  };
}
