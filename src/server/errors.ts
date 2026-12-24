export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "NOT_CONFIGURED"
  | "TOO_MANY_REQUESTS"
  | "PRICEMEND_AUTH"
  | "PRICEMEND_PLAN"
  | "PRICEMEND_NOT_FOUND"
  | "PRICEMEND_REJECTED"
  | "PRICEMEND_RATE_LIMITED"
  | "PRICEMEND_TIMEOUT"
  | "PRICEMEND_UNREACHABLE"
  | "PRICEMEND_UNAVAILABLE"
  | "PRICEMEND_BAD_RESPONSE"
  | "ASSISTANT_UNAVAILABLE"
  | "INTERNAL";

/** An error whose message is written for the person using the app. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status = 500,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError("INTERNAL", "Something went wrong on our side. Try again; if it keeps happening, check the server log.", 500);
}
