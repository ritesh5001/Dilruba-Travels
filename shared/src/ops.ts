import { z } from "zod";
import type { LeadStatus } from "./booking.ts";
import { categorySlugs, flightLegSchema, type CategorySlug, type FlightLeg } from "./catalog.ts";

// Operations: staff, departures, travellers, quotes, instalments, costs, settings and reports.
// Money is in paise between the API and database; admin forms send rupees where noted.

// ---------------- Choices ----------------

export const staffRoles = ["owner", "manager", "sales", "operations", "accounts", "viewer"] as const;
export type StaffRole = (typeof staffRoles)[number];
export const staffRoleNames: Record<StaffRole, string> = {
  owner: "Owner",
  manager: "Manager",
  sales: "Sales",
  operations: "Operations",
  accounts: "Accounts",
  viewer: "Viewer",
};
export const staffRoleLabels: Record<StaffRole, string> = {
  owner: "Owner: everything, incl. staff, settings and supplier costs",
  manager: "Manager: all leads, quotes, bookings, payments, packages and reports",
  sales: "Sales: only their assigned leads, their quotes and customers",
  operations: "Operations: bookings, travellers, passports and departures",
  accounts: "Accounts: payments, supplier costs, suppliers and reports",
  viewer: "Viewer: read-only leads and bookings; can update customers",
};

/**
 * What each role may do. Checked by the server on every request (the admin panel also hides
 * what someone can't use, but that's only for tidiness).
 */
export const permissions = [
  "leads.read", // see leads and quotes
  "leads.all", // …all of them, not just the ones assigned to you
  "leads.write", // add, update and convert leads
  "quotes.write",
  "customers.read",
  "customers.write",
  "bookings.read",
  "bookings.write", // status, dates, travellers count, group date
  "payments.write", // prices, payments, instalments, invoices
  "travellers.write",
  "documents.read", // passports and visas, manifests
  "catalog.write", // packages, photos, departures, reviews
  "costs", // supplier costs, suppliers and supplier payments
  "reports", // reports, exports and campaigns
  "delete", // delete records for good: bookings, customers, quotes, payments, notes… (owner and manager)
  "staff",
  "settings",
] as const;
export type Permission = (typeof permissions)[number];

export const rolePermissions: Record<StaffRole, readonly Permission[]> = {
  owner: permissions,
  manager: permissions.filter((p) => p !== "staff" && p !== "settings" && p !== "costs"),
  sales: ["leads.read", "leads.write", "quotes.write", "customers.read", "customers.write", "bookings.read"],
  operations: ["customers.read", "customers.write", "bookings.read", "bookings.write", "travellers.write", "documents.read", "catalog.write"],
  accounts: ["customers.read", "customers.write", "bookings.read", "payments.write", "costs", "reports"],
  viewer: ["leads.read", "leads.all", "customers.read", "customers.write", "bookings.read"],
};

/** Logins from before the role system were "staff"; they have a Manager's access. */
export function effectiveRole(role: string | undefined | null): StaffRole | null {
  if (!role) return null;
  if (role === "staff") return "manager";
  return (staffRoles as readonly string[]).includes(role) ? (role as StaffRole) : null;
}

export function can(role: StaffRole | string | undefined | null, permission: Permission) {
  const r = effectiveRole(role);
  return !!r && rolePermissions[r].includes(permission);
}

export const visaStatuses = ["not_started", "documents_pending", "submitted", "approved", "rejected"] as const;
export type VisaStatus = (typeof visaStatuses)[number];
export const visaStatusLabels: Record<VisaStatus, string> = {
  not_started: "Not started",
  documents_pending: "Documents pending",
  submitted: "Applied",
  approved: "Visa approved",
  rejected: "Rejected",
};

/** Every room type a booking or traveller can have ("single" only on older records). */
export const allRoomTypes = ["quint", "quad", "triple", "double", "single"] as const;
export type RoomType = (typeof allRoomTypes)[number];
/** The room sharing options offered: on packages, the website, quotes and bookings. */
export const roomTypes = ["quint", "quad", "triple", "double"] as const satisfies readonly RoomType[];
export const roomTypeLabels: Record<RoomType, string> = {
  quint: "Quint (5 sharing)",
  quad: "Quad (4 sharing)",
  triple: "Triple (3 sharing)",
  double: "Double (2 sharing)",
  single: "Single",
};

export const genders = ["male", "female"] as const;
export const genderLabels: Record<(typeof genders)[number], string> = { male: "Male", female: "Female" };

export const documentKinds = ["passport", "photo", "visa", "ticket", "other"] as const;
export type DocumentKind = (typeof documentKinds)[number];
export const documentKindLabels: Record<DocumentKind, string> = {
  passport: "Passport",
  photo: "Photo",
  visa: "Visa",
  ticket: "Ticket",
  other: "Other",
};

export const costCategories = ["flight", "hotel", "visa", "transport", "food", "guide", "insurance", "other"] as const;
export type CostCategory = (typeof costCategories)[number];
export const costCategoryLabels: Record<CostCategory, string> = {
  flight: "Flights",
  hotel: "Hotels",
  visa: "Visa",
  transport: "Transport",
  food: "Food",
  guide: "Guide / ziyarat",
  insurance: "Insurance",
  other: "Other",
};

export const quoteStatuses = ["draft", "sent", "accepted", "declined", "expired"] as const;
export type QuoteStatus = (typeof quoteStatuses)[number];
export const quoteStatusLabels: Record<QuoteStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
};

export const departureStatuses = ["open", "closed"] as const;
export type DepartureStatus = (typeof departureStatuses)[number];

export const lostReasons = [
  "Price too high",
  "Dates didn't work",
  "Booked with another agent",
  "No response",
  "Just browsing",
  "Visa or documents problem",
  "Other",
] as const;

/** A passport must be valid this many months after the return date (Saudi, Iraq and most visas). */
export const PASSPORT_VALIDITY_MONTHS = 6;

// ---------------- Shared helpers ----------------

const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a full date");
const optionalDate = z.union([isoDate, z.literal("")]).optional().transform((v) => v || null);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);
const rupees = z.coerce.number().min(0).max(10_000_000);

/** "2027-03-01" → "1 Mar 2027". Dates are calendar dates, so no timezone shifts. */
export function formatDay(date: string | null | undefined) {
  if (!date) return "—";
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Today's date in India as "YYYY-MM-DD". */
export function todayIST(now = new Date()) {
  return new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split("-").map(Number);
  const out = new Date(Date.UTC(y!, m! - 1 + months, d!));
  return out.toISOString().slice(0, 10);
}

// ---------------- Staff ----------------

export type Me = { id: number; name: string; email: string; role: StaffRole };

export type StaffUser = { id: number; name: string; email: string; role: StaffRole; active: boolean; lastLoginAt: string | null; createdAt: string };

export const staffInputSchema = z.object({
  name: z.string().trim().min(2, "Enter their name").max(80),
  email: z.email("Enter a valid email").trim().max(160),
  role: z.enum(staffRoles),
  active: z.boolean().default(true),
  // Required when adding someone; leave empty when editing to keep the current password.
  password: z.union([z.string().min(10, "Passwords need at least 10 characters").max(200), z.literal("")]).optional(),
});

// ---------------- Departures ----------------

export type AdminDeparture = {
  id: number;
  packageId: number | null;
  packageTitle: string | null;
  packageCategory: CategorySlug | null;
  title: string;
  startDate: string;
  endDate: string | null;
  seats: number;
  /** Travellers on non-cancelled bookings for this date. */
  booked: number;
  status: DepartureStatus;
  notes: string | null;
};

export const departureInputSchema = z
  .object({
    packageId: z.coerce.number().int().positive().nullable(),
    title: z.string().trim().min(2, "Name this departure").max(120),
    startDate: isoDate,
    endDate: optionalDate,
    seats: z.coerce.number().int().min(1, "At least one seat").max(1000),
    status: z.enum(departureStatuses).default("open"),
    notes: optionalText(1000),
  })
  .refine((d) => !d.endDate || d.endDate >= d.startDate, { message: "The return date is before the start date", path: ["endDate"] });

/** Shown on the website: open, future departures for a package. */
export type PublicDeparture = { id: number; title: string; startDate: string; endDate: string | null; seatsLeft: number };

// ---------------- Travellers ----------------

export type TravellerDocument = { id: number; kind: DocumentKind; filename: string; size: number; createdAt: string; uploadedBy: string | null };

export const nameTitles = ["Mr", "Mrs", "Ms", "Miss", "Master", "Dr"] as const;
export type NameTitle = (typeof nameTitles)[number];

export const paxTypes = ["adult", "child", "infant"] as const;
export type PaxType = (typeof paxTypes)[number];
export const paxTypeLabels: Record<PaxType, string> = { adult: "Adult", child: "Child (2–11)", infant: "Infant (under 2)" };

/** Age on a date, from a YYYY-MM-DD date of birth. */
export function ageOn(dob: string, on: string) {
  return Number(on.slice(0, 4)) - Number(dob.slice(0, 4)) - (on.slice(5) < dob.slice(5) ? 1 : 0);
}

/** The traveller's type as set, or from their age on the travel date (adult when unknown). */
export function paxTypeOf(t: { paxType: PaxType | null; dateOfBirth: string | null }, on: string): PaxType {
  if (t.paxType) return t.paxType;
  if (!t.dateOfBirth) return "adult";
  const age = ageOn(t.dateOfBirth, on);
  return age < 2 ? "infant" : age < 12 ? "child" : "adult";
}

export type AdminTraveller = {
  id: number;
  bookingId: number;
  fullName: string;
  title: NameTitle | null;
  firstName: string | null;
  lastName: string | null;
  paxType: PaxType | null;
  gender: (typeof genders)[number] | null;
  dateOfBirth: string | null;
  phone: string | null;
  passportNumber: string | null;
  passportIssueDate: string | null;
  passportExpiry: string | null;
  passportPlace: string | null;
  nationality: string;
  mahram: string | null;
  visaStatus: VisaStatus;
  roomType: RoomType | null;
  roomLabel: string | null;
  busSeat: string | null;
  notes: string | null;
  documents: TravellerDocument[];
};

export const travellerInputSchema = z
  .object({
  title: z.union([z.enum(nameTitles), z.literal("")]).optional().transform((v) => v || null),
  firstName: optionalText(60),
  lastName: optionalText(60),
  /** Older clients send the whole name; with a first name it's built from title, first and last. */
  fullName: z.string().trim().max(120).optional(),
  paxType: z.union([z.enum(paxTypes), z.literal("")]).optional().transform((v) => v || null),
  gender: z.union([z.enum(genders), z.literal("")]).optional().transform((v) => v || null),
  dateOfBirth: optionalDate,
  phone: optionalText(30),
  passportNumber: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => v?.toUpperCase().replace(/\s+/g, "") || null),
  passportIssueDate: optionalDate,
  passportExpiry: optionalDate,
  passportPlace: optionalText(60),
  nationality: z.string().trim().min(2).max(40).default("Indian"),
  mahram: optionalText(120),
  visaStatus: z.enum(visaStatuses).default("not_started"),
  roomType: z.union([z.enum(allRoomTypes), z.literal("")]).optional().transform((v) => v || null),
  roomLabel: optionalText(40),
  busSeat: optionalText(20),
  notes: optionalText(1000),
  })
  .transform((t) => ({ ...t, fullName: t.firstName ? [t.title, t.firstName, t.lastName].filter(Boolean).join(" ") : (t.fullName ?? "") }))
  .refine((t) => t.fullName.length >= 2, { message: "Enter the first name as on the passport", path: ["firstName"] });
export type TravellerInput = z.input<typeof travellerInputSchema>;

/** Why a passport needs attention, or null if it's fine for this trip. */
export function passportProblem(t: Pick<AdminTraveller, "passportNumber" | "passportExpiry">, tripEnd: string | null) {
  if (!t.passportNumber || !t.passportExpiry) return "Passport details missing";
  const mustBeValidUntil = addMonths(tripEnd ?? todayIST(), PASSPORT_VALIDITY_MONTHS);
  if (t.passportExpiry < todayIST()) return "Passport expired";
  if (t.passportExpiry < mustBeValidUntil) return `Expires within ${PASSPORT_VALIDITY_MONTHS} months of travel`;
  return null;
}

// ---------------- Instalments & costs ----------------

export type InstalmentState = "paid" | "part_paid" | "due" | "overdue";

export type AdminInstalment = {
  id: number;
  label: string;
  dueDate: string;
  amount: number;
  /** How much of this instalment the booking's payments cover (paid in due-date order). */
  covered: number;
  state: InstalmentState;
  reminderSentAt: string | null;
};

export const instalmentPlanSchema = z.object({
  instalments: z
    .array(z.object({ label: z.string().trim().min(1).max(60), dueDate: isoDate, amount: rupees.refine((n) => n > 0, "Each instalment needs an amount") }))
    .max(12, "Up to 12 instalments"),
});

export type CostState = "paid" | "part_paid" | "unpaid";

export type AdminCost = {
  id: number;
  category: CostCategory;
  supplierId: number | null;
  supplier: string;
  amount: number;
  /** How much of this cost the supplier's payments cover (paid oldest cost first). */
  covered: number;
  state: CostState;
  note: string | null;
  createdAt: string;
};

/** A cost on a booking: an existing supplier, or a new one created by name. Amount in rupees. */
export const costInputSchema = z
  .object({
    category: z.enum(costCategories),
    supplierId: z.coerce.number().int().positive().optional(),
    supplierName: z.string().trim().max(120).optional(),
    amount: rupees.refine((n) => n > 0, "Enter the cost"),
    note: optionalText(300),
  })
  .refine((d) => d.supplierId || d.supplierName, { message: "Choose the supplier", path: ["supplierId"] });

// ---------------- Suppliers ----------------

export const supplierTypes = ["airline", "hotel", "visa", "transport", "ground", "insurance", "other"] as const;
export type SupplierType = (typeof supplierTypes)[number];
export const supplierTypeLabels: Record<SupplierType, string> = {
  airline: "Airline / tickets",
  hotel: "Hotel",
  visa: "Visa agent",
  transport: "Transport",
  ground: "Ground handler / ziyarat",
  insurance: "Insurance",
  other: "Other",
};

/** The supplier type a new supplier gets from the kind of cost it was first used for. */
export const supplierTypeForCost: Record<CostCategory, SupplierType> = {
  flight: "airline",
  hotel: "hotel",
  visa: "visa",
  transport: "transport",
  food: "ground",
  guide: "ground",
  insurance: "insurance",
  other: "other",
};

export type AdminSupplier = {
  id: number;
  name: string;
  type: SupplierType;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  pan: string | null;
  address: string | null;
  /** How to pay them: bank, account number, IFSC, UPI. */
  bankDetails: string | null;
  notes: string | null;
  active: boolean;
  /** All costs booked with this supplier, what we've paid them, and what we still owe (paise). */
  totalCosts: number;
  totalPaid: number;
  owed: number;
  costCount: number;
};

export type SupplierPayment = {
  id: number;
  amount: number;
  paidOn: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};

export type AdminSupplierDetail = AdminSupplier & {
  /** Costs on bookings, and bills from the supplier that aren't for one booking (booking fields null). */
  costs: (AdminCost & { bookingId: number | null; reference: string | null; customerName: string | null; packageTitle: string | null })[];
  payments: SupplierPayment[];
};

/** A bill from a supplier added on the supplier's page: not tied to a booking. */
export const supplierCostSchema = z.object({
  category: z.enum(costCategories),
  amount: rupees.refine((n) => n > 0, "Enter the amount"),
  billDate: isoDate,
  note: optionalText(300),
});

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2, "Enter the supplier's name").max(120),
  type: z.enum(supplierTypes),
  contactPerson: optionalText(120),
  phone: optionalText(30),
  email: z.union([z.email("Enter a valid email").trim().max(160), z.literal("")]).optional().transform((v) => v || null),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^[0-9A-Z]{15}$/, "A GSTIN is 15 letters and numbers")
    .optional()
    .transform((v) => v || null),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^[A-Z]{5}[0-9]{4}[A-Z]$/, "A PAN looks like ABCDE1234F")
    .optional()
    .transform((v) => v || null),
  address: optionalText(400),
  bankDetails: optionalText(600),
  notes: optionalText(1000),
  active: z.boolean().default(true),
});

/** Money paid to a supplier. Amount in rupees. */
export const supplierPaymentSchema = z.object({
  amount: rupees.refine((n) => n > 0, "Enter the amount paid"),
  paidOn: isoDate,
  method: optionalText(40),
  reference: optionalText(120),
  note: optionalText(300),
});

// ---------------- Notifications ----------------

export type AdminNotification = { id: number; type: string; title: string; body: string | null; link: string | null; read: boolean; createdAt: string };
export type NotificationFeed = { items: AdminNotification[]; unread: number };

// ---------------- Quotes ----------------

/** A price line. `detail` is a free-text column (dates, room, PNR, anything). */
export type QuoteItem = { label: string; detail?: string | null; quantity: number; unitPrice: number };

/** Headings of the price table, renamed per quote (e.g. "No. Pax" → "Rooms"). */
export type QuoteColumns = { item: string; detail: string; quantity: string; price: string; amount: string };
export const defaultQuoteColumns: QuoteColumns = { item: "Description", detail: "Details", quantity: "No. Pax", price: "Rate / Pax", amount: "Total Amount" };
export const quoteColumnsSchema = z.object({
  item: z.string().trim().max(40).default(""),
  detail: z.string().trim().max(40).default(""),
  quantity: z.string().trim().max(40).default(""),
  price: z.string().trim().max(40).default(""),
  amount: z.string().trim().max(40).default(""),
});
/** Saved headings with blanks filled from the defaults. */
export const quoteColumns = (c: Partial<QuoteColumns> | null | undefined): QuoteColumns => ({
  item: c?.item || defaultQuoteColumns.item,
  detail: c?.detail || defaultQuoteColumns.detail,
  quantity: c?.quantity || defaultQuoteColumns.quantity,
  price: c?.price || defaultQuoteColumns.price,
  amount: c?.amount || defaultQuoteColumns.amount,
});

// ---------------- Products (visa, ticket, insurance… added to quotes) ----------------

export type AdminProduct = { id: number; name: string; category: string | null; price: number | null /* paise */; detail: string | null };

export const productInputSchema = z.object({
  name: z.string().trim().min(2, "Enter the product name").max(120),
  category: optionalText(60),
  /** Rupees; blank = no default price. */
  price: z.union([z.literal("").transform(() => null), z.null(), rupees]).optional().transform((v) => v ?? null),
  detail: optionalText(200),
});
export type ProductInput = z.input<typeof productInputSchema>;

export function quoteTotal(q: { items: QuoteItem[]; discount: number }) {
  return Math.max(0, q.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0) - q.discount);
}

export type AdminQuote = {
  id: number;
  reference: string;
  status: QuoteStatus;
  kind: QuoteKind;
  /** The product picked under "Quote for" (Visa, Air ticket, Holidays…), if any. */
  service: string | null;
  title: string;
  customer: { id: number; name: string; phone: string; email: string | null };
  leadId: number | null;
  packageId: number | null;
  departureId: number | null;
  bookingId: number | null;
  travelMonth: string | null;
  adults: number;
  children: number;
  infants: number;
  items: QuoteItem[];
  columns: QuoteColumns;
  discount: number;
  deposit: number | null;
  total: number;
  inclusions: string[];
  itinerary: ItineraryDay[];
  hotels: QuoteHotel[];
  flights: FlightLeg[];
  gstEnabled: boolean;
  tcsEnabled: boolean;
  message: string | null;
  validUntil: string | null;
  sentAt: string | null;
  respondedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  /** The customer's page to view and accept the quote. */
  link: string;
  /** The letterhead PDF, for sharing on WhatsApp. */
  pdfLink: string;
};

/** Admin form: prices in rupees. */
// ---------------- Hotels ----------------

/** Hotels can be in any city; these two are always offered first. */
export const mainHotelCities = ["Makkah", "Madinah"] as const;
/** "makkah" (older records) → "Makkah"; any other city as written. */
export const cityLabel = (city: string) => {
  const c = city.trim();
  return c.length ? c[0]!.toUpperCase() + c.slice(1) : c;
};

export type AdminHotel = { id: number; city: string; name: string; detail: string | null };

export const hotelInputSchema = z.object({
  city: z.string().trim().min(2, "Enter the city").max(60),
  name: z.string().trim().min(2, "Enter the hotel name").max(120),
  detail: optionalText(200),
});

/** A hotel as written on a quote (copied, so later edits don't change sent quotes). */
export type QuoteHotel = { city: string; name: string; detail: string | null };
export type ItineraryDay = { day: string; title: string; description: string };

/** What a quote is for: picks which packages are offered, or a fully custom quote. */
export const quoteKinds = ["umrah", "turkey", "custom"] as const;
export type QuoteKind = (typeof quoteKinds)[number];
export const quoteKindLabels: Record<QuoteKind, string> = { umrah: "Umrah", turkey: "Turkey", custom: "Custom (build your own)" };

export const quoteInputSchema = z.object({
  leadId: z.coerce.number().int().positive().nullable().optional(),
  customerId: z.coerce.number().int().positive(),
  packageId: z.coerce.number().int().positive().nullable().optional(),
  departureId: z.coerce.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2, "Give the quote a title").max(160),
  travelMonth: z
    .union([z.string().trim().regex(/^\d{4}-\d{2}$/), z.literal("")])
    .optional()
    .transform((v) => v || null),
  kind: z.enum(quoteKinds).default("custom"),
  service: optionalText(120),
  adults: z.coerce.number().int().min(1).max(200),
  children: z.coerce.number().int().min(0).max(200),
  infants: z.coerce.number().int().min(0).max(200).default(0),
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Describe each line").max(300),
        detail: z.string().trim().max(300).nullable().optional().transform((v) => v || null),
        quantity: z.coerce.number().int().min(0).max(10_000),
        unitPrice: rupees,
      }),
    )
    .min(1, "Add at least one price line")
    .max(60),
  columns: quoteColumnsSchema.nullable().optional(),
  discount: rupees.default(0),
  deposit: rupees.nullable().optional(),
  inclusions: z.array(z.string().trim().min(1).max(200)).max(40).default([]),
  itinerary: z
    .array(z.object({ day: z.string().trim().min(1, "Give each itinerary day a label").max(30), title: z.string().trim().min(1, "Give each itinerary day a title").max(120), description: z.string().trim().max(1000).default("") }))
    .max(60)
    .default([]),
  hotels: z
    .array(z.object({ city: z.string().trim().min(1, "Give each hotel a city").max(60), name: z.string().trim().min(1, "Give each hotel a name").max(120), detail: z.string().trim().max(200).nullable().default(null) }))
    .max(12)
    .default([]),
  flights: z.array(flightLegSchema).max(10).default([]),
  /** Prices include GST (shown on the quote and the booking's invoice). */
  gstEnabled: z.boolean().default(false),
  /** TCS is added on the booking. */
  tcsEnabled: z.boolean().default(false),
  message: optionalText(2000),
  validUntil: optionalDate,
});
export type QuoteInput = z.input<typeof quoteInputSchema>;

export type PublicQuote = {
  reference: string;
  status: QuoteStatus;
  kind: QuoteKind;
  title: string;
  customerName: string;
  customerPhone: string;
  /** When it was sent (or created, for a draft). */
  issuedAt: string;
  travelMonth: string | null;
  departure: { title: string; startDate: string; endDate: string | null } | null;
  adults: number;
  children: number;
  infants: number;
  items: QuoteItem[];
  columns: QuoteColumns;
  discount: number;
  total: number;
  deposit: number | null;
  inclusions: string[];
  itinerary: ItineraryDay[];
  hotels: QuoteHotel[];
  flights: FlightLeg[];
  /** GST rate (%) when the quote says prices include GST. */
  gstRate: number | null;
  /** TCS rate (%) when TCS is added on the booking. */
  tcsRate: number | null;
  message: string | null;
  validUntil: string | null;
  /** After acceptance: the booking page where they pay. */
  bookingLink: string | null;
};

// ---------------- Feedback ----------------

export type PublicFeedbackInfo = { reference: string; name: string; packageTitle: string; submitted: boolean; googleReviewUrl: string | null };

export const feedbackInputSchema = z.object({
  token: z.string().min(10).max(100),
  rating: z.coerce.number().int().min(1, "Choose a rating").max(5),
  comment: optionalText(2000),
  canPublish: z.boolean().default(false),
});

// ---------------- Reviews (shown on the website) ----------------

export type PublicReview = { id: number; name: string; location: string | null; trip: string | null; rating: number; body: string };

export type AdminReview = PublicReview & { published: boolean; sortOrder: number; fromFeedback: boolean; createdAt: string };

export const reviewInputSchema = z.object({
  name: z.string().trim().min(2, "Add the customer's name").max(60),
  location: optionalText(60),
  trip: optionalText(80),
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().trim().min(10, "Add the review text").max(600, "Keep it under 600 characters so it fits the card"),
  published: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type ReviewInput = z.input<typeof reviewInputSchema>;

// ---------------- Settings ----------------

export const settingsSchema = z.object({
  legalName: z.string().trim().min(2).max(160),
  address: z.string().trim().max(400),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^[0-9A-Z]{15}$/, "A GSTIN is 15 letters and numbers"),
  invoicePrefix: z.string().trim().max(12),
  /** SAC code printed on invoices unless a booking sets its own (998555: tour operator services). */
  sacCode: z.string().trim().regex(/^\d{4,8}$/, "A SAC code is 4 to 8 digits"),
  /** GST rate on tour packages, percent. Prices in the CRM always include it. */
  gstRate: z.coerce.number().min(0).max(28),
  /** TCS on overseas tour packages, percent; collected on top of the price. */
  tcsRate: z.coerce.number().min(0).max(20),
  tcsCategories: z.array(z.enum(categorySlugs)),
  bankDetails: z.string().trim().max(600),
  /** Printed on invoices, one per line; "LABEL: text" lines show the label in its own column. */
  invoiceTerms: z.string().trim().max(2000),
  googleReviewUrl: z.union([z.url("Paste the full review link").trim().max(500), z.literal("")]),
  referralOffer: z.string().trim().max(200),
  /** Email customers before an instalment is due and when it's overdue. */
  instalmentReminders: z.boolean(),
  /** Email the owner each morning: follow-ups due, payments due, passports to fix. */
  dailyDigest: z.boolean(),
  /** Email the feedback request when a booking is marked completed. */
  feedbackRequests: z.boolean(),
  /** Give each new website lead to a sales person (the one with the fewest open leads). */
  autoAssignLeads: z.boolean(),
  /** Thank the customer by email as soon as they enquire. */
  autoAcknowledge: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = {
  legalName: "Dilruba Travels Of India Pvt Ltd",
  address: "Shop 3A, Building No 5B, Baliga Nagar, Jasmine Mill Road, Mahim East, Mumbai 400017",
  gstin: "",
  invoicePrefix: "DT/",
  sacCode: "998555",
  gstRate: 5,
  // Budget 2026: flat 2% TCS on overseas tour packages from 1 April 2026. Check with your CA.
  tcsRate: 2,
  tcsCategories: categorySlugs.filter((c) => c !== "domestic"),
  bankDetails: [
    "Account Name: DILRUBA TRAVELS OF INDIA PVT LTD",
    "Bank Name: Axis Bank (Jogeshwari West Branch)",
    "Account No: 923020038443202",
    "IFSC Code: UTIB0002171 (Current Account)",
  ].join("\n"),
  invoiceTerms: [
    "IMP: All cases and disputes are subject to Mumbai jurisdiction.",
    "DEPOSIT: The booking amount is non-refundable upon cancellation.",
    "BALANCE: The full balance must be cleared at least 12 days before departure.",
    "PASSPORT: Passports must be valid for at least 6 months from the date of travel.",
    "AIRLINES: The agency is not liable for airline schedule changes or war conditions.",
    "VERY IMP.: Kindly check all details carefully to avoid unnecessary complications.",
  ].join("\n"),
  googleReviewUrl: "",
  referralOffer: "",
  instalmentReminders: true,
  dailyDigest: true,
  feedbackRequests: true,
  autoAssignLeads: true,
  autoAcknowledge: true,
};

// ---------------- Invoices ----------------

export type InvoiceData = {
  /** Null until "Issue invoice" gives it a number (numbers never change or get reused). */
  number: string | null;
  /** This booking's SAC code, or the default from Settings. */
  sacCode: string;
  /** True when the booking has its own SAC code instead of the default. */
  sacOverridden: boolean;
  date: string | null;
  seller: { legalName: string; address: string; gstin: string; bankDetails: string; terms: string; phone: string; email: string };
  buyer: { name: string; phone: string; email: string | null };
  booking: { reference: string; packageTitle: string; travelMonth: string | null; departure: string | null; adults: number; children: number; infants: number; roomType: RoomType | null };
  travellers: { name: string; type: "Adult" | "Child" | "Infant"; passport: string | null; nationality: string; room: RoomType | null }[];
  /** What the price is made of (incl. GST): the accepted quote's lines, or the package per person. */
  items: { description: string; quantity: number; rate: number; amount: number }[];
  /** Package price including GST. */
  packagePrice: number;
  /** GST included in the package price; null when no GSTIN is set (then it's a plain receipt). */
  gst: { rate: number; taxable: number; tax: number } | null;
  tcs: { rate: number; amount: number } | null;
  total: number;
  paid: number;
  balance: number;
  payments: { date: string; method: string; amount: number; reference: string | null }[];
};

/** Rupees in words, Indian style: 9550 → "Nine Thousand Five Hundred And Fifty Only". */
export function rupeesInWords(paise: number) {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const under100 = (n: number) => (n < 20 ? ones[n]! : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`);
  const under1000 = (n: number) => {
    const h = Math.floor(n / 100);
    const rest = n % 100;
    return [h ? `${ones[h]} Hundred` : "", rest ? under100(rest) : ""].filter(Boolean).join(" And ");
  };
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  if (rupees === 0 && p === 0) return "Zero Only";
  const parts: string[] = [];
  let n = rupees;
  for (const [size, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]] as const) {
    const chunk = Math.floor(n / size);
    if (chunk) parts.push(`${chunk >= 100 ? under1000(chunk) : under100(chunk)} ${name}`);
    n %= size;
  }
  if (n) parts.push(parts.length && n < 100 ? `And ${under100(n)}` : under1000(n));
  return `${parts.join(" ")}${p ? ` And ${under100(p)} Paise` : ""} Only`.trim();
}

/** Splits a GST-inclusive price into taxable value and tax (paise). */
export function splitGst(inclusive: number, rate: number) {
  const taxable = Math.round(inclusive / (1 + rate / 100));
  return { taxable, tax: inclusive - taxable };
}

/** Indian financial year for a date: 2026-05-10 → "2026-27". */
export function financialYear(date: string) {
  const [y, m] = date.split("-").map(Number);
  const start = m! >= 4 ? y! : y! - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

// ---------------- Reports & lists ----------------

export type Reports = {
  range: { from: string; to: string };
  /** Leads received in the range, by where they are now. */
  funnel: { leads: number; byStatus: Record<LeadStatus, number> };
  bySource: { source: string; leads: number; converted: number }[];
  lostReasons: { reason: string; count: number }[];
  byStaff: { name: string; leads: number; converted: number }[];
  revenueByMonth: { month: string; received: number; bookings: number }[];
  byCategory: { category: string; bookings: number; sales: number; costs: number }[];
  quotes: { sent: number; accepted: number; declined: number; acceptedValue: number };
  feedback: { count: number; average: number | null };
  repeatCustomers: number;
  referredLeads: number;
  /** Every payment received (or refunded) between the chosen dates, newest first. */
  payments: ReportPayment[];
  /** What those payments add up to, refunds taken off. */
  receivedInRange: number;
};

export type ReportPayment = {
  id: number;
  paidAt: string;
  bookingId: number;
  reference: string;
  customerName: string;
  /** Refunds are negative. */
  amount: number;
  method: string;
  note: string | null;
};

export const audienceSegments = {
  travelled: "Travelled with us",
  enquired: "Enquired but never booked",
  all: "Everyone",
} as const;
export type AudienceSegment = keyof typeof audienceSegments;

export type AudienceRow = {
  customerId: number;
  name: string;
  phone: string;
  email: string | null;
  bookings: number;
  lastTrip: string | null;
  lastTravelMonth: string | null;
  totalPaid: number;
  referralCode: string | null;
};

/** Which outside services are connected (keys live on the server; only on/off is shown). */
export type IntegrationStatus = { email: boolean; onlinePayments: boolean };
