/**
 * Consistent JSON envelope for every API response.
 *   success: { success: true,  data, meta? }
 *   error:   { success: false, error: { code, message, details? } }
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(msg, details) { return new ApiError(400, 'BAD_REQUEST', msg, details); }
  static unauthorized(msg = 'Authentication required') { return new ApiError(401, 'UNAUTHORIZED', msg); }
  static forbidden(msg = 'Insufficient permissions') { return new ApiError(403, 'FORBIDDEN', msg); }
  static notFound(msg = 'Resource not found') { return new ApiError(404, 'NOT_FOUND', msg); }
  static conflict(msg) { return new ApiError(409, 'CONFLICT', msg); }
  static unavailable(msg) { return new ApiError(503, 'SERVICE_UNAVAILABLE', msg); }
}

export const ok = (res, data, meta, status = 200) =>
  res.status(status).json(meta ? { success: true, data, meta } : { success: true, data });
