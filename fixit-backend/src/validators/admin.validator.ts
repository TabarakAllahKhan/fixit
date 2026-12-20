import { z } from 'zod';

const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.email('Enter a valid email address').max(254, 'Email address is too long'),
);

export const adminLoginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(72, 'Password is too long'),
});

const reportStatusSchema = z.enum(['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']);
const reportReasonSchema = z.enum(['UNSAFE_ADVICE', 'WRONG_FOR_APPLIANCE', 'NOT_HELPFUL', 'OTHER']);

export const adminReportIdParamsSchema = z.object({
  id: z.uuid('id must be a valid UUID'),
});

// Only the status may change; any other key is a validation error.
export const adminUpdateReportStatusSchema = z.strictObject({
  status: reportStatusSchema,
});

export const adminListReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: reportStatusSchema.optional(),
  reason: reportReasonSchema.optional(),
  q: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(1).max(254).optional(),
  ),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminUpdateReportStatusInput = z.infer<typeof adminUpdateReportStatusSchema>;
export type AdminListReportsQuery = z.infer<typeof adminListReportsQuerySchema>;
