/** An error whose message is meant to be shown to the user as-is (no stack trace). */
export class TestMyAppError extends Error {
  constructor(
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = 'TestMyAppError';
  }
}
