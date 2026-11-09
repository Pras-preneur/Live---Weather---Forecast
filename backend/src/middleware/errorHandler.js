/**
 * Centralized 404 + error handling. Internal details are logged server-side;
 * clients get a stable { success:false, error:{ code, message } } shape.
 */
import mongoose from 'mongoose';
import { ApiError } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';
import config from '../config/env.js';

export const notFound = (req, _res, next) =>
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let e = err;

  if (err instanceof mongoose.Error.ValidationError) {
    e = ApiError.badRequest(
      'Validation failed',
      Object.values(err.errors).map((x) => ({ path: x.path, message: x.message })),
    );
  } else if (err instanceof mongoose.Error.CastError) {
    e = ApiError.badRequest(`Invalid value for ${err.path}`);
  } else if (err?.code === 11000) {
    e = ApiError.conflict(`Duplicate value for ${Object.keys(err.keyValue || {}).join(', ') || 'unique field'}`);
  } else if (err?.type === 'entity.parse.failed') {
    e = ApiError.badRequest('Malformed JSON body');
  } else if (!(err instanceof ApiError)) {
    e = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }

  if (e.status >= 500) logger.error(`${req.method} ${req.originalUrl} -> ${err.stack || err.message}`);
  else logger.debug(`${req.method} ${req.originalUrl} -> ${e.status} ${e.message}`);

  const body = { success: false, error: { code: e.code, message: e.message } };
  if (e.details) body.error.details = e.details;
  if (!config.isProd && e.status >= 500) body.error.debug = err.message;
  res.status(e.status).json(body);
}
