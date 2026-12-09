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

interface ParsedManifest {
  readonly valid: boolean;
  readonly data: PackageManifest | undefined;
}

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
    // A missing or unreadable manifest still produces a diagnostic result.
    return "";
  }
}

function parsePackageManifest(content: string): ParsedManifest {
  try {
    const parsed: unknown = JSON.parse(content);

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        valid: false,
        data: undefined,
      };
    }

    return {
      valid: true,
      data: parsed as PackageManifest,
    };
  } catch {
    return {
      valid: false,
      data: undefined,
    };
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

/**
 * Identifies React applications that should be handled by the
 * dedicated React detector rather than the generic Node.js detector.
 */
function isReactProject(manifest: PackageManifest): boolean {
  const dependencies = getDependencyNames(manifest);

  if (!dependencies.has("react")) {
    return false;
  }

  const hasReactDom = dependencies.has("react-dom");
  const hasReactFramework = ["next", "gatsby", "@remix-run/react"].some((name) =>
    dependencies.has(name),
  );

  return hasReactDom || hasReactFramework;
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
): {
  readonly packageManager: string | undefined;
  readonly source: string;
} {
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

function createInvalidManifestResult(
  context: DetectionContext,
  manifestPath: string,
): ApplicationDetectionResult {
  const projectRoot = directoryOf(manifestPath);

  return {
    family: "node",
    projectRoot: resolve(
      context.rootDirectory,
      ...projectRoot.split("/").filter(Boolean),
    ),
    markers: createMarkers(context, [manifestPath]),
    confidence: "low",
    metadata: {
      buildTool: "node",
      packageJsonValid: false,
      diagnostic: "package.json could not be parsed; package metadata is unavailable.",
    },
  };
}

function createNodeResult(
  context: DetectionContext,
  manifestPath: string,
  manifest: PackageManifest,
): ApplicationDetectionResult | undefined {
  // React applications are intentionally left to createReactDetector().
  if (isReactProject(manifest)) {
    return undefined;
  }

  const projectRoot = directoryOf(manifestPath);
  const lockfiles = getLockfiles(context, projectRoot);
  const packageManager = inferPackageManager(manifest, lockfiles);
  const scripts = getScripts(manifest);

  const metadata: Record<string, string | number | boolean> = {
    buildTool: "node",
    packageJsonValid: true,
    scriptCount: Object.keys(scripts).length,
  };

  const packageName = getStringProperty(manifest, "name");
  const packageVersion = getStringProperty(manifest, "version");
  const packageType = getStringProperty(manifest, "type");
  const engines = manifest.engines;
  const nodeEngine =
    typeof engines === "object" && engines !== null && !Array.isArray(engines)
      ? getString((engines as Record<string, unknown>).node)
      : undefined;
  const mainEntry = getStringProperty(manifest, "main");
  const moduleEntry = getStringProperty(manifest, "module");

  if (packageName !== undefined) {
    metadata.packageName = packageName;
  }

  if (packageVersion !== undefined) {
    metadata.packageVersion = packageVersion;
  }

  if (packageType !== undefined) {
    metadata.packageType = packageType;
  }

  if (nodeEngine !== undefined) {
    metadata.nodeEngine = nodeEngine;
  }

  if (mainEntry !== undefined) {
    metadata.mainEntry = mainEntry;
  }

  if (moduleEntry !== undefined) {
    metadata.moduleEntry = moduleEntry;
  }

  if (Object.keys(scripts).length > 0) {
    metadata.scripts = JSON.stringify(scripts);
  }

  if (packageManager.packageManager !== undefined) {
    metadata.packageManager = packageManager.packageManager;
    metadata.packageManagerSource = packageManager.source;
  }

  if (lockfiles.length > 0) {
    metadata.lockfiles = lockfiles.join(";");
  }

  const lockfilePaths = lockfiles.map((fileName) => joinRelative(projectRoot, fileName));

  return {
    family: "node",
    projectRoot: resolve(
      context.rootDirectory,
      ...projectRoot.split("/").filter(Boolean),
    ),
    markers: createMarkers(context, [manifestPath, ...lockfilePaths]),
    confidence: "high",
    metadata,
  };
}

/**
 * Detects generic Node.js projects using package.json metadata.
 *
 * React applications are intentionally excluded so that the dedicated
 * React detector can classify them separately.
 *
 * Detection reads package manifests and lockfile paths only. It never
 * executes package scripts, installs dependencies, or invokes npm,
 * pnpm, Yarn, or Bun commands.
 */
export function createNodeDetector(): ApplicationDetector {
  return {
    id: "node",

    async detect(
      context: DetectionContext,
    ): Promise<readonly ApplicationDetectionResult[]> {
      const manifestPaths = getPackageManifestPaths(context);

      const results: ApplicationDetectionResult[] = [];

      for (const manifestPath of manifestPaths) {
        const content = await readProjectFile(context, manifestPath);
        const parsed = parsePackageManifest(content);

        if (!parsed.valid || parsed.data === undefined) {
          results.push(createInvalidManifestResult(context, manifestPath));
          continue;
        }

        const result = createNodeResult(context, manifestPath, parsed.data);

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
