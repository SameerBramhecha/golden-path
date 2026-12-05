#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { Command } from "commander";

import {
  GoldenPathError,
  PRODUCT_NAME
} from "@golden-path/core";

interface PackageMetadata {
  version?: unknown;
}

/**
 * Reads the CLI version from its package.json.
 * This avoids maintaining the version in two places.
 */
function getCliVersion(): string {
  try {
    const packageJsonUrl = new URL("../package.json", import.meta.url);

    const metadata = JSON.parse(
      readFileSync(packageJsonUrl, "utf8")
    ) as PackageMetadata;

    if (typeof metadata.version !== "string") {
      throw new Error("Package version is missing or invalid.");
    }

    return metadata.version;
  } catch (error) {
    if (error instanceof GoldenPathError) {
      throw error;
    }

    throw new GoldenPathError(
      "CLI_METADATA_READ_FAILED",
      "Unable to read Golden Path CLI version."
    );
  }
}

const program = new Command();

program
  .name("golden-path")
  .description(
    `${PRODUCT_NAME} CLI for building and deploying applications.`
  )
  .version(
    getCliVersion(),
    "-V, --version",
    "Display the CLI version."
  )
  .showHelpAfterError();

program.parse(process.argv);