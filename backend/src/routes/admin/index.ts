import type { Dashboard } from "@dilruba/shared/crm";
import type { Me } from "@dilruba/shared/ops";
import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { config } from "../../config.ts";
import { db } from "../../db/index.ts";
import {
  clearSessionCookie,
  currentUser,
  passwordHashFor,
  envOwner,
  getAdmin,
  guard,
  rateLimit,
  requireAdmin,
  requireOwner,
  requirePermission,
  safeEqual,
  setSessionCookie,
  userCan,
  verifyPassword,
} from "../../lib/auth.ts";
import { hashPassword } from "../../lib/password.ts";
import { setInternal } from "../../services/settings.ts";
import { parseBody } from "../../lib/util.ts";
import { dashboardAlerts } from "../../services/alerts.ts";
import { bookingsAdminRouter } from "./bookings.ts";
import { customersRouter } from "./customers.ts";
import { hotelsRouter } from "./hotels.ts";
import { departuresRouter } from "./departures.ts";
import { leadsRouter } from "./leads.ts";
import { mediaRouter, packagesRouter } from "./packages.ts";
import { productsRouter } from "./products.ts";
import { quotesRouter } from "./quotes.ts";
import { reportsRouter } from "./reports.ts";
import { reviewsRouter } from "./reviews.ts";
import { settingsRouter } from "./settings.ts";
import { staffRouter } from "./staff.ts";
import { notificationsRouter } from "./notifications.ts";
import { suppliersRouter } from "./suppliers.ts";
import { bookingsQuery, leadsQuery, toAdminBooking, toAdminLead, toAdminPayment } from "./mappers.ts";

export const adminRouter = Router();

// Checked when the email isn't a staff account, so every failed login does the same work.
const DUMMY_HASH = "scrypt:00000000000000000000000000000000:" + "0".repeat(128);

adminRouter.post(
  "/login",
  rateLimit({ windowMs: 15 * 60_000, max: 10, message: "Too many login attempts. Try again in 15 minutes." }),
  async (req, res) => {
    const data = parseBody(z.object({ email: z.string().trim().max(200), password: z.string().max(200) }), req.body, res);
    if (!data) return;
    const email = data.email.toLowerCase();

    // The owner from the server settings.
    const owner = envOwner();
    if (owner && safeEqual(email, owner.email.toLowerCase())) {
      if (!(await verifyPassword(data.password, (await passwordHashFor(owner.id)) ?? DUMMY_HASH))) {
        return void res.status(401).json({ ok: false, error: "Wrong email or password" });
      }
      await setSessionCookie(res, owner.id, owner.email);
      return void res.json({ ok: true, ...owner });
    }

    // A staff account.
    const user = await db.selectFrom("users").selectAll().where("email", "=", email).executeTakeFirst();
    // Always check a password so a wrong email takes as long as a wrong password.
    const passwordOk = await verifyPassword(data.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !passwordOk) {
      if (!user && (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD_HASH)) {
        const staff = await db.selectFrom("users").select("id").executeTakeFirst();
        if (!staff) return void res.status(503).json({ ok: false, error: "Admin login isn't set up. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH on the server." });
      }
      return void res.status(401).json({ ok: false, error: "Wrong email or password" });
    }
    if (!user.active) return void res.status(403).json({ ok: false, error: "This account has been switched off. Ask the owner." });
    await db.updateTable("users").set({ last_login_at: new Date() }).where("id", "=", user.id).execute();
    await setSessionCookie(res, user.id, user.email);
    const me: Me = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ ok: true, ...me });
  },
);

adminRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

adminRouter.get("/me", async (req, res) => {
  const admin = await getAdmin(req);
  if (!admin) return void res.status(401).json({ ok: false, error: "Please log in" });
  res.json({ ok: true, ...admin });
});

// Everything below needs a logged-in admin.
adminRouter.use(requireAdmin);

adminRouter.post("/change-password", rateLimit({ windowMs: 15 * 60_000, max: 10, message: "Too many attempts. Try again in 15 minutes." }), async (req, res) => {
  const data = parseBody(z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(10, "Use at least 10 characters").max(200) }), req.body, res);
  if (!data) return;
  const me = currentUser(res);
  const hash = await passwordHashFor(me.id);
  if (!hash || !(await verifyPassword(data.currentPassword, hash))) return void res.status(400).json({ ok: false, error: "Current password is incorrect" });
  if (data.currentPassword === data.newPassword) return void res.status(400).json({ ok: false, error: "Choose a different new password" });
  const nextHash = await hashPassword(data.newPassword);
  if (me.id === 0) await setInternal("ownerPassword", { email: me.email, hash: nextHash });
  else await db.updateTable("users").set({ password_hash: nextHash }).where("id", "=", me.id).execute();
  await setSessionCookie(res, me.id, me.email);
  res.json({ ok: true });
});

adminRouter.get("/dashboard", async (_req, res) => {
  const me = currentUser(res);
  const monthStart = sql<Date>`date_trunc('month', now())`;
  const [leadStats, bookingStats, revenue, recentLeads, recentBookings, recentPayments, followUps, alerts] = await Promise.all([
    db
      .selectFrom("leads")
      .select((eb) => [
        eb.fn.countAll<number>().filterWhere("status", "=", "new").as("new_leads"),
        eb.fn.countAll<number>().filterWhere("created_at", ">=", monthStart).as("this_month"),
      ])
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("bookings")
      .select((eb) => [
        eb.fn.countAll<number>().filterWhere("status", "in", ["requested", "awaiting_payment"]).as("open"),
        eb.fn.countAll<number>().filterWhere("status", "=", "confirmed").as("confirmed"),
        eb.fn
          .coalesce(
            eb.fn.sum<number>(sql<number>`greatest(total_amount + tcs_amount - amount_paid, 0)`).filterWhere("status", "in", ["awaiting_payment", "confirmed"]),
            eb.val(0),
          )
          .as("outstanding"),
      ])
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("payments")
      .select((eb) => eb.fn.coalesce(eb.fn.sum<number>(sql<number>`case when status = 'refunded' then -amount else amount end`), eb.val(0)).as("total"))
      .where("status", "in", ["paid", "refunded"])
      .where("paid_at", ">=", monthStart)
      .executeTakeFirstOrThrow(),
    // Sales see only their own leads; roles without lead access see none.
    userCan(res, "leads.read")
      ? leadsQuery()
          .$if(!userCan(res, "leads.all"), (q) => q.where("leads.assigned_to", "=", me.id))
          .orderBy("leads.created_at", "desc")
          .limit(6)
          .execute()
      : Promise.resolve([]),
    bookingsQuery().orderBy("bookings.created_at", "desc").limit(6).execute(),
    userCan(res, "payments.write") || userCan(res, "reports")
      ? db
          .selectFrom("payments")
          .innerJoin("bookings", "bookings.id", "payments.booking_id")
          .innerJoin("customers", "customers.id", "bookings.customer_id")
          .selectAll("payments")
          .select(["bookings.reference", "customers.name as customer_name"])
          .where("payments.status", "=", "paid")
          .orderBy("payments.paid_at", "desc")
          .limit(6)
          .execute()
      : Promise.resolve([]),
    // Sales see their own follow-ups; managers and owners see everyone's.
    userCan(res, "leads.read")
      ? leadsQuery()
          .where("leads.follow_up_at", "<=", sql<Date>`now()`)
          .where("leads.status", "not in", ["converted", "lost"])
          .$if(!userCan(res, "leads.all"), (q) => q.where("leads.assigned_to", "=", me.id))
          .orderBy("leads.follow_up_at")
          .limit(20)
          .execute()
      : Promise.resolve([]),
    dashboardAlerts(),
  ]);

  const body: Dashboard = {
    stats: {
      newLeads: Number(leadStats.new_leads),
      leadsThisMonth: Number(leadStats.this_month),
      openBookings: Number(bookingStats.open),
      confirmedBookings: Number(bookingStats.confirmed),
      revenueThisMonth: Number(revenue.total),
      outstanding: Number(bookingStats.outstanding),
    },
    recentLeads: recentLeads.map(toAdminLead),
    recentBookings: recentBookings.map(toAdminBooking),
    recentPayments: recentPayments.map((p) => ({ ...toAdminPayment(p), bookingId: p.booking_id, reference: p.reference, customerName: p.customer_name })),
    followUps: followUps.map(toAdminLead),
    ...alerts,
    // Each role sees the alerts it can act on.
    instalmentsDue: userCan(res, "payments.write") ? alerts.instalmentsDue : [],
    passportAlerts: userCan(res, "documents.read") ? alerts.passportAlerts : [],
  };
  res.json(body);
});

// Each section checks the person's role: reading needs one permission, changing another.
// (Finer checks, e.g. Sales only seeing their own leads, live in the routers.)
adminRouter.use("/leads", guard({ read: "leads.read", write: "leads.write" }), leadsRouter);
adminRouter.use("/quotes", guard({ read: "leads.read", write: "quotes.write" }), quotesRouter);
// Products for quotes: whoever writes quotes can add them.
adminRouter.use("/products", guard({ read: "leads.read", write: "quotes.write" }), productsRouter);
adminRouter.use("/bookings", requirePermission("bookings.read"), bookingsAdminRouter);
adminRouter.use("/customers", guard({ read: "customers.read", write: "customers.write" }), customersRouter);
adminRouter.use("/packages", guard({ read: "bookings.read", write: "catalog.write" }), packagesRouter);
// Quote writers (sales) read the list; packages staff add and delete hotels.
adminRouter.use("/hotels", guard({ read: ["leads.read", "catalog.write"], write: "catalog.write" }), hotelsRouter);
adminRouter.use("/media", requirePermission("catalog.write"), mediaRouter);
adminRouter.use("/departures", guard({ read: "bookings.read", write: "catalog.write" }), departuresRouter);
adminRouter.use("/reviews", requirePermission("catalog.write"), reviewsRouter);
adminRouter.use("/reports", reportsRouter);
adminRouter.use("/suppliers", requirePermission("costs"), suppliersRouter);
adminRouter.use("/notifications", notificationsRouter);
adminRouter.use("/staff", requireOwner, staffRouter);

/** Deletes a note or activity line: your own notes, or any of them for owners and managers. */
adminRouter.delete("/notes/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return void res.status(404).json({ ok: false, error: "Note not found" });
  const me = currentUser(res);
  const note = await db.selectFrom("notes").select(["kind", "author"]).where("id", "=", id).executeTakeFirst();
  if (!note) return void res.status(404).json({ ok: false, error: "Note not found" });
  const own = note.kind === "note" && note.author === me.name;
  if (!own && !userCan(res, "delete")) return void res.status(403).json({ ok: false, error: "You can delete only your own notes" });
  await db.deleteFrom("notes").where("id", "=", id).execute();
  res.json({ ok: true });
});
adminRouter.use("/settings", requirePermission("settings"), settingsRouter);

/** Active staff, for "assign to" menus (everyone can see who their colleagues are). */
adminRouter.get("/team", async (_req, res) => {
  const rows = await db.selectFrom("users").select(["id", "name"]).where("active", "=", true).orderBy("name").execute();
  res.json(rows);
});
