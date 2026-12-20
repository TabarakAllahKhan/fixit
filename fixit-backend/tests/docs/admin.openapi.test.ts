import { describe, expect, it } from 'vitest';
import { openApiSpec } from '../../src/docs/openapi.js';

type AnyRecord = Record<string, any>;
const spec = openApiSpec as unknown as AnyRecord;

const ADMIN_PATHS = {
  '/admin/auth/login': ['post'],
  '/admin/auth/logout': ['post'],
  '/admin/auth/me': ['get'],
  '/admin/reports': ['get'],
  '/admin/reports/{id}': ['get'],
  '/admin/reports/{id}/status': ['patch'],
} as const;

describe('admin OpenAPI documentation', () => {
  it('documents exactly the admin operations', () => {
    expect(Object.keys(spec.paths).filter((p) => p.startsWith('/admin')).sort()).toEqual(Object.keys(ADMIN_PATHS).sort());
    for (const [path, methods] of Object.entries(ADMIN_PATHS)) {
      expect(Object.keys(spec.paths[path])).toEqual([...methods]);
    }
  });

  it('requires the admin bearer scheme everywhere except login', () => {
    expect(spec.components.securitySchemes.adminBearerAuth.scheme).toBe('bearer');
    for (const [path, methods] of Object.entries(ADMIN_PATHS)) {
      for (const method of methods) {
        const op = spec.paths[path][method];
        expect(op.tags).toEqual(['Admin']);
        if (path === '/admin/auth/login') expect(op.security).toBeUndefined();
        else expect(op.security).toEqual([{ adminBearerAuth: [] }]);
      }
    }
  });

  it('keeps the status body strict with the four statuses', () => {
    const body = spec.paths['/admin/reports/{id}/status'].patch.requestBody.content['application/json'].schema;
    expect(body.additionalProperties).toBe(false);
    expect(body.properties.status.enum).toEqual(['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']);
  });
});
