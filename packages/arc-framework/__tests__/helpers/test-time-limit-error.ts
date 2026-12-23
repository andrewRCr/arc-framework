/** error raised when a test helper's own process limit expires */
export class TestTimeLimitError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TestTimeLimitError";
  }
}
