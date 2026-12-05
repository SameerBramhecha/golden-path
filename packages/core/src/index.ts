export const PRODUCT_NAME = "Golden Path";

/**
 * Standard error type used by Golden Path packages.
 * The code provides a stable identifier for programmatic handling.
 */
export class GoldenPathError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);

    this.name = "GoldenPathError";
    this.code = code;
  }
}
