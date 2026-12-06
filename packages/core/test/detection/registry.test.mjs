import { describe, expect, it, vi } from "vitest";

import { DetectorRegistry } from "../../dist/detection/index.js";

const context = {
  rootDirectory: "/fixture",
  entries: [],
};

function createResult(family) {
  return {
    family,
    projectRoot: "/fixture",
    markers: [],
    confidence: "high",
  };
}

describe("DetectorRegistry", () => {
  it("returns an empty array when no detectors are registered", async () => {
    const registry = new DetectorRegistry();

    await expect(registry.detect(context)).resolves.toEqual([]);
  });

  it("aggregates results from registered detectors", async () => {
    const registry = new DetectorRegistry();

    registry.register({
      id: "java",
      detect: async () => [createResult("java")],
    });

    registry.register({
      id: "python",
      detect: async () => [createResult("python")],
    });

    await expect(registry.detect(context)).resolves.toEqual([
      createResult("java"),
      createResult("python"),
    ]);
  });

  it("executes detectors in ascending ID order", async () => {
    const registry = new DetectorRegistry();
    const executionOrder = [];

    registry.register({
      id: "zeta",
      detect: async () => {
        executionOrder.push("zeta");
        return [];
      },
    });

    registry.register({
      id: "alpha",
      detect: async () => {
        executionOrder.push("alpha");
        return [];
      },
    });

    await registry.detect(context);

    expect(executionOrder).toEqual(["alpha", "zeta"]);
  });

  it("passes the same detection context to each detector", async () => {
    const registry = new DetectorRegistry();
    const detect = vi.fn().mockResolvedValue([]);

    registry.register({
      id: "test",
      detect,
    });

    await registry.detect(context);

    expect(detect).toHaveBeenCalledExactlyOnceWith(context);
  });

  it("rejects duplicate detector IDs", () => {
    const registry = new DetectorRegistry();

    registry.register({
      id: "java",
      detect: () => [],
    });

    expect(() =>
      registry.register({
        id: "java",
        detect: () => [],
      }),
    ).toThrow(
      expect.objectContaining({
        code: "DETECTOR_DUPLICATE_ID",
      }),
    );
  });

  it("rejects an empty detector ID", () => {
    const registry = new DetectorRegistry();

    expect(() =>
      registry.register({
        id: "",
        detect: () => [],
      }),
    ).toThrow(
      expect.objectContaining({
        code: "DETECTOR_INVALID_ID",
      }),
    );
  });

  it("rejects detector IDs with surrounding whitespace", () => {
    const registry = new DetectorRegistry();

    expect(() =>
      registry.register({
        id: " java ",
        detect: () => [],
      }),
    ).toThrow(
      expect.objectContaining({
        code: "DETECTOR_INVALID_ID",
      }),
    );
  });

  it("propagates detector errors and stops execution", async () => {
    const registry = new DetectorRegistry();
    const laterDetector = vi.fn().mockResolvedValue([]);

    registry.register({
      id: "alpha",
      detect: async () => {
        throw new Error("Detector failed");
      },
    });

    registry.register({
      id: "beta",
      detect: laterDetector,
    });

    await expect(registry.detect(context)).rejects.toThrow("Detector failed");

    expect(laterDetector).not.toHaveBeenCalled();
  });

  it("rejects a detector that does not return an array", async () => {
    const registry = new DetectorRegistry();

    registry.register({
      id: "invalid",
      detect: async () => undefined,
    });

    await expect(registry.detect(context)).rejects.toMatchObject({
      code: "DETECTOR_INVALID_RESULTS",
    });
  });
});
