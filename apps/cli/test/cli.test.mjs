import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(
  new URL("../dist/index.js", import.meta.url)
);

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
);

test("CLI displays help information", () => {
  const result = spawnSync(
    process.execPath,
    [cliPath, "--help"],
    { encoding: "utf8" }
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Usage: golden-path/);
  assert.match(result.stdout, /Options:/);
});

test("CLI displays its package version", () => {
  const result = spawnSync(
    process.execPath,
    [cliPath, "--version"],
    { encoding: "utf8" }
  );

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), packageJson.version);
});