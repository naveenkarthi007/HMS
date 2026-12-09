/** Shown for every request that is denied or reaches an endpoint it may not use (401, 403) and
 *  for the catch-all 404 (an endpoint that does not exist). */
const DENIED_MESSAGE = 'Enna Sammy, endpoints venuma? Venumna vandhu LC 4th paaru.';
const NOT_FOUND_MESSAGE = DENIED_MESSAGE;

class AppError extends Error {
  /**
   * @param {number} statusCode HTTP status code
   * @param {string} code machine readable error code
   * @param {string} message human readable message
   * @param {unknown} [details] optional extra details (e.g. field errors)
   */
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }

  /** Not signed in, or the session is no longer valid. */
  static unauthorized(message = DENIED_MESSAGE, code = 'UNAUTHORIZED') {
    return new AppError(401, code, message);
  }

  /** Signed in, but this endpoint or record is off limits. Business rules pass their own message. */
  static forbidden(message = DENIED_MESSAGE, code = 'FORBIDDEN') {
    return new AppError(403, code, message);
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message, details) {
    return new AppError(409, 'CONFLICT', message, details);
  }
}

AppError.DENIED_MESSAGE = DENIED_MESSAGE;
AppError.NOT_FOUND_MESSAGE = NOT_FOUND_MESSAGE;

module.exports = AppError;
