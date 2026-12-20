
import express from "express";
import { env } from "./config/env.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { diagnosisRouter } from "./routes/diagnosis.routes.js";
import { applianceRouter } from "./routes/appliance.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { ocrRouter } from "./routes/ocr.routes.js";
import { docsRouter } from "./docs/swagger.js";
import { corsMiddleware } from "./middleware/cors.js";
import { notFound } from "./middleware/notFound.js";
import { errorHandler } from "./middleware/errorHandler.js";

export const app = express();

// Trusted proxy hops (0 = none) so req.ip, and the rate limiters keyed on it,
// use the real client address behind a verified reverse proxy.
app.set("trust proxy", env.TRUST_PROXY_HOPS);

// Minimal CORS for the Expo client; must precede the routers and preflight handling.
app.use(corsMiddleware);

// Parse incoming JSON requests
app.use(express.json());

// Application routes
app.use("/health", healthRouter);
app.use("/auth", authRouter);
app.use("/diagnosis", diagnosisRouter);
app.use("/appliances", applianceRouter);
app.use("/ocr", ocrRouter);
app.use("/admin", adminRouter);

// API documentation is opt-in so Swagger UI and the raw spec are not public by
// accident. Set ENABLE_API_DOCS=true for local/staging documentation.
if (env.ENABLE_API_DOCS) {
  app.use("/docs", docsRouter);
}

// Handle unknown routes
app.use(notFound);

// Centralized error handler (must remain last)
app.use(errorHandler);

