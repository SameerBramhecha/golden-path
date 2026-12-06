import { lstat, readdir } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

import { GoldenPathError } from "../errors.js";
import type { DetectionContext, ScanEntry } from "./types.js";

export const DEFAULT_IGNORED_DIRECTORIES = [
  ".git",
  "node_modules",
  "bin",
  "obj",
  "dist",
  "build",
] as const;

export interface ScanOptions {
  readonly ignoreDirectories?: readonly string[];
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }

  return typeof error.code === "string" ? error.code : undefined;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createScanError(
  error: unknown,
  displayPath: string,
  isRoot: boolean,
): GoldenPathError {
  const code = getErrorCode(error);

  if (isRoot && code === "ENOENT") {
    return new GoldenPathError(
      "SCAN_ROOT_NOT_FOUND",
      `The scan directory does not exist: ${displayPath}`,
    );
  }

  if (isRoot && code === "ENOTDIR") {
    return new GoldenPathError(
      "SCAN_ROOT_NOT_DIRECTORY",
      `The scan path is not a directory: ${displayPath}`,
    );
  }

  if (code === "EACCES" || code === "EPERM") {
    return new GoldenPathError(
      "SCAN_DIRECTORY_UNREADABLE",
      `Permission denied while scanning "${displayPath}".`,
    );
  }

  return new GoldenPathError(
    "SCAN_FAILED",
    `Unable to scan "${displayPath}": ${getErrorMessage(error)}`,
  );
}

function createIgnoredDirectorySet(
  additionalDirectories: readonly string[] = [],
): ReadonlySet<string> {
  const ignored = new Set<string>(
    DEFAULT_IGNORED_DIRECTORIES.map((name) => name.toLowerCase()),
  );

  for (const name of additionalDirectories) {
    if (
      typeof name !== "string" ||
      name.length === 0 ||
      name.trim() !== name ||
      name === "." ||
      name === ".." ||
      name.includes("/") ||
      name.includes("\\")
    ) {
      throw new GoldenPathError(
        "SCAN_INVALID_IGNORE_DIRECTORY",
        `Invalid ignored directory name: ${String(name)}`,
      );
    }

    ignored.add(name.toLowerCase());
  }

  return ignored;
}

/**
 * Recursively scans a directory without modifying it.
 *
 * Paths in returned entries are relative to the scan root and use
 * forward slashes, including on Windows.
 */
export async function scanDirectory(
  rootDirectory: string,
  options: ScanOptions = {},
): Promise<DetectionContext> {
  if (typeof rootDirectory !== "string" || rootDirectory.trim().length === 0) {
    throw new GoldenPathError(
      "SCAN_INVALID_ROOT",
      "A non-empty scan directory must be supplied.",
    );
  }

  const absoluteRoot = resolve(rootDirectory);
  const ignoredDirectories = createIgnoredDirectorySet(options.ignoreDirectories);

  let rootStats;

  try {
    rootStats = await lstat(absoluteRoot);
  } catch (error) {
    throw createScanError(error, absoluteRoot, true);
  }

  if (rootStats.isSymbolicLink()) {
    throw new GoldenPathError(
      "SCAN_ROOT_SYMLINK",
      `The scan root must not be a symbolic link: ${absoluteRoot}`,
    );
  }

  if (!rootStats.isDirectory()) {
    throw new GoldenPathError(
      "SCAN_ROOT_NOT_DIRECTORY",
      `The scan path is not a directory: ${absoluteRoot}`,
    );
  }

  const entries: ScanEntry[] = [];

  async function visitDirectory(absoluteDirectory: string): Promise<void> {
    let directoryEntries;

    try {
      directoryEntries = await readdir(absoluteDirectory, {
        withFileTypes: true,
      });
    } catch (error) {
      const relativeDirectory =
        relative(absoluteRoot, absoluteDirectory).split(sep).join("/") || ".";

      throw createScanError(error, relativeDirectory, false);
    }

    directoryEntries.sort((left, right) => compareStrings(left.name, right.name));

    for (const entry of directoryEntries) {
      // Never intentionally traverse symbolic links.
      if (entry.isSymbolicLink()) {
        continue;
      }

      const absoluteEntry = join(absoluteDirectory, entry.name);
      const relativePath = relative(absoluteRoot, absoluteEntry).split(sep).join("/");

      if (entry.isDirectory()) {
        if (ignoredDirectories.has(entry.name.toLowerCase())) {
          continue;
        }

        entries.push({
          path: relativePath,
          kind: "directory",
        });

        await visitDirectory(absoluteEntry);
      } else if (entry.isFile()) {
        entries.push({
          path: relativePath,
          kind: "file",
        });
      }
    }
  }

  await visitDirectory(absoluteRoot);

  entries.sort((left, right) => compareStrings(left.path, right.path));

  return {
    rootDirectory: absoluteRoot,
    entries,
  };
}
