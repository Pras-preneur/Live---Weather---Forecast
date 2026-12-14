/**
 * OpenAPI 3.0 description of /api/v1, served at /api/v1/openapi.json and
 * rendered by Swagger UI at /api/v1/docs. Built with small helpers to keep
 * it close to the route files; update both together.
 */
import { HAZARDS, PHASES, PRIORITIES, RISK_LEVELS, ROLES, RESOURCE_CATEGORIES, VERIFICATION_STATUSES, LOCATION_TYPES } from '../models/constants.js';

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const okEnvelope = (data, paginated = false) => ({
  type: 'object',
  properties: { success: { type: 'boolean', example: true }, data, ...(paginated ? { meta: ref('Pagination') } : {}) },
});
const q = (name, schema, description, required = false) => ({ in: 'query', name, schema, description, required });
const p = (name, schema = { type: 'string' }, description) => ({ in: 'path', name, required: true, schema, description });
const page = [q('page', { type: 'integer', minimum: 1 }), q('limit', { type: 'integer', minimum: 1, maximum: 100 })];
const errors = (...codes) =>
  Object.fromEntries(codes.map((c) => [c, { $ref: `#/components/responses/E${c}` }]));
const secured = [{ bearerAuth: [] }];

function op(tags, summary, { params = [], body, data = { type: 'object' }, paginated, status = 200, auth, errs = [], description } = {}) {
  return {
    tags,
    summary,
    ...(description ? { description } : {}),
    ...(auth ? { security: secured } : {}),
    parameters: params,
    ...(body ? { requestBody: { required: true, content: json(body) } } : {}),
    responses: {
      [status]: { description: 'OK', content: json(okEnvelope(data, paginated)) },
      ...errors(...new Set([400, ...(auth ? [401] : []), ...errs, 429, 500])),
    },
  };
}

const hazard = { type: 'string', enum: HAZARDS };
const phase = { type: 'string', enum: PHASES };
const objectId = { type: 'string', pattern: '^[a-f0-9]{24}$' };

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Weather Impact Preparedness Checklist Portal API',
    version: '0.2.0',
    description:
      'India-focused weather risk, checklists and verified resources.\n\n' +
      '**Advisory information only. Always follow official IMD / NDMA / local authority warnings.**\n\n' +
      'All responses use `{ success, data, meta? }` or `{ success:false, error:{ code, message, details? } }`. ' +
      'Authenticate with `POST /auth/login`, then use the `accessToken` as a Bearer token. ' +
      'The refresh token is set as an httpOnly cookie (`wip_rt`) and rotated on every `POST /auth/refresh`.',
  },
  servers: [{ url: '/api/v1' }],
  tags: ['Health', 'Auth', 'Locations', 'Checklists', 'Progress', 'Resources', 'Weather', 'Analysis', 'Admin'].map((name) => ({ name })),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    responses: Object.fromEntries(
      [
        [400, 'Validation failed or bad request'],
        [401, 'Missing, invalid, expired or revoked token'],
        [403, 'Insufficient role'],
        [404, 'Not found'],
        [409, 'Conflict (duplicate)'],
        [429, 'Rate limited'],
        [500, 'Server error'],
        [502, 'Weather provider unavailable'],
        [503, 'Database unavailable'],
      ].map(([c, d]) => [`E${c}`, { description: d, content: json(ref('Error')) }]),
    ),
    schemas: {
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'BAD_REQUEST' },
              message: { type: 'string' },
              details: { type: 'array', items: { type: 'object', properties: { location: { type: 'string' }, path: { type: 'string' }, message: { type: 'string' } } } },
            },
          },
        },
      },
      Pagination: {
        type: 'object',
        properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' }, hasNext: { type: 'boolean' }, hasPrev: { type: 'boolean' } },
      },
      User: {
        type: 'object',
        properties: {
          _id: objectId, name: { type: 'string' }, email: { type: 'string' }, role: { type: 'string', enum: ROLES }, isActive: { type: 'boolean' },
          profile: { type: 'object', properties: { phone: { type: 'string' }, preferredLanguage: { type: 'string', enum: ['en', 'hi'] }, homeLocation: { type: 'object' }, savedLocations: { type: 'array', items: { type: 'object' } } } },
          lastLoginAt: { type: 'string', format: 'date-time' }, createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResult: {
        type: 'object',
        properties: {
          accessToken: { type: 'string' }, tokenType: { type: 'string', example: 'Bearer' }, expiresIn: { type: 'string', example: '15m' },
          refreshToken: { type: 'string', description: 'Non-browser clients only (send X-Token-Delivery: body). Browsers use the httpOnly cookie wip_rt' }, refreshTokenExpiresAt: { type: 'string', format: 'date-time' }, user: ref('User'),
        },
      },
      Location: {
        type: 'object',
        properties: {
          id: objectId, code: { type: 'string', example: 'IN-KA-bengaluru-urban' }, name: { type: 'string' }, nameHi: { type: 'string' },
          type: { type: 'string', enum: LOCATION_TYPES }, stateCode: { type: 'string', example: 'IN-KA' }, stateName: { type: 'string' },
          lat: { type: 'number' }, lon: { type: 'number' }, hazardTags: { type: 'array', items: hazard }, isCoastal: { type: 'boolean' }, isHilly: { type: 'boolean' },
          distanceKm: { type: 'number', description: 'Only on /locations/nearest' },
        },
      },
      ChecklistItem: {
        type: 'object',
        properties: { key: { type: 'string' }, text: { type: 'string' }, textHi: { type: 'string' }, priority: { type: 'string', enum: PRIORITIES }, order: { type: 'integer' }, isActive: { type: 'boolean' }, recommended: { type: 'boolean' } },
      },
      Checklist: {
        type: 'object',
        properties: { _id: objectId, hazard, phase, title: { type: 'string' }, description: { type: 'string' }, version: { type: 'integer' }, items: { type: 'array', items: ref('ChecklistItem') }, isActive: { type: 'boolean' } },
      },
      HazardGroup: {
        type: 'object',
        properties: { hazard, level: { type: 'string', enum: RISK_LEVELS, nullable: true }, urgency: { type: 'string', enum: ['act_now', 'prepare', 'awareness'] }, checklists: { type: 'array', items: ref('Checklist') } },
      },
      Progress: {
        type: 'object',
        properties: { id: objectId, checklistId: objectId, hazard, phase, title: { type: 'string' }, completedItemKeys: { type: 'array', items: { type: 'string' } }, totalItems: { type: 'integer' }, percentComplete: { type: 'integer' }, outdated: { type: 'boolean' } },
      },
      Preparedness: {
        type: 'object',
        properties: {
          score: { type: 'integer', minimum: 0, maximum: 100 }, band: { type: 'string', enum: ['Needs attention', 'Getting there', 'Well prepared'] },
          completedItems: { type: 'integer' }, pendingItems: { type: 'integer' }, totalItems: { type: 'integer' }, hazards: { type: 'array', items: hazard }, basis: { type: 'string' },
          byHazard: { type: 'array', items: { type: 'object', properties: { hazard, completed: { type: 'integer' }, total: { type: 'integer' }, percent: { type: 'integer' } } } },
        },
      },
      Resource: {
        type: 'object',
        properties: {
          _id: objectId, slug: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, category: { type: 'string', enum: RESOURCE_CATEGORIES },
          organization: { type: 'string' }, url: { type: 'string' }, phone: { type: 'string' }, scope: { type: 'string', enum: ['national', 'state', 'district'] }, stateCode: { type: 'string' },
          hazards: { type: 'array', items: hazard }, verified: { type: 'boolean' }, verificationStatus: { type: 'string', enum: VERIFICATION_STATUSES }, lastVerifiedAt: { type: 'string', format: 'date-time' },
        },
      },
      AuditLog: {
        type: 'object',
        properties: { _id: objectId, actor: ref('User'), actorEmail: { type: 'string' }, action: { type: 'string' }, entityType: { type: 'string' }, entityId: objectId, summary: { type: 'string' }, before: { type: 'object' }, after: { type: 'object' }, createdAt: { type: 'string', format: 'date-time' } },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'], summary: 'API and database status',
        responses: { 200: { description: 'Healthy' }, 503: { $ref: '#/components/responses/E503' } },
      },
    },

    // ---------- Auth
    '/auth/register': { post: op(['Auth'], 'Create an account', { status: 201, errs: [409], data: ref('AuthResult'), body: { type: 'object', required: ['name', 'email', 'password'], properties: { name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', description: '8-128 chars, a letter and a number' } } } }) },
    '/auth/login': { post: op(['Auth'], 'Sign in', { errs: [401, 403], data: ref('AuthResult'), body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' }, remember: { type: 'boolean', description: 'false = session cookie, short-lived refresh token' } } } }) },
    '/auth/refresh': { post: op(['Auth'], 'Rotate refresh token and get a new access token', { errs: [401], data: ref('AuthResult'), description: 'Reads the wip_rt cookie (or body.refreshToken). Reusing a rotated token revokes all sessions.', body: { type: 'object', properties: { refreshToken: { type: 'string' } } } }) },
    '/auth/logout': { post: op(['Auth'], 'Sign out this device', {}) },
    '/auth/logout-all': { post: op(['Auth'], 'Sign out of all devices', { auth: true }) },
    '/auth/forgot-password': { post: op(['Auth'], 'Request a password reset link', { description: 'Always 200. With DEV_RESET_LINK=true outside production, the reset link is returned as devResetUrl when SMTP is not configured.', body: { type: 'object', required: ['email'], properties: { email: { type: 'string' } } } }) },
    '/auth/reset-password': { post: op(['Auth'], 'Set a new password with a reset token', { body: { type: 'object', required: ['token', 'password'], properties: { token: { type: 'string' }, password: { type: 'string' } } } }) },
    '/auth/me': {
      get: op(['Auth'], 'Current user profile', { auth: true, data: ref('User') }),
      patch: op(['Auth'], 'Update profile', { auth: true, data: ref('User'), body: { type: 'object', properties: { name: { type: 'string' }, profile: { type: 'object', properties: { phone: { type: 'string' }, preferredLanguage: { type: 'string', enum: ['en', 'hi'] }, homeLocation: { ...objectId, nullable: true } } } } } }),
    },
    '/auth/me/password': { post: op(['Auth'], 'Change password (signs out other devices)', { auth: true, data: ref('AuthResult'), body: { type: 'object', required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string' } } } }) },
    '/auth/me/saved-locations': { post: op(['Auth'], 'Save a location (max 20)', { auth: true, status: 201, errs: [404], body: { type: 'object', required: ['locationId'], properties: { locationId: objectId, label: { type: 'string' } } } }) },
    '/auth/me/saved-locations/{locationId}': { delete: op(['Auth'], 'Remove a saved location', { auth: true, params: [p('locationId', objectId)] }) },

    // ---------- Locations
    '/locations': { get: op(['Locations'], 'List locations', { paginated: true, data: { type: 'array', items: ref('Location') }, params: [q('type', { type: 'string', enum: LOCATION_TYPES }), q('state', { type: 'string' }, 'KA or IN-KA'), q('hazard', hazard), q('q', { type: 'string' }, 'Name contains'), q('sort', { type: 'string', enum: ['name', '-name', 'type'] }), ...page] }) },
    '/locations/search': { get: op(['Locations'], 'Typeahead search', { data: { type: 'array', items: ref('Location') }, params: [q('q', { type: 'string', minLength: 2 }, 'Search text', true), q('type', { type: 'string', enum: LOCATION_TYPES }), q('limit', { type: 'integer', maximum: 25 })] }) },
    '/locations/nearest': { get: op(['Locations'], 'Nearest locations to a coordinate', { errs: [404], data: { type: 'array', items: ref('Location') }, params: [q('lat', { type: 'number' }, 'Latitude', true), q('lon', { type: 'number' }, 'Longitude', true), q('type', { type: 'string', enum: LOCATION_TYPES, default: 'district' }), q('maxKm', { type: 'number', default: 300 }), q('limit', { type: 'integer', default: 5 })] }) },
    '/locations/states': { get: op(['Locations'], 'All states and union territories', { data: { type: 'array', items: ref('Location') } }) },
    '/locations/states/{code}/districts': { get: op(['Locations'], 'Districts of a state', { errs: [404], data: { type: 'array', items: ref('Location') }, params: [p('code', { type: 'string' }, 'KA or IN-KA')] }) },
    '/locations/{code}': { get: op(['Locations'], 'Location by code', { errs: [404], data: ref('Location'), params: [p('code', { type: 'string' }, 'e.g. IN-KA or IN-KA-bengaluru-urban')] }) },

    // ---------- Checklists
    '/checklists': { get: op(['Checklists'], 'Checklists grouped by hazard, ordered by risk', { data: { type: 'array', items: ref('HazardGroup') }, params: [q('hazard', hazard), q('phase', phase), q('risk', { type: 'string', example: 'flood:High,heatwave:Moderate' }, 'Current risk levels used to prioritize')] }) },
    '/checklists/{hazard}': { get: op(['Checklists'], 'All phases for a hazard', { errs: [404], data: ref('HazardGroup'), params: [p('hazard', hazard)] }) },
    '/checklists/{hazard}/{phase}': { get: op(['Checklists'], 'One checklist', { errs: [404], data: ref('Checklist'), params: [p('hazard', hazard), p('phase', phase)] }) },
    '/checklists/{hazard}/export': {
      get: {
        tags: ['Checklists'], summary: 'Download a printable checklist',
        parameters: [p('hazard', hazard), q('format', { type: 'string', enum: ['md', 'txt', 'csv', 'json'], default: 'md' }), q('lang', { type: 'string', enum: ['en', 'hi'] })],
        responses: { 200: { description: 'File download' }, ...errors(400, 404) },
      },
    },

    // ---------- Progress
    '/progress': { get: op(['Progress'], "Current user's progress", { auth: true, data: { type: 'array', items: ref('Progress') }, params: [q('hazard', hazard)] }) },
    '/progress/summary': { get: op(['Progress'], 'Preparedness score', { auth: true, data: ref('Preparedness'), params: [q('hazards', { type: 'string', example: 'flood,heatwave' }, 'Defaults to home-location hazards, then all')] }) },
    '/progress/activity': { get: op(['Progress'], 'Recent activity', { auth: true, paginated: true, params: page }) },
    '/progress/{checklistId}': {
      put: op(['Progress'], 'Set completed items (bulk)', { auth: true, errs: [404], data: ref('Progress'), params: [p('checklistId', objectId)], body: { type: 'object', required: ['completedItemKeys'], properties: { completedItemKeys: { type: 'array', items: { type: 'string' } }, locationId: objectId } } }),
      delete: op(['Progress'], 'Reset progress for a checklist', { auth: true, params: [p('checklistId', objectId)] }),
    },
    '/progress/{checklistId}/items/{itemKey}': { put: op(['Progress'], 'Check or uncheck one item', { auth: true, errs: [404], data: ref('Progress'), params: [p('checklistId', objectId), p('itemKey')], body: { type: 'object', required: ['completed'], properties: { completed: { type: 'boolean' }, locationId: objectId } } }) },

    // ---------- Weather
    '/weather/current': { get: op(['Weather'], 'Current conditions at a coordinate', { errs: [400, 502], params: [q('lat', { type: 'number' }, 'Latitude'), q('lon', { type: 'number' }, 'Longitude')] }) },
    '/weather/forecast': { get: op(['Weather'], 'Current + 48 h hourly + daily forecast + indicative alerts', { errs: [400, 502], params: [q('lat', { type: 'number' }), q('lon', { type: 'number' }), q('days', { type: 'integer', minimum: 1, maximum: 16 })] }) },
    '/weather/location/{code}': { get: op(['Weather'], 'Forecast for a seeded location (also stores daily forecast records)', { errs: [400, 404, 502], params: [p('code'), q('days', { type: 'integer', minimum: 1, maximum: 16 })] }) },
    '/weather/overview': { get: op(['Weather'], 'Current weather at every state/UT capital (map layers)', { errs: [404, 502] }) },

    // ---------- Analysis
    '/analyze': { post: op(['Analysis'], 'ML hazard risk for a place (forecast + recent rainfall + location traits)', { errs: [404, 502, 503], description: 'Body: { locationCode } or { lat, lon }. Returns per-hazard level, score, confidence, top factors, and a riskParam you can pass to /checklists?risk=. Models are trained on synthetic data: see /analyze/model-info.', body: { type: 'object', properties: { locationCode: { type: 'string', example: 'IN-KA' }, lat: { type: 'number' }, lon: { type: 'number' } } } }) },
    '/analyze/explain': { post: op(['Analysis'], 'Plain-language explanation of the risk analysis (NVIDIA Nemotron, template fallback)', { errs: [404, 429, 502, 503], description: 'Body: { locationCode | lat+lon, language: en|hi }. Facts come from the server-side analysis only. `source` is nemotron or template; the output is machine-checked against the facts.', body: { type: 'object', properties: { locationCode: { type: 'string' }, lat: { type: 'number' }, lon: { type: 'number' }, language: { type: 'string', enum: ['en', 'hi'] } } } }) },
    '/analyze/model-info': { get: op(['Analysis'], 'Model card summary (algorithm, training data kind, metrics)', { errs: [502, 503] }) },

    // ---------- Resources
    '/resources': { get: op(['Resources'], 'Verified resources (national + state)', { paginated: true, data: { type: 'array', items: ref('Resource') }, params: [q('category', { type: 'string', enum: RESOURCE_CATEGORIES }), q('state', { type: 'string' }), q('hazard', hazard), q('verified', { type: 'boolean' }), q('includeUnverified', { type: 'boolean' }), q('q', { type: 'string' }), ...page] }) },
    '/resources/categories': { get: op(['Resources'], 'Categories with counts') },
    '/resources/{slug}': { get: op(['Resources'], 'Resource by slug', { errs: [404], data: ref('Resource'), params: [p('slug')] }) },

    // ---------- Admin
    '/admin/stats': { get: op(['Admin'], 'Dashboard counts', { auth: true, errs: [403] }) },
    '/admin/checklists': {
      get: op(['Admin'], 'All checklists (incl. inactive)', { auth: true, errs: [403], paginated: true, params: [q('hazard', hazard), q('phase', phase), q('isActive', { type: 'boolean' }), ...page] }),
      post: op(['Admin'], 'Create checklist', { auth: true, status: 201, errs: [403, 409], data: ref('Checklist'), body: { type: 'object', required: ['hazard', 'phase', 'title'], properties: { hazard, phase, title: { type: 'string' }, description: { type: 'string' }, items: { type: 'array', items: ref('ChecklistItem') } } } }),
    },
    '/admin/checklists/{id}': {
      get: op(['Admin'], 'Checklist by id', { auth: true, errs: [403, 404], params: [p('id', objectId)] }),
      patch: op(['Admin'], 'Update checklist (bumps version)', { auth: true, errs: [403, 404], params: [p('id', objectId)], body: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string' }, isActive: { type: 'boolean' }, items: { type: 'array', items: ref('ChecklistItem') } } } }),
      delete: op(['Admin'], 'Deactivate (or ?hard=true delete) checklist', { auth: true, errs: [403, 404], params: [p('id', objectId), q('hard', { type: 'boolean' })] }),
    },
    '/admin/checklists/{id}/items': { post: op(['Admin'], 'Add item', { auth: true, status: 201, errs: [403, 404, 409], params: [p('id', objectId)], body: ref('ChecklistItem') }) },
    '/admin/checklists/{id}/items/{key}': {
      patch: op(['Admin'], 'Edit item', { auth: true, errs: [403, 404], params: [p('id', objectId), p('key')], body: ref('ChecklistItem') }),
      delete: op(['Admin'], 'Remove item', { auth: true, errs: [403, 404], params: [p('id', objectId), p('key')] }),
    },
    '/admin/resources': {
      get: op(['Admin'], 'All resources', { auth: true, errs: [403], paginated: true, params: [q('category', { type: 'string', enum: RESOURCE_CATEGORIES }), q('verificationStatus', { type: 'string', enum: VERIFICATION_STATUSES }), q('isActive', { type: 'boolean' }), q('q', { type: 'string' }), ...page] }),
      post: op(['Admin'], 'Create resource (starts pending)', { auth: true, status: 201, errs: [403, 409], data: ref('Resource'), body: ref('Resource') }),
    },
    '/admin/resources/{id}': {
      patch: op(['Admin'], 'Update resource (URL/phone change resets verification)', { auth: true, errs: [403, 404], params: [p('id', objectId)], body: ref('Resource') }),
      delete: op(['Admin'], 'Deactivate (or ?hard=true delete) resource', { auth: true, errs: [403, 404], params: [p('id', objectId), q('hard', { type: 'boolean' })] }),
    },
    '/admin/resources/{id}/verify': { post: op(['Admin'], 'Set verification status', { auth: true, errs: [403, 404], params: [p('id', objectId)], body: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: VERIFICATION_STATUSES }, note: { type: 'string' } } } }) },
    '/admin/audit-logs': { get: op(['Admin'], 'Update history', { auth: true, errs: [403], paginated: true, data: { type: 'array', items: ref('AuditLog') }, params: [q('entityType', { type: 'string' }), q('entityId', objectId), q('action', { type: 'string' }), q('actor', objectId), q('from', { type: 'string', format: 'date-time' }), q('to', { type: 'string', format: 'date-time' }), ...page] }) },
    '/admin/users': { get: op(['Admin'], 'Users', { auth: true, errs: [403], paginated: true, data: { type: 'array', items: ref('User') }, params: [q('q', { type: 'string' }), q('role', { type: 'string', enum: ROLES }), q('isActive', { type: 'boolean' }), ...page] }) },
    '/admin/users/{id}/role': { patch: op(['Admin'], 'Change role', { auth: true, errs: [403, 404], params: [p('id', objectId)], body: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ROLES } } } }) },
    '/admin/users/{id}/status': { patch: op(['Admin'], 'Activate / deactivate user', { auth: true, errs: [403, 404], params: [p('id', objectId)], body: { type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } } } }) },
  },
};

export default openapiSpec;
