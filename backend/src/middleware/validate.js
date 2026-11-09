/**
 * Zod validation middleware.
 *   router.post('/x', validate({ body: schema, query: schema, params: schema }), handler)
 * Parsed (coerced, defaulted, stripped) values replace req.body / req.query /
 * req.params, so handlers only ever see validated input.
 */
import { ApiError } from '../utils/apiResponse.js';

export function formatZodIssues(error, location) {
  return error.issues.map((i) => ({
    location,
    path: i.path.join('.') || location,
    message: i.message,
  }));
}

export const validate = (schemas) => (req, _res, next) => {
  const details = [];
  for (const location of ['params', 'query', 'body']) {
    const schema = schemas[location];
    if (!schema) continue;
    const result = schema.safeParse(req[location] ?? {});
    if (result.success) {
      // Express 4: req.query is a plain writable property.
      req[location] = result.data;
    } else {
      details.push(...formatZodIssues(result.error, location));
    }
  }
  if (details.length) return next(ApiError.badRequest('Validation failed', details));
  return next();
};

export default validate;
