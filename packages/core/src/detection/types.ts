export const APPLICATION_FAMILIES = [
  "java",
  "dotnet",
  "node",
  "react",
  "python",
] as const;

export type ApplicationFamily = (typeof APPLICATION_FAMILIES)[number];

export type DetectionConfidence = "high" | "medium" | "low";

export interface DetectionMarker {
  readonly path: string;
  readonly kind: "file" | "directory";
}

export interface ApplicationDetectionResult {
  readonly family: ApplicationFamily;
  readonly projectRoot: string;
  readonly markers: readonly DetectionMarker[];
  readonly confidence: DetectionConfidence;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface ScanEntry {
  readonly path: string;
  readonly kind: "file" | "directory";
}

export interface DetectionContext {
  readonly rootDirectory: string;
  readonly entries: readonly ScanEntry[];
}

export interface ApplicationDetector {
  readonly id: string;

  detect(
    context: DetectionContext,
  ):
    | readonly ApplicationDetectionResult[]
    | Promise<readonly ApplicationDetectionResult[]>;
}
