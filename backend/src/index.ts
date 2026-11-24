import cors from "cors";
import express from "express";
import { sql } from "kysely";
import { config } from "./config.ts";
import { db } from "./db/index.ts";
import { migrateToLatest } from "./db/migrations.ts";
import { adminRouter } from "./routes/admin/index.ts";
import { bookingsRouter } from "./routes/bookings.ts";
import { catalogRouter } from "./routes/catalog.ts";
import { enquiryRouter } from "./routes/enquiry.ts";
import { paymentsRouter } from "./routes/payments.ts";
import { feedbackRouter } from "./routes/feedback.ts";
import { quotesPublicRouter } from "./routes/quotes.ts";
import { startJobs } from "./services/jobs.ts";

// Comma-separated list of sites allowed to call the API directly from the browser.
// The Next.js frontend proxies /api/* server-side, so this only matters for other clients.
const corsOrigins = config.CORS_ORIGIN?.split(",").map((o) => o.trim());

const app = express();

app.disable("x-powered-by");
// Requests arrive through the Next.js proxy; trust its X-Forwarded-For so rate limits see the visitor's IP.
app.set("trust proxy", "loopback, linklocal, uniquelocal");
app.use(cors({ origin: corsOrigins ?? false }));

// Logs slow requests so we can see where time goes (Render → Logs).
const SLOW_REQUEST_MS = 800;
app.use((req, res, next) => {
  const start = performance.now();
  res.on("finish", () => {
    const ms = Math.round(performance.now() - start);
    if (ms > SLOW_REQUEST_MS) console.warn(`[slow] ${req.method} ${req.path} ${res.statusCode} ${ms}ms`);
  });
  next();
});

// `?db=1` also runs a trivial query. Don't point an uptime monitor at it: keeping the database
// awake all day uses up the free database plan's monthly compute allowance.
app.get("/api/health", async (req, res) => {
  if (req.query.db === "1") {
    const start = performance.now();
    await sql`select 1`.execute(db);
    res.json({ ok: true, dbMs: Math.round(performance.now() - start) });
    return;
  }
  res.json({ ok: true });
});

// Mounted before express.json(): the webhook needs the raw body to check its signature.
app.use("/api/payments", paymentsRouter);

// Large enough for a package with a long itinerary (admin form).
app.use(express.json({ limit: "256kb" }));

app.use("/api/enquiry", enquiryRouter);
app.use("/api/bookings", bookingsRouter);
app.use("/api/quotes", quotesPublicRouter);
app.use("/api/feedback", feedbackRouter);
app.use("/api", catalogRouter);
app.use("/api/admin", adminRouter);

app.use((_req, res) => {
  res.status(404).json({ ok: false, error: "Not found" });
});

// Malformed JSON bodies land here; express.json() throws with a 4xx status.
app.use((err: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.status && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  const message = status === 500 ? "Something went wrong. Please try again." : status === 413 ? "That file or request is too large." : "Invalid request";
  res.status(status).json({ ok: false, error: message });
});

// The database may still be starting (local dev, or a container restart): retry for ~30s.
for (let attempt = 1; ; attempt++) {
  try {
    await migrateToLatest(db);
    break;
  } catch (err) {
    const refused = (err as { code?: string }).code === "ECONNREFUSED";
    if (refused && attempt < 15) {
      if (attempt === 1) console.info("Waiting for the database…");
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    console.error("Could not set up the database. Check DATABASE_URL and that Postgres is running.\n", err);
    process.exit(1);
  }
}

startJobs();

const server = app.listen(config.PORT, () => {
  console.info(`Backend listening on http://localhost:${config.PORT}`);
});

// Requests arrive through proxies (Next.js, the host's load balancer) that reuse connections.
// Node closes idle ones after 5s by default, so a proxy could send a request down a socket we
// had just closed and get ECONNRESET (a random 500). Keep them open longer than the proxies do.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
