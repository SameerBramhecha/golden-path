import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES_DIRECTORY = new URL("../fixtures/", import.meta.url);

export async function createFixture(fixtureName) {
  if (!/^[a-z0-9-]+$/.test(fixtureName)) {
    throw new Error(`Invalid fixture name: ${fixtureName}`);
  }

  const sourceDirectory = fileURLToPath(new URL(`${fixtureName}/`, FIXTURES_DIRECTORY));

  const temporaryDirectory = await mkdtemp(join(tmpdir(), "golden-path-fixture-"));

  const rootDirectory = join(temporaryDirectory, fixtureName);

  try {
    await cp(sourceDirectory, rootDirectory, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  } catch (error) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }

  return {
    rootDirectory,

    cleanup: async () => {
      await rm(temporaryDirectory, {
        recursive: true,
        force: true,
      });
    },
  };
}
