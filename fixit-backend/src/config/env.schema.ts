import { z } from 'zod';

// Environment variables are always text, so booleans are parsed from the exact
// strings "true"/"false" instead of JavaScript truthiness (where "false" is true).
function booleanFromEnvWithDefault(defaultValue: 'true' | 'false') {
  return z
    .enum(['true', 'false'], { message: 'must be "true" or "false"' })
    .default(defaultValue)
    .transform((value) => value === 'true');
}

const booleanFromEnv = booleanFromEnvWithDefault('false');
const enabledByDefault = booleanFromEnvWithDefault('true');

// An empty or whitespace-only value counts as absent, so `.env` placeholders
// like `GROQ_API_KEY=` do not look like a configured credential.
const optionalTrimmedString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

// The credential each diagnosis provider needs. Only the selected provider's
// is required in production.
const AI_PROVIDER_CREDENTIALS = { gemini: 'GOOGLE_API_KEY', openai: 'OPENAI_API_KEY' } as const;

// Limits of the diagnosis flow itself, whichever provider runs it. Each AI_*
// name falls back to the GEMINI_* name it replaces, then to the default.
const flowLimit = (max: number) => z.coerce.number().int().min(1).max(max).optional();
// An empty AI_* placeholder counts as absent, so it never hides a GEMINI_* value.
const aiFlowLimit = (max: number) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), flowLimit(max));

// Pure schema with no dotenv loading, logging, or process exit. Keeping it pure
// lets tests exercise the production guards directly.
export const envSchema = z
  .object({
    // Required with no default: a production deployment must never silently
    // fall back to development and weaken the safety guards below.
    NODE_ENV: z.enum(['development', 'test', 'production']),
    // Optional to supply; defaults to 3000 when absent. Values that are supplied
    // are still validated so an invalid port cannot reach the server.
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    // Comma-separated browser origins. Native clients normally send no Origin
    // header and remain allowed; browser origins must be explicitly listed.
    CORS_ALLOWED_ORIGINS: z
      .string()
      .trim()
      .default('http://localhost:19006,http://localhost:8081,exp://localhost:19000'),
    // Docs are opt-in so Swagger UI is not public by accident.
    ENABLE_API_DOCS: booleanFromEnv,
    HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(3_000),
    // Master switch for model-sticker OCR; set to "false" to make
    // POST /ocr/sticker return 503.
    OCR_STICKER_ENABLED: enabledByDefault,
    // "tesseract" (default) reads stickers locally and no image leaves the
    // server. "groq" sends the photo to Groq Vision first (needs GROQ_API_KEY)
    // and uses Tesseract when that fails.
    OCR_STICKER_PROVIDER: z.enum(['tesseract', 'groq']).default('tesseract'),
    // Locked to the evaluated model.
    OCR_VISION_MODEL: z.literal('qwen/qwen3.8-27b').default('qwen/qwen3.8-27b'),
    OCR_VISION_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(8_000),
    // Requests per UTC day, counted in memory per process (reset on restart).
    OCR_VISION_DAILY_LIMIT: z.coerce.number().int().min(0).max(10_000).default(200),
    RATE_LIMIT_ENABLED: enabledByDefault,
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
    RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).max(1_000).default(30),
    RATE_LIMIT_MESSAGE_MAX: z.coerce.number().int().min(1).max(1_000).default(60),
    // Number of trusted reverse-proxy hops in front of the app (Express
    // `trust proxy`). 0 (default) trusts no proxy headers. Set it only to a hop
    // count verified for the host platform: too high lets clients spoof their
    // IP and evade rate limits, too low groups every client under the proxy IP.
    // Only plain digits are accepted (no "true", "1.5", "-1", "1e1", "").
    TRUST_PROXY_HOPS: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .trim()
        .regex(/^\d+$/, 'must be a non-negative integer')
        .transform(Number)
        .pipe(z.number().int().min(0).max(5, 'must be at most 5'))
        .optional(),
    ).transform((value) => value ?? 0),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Signing key for short-lived access tokens. Use a random value of at least
    // 32 characters; changing it invalidates every issued access token.
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
    // Signing key for admin dashboard tokens. Optional: when unset, every /admin
    // route answers 503 ADMIN_UNAVAILABLE. Must differ from JWT_ACCESS_SECRET so a
    // mobile-user token can never validate as an admin token (or the reverse).
    ADMIN_JWT_SECRET: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(32, 'ADMIN_JWT_SECRET must be at least 32 characters').optional(),
    ),
    ADMIN_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(1800),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    // Backend-only AI credential. Optional for development/test, required in
    // production (enforced below). Never log this value.
    GROQ_API_KEY: optionalTrimmedString,
    // Cost-conscious default. 120b remains available for manual comparison.
    GROQ_MODEL: z.string().trim().min(1).default('openai/gpt-oss-20b'),
    // Defaults for a Groq call that sets no limits of its own. Parts, research
    // and sticker Vision all set both, so neither value affects any of them.
    GROQ_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(15_000),
    GROQ_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    GROQ_MAX_TOOL_ROUNDS: z.coerce.number().int().min(1).max(5).default(2),
    GROQ_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(10).default(3),
    GROQ_HISTORY_LIMIT: z.coerce.number().int().min(1).max(50).default(12),
    GROQ_MAX_COMPLETION_TOKENS: z.coerce.number().int().min(256).max(8_192).default(1_200),
    GROQ_REASONING_EFFORT: z.enum(['none', 'default', 'low', 'medium', 'high']).default('low'),

    // The diagnosis provider. Gemini is the default, and there is no fallback
    // from one provider to another.
    AI_PROVIDER: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(['gemini', 'openai']).default('gemini'),
    ),
    // Bounds on one diagnosis turn and on the history sent with it.
    AI_MAX_TOOL_ROUNDS: aiFlowLimit(5),
    AI_MAX_TOOL_CALLS: aiFlowLimit(10),
    AI_HISTORY_LIMIT: aiFlowLimit(50),

    // Google Gemini is the production AI provider for the diagnosis flow. The
    // credential is backend-only and must never reach the mobile client or logs.
    GOOGLE_API_KEY: optionalTrimmedString,
    // Locked to the single approved free-tier model: deployments cannot silently
    // switch to a different (potentially paid) model through configuration.
    GEMINI_MODEL: z.literal('gemini-3.5-flash-lite').default('gemini-3.5-flash-lite'),
    GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
    GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(8_192).default(3_000),
    GEMINI_THINKING_LEVEL: z.enum(['minimal', 'low', 'medium', 'high']).default('minimal'),
    // Older names of the AI_* limits above, still accepted.
    GEMINI_MAX_TOOL_ROUNDS: flowLimit(5),
    GEMINI_MAX_TOOL_CALLS: flowLimit(10),
    GEMINI_HISTORY_LIMIT: flowLimit(50),
    // OpenAI, used only when AI_PROVIDER=openai. Backend-only credential; never
    // log it. The model has no default: choosing it is a deliberate decision.
    OPENAI_API_KEY: optionalTrimmedString,
    OPENAI_MODEL: optionalTrimmedString,
    OPENAI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
    // Includes reasoning tokens on a reasoning model, so the ceiling leaves room
    // to raise it for one without a code change.
    OPENAI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(32_768).default(3_000),
    // Restricted follow-up window after a refused dangerous request, counted
    // in prior USER turns and independent of AI_HISTORY_LIMIT. The safety
    // module never uses fewer than 6 turns, whatever is configured here.
    SAFETY_FOLLOW_UP_USER_TURNS: z.coerce.number().int().min(1).max(50).default(6),

    FIX_CONFIRMATION_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(600),
    // Disabled by default. Enable only for controlled browser-search testing.
    PARTS_PROVIDER: z.enum(['none', 'groq_browser']).default('none'),
    // Only these sources can earn the VERIFIED label. Listings from any other
    // HTTPS site are still searched for and shown.
    PARTS_ALLOWED_DOMAINS: z
      .string()
      .trim()
      .min(1)
      .default(
        'samsung.com,lg.com,whirlpool.com,bosch-home.com,bosch.com,haier.com,partselect.com,repairclinic.com,appliancepartspros.com,searspartsdirect.com',
      ),
    PARTS_MAX_RESULTS: z.coerce.number().int().min(1).max(10).default(5),
    // Time limit for the optional parts lookup. It is a single attempt:
    // GROQ_MAX_RETRIES does not apply.
    PARTS_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(10_000),

    // Backend web research is opt-in and disabled by default. Groq browser
    // search is the only supported provider; it reuses the validated Groq
    // credentials and model above. Domain hints are best-effort only: every
    // result is validated against these allowlists in the research service.
    RESEARCH_PROVIDER: z.enum(['none', 'groq_browser']).default('none'),
    RESEARCH_MANUFACTURER_DOMAINS: z
      .string()
      .trim()
      .min(1)
      .max(2_000)
      // Fetch allowlist only. Whether a host is the appliance's own
      // manufacturer is decided by the reviewed brand mapping in
      // utils/manufacturerDomains.ts, never by membership in this list.
      .default(
        'samsung.com,lg.com,whirlpool.com,bosch-home.com,bosch.com,haier.com,geappliances.com,whirlpool.ca,miele.com,electrolux.com,frigidaire.com,maytag.com,kitchenaid.com,daikin.com,rheem.com,aosmith.com,panasonic.com,global.sharp,sharpusa.com,beko.com',
      ),
    RESEARCH_TECHNICAL_DOMAINS: z
      .string()
      .trim()
      .min(1)
      .max(2_000)
      .default('partselect.com,repairclinic.com,appliancepartspros.com,searspartsdirect.com'),
    RESEARCH_MAX_RESULTS: z.coerce.number().int().min(1).max(10).default(5),
    RESEARCH_MAX_TITLE_LENGTH: z.coerce.number().int().min(20).max(500).default(160),
    RESEARCH_MAX_SNIPPET_LENGTH: z.coerce.number().int().min(40).max(2_000).default(360),
    RESEARCH_MAX_SERIALIZED_BYTES: z.coerce.number().int().min(1_000).max(100_000).default(20_000),
    // Single-attempt budget for the one bounded research call per diagnosis
    // turn. Research is advisory, so it is never retried.
    RESEARCH_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(8_000),

    // Development-only access to UNREVIEWED knowledge. Rejected in production.
    ALLOW_UNREVIEWED_KNOWLEDGE: booleanFromEnv,

    // Password reset. Without the secret both reset endpoints return 503.
    // Required in production; never shares the access-token signing key.
    PASSWORD_RESET_HMAC_SECRET: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(32, 'PASSWORD_RESET_HMAC_SECRET must be at least 32 characters').optional(),
    ),
    PASSWORD_RESET_CODE_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    PASSWORD_RESET_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(1).max(3_600).default(60),
    PASSWORD_RESET_MAX_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
    // Floor for every forgot-password reply, so timing does not reveal accounts.
    PASSWORD_RESET_MIN_RESPONSE_MS: z.coerce.number().int().min(0).max(10_000).default(1_500),

    // Transactional email. "console" prints the code in development only.
    MAIL_PROVIDER: z.enum(['none', 'console', 'brevo']).default('none'),
    MAIL_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(10_000).default(5_000),
    // Backend-only credential. Never log this value.
    BREVO_API_KEY: optionalTrimmedString,
    BREVO_SENDER_EMAIL: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().trim().pipe(z.email('BREVO_SENDER_EMAIL must be an email address')).optional(),
    ),
    BREVO_SENDER_NAME: optionalTrimmedString.transform((value) => value ?? 'Fixit'),
  })
  .superRefine((value, ctx) => {
    if (value.PASSWORD_RESET_HMAC_SECRET && value.PASSWORD_RESET_HMAC_SECRET === value.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['PASSWORD_RESET_HMAC_SECRET'],
        message: 'PASSWORD_RESET_HMAC_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }

    if (value.ADMIN_JWT_SECRET && value.ADMIN_JWT_SECRET === value.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_JWT_SECRET'],
        message: 'ADMIN_JWT_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }

    if (value.MAIL_PROVIDER === 'brevo') {
      for (const name of ['BREVO_API_KEY', 'BREVO_SENDER_EMAIL'] as const) {
        if (!value[name]) {
          ctx.addIssue({ code: 'custom', path: [name], message: `${name} is required when MAIL_PROVIDER=brevo` });
        }
      }
    }

    if (value.AI_PROVIDER === 'openai' && !value.OPENAI_MODEL) {
      ctx.addIssue({
        code: 'custom',
        path: ['OPENAI_MODEL'],
        message: 'OPENAI_MODEL is required when AI_PROVIDER=openai',
      });
    }

    if (value.NODE_ENV !== 'production') return;

    if (!value.PASSWORD_RESET_HMAC_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['PASSWORD_RESET_HMAC_SECRET'],
        message: 'PASSWORD_RESET_HMAC_SECRET is required in production',
      });
    }

    if (value.MAIL_PROVIDER !== 'brevo') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_PROVIDER'],
        message: 'MAIL_PROVIDER must be "brevo" in production',
      });
    }

    const aiCredential = AI_PROVIDER_CREDENTIALS[value.AI_PROVIDER];
    if (!value[aiCredential]) {
      ctx.addIssue({
        code: 'custom',
        path: [aiCredential],
        message: `${aiCredential} is required in production when AI_PROVIDER=${value.AI_PROVIDER}`,
      });
    }

    // The legacy browser parts provider is opt-in, but if enabled it still
    // needs its own credential. Fail at startup instead of silently returning
    // no parts in production.
    if (value.PARTS_PROVIDER === 'groq_browser' && !value.GROQ_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GROQ_API_KEY'],
        message: 'GROQ_API_KEY is required in production when PARTS_PROVIDER=groq_browser',
      });
    }

    if (value.RESEARCH_PROVIDER === 'groq_browser' && !value.GROQ_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GROQ_API_KEY'],
        message: 'GROQ_API_KEY is required in production when RESEARCH_PROVIDER=groq_browser',
      });
    }

    if (value.ALLOW_UNREVIEWED_KNOWLEDGE) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALLOW_UNREVIEWED_KNOWLEDGE'],
        message: 'ALLOW_UNREVIEWED_KNOWLEDGE cannot be enabled in production',
      });
    }

    if (!value.RATE_LIMIT_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_ENABLED'],
        message: 'RATE_LIMIT_ENABLED cannot be disabled in production',
      });
    }
  })
  // The GEMINI_* limit names end here; the app reads only the AI_* values.
  .transform(({ GEMINI_MAX_TOOL_ROUNDS, GEMINI_MAX_TOOL_CALLS, GEMINI_HISTORY_LIMIT, ...value }) => ({
    ...value,
    AI_MAX_TOOL_ROUNDS: value.AI_MAX_TOOL_ROUNDS ?? GEMINI_MAX_TOOL_ROUNDS ?? 2,
    AI_MAX_TOOL_CALLS: value.AI_MAX_TOOL_CALLS ?? GEMINI_MAX_TOOL_CALLS ?? 3,
    AI_HISTORY_LIMIT: value.AI_HISTORY_LIMIT ?? GEMINI_HISTORY_LIMIT ?? 12,
  }));

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv) {
  return envSchema.safeParse(raw);
}
