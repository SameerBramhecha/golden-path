import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

describe("Golden Path CLI", () => {
  it("displays help information", () => {
    const result = spawnSync(process.execPath, [cliPath, "--help"], { encoding: "utf8" });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage: golden-path");
    expect(result.stdout).toContain("Options:");
  });

  it("displays its package version", () => {
    const result = spawnSync(process.execPath, [cliPath, "--version"], {
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(packageJson.version);
  });

  it("rejects unknown options", () => {
    const result = spawnSync(process.execPath, [cliPath, "--unknown-option"], {
      encoding: "utf8",
    });

    expect(result.status).not.toBe(0);
  });
});
