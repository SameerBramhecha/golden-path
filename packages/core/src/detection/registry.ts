import { GoldenPathError } from "../errors.js";
import type {
  ApplicationDetectionResult,
  ApplicationDetector,
  DetectionContext,
} from "./types.js";

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Registers application detectors and aggregates their results.
 *
 * Detectors execute sequentially in ascending ID order. If a detector
 * fails, detection stops and the error is propagated to the caller.
 */
export class DetectorRegistry {
  private readonly detectors = new Map<string, ApplicationDetector>();

  register(detector: ApplicationDetector): void {
    if (
      typeof detector.id !== "string" ||
      detector.id.length === 0 ||
      detector.id.trim() !== detector.id
    ) {
      throw new GoldenPathError(
        "DETECTOR_INVALID_ID",
        "A detector must have a non-empty ID without surrounding whitespace.",
      );
    }

    if (typeof detector.detect !== "function") {
      throw new GoldenPathError(
        "DETECTOR_INVALID_IMPLEMENTATION",
        `Detector "${detector.id}" must provide a detect function.`,
      );
    }

    if (this.detectors.has(detector.id)) {
      throw new GoldenPathError(
        "DETECTOR_DUPLICATE_ID",
        `A detector with ID "${detector.id}" is already registered.`,
      );
    }

    this.detectors.set(detector.id, detector);
  }

  async detect(
    context: DetectionContext,
  ): Promise<readonly ApplicationDetectionResult[]> {
    const registeredDetectors = [...this.detectors.values()].sort((left, right) =>
      compareStrings(left.id, right.id),
    );

    const results: ApplicationDetectionResult[] = [];

    for (const detector of registeredDetectors) {
      const detectorResults = await detector.detect(context);

      if (!Array.isArray(detectorResults)) {
        throw new GoldenPathError(
          "DETECTOR_INVALID_RESULTS",
          `Detector "${detector.id}" did not return an array of results.`,
        );
      }

      results.push(...detectorResults);
    }

    return results;
  }
}
