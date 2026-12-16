import { whatsappWebhook } from "./modules/whatsapp/routes.js";
import crypto from "node:crypto";
import express, { type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { isDbHealthy } from "./config/db.js";
import { logger } from "./lib/logger.js";
import { sanitize } from "./middleware/sanitize.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { api } from "./routes.js";

export function createApp(): Express {
  const app = express();

  // Behind Vercel/nginx, req.ip must come from X-Forwarded-For or every
  // rate limiter buckets the whole internet into one proxy address.
  app.set("trust proxy", env.TRUST_PROXY);
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" ? incoming : crypto.randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      serializers: {
        req: (req) => {
          // Keep query strings out of offer logs, including rejected URL searches.
          if (/^\/api\/v1\/(?:team\/(?:offers|self)|auth\/(?:employee-setup|password-reset|admins\/[^/?]+\/password-reset)|content(?:-delivery)?|connect|webhooks\/whatsapp|admin\/whatsapp)(?:[/?]|$)/i.test(req.url)) {
            req.url = req.url.split("?")[0];
            req.query = undefined;
          }
          return req;
        },
      },
      autoLogging: { ignore: (req) => req.url === "/healthz" || req.url === "/readyz" },
    })
  );

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // No Origin header = same-origin, curl, or a server-side call.
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        cb(new Error(`Origin ${origin} is not allowed.`));
      },
      credentials: true,
      maxAge: 86_400,
    })
  );
  app.use(compression());
  // Authenticate the exact provider bytes before JSON parsing or sanitization.
  app.use("/api/v1/webhooks/whatsapp", whatsappWebhook);
  // Keep the exact bytes: the Resend webhook verifies an HMAC over the raw
  // body, and a re-serialised (and sanitised) object would not match.
  const parseBody = express.Router();
  parseBody.use(
    express.json({
      limit: "100kb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  parseBody.use(express.urlencoded({ extended: false, limit: "100kb" }));
  // CSV imports arrive as the file's text — no multipart parser needed.
  parseBody.use(express.text({ type: "text/csv", limit: "10mb" }));
  // The signed-file handler authenticates before reading any body, even if
  // an unauthenticated request claims to carry JSON or CSV.
  app.use((req, res, next) => {
    if (req.method === "PUT" && /^\/api\/v1\/team\/(?:offers|self\/offers)\/[^/]+\/signed\/?$/i.test(req.path))
      return next();
    // Creative assets are authenticated and streamed by the private content
    // handler. Never buffer them through JSON/CSV or public CMS middleware.
    if (req.method === "POST" && /^\/api\/v1\/content\/projects\/[^/]+\/items\/[^/]+\/assets\/?$/i.test(req.path))
      return next();
    if (req.method === "PUT" && /^\/api\/v1\/content\/projects\/[^/]+\/items\/[^/]+\/uploads\/[^/]+\/chunks\/[^/]+\/?$/i.test(req.path)) return next();
    if (req.method === "POST" && /^\/api\/v1\/content\/projects\/[^/]+\/(?:source-imports\/file|ideas\/[^/]+\/references)\/?$/i.test(req.path)) return next();
    // Job applications carry a resume. Their own handler limits the rate first, then reads the body.
    if (req.method === "POST" && /^\/api\/v1\/careers\/applications\/?$/i.test(req.path)) return next();
    parseBody(req, res, next);
  });
  app.use(sanitize);

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  app.get("/readyz", (_req, res) => {
    const db = isDbHealthy();
    res.status(db ? 200 : 503).json({ ok: db, db: db ? "connected" : "disconnected" });
  });

  app.use("/api/v1", api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
