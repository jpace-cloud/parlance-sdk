/**
 * Base error class for all Parlance API errors.
 * Carries the HTTP status and an optional machine-readable code.
 */
export class ParlanceApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ParlanceApiError';
    this.status = status;
    this.code = code;
    // Maintain proper prototype chain in compiled ES5
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown when the API responds with HTTP 401 (invalid or revoked API key).
 */
export class ParlanceAuthError extends ParlanceApiError {
  constructor(message = 'Invalid or revoked API key', code?: string) {
    super(message, 401, code);
    this.name = 'ParlanceAuthError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
