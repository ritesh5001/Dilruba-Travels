import { type Kysely, sql } from "kysely";
import { type Migration, type MigrationProvider, Migrator } from "kysely/migration";
import { addedPackages, seedPackages, type SeedPackage } from "./seed-packages.ts";

// Migrations run in key order. Never edit one that has shipped; add a new one instead.
const migrations: Record<string, Migration> = {
  "0001_crm_and_bookings": {
    async up(db: Kysely<any>) {
      await db.schema
        .createTable("customers")
        .addColumn("id", "serial", (c) => c.primaryKey())
        .addColumn("name", "text", (c) => c.notNull())
        .addColumn("phone", "text", (c) => c.notNull().unique())
        .addColumn("email", "text")
        .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .execute();

      await db.schema
        .createTable("leads")
        .addColumn("id", "serial", (c) => c.primaryKey())
        .addColumn("customer_id", "integer", (c) => c.notNull().references("customers.id").onDelete("cascade"))
        .addColumn("service", "text", (c) => c.notNull())
        .addColumn("option", "text")
        .addColumn("package_name", "text")
        .addColumn("travel_month", "text")
        .addColumn("travellers", "integer")
        .addColumn("message", "text")
        .addColumn("source", "text")
        .addColumn("status", "text", (c) => c.notNull().defaultTo("new"))
        .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .execute();

      await db.schema
        .createTable("bookings")
        .addColumn("id", "serial", (c) => c.primaryKey())
        .addColumn("reference", "text", (c) => c.notNull().unique())
        .addColumn("access_token", "text", (c) => c.notNull())
        .addColumn("customer_id", "integer", (c) => c.notNull().references("customers.id").onDelete("restrict"))
        .addColumn("lead_id", "integer", (c) => c.references("leads.id").onDelete("set null"))
        .addColumn("package_category", "text")
        .addColumn("package_slug", "text")
        .addColumn("package_title", "text", (c) => c.notNull())
        .addColumn("travel_month", "text")
        .addColumn("adults", "integer", (c) => c.notNull().defaultTo(1))
        .addColumn("children", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("customer_notes", "text")
        .addColumn("status", "text", (c) => c.notNull().defaultTo("requested"))
        .addColumn("total_amount", "bigint")
        .addColumn("deposit_amount", "bigint")
        .addColumn("amount_paid", "bigint", (c) => c.notNull().defaultTo(0))
        .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .execute();

      await db.schema
        .createTable("payments")
        .addColumn("id", "serial", (c) => c.primaryKey())
        .addColumn("booking_id", "integer", (c) => c.notNull().references("bookings.id").onDelete("restrict"))
        .addColumn("provider", "text", (c) => c.notNull())
        .addColumn("provider_order_id", "text", (c) => c.unique())
        .addColumn("provider_payment_id", "text", (c) => c.unique())
        .addColumn("method", "text")
        .addColumn("amount", "bigint", (c) => c.notNull())
        .addColumn("status", "text", (c) => c.notNull())
        .addColumn("note", "text")
        .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .addColumn("paid_at", "timestamptz")
        .execute();

      await db.schema
        .createTable("notes")
        .addColumn("id", "serial", (c) => c.primaryKey())
        .addColumn("customer_id", "integer", (c) => c.references("customers.id").onDelete("cascade"))
        .addColumn("lead_id", "integer", (c) => c.references("leads.id").onDelete("cascade"))
        .addColumn("booking_id", "integer", (c) => c.references("bookings.id").onDelete("cascade"))
        .addColumn("kind", "text", (c) => c.notNull().defaultTo("note"))
        .addColumn("body", "text", (c) => c.notNull())
        .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
        .execute();

      await db.schema.createIndex("leads_status_idx").on("leads").columns(["status", "created_at"]).execute();
      await db.schema.createIndex("leads_customer_idx").on("leads").column("customer_id").execute();
      await db.schema.createIndex("bookings_status_idx").on("bookings").columns(["status", "created_at"]).execute();
      await db.schema.createIndex("bookings_customer_idx").on("bookings").column("customer_id").execute();
      await db.schema.createIndex("payments_booking_idx").on("payments").column("booking_id").execute();
      await db.schema.createIndex("notes_lead_idx").on("notes").column("lead_id").execute();
      await db.schema.createIndex("notes_booking_idx").on("notes").column("booking_id").execute();
      await db.schema.createIndex("notes_customer_idx").on("notes").column("customer_id").execute();
    },
  },
};

migrations["0002_list_sort_indexes"] = {
  // The admin lists sort newest first, often without a status filter.
  async up(db: Kysely<any>) {
    await db.schema.createIndex("leads_created_idx").on("leads").column("created_at").execute();
    await db.schema.createIndex("bookings_created_idx").on("bookings").column("created_at").execute();
    await db.schema.createIndex("customers_updated_idx").on("customers").column("updated_at").execute();
    await db.schema.createIndex("payments_paid_idx").on("payments").columns(["status", "paid_at"]).execute();
  },
};

function packageRow(p: SeedPackage, sortOrder: number) {
  const toUrl = (name: string) => `/images/${name}.webp`;
  return {
    category: p.category,
    slug: p.slug,
    title: p.title,
    summary: p.summary,
    days: p.days,
    nights: p.nights,
    tier: p.tier ?? null,
    starting_price: p.startingPrice,
    sharing: p.sharing ?? null,
    route_from: p.route[0],
    route_to: p.route[1],
    image: toUrl(p.image),
    featured: p.featured ?? false,
    published: true,
    sort_order: sortOrder,
    places: JSON.stringify(p.places),
    gallery: JSON.stringify((p.gallery ?? []).map(toUrl)),
    highlights: JSON.stringify(p.highlights),
    hotels: JSON.stringify(p.hotels ?? []),
    itinerary: JSON.stringify(p.itinerary),
    inclusions: JSON.stringify(p.inclusions),
    exclusions: JSON.stringify(p.exclusions),
    documents: JSON.stringify(p.documents),
    faqs: JSON.stringify(p.faqs ?? []),
  };
}

migrations["0003_packages_and_media"] = {
  async up(db: Kysely<any>) {
    await db.schema
      .createTable("packages")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("category", "text", (c) => c.notNull())
      .addColumn("slug", "text", (c) => c.notNull())
      .addColumn("title", "text", (c) => c.notNull())
      .addColumn("summary", "text", (c) => c.notNull())
      .addColumn("days", "integer", (c) => c.notNull())
      .addColumn("nights", "integer", (c) => c.notNull())
      .addColumn("tier", "text")
      .addColumn("starting_price", "integer")
      .addColumn("sharing", "text")
      .addColumn("route_from", "text", (c) => c.notNull())
      .addColumn("route_to", "text", (c) => c.notNull())
      .addColumn("image", "text", (c) => c.notNull())
      .addColumn("featured", "boolean", (c) => c.notNull().defaultTo(false))
      .addColumn("published", "boolean", (c) => c.notNull().defaultTo(true))
      .addColumn("sort_order", "integer", (c) => c.notNull().defaultTo(0))
      .addColumn("places", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("gallery", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("highlights", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("hotels", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("itinerary", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("inclusions", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("exclusions", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("documents", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("faqs", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .addUniqueConstraint("packages_category_slug_key", ["category", "slug"])
      .execute();
    await db.schema.createIndex("packages_listing_idx").on("packages").columns(["published", "category", "sort_order"]).execute();

    await db.schema
      .createTable("media")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("content_type", "text", (c) => c.notNull())
      .addColumn("width", "integer", (c) => c.notNull())
      .addColumn("height", "integer", (c) => c.notNull())
      .addColumn("size", "integer", (c) => c.notNull())
      .addColumn("data", "bytea", (c) => c.notNull())
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .execute();

    // Copy the catalogue that used to be hard-coded in the website, in its original order.
    const rows = seedPackages.map((p, i) => packageRow(p, (i + 1) * 10));
    if (rows.length) await db.insertInto("packages").values(rows).execute();
  },
};

migrations["0004_crm_operations"] = {
  async up(db: Kysely<any>) {
    const now = sql`now()`;

    // Staff logins. The owner from ADMIN_EMAIL/ADMIN_PASSWORD_HASH still works and isn't stored here.
    await db.schema
      .createTable("users")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("email", "text", (c) => c.notNull().unique())
      .addColumn("password_hash", "text", (c) => c.notNull())
      .addColumn("role", "text", (c) => c.notNull().defaultTo("staff"))
      .addColumn("active", "boolean", (c) => c.notNull().defaultTo(true))
      .addColumn("last_login_at", "timestamptz")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();

    await db.schema
      .alterTable("leads")
      .addColumn("follow_up_at", "timestamptz")
      .addColumn("follow_up_note", "text")
      .addColumn("lost_reason", "text")
      .addColumn("assigned_to", "integer", (c) => c.references("users.id").onDelete("set null"))
      .execute();
    await db.schema.createIndex("leads_follow_up_idx").on("leads").column("follow_up_at").where(sql.ref("follow_up_at"), "is not", null).execute();

    await db.schema.alterTable("notes").addColumn("author", "text").execute();

    await db.schema
      .alterTable("customers")
      .addColumn("referral_code", "text", (c) => c.unique())
      .addColumn("referred_by", "integer", (c) => c.references("customers.id").onDelete("set null"))
      .execute();

    // Fixed group dates for a package, e.g. "Ramadan Umrah, 1 March, 45 seats".
    await db.schema
      .createTable("departures")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("package_id", "integer", (c) => c.references("packages.id").onDelete("set null"))
      .addColumn("title", "text", (c) => c.notNull())
      .addColumn("start_date", "date", (c) => c.notNull())
      .addColumn("end_date", "date")
      .addColumn("seats", "integer", (c) => c.notNull())
      .addColumn("status", "text", (c) => c.notNull().defaultTo("open"))
      .addColumn("notes", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("departures_start_idx").on("departures").column("start_date").execute();

    await db.schema
      .alterTable("bookings")
      .addColumn("departure_id", "integer", (c) => c.references("departures.id").onDelete("set null"))
      .addColumn("tcs_amount", "bigint", (c) => c.notNull().defaultTo(0))
      .addColumn("invoice_number", "text", (c) => c.unique())
      .addColumn("invoice_date", "date")
      .addColumn("feedback_requested_at", "timestamptz")
      .execute();
    await db.schema.createIndex("bookings_departure_idx").on("bookings").column("departure_id").execute();

    // One row per person travelling, with what the visa and hotels need.
    await db.schema
      .createTable("travellers")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("booking_id", "integer", (c) => c.notNull().references("bookings.id").onDelete("cascade"))
      .addColumn("full_name", "text", (c) => c.notNull())
      .addColumn("gender", "text")
      .addColumn("date_of_birth", "date")
      .addColumn("phone", "text")
      .addColumn("passport_number", "text")
      .addColumn("passport_issue_date", "date")
      .addColumn("passport_expiry", "date")
      .addColumn("passport_place", "text")
      .addColumn("nationality", "text", (c) => c.notNull().defaultTo("Indian"))
      .addColumn("mahram", "text")
      .addColumn("visa_status", "text", (c) => c.notNull().defaultTo("not_started"))
      .addColumn("room_type", "text")
      .addColumn("room_label", "text")
      .addColumn("bus_seat", "text")
      .addColumn("notes", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("travellers_booking_idx").on("travellers").column("booking_id").execute();

    // Passport scans, photos, visas. Only ever served to logged-in staff.
    await db.schema
      .createTable("traveller_documents")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("traveller_id", "integer", (c) => c.notNull().references("travellers.id").onDelete("cascade"))
      .addColumn("kind", "text", (c) => c.notNull())
      .addColumn("filename", "text", (c) => c.notNull())
      .addColumn("content_type", "text", (c) => c.notNull())
      .addColumn("size", "integer", (c) => c.notNull())
      .addColumn("data", "bytea", (c) => c.notNull())
      .addColumn("uploaded_by", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("traveller_documents_traveller_idx").on("traveller_documents").column("traveller_id").execute();

    await db.schema
      .createTable("instalments")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("booking_id", "integer", (c) => c.notNull().references("bookings.id").onDelete("cascade"))
      .addColumn("label", "text", (c) => c.notNull())
      .addColumn("due_date", "date", (c) => c.notNull())
      .addColumn("amount", "bigint", (c) => c.notNull())
      .addColumn("reminder_sent_at", "timestamptz")
      .addColumn("overdue_sent_at", "timestamptz")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("instalments_booking_idx").on("instalments").columns(["booking_id", "due_date"]).execute();

    // What the trip costs us: hotels, flights, visas… so each booking shows its margin.
    await db.schema
      .createTable("booking_costs")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("booking_id", "integer", (c) => c.notNull().references("bookings.id").onDelete("cascade"))
      .addColumn("category", "text", (c) => c.notNull())
      .addColumn("supplier", "text", (c) => c.notNull())
      .addColumn("amount", "bigint", (c) => c.notNull())
      .addColumn("paid", "boolean", (c) => c.notNull().defaultTo(false))
      .addColumn("note", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("booking_costs_booking_idx").on("booking_costs").column("booking_id").execute();

    await db.schema
      .createTable("quotes")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("reference", "text", (c) => c.notNull().unique())
      .addColumn("access_token", "text", (c) => c.notNull())
      .addColumn("customer_id", "integer", (c) => c.notNull().references("customers.id").onDelete("cascade"))
      .addColumn("lead_id", "integer", (c) => c.references("leads.id").onDelete("set null"))
      .addColumn("package_id", "integer", (c) => c.references("packages.id").onDelete("set null"))
      .addColumn("departure_id", "integer", (c) => c.references("departures.id").onDelete("set null"))
      .addColumn("booking_id", "integer", (c) => c.references("bookings.id").onDelete("set null"))
      .addColumn("title", "text", (c) => c.notNull())
      .addColumn("travel_month", "text")
      .addColumn("adults", "integer", (c) => c.notNull().defaultTo(1))
      .addColumn("children", "integer", (c) => c.notNull().defaultTo(0))
      .addColumn("items", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("discount", "bigint", (c) => c.notNull().defaultTo(0))
      .addColumn("deposit", "bigint")
      .addColumn("inclusions", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("message", "text")
      .addColumn("valid_until", "date")
      .addColumn("status", "text", (c) => c.notNull().defaultTo("draft"))
      .addColumn("sent_at", "timestamptz")
      .addColumn("responded_at", "timestamptz")
      .addColumn("created_by", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("quotes_lead_idx").on("quotes").column("lead_id").execute();
    await db.schema.createIndex("quotes_customer_idx").on("quotes").column("customer_id").execute();

    await db.schema
      .createTable("feedback")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("booking_id", "integer", (c) => c.notNull().unique().references("bookings.id").onDelete("cascade"))
      .addColumn("rating", "integer", (c) => c.notNull())
      .addColumn("comment", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();

    // Business details for invoices, tax rates, review link… edited on the Settings page.
    await db.schema
      .createTable("settings")
      .addColumn("key", "text", (c) => c.primaryKey())
      .addColumn("value", "jsonb", (c) => c.notNull())
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
  },
};

migrations["0005_reviews"] = {
  async up(db: Kysely<any>) {
    // Customer reviews shown on the website. Added by staff (from Google, WhatsApp…) or
    // published from a customer's own feedback, which records whether they agreed to that.
    await db.schema
      .createTable("reviews")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("location", "text")
      .addColumn("trip", "text")
      .addColumn("rating", "integer", (c) => c.notNull())
      .addColumn("body", "text", (c) => c.notNull())
      .addColumn("published", "boolean", (c) => c.notNull().defaultTo(false))
      .addColumn("sort_order", "integer", (c) => c.notNull().defaultTo(0))
      .addColumn("feedback_id", "integer", (c) => c.unique().references("feedback.id").onDelete("set null"))
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .execute();
    await db.schema.createIndex("reviews_listing_idx").on("reviews").columns(["published", "sort_order"]).execute();
    await db.schema.alterTable("feedback").addColumn("can_publish", "boolean", (c) => c.notNull().defaultTo(false)).execute();
  },
};

migrations["0006_roles_suppliers_notifications"] = {
  async up(db: Kysely<any>) {
    const now = sql`now()`;

    // Roles: the old all-round "staff" login becomes a Manager (same access, plus reports).
    await db.updateTable("users").set({ role: "manager" }).where("role", "=", "staff").execute();

    await db.schema
      .createTable("suppliers")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("type", "text", (c) => c.notNull().defaultTo("other"))
      .addColumn("contact_person", "text")
      .addColumn("phone", "text")
      .addColumn("email", "text")
      .addColumn("notes", "text")
      .addColumn("active", "boolean", (c) => c.notNull().defaultTo(true))
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .addColumn("updated_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await sql`create unique index suppliers_name_key on suppliers (lower(name))`.execute(db);

    await db.schema.alterTable("booking_costs").addColumn("supplier_id", "integer", (c) => c.references("suppliers.id").onDelete("restrict")).execute();
    await db.schema.createIndex("booking_costs_supplier_idx").on("booking_costs").column("supplier_id").execute();

    // Money paid to suppliers. Never deleted: a mistake is voided, so the history stays.
    await db.schema
      .createTable("supplier_payments")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("supplier_id", "integer", (c) => c.notNull().references("suppliers.id").onDelete("restrict"))
      .addColumn("amount", "bigint", (c) => c.notNull())
      .addColumn("paid_on", "date", (c) => c.notNull())
      .addColumn("method", "text")
      .addColumn("reference", "text")
      .addColumn("note", "text")
      .addColumn("created_by", "text")
      .addColumn("voided_at", "timestamptz")
      .addColumn("void_reason", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("supplier_payments_supplier_idx").on("supplier_payments").columns(["supplier_id", "paid_on"]).execute();

    // Every supplier name typed on a cost so far becomes a supplier (same name, any case = one
    // supplier), typed by the kind of cost it was first used for.
    await sql`
      insert into suppliers (name, type)
      select distinct on (lower(trim(supplier))) trim(supplier),
        case category when 'flight' then 'airline' when 'hotel' then 'hotel' when 'visa' then 'visa'
          when 'transport' then 'transport' when 'food' then 'ground' when 'guide' then 'ground'
          when 'insurance' then 'insurance' else 'other' end
      from booking_costs
      where trim(supplier) <> ''
      order by lower(trim(supplier)), created_at
    `.execute(db);
    await sql`update booking_costs c set supplier_id = s.id from suppliers s where lower(trim(c.supplier)) = lower(s.name)`.execute(db);
    // Costs already ticked "paid" become payments, so the new balances start out right.
    await sql`
      insert into supplier_payments (supplier_id, amount, paid_on, note, created_at)
      select supplier_id, amount, (created_at at time zone 'Asia/Kolkata')::date, 'Marked paid before supplier tracking', created_at
      from booking_costs where paid and supplier_id is not null
    `.execute(db);

    // In-app alerts. user_id 0 is the main owner login (from the server settings).
    await db.schema
      .createTable("notifications")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("user_id", "integer", (c) => c.notNull())
      .addColumn("type", "text", (c) => c.notNull())
      .addColumn("title", "text", (c) => c.notNull())
      .addColumn("body", "text")
      .addColumn("link", "text")
      .addColumn("read_at", "timestamptz")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(now))
      .execute();
    await db.schema.createIndex("notifications_user_idx").on("notifications").columns(["user_id", "created_at"]).execute();

    // So a due follow-up alerts its owner once, not every half hour.
    await db.schema.alterTable("leads").addColumn("follow_up_notified_at", "timestamptz").execute();
  },
};

migrations["0007_refunds_and_more_packages"] = {
  async up(db: Kysely<any>) {
    // Money given back on a cancelled booking (paise). amount_paid stays what the customer paid.
    await db.schema.alterTable("bookings").addColumn("refunded_amount", "bigint", (c) => c.notNull().defaultTo(0)).execute();
    await db.schema.alterTable("bookings").addCheckConstraint("bookings_refund_within_paid", sql`refunded_amount between 0 and amount_paid`).execute();

    // Packages for every menu group (Ramzan Umrah 2027, Economy and Deluxe fixed departures,
    // Turkey fixed group). A slug the team already uses is left alone; new ones go after the rest.
    const last = await db.selectFrom("packages").select((eb) => eb.fn.max("sort_order").as("n")).executeTakeFirst();
    const base = Number(last?.n ?? 0);
    const rows = addedPackages.map((p, i) => packageRow(p, base + (i + 1) * 10));
    await db.insertInto("packages").values(rows).onConflict((oc) => oc.columns(["category", "slug"]).doNothing()).execute();
  },
};

migrations["0008_room_prices_and_booking_details"] = {
  async up(db: Kysely<any>) {
    await db.schema.alterTable("packages").addColumn("room_prices", "jsonb", (c) => c.notNull().defaultTo(sql`'{}'::jsonb`)).execute();
    await db.schema.alterTable("bookings").addColumn("mobile", "text").addColumn("passport_number", "text").addColumn("room_type", "text").execute();
    await db.schema.alterTable("bookings").addCheckConstraint("bookings_room_type", sql`room_type in ('single', 'double', 'triple', 'quad')`).execute();
  },
};

migrations["0009_hotels_itinerary_tax_options"] = {
  async up(db: Kysely<any>) {
    // Makkah and Madinah hotels the team picks from when writing a quote.
    await db.schema
      .createTable("hotels")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("city", "text", (c) => c.notNull().check(sql`city in ('makkah', 'madinah')`))
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("detail", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .execute();
    await db
      .insertInto("hotels")
      .values([
        { city: "makkah", name: "Sarayat Al Talayie (Ex Najmat Ajyad)", detail: "1.5 km from the Haram · 24 hrs free shuttle service" },
        { city: "madinah", name: "Safa Al Barakha", detail: "650 m · easy walking distance" },
      ])
      .execute();

    // Quotes carry their own itinerary and hotel choice (copied, so later edits don't change sent quotes).
    await db.schema
      .alterTable("quotes")
      .addColumn("itinerary", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("hotels", "jsonb", (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
      .addColumn("gst_enabled", "boolean", (c) => c.notNull().defaultTo(false))
      .addColumn("tcs_enabled", "boolean", (c) => c.notNull().defaultTo(false))
      .execute();

    // GST and TCS now apply only when ticked. Bookings keep what they already have: TCS where an
    // amount was set, GST where an invoice was issued.
    await db.schema
      .alterTable("bookings")
      .addColumn("gst_enabled", "boolean", (c) => c.notNull().defaultTo(false))
      .addColumn("tcs_enabled", "boolean", (c) => c.notNull().defaultTo(false))
      .execute();
    await db.updateTable("bookings").set({ tcs_enabled: sql`tcs_amount > 0`, gst_enabled: sql`invoice_number is not null` }).execute();
  },
};

migrations["0010_quint_rooms"] = {
  async up(db: Kysely<any>) {
    // Quint (5 sharing) joins quad, triple and double; single stays valid on older bookings.
    await db.schema.alterTable("bookings").dropConstraint("bookings_room_type").execute();
    await db.schema.alterTable("bookings").addCheckConstraint("bookings_room_type", sql`room_type in ('quint', 'quad', 'triple', 'double', 'single')`).execute();
    // A booking can print its own SAC code (e.g. visa or air tickets); otherwise Settings' default.
    await db.schema.alterTable("bookings").addColumn("sac_code", "text").execute();
  },
};

migrations["0011_flights_infants_names_suppliers"] = {
  async up(db: Kysely<any>) {
    const empty = sql`'[]'::jsonb`;
    // Flight details on packages, copied into quotes (and edited there).
    await db.schema.alterTable("packages").addColumn("flights", "jsonb", (c) => c.notNull().defaultTo(empty)).execute();
    // Quotes: what kind of trip (Umrah, Turkey or a custom one), flights and infants.
    await db.schema
      .alterTable("quotes")
      .addColumn("kind", "text", (c) => c.notNull().defaultTo("custom"))
      .addColumn("flights", "jsonb", (c) => c.notNull().defaultTo(empty))
      .addColumn("infants", "integer", (c) => c.notNull().defaultTo(0))
      .execute();
    await sql`update quotes set kind = p.category from packages p where p.id = quotes.package_id and p.category in ('umrah', 'turkey')`.execute(db);
    // Infants (under 2) travel on a lap: counted, but they don't take a group seat.
    await db.schema.alterTable("bookings").addColumn("infants", "integer", (c) => c.notNull().defaultTo(0)).execute();
    // Travellers: title, first and last name (full_name stays, built from them), and adult/child/infant.
    await db.schema
      .alterTable("travellers")
      .addColumn("title", "text")
      .addColumn("first_name", "text")
      .addColumn("last_name", "text")
      .addColumn("pax_type", "text", (c) => c.check(sql`pax_type in ('adult', 'child', 'infant')`))
      .execute();
    // Hotels can be in any city now, not only Makkah and Madinah.
    await sql`alter table hotels drop constraint if exists hotels_city_check`.execute(db);
    // Suppliers: tax and bank details for paying them.
    await db.schema
      .alterTable("suppliers")
      .addColumn("gstin", "text")
      .addColumn("pan", "text")
      .addColumn("address", "text")
      .addColumn("bank_details", "text")
      .execute();
  },
};

migrations["0012_private_on_supabase"] = {
  async up(db: Kysely<any>) {
    // Supabase publishes tables in the public schema through its own web API to the "anon" and
    // "authenticated" roles. Only our backend should read this data, so on Supabase: turn on
    // row level security everywhere (no policies, so the API sees nothing; the backend owns the
    // tables and isn't affected) and take back the API roles' access, now and for new tables.
    // Elsewhere (local Postgres, PGlite) those roles don't exist and nothing changes.
    await sql`
      do $$
      declare t record;
      begin
        for t in select tablename from pg_tables where schemaname = 'public' loop
          execute format('alter table public.%I enable row level security', t.tablename);
        end loop;
        if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
          revoke all on all tables in schema public from anon, authenticated;
          revoke all on all sequences in schema public from anon, authenticated;
          revoke all on all functions in schema public from anon, authenticated;
          alter default privileges in schema public revoke all on tables from anon, authenticated;
          alter default privileges in schema public revoke all on sequences from anon, authenticated;
          alter default privileges in schema public revoke all on functions from anon, authenticated;
        end if;
      end $$;
    `.execute(db);
  },
};

migrations["0013_products_quote_columns"] = {
  async up(db: Kysely<any>) {
    // Products the team adds to quotes: visa, air ticket, insurance, forex… with a default price.
    await db.schema
      .createTable("products")
      .addColumn("id", "serial", (c) => c.primaryKey())
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("category", "text")
      .addColumn("price", "integer")
      .addColumn("detail", "text")
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .execute();
    // Each quote can rename its price table's headings.
    await db.schema.alterTable("quotes").addColumn("price_columns", "jsonb").execute();
    // Same privacy as every other table on Supabase (see 0012).
    await sql`
      do $$
      begin
        alter table public.products enable row level security;
        if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
          revoke all on public.products from anon, authenticated;
          revoke all on sequence public.products_id_seq from anon, authenticated;
        end if;
      end $$;
    `.execute(db);
  },
};

migrations["0014_supplier_bills_quote_service"] = {
  async up(db: Kysely<any>) {
    // Bills from a supplier entered on the supplier's page aren't for one booking.
    await sql`alter table booking_costs alter column booking_id drop not null`.execute(db);
    // The product picked under "Quote for" (Visa, Air ticket, Holidays…).
    await db.schema.alterTable("quotes").addColumn("service", "text").execute();
  },
};

const provider: MigrationProvider = {
  getMigrations: async () => migrations,
};

export async function migrateToLatest(db: Kysely<any>) {
  const migrator = new Migrator({ db, provider });
  const { error, results } = await migrator.migrateToLatest();
  for (const r of results ?? []) {
    if (r.status === "Success") console.info(`Migration applied: ${r.migrationName}`);
    if (r.status === "Error") console.error(`Migration failed: ${r.migrationName}`);
  }
  if (error) throw error;
}
