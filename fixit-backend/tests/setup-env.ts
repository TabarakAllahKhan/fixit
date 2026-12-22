// Runs before every test file. Application modules validate the environment at
// import time, so this file must populate process.env first.
//
// Check the inherited value before overwriting it: running the suite against a
// production configuration must fail loudly rather than silently re-labelling
// the process as a test environment.
if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run tests with NODE_ENV=production');
}

process.env.NODE_ENV = 'test';

// Application modules import `dotenv/config`. Point it at a file that does not
// exist so no test process ever reads a developer's real .env (which may hold a
// live mail credential).
process.env.DOTENV_CONFIG_PATH = 'tests/.env.none';

// Mail and password reset start unconfigured; suites set their own dummy values.
process.env.MAIL_PROVIDER = 'none';
delete process.env.BREVO_API_KEY;
delete process.env.BREVO_SENDER_EMAIL;
delete process.env.BREVO_SENDER_NAME;
delete process.env.PASSWORD_RESET_HMAC_SECRET;

// Dummy values only. These point at a non-existent local database and fake
// provider keys so no test can reach a real service by accident.
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/fixit_test?sslmode=disable';
process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-at-least-32-characters';
process.env.ADMIN_JWT_SECRET = 'test-only-admin-secret-at-least-32-characters';
process.env.GROQ_API_KEY = 'test-dummy-groq-key';
process.env.GROQ_MODEL = 'openai/gpt-oss-20b';
process.env.GROQ_TIMEOUT_MS = '15000';
process.env.GROQ_MAX_RETRIES = '0';
process.env.GROQ_MAX_TOOL_ROUNDS = '2';
process.env.GROQ_MAX_TOOL_CALLS = '3';
process.env.GROQ_HISTORY_LIMIT = '12';
process.env.GROQ_MAX_COMPLETION_TOKENS = '1200';
process.env.GROQ_REASONING_EFFORT = 'low';
// Dummy Gemini values. No test is allowed to reach the live provider; service
// tests mock @google/genai and orchestrator tests mock the adapter.
process.env.GOOGLE_API_KEY = 'test-dummy-google-key';
process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
process.env.GEMINI_TIMEOUT_MS = '30000';
process.env.GEMINI_MAX_OUTPUT_TOKENS = '3000';
process.env.GEMINI_THINKING_LEVEL = 'minimal';
process.env.GEMINI_MAX_TOOL_ROUNDS = '2';
process.env.GEMINI_MAX_TOOL_CALLS = '3';
process.env.GEMINI_HISTORY_LIMIT = '12';
// Gemini unless a suite selects OpenAI itself, whatever the shell exports.
delete process.env.AI_PROVIDER;
delete process.env.OPENAI_API_KEY;
delete process.env.OPENAI_MODEL;
delete process.env.OPENAI_TIMEOUT_MS;
delete process.env.OPENAI_MAX_OUTPUT_TOKENS;
process.env.FIX_CONFIRMATION_TTL_SECONDS = '600';
process.env.PARTS_PROVIDER = 'none';
process.env.PARTS_ALLOWED_DOMAINS = 'samsung.com,lg.com,partselect.com';
process.env.PARTS_MAX_RESULTS = '5';
process.env.ALLOW_UNREVIEWED_KNOWLEDGE = 'false';
process.env.PORT = '3000';
// Sticker OCR stays local unless a suite opts in, whatever the shell exports.
process.env.OCR_STICKER_PROVIDER = 'tesseract';
delete process.env.OCR_VISION_MODEL;
delete process.env.OCR_VISION_TIMEOUT_MS;
delete process.env.OCR_VISION_DAILY_LIMIT;
