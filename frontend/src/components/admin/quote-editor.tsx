"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { formatINR } from "@dilruba/shared/booking";
import type { AdminPackage } from "@dilruba/shared/catalog";
import type { AdminCustomer, AdminLeadDetail, Paged } from "@dilruba/shared/crm";
import { cityLabel, defaultQuoteColumns, formatDay, mainHotelCities, quoteKindLabels, quoteKinds, roomTypeLabels, roomTypes, todayIST, type AdminDeparture, type AdminHotel, type AdminProduct, type AdminQuote, type ItineraryDay, type QuoteHotel, type QuoteColumns, type QuoteInput, type QuoteKind, type RoomType } from "@dilruba/shared/ops";
import type { FlightLeg } from "@dilruba/shared/catalog";
import { FlightsEditor, filledFlights } from "./flights-editor";
import { adminFetch, useAction, useAdminData } from "@/lib/admin-api";
import { Card, ErrorBox } from "./ui";

type Line = { label: string; detail: string; quantity: string; unitPrice: string };

const addDays = (days: number) => new Date(Date.parse(`${todayIST()}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const rupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));

/**
 * Create or edit a quote. A new quote starts from the lead (customer, package, dates, people) and
 * picking a package fills the title, inclusions and a first price line. With room prices on the
 * package, the room sharing choice sets that line's price (quad, triple, double or single).
 */
export function QuoteEditor({ quote, lead, onSaved }: { quote?: AdminQuote; lead?: AdminLeadDetail; onSaved?: (q: AdminQuote) => void }) {
  const router = useRouter();
  const action = useAction();
  const { data: packages } = useAdminData<AdminPackage[]>("/packages");

  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(
    quote ? { id: quote.customer.id, name: quote.customer.name } : lead ? { id: lead.customer.id, name: lead.customer.name } : null,
  );
  // Umrah and Turkey quotes start from one of those packages; Custom is built line by line.
  const [kind, setKind] = useState<QuoteKind>(quote?.kind ?? (/umrah/i.test(lead?.service ?? "") ? "umrah" : /turkey/i.test(lead?.service ?? "") ? "turkey" : "custom"));
  // A product picked under "Quote for" (Visa, Air ticket, Holidays…): a custom quote for it.
  const [service, setService] = useState<string | null>(quote?.service ?? null);
  const [packageId, setPackageId] = useState<number | "">(quote?.packageId ?? "");
  const [departureId, setDepartureId] = useState<number | "">(quote?.departureId ?? "");
  const [title, setTitle] = useState(quote?.title ?? lead?.packageName ?? "");
  const [travelMonth, setTravelMonth] = useState(quote?.travelMonth ?? (lead?.travelMonth && /^\d{4}-\d{2}$/.test(lead.travelMonth) ? lead.travelMonth : ""));
  const [adults, setAdults] = useState(String(quote?.adults ?? lead?.travellers ?? 2));
  const [children, setChildren] = useState(String(quote?.children ?? 0));
  const [infants, setInfants] = useState(String(quote?.infants ?? 0));
  const [flights, setFlights] = useState<FlightLeg[]>(quote?.flights ?? []);
  const [lines, setLines] = useState<Line[]>(
    quote?.items.map((i) => ({ label: i.label, detail: i.detail ?? "", quantity: String(i.quantity), unitPrice: rupees(i.unitPrice) })) ?? [{ label: "Package per person", detail: "", quantity: String(lead?.travellers ?? 2), unitPrice: "" }],
  );
  const [columns, setColumns] = useState<QuoteColumns>(quote?.columns ?? defaultQuoteColumns);
  const [renaming, setRenaming] = useState(false);
  const { data: products } = useAdminData<AdminProduct[]>("/products");
  const [discount, setDiscount] = useState(rupees(quote?.discount) || "0");
  const [deposit, setDeposit] = useState(rupees(quote?.deposit));
  const [validUntil, setValidUntil] = useState(quote?.validUntil ?? addDays(7));
  const [inclusions, setInclusions] = useState((quote?.inclusions ?? []).join("\n"));
  const [message, setMessage] = useState(quote?.message ?? "");
  const [gstEnabled, setGstEnabled] = useState(quote?.gstEnabled ?? false);
  const [tcsEnabled, setTcsEnabled] = useState(quote?.tcsEnabled ?? false);
  const [itinerary, setItinerary] = useState<ItineraryDay[]>(quote?.itinerary ?? []);
  const [itineraryFrom, setItineraryFrom] = useState<number | "">(quote?.packageId ?? "");
  const [hotels, setHotels] = useState<QuoteHotel[]>(() => (quote?.hotels ?? []).map((h) => ({ ...h, city: cityLabel(h.city) })));
  const { data: hotelList } = useAdminData<AdminHotel[]>("/hotels");

  const pkg = packages?.find((x) => x.id === packageId);
  // Custom quotes may still start from any package (Hajj, Iraq…), it's just optional.
  const packageChoices = packages?.filter((p) => kind === "custom" || p.category === kind) ?? [];
  const pricedRooms = roomTypes.filter((room) => pkg?.roomPrices?.[room] != null);
  const [roomType, setRoomType] = useState<RoomType | "">("");

  const { data: departures } = useAdminData<AdminDeparture[]>(packageId ? `/departures?package=${packageId}` : null);

  const total = useMemo(() => {
    const sum = lines.reduce((s, l) => s + (l.quantity === "" ? 1 : Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);
    return Math.max(0, sum - (Number(discount) || 0));
  }, [lines, discount]);

  /** The first price line: the package at the chosen room sharing's price (or its starting price). */
  function packageLine(p: AdminPackage, room: RoomType | ""): Line {
    const price = (room && p.roomPrices?.[room]) || p.startingPrice;
    const sharing = room ? roomTypeLabels[room] : p.sharing;
    return { label: `${p.title}${sharing ? ` – ${sharing}` : ""}, per person`, detail: lines[0]?.detail ?? "", quantity: lines[0]?.quantity || adults, unitPrice: price ? String(price) : "" };
  }

  function choosePackage(id: number | "") {
    setPackageId(id);
    setDepartureId("");
    const p = packages?.find((x) => x.id === id);
    if (!p) return setRoomType("");
    setTitle(p.title);
    setInclusions(p.inclusions.join("\n"));
    setItineraryFrom(p.id);
    if (itinerary.length === 0) setItinerary(p.itinerary.map((d) => ({ ...d })));
    if (filledFlights(flights).length === 0 && p.flights?.length) setFlights(p.flights.map((f) => ({ ...f })));
    const room = roomTypes.find((r) => p.roomPrices?.[r] != null) ?? "";
    setRoomType(room);
    // Only fill the price line if staff haven't started pricing yet.
    if (lines.length === 1 && !lines[0]!.unitPrice) setLines([packageLine(p, room)]);
  }

  function chooseKind(next: QuoteKind) {
    setKind(next);
    setService(null);
    // A package from the other kind no longer fits.
    if (pkg && next !== "custom" && pkg.category !== next) choosePackage("");
  }

  function chooseRoom(room: RoomType | "") {
    setRoomType(room);
    if (pkg) setLines((ls) => [packageLine(pkg, room), ...ls.slice(1)]);
  }

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  /** A product's price and details, for a new line or one being typed. */
  const productLine = (p: AdminProduct): Line => ({ label: p.name, detail: p.detail ?? "", quantity: adults || "1", unitPrice: p.price == null ? "" : String(p.price / 100) });

  function typeLabel(i: number, label: string) {
    const p = products?.find((x) => x.name.toLowerCase() === label.trim().toLowerCase());
    const l = lines[i]!;
    // Picking a product from the suggestions fills its price and details, unless already written.
    if (p) setLine(i, { label, unitPrice: l.unitPrice || (p.price == null ? "" : String(p.price / 100)), detail: l.detail || p.detail || "" });
    else setLine(i, { label });
  }

  /** "Quote for" a product: a custom quote titled and priced from it (all still editable). */
  function chooseProduct(p: AdminProduct) {
    setKind("custom");
    setService(p.name);
    if (pkg) choosePackage("");
    if (!title.trim() || title === service) setTitle(p.name);
    // Replace the untouched starter line; otherwise keep what's written and add the product.
    setLines((ls) => {
      const untouched = ls.length === 1 && !ls[0]!.unitPrice && (!ls[0]!.label.trim() || ls[0]!.label === "Package per person" || ls[0]!.label === service);
      if (untouched) return [productLine(p)];
      return ls.some((l) => l.label === p.name) ? ls : [...ls, productLine(p)];
    });
  }

  function chooseFor(value: string) {
    if (value.startsWith("product:")) {
      const p = products?.find((x) => String(x.id) === value.slice(8));
      if (p) chooseProduct(p);
    } else chooseKind(value as QuoteKind);
  }

  const forValue = service ? `product:${products?.find((p) => p.name === service)?.id ?? "kept"}` : kind;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!customer) return action.setError("Choose the customer first");
    const body: QuoteInput = {
      leadId: quote?.leadId ?? lead?.id ?? null,
      customerId: customer.id,
      packageId: packageId || null,
      departureId: departureId || null,
      title,
      travelMonth,
      kind,
      service: service ?? "",
      adults: Number(adults),
      children: Number(children),
      infants: Number(infants) || 0,
      items: lines.map((l) => ({ label: l.label, detail: l.detail.trim() || null, quantity: l.quantity === "" ? 1 : Number(l.quantity), unitPrice: Number(l.unitPrice) || 0 })),
      columns,
      discount: Number(discount) || 0,
      deposit: deposit === "" ? null : Number(deposit),
      inclusions: inclusions.split("\n").map((s) => s.trim()).filter(Boolean),
      itinerary: itinerary.filter((d) => d.day.trim() || d.title.trim() || d.description.trim()),
      hotels: hotels.filter((h) => h.name.trim()).map((h) => ({ city: h.city.trim() || "Hotel", name: h.name.trim(), detail: h.detail?.trim() || null })),
      flights: filledFlights(flights),
      gstEnabled,
      tcsEnabled,
      message: message.trim(),
      validUntil,
    };
    const saved = await action.run(() => adminFetch<AdminQuote>(quote ? `/quotes/${quote.id}` : "/quotes", { method: quote ? "PUT" : "POST", body }));
    if (!saved) return;
    if (quote) onSaved?.(saved);
    else router.replace(`/admin/quotes/${saved.id}`);
  }

  return (
    <form onSubmit={save} className="space-y-6">
      {action.error && <ErrorBox message={action.error} />}
      <Card title="Trip">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="label">Customer</p>
            {customer ? (
              <p className="flex items-center gap-3 text-sm font-medium">
                {customer.name}
                {!quote && !lead && (
                  <button type="button" onClick={() => setCustomer(null)} className="text-xs font-normal text-brand">Change</button>
                )}
              </p>
            ) : (
              <CustomerPicker onPick={setCustomer} />
            )}
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="q-kind" className="label">Quote for</label>
              <Link href="/admin/products" className="text-xs text-muted hover:text-brand">Manage products</Link>
            </div>
            <select id="q-kind" value={forValue} onChange={(e) => chooseFor(e.target.value)} className="field appearance-none">
              <optgroup label="Packages">
                {quoteKinds.map((k) => <option key={k} value={k}>{quoteKindLabels[k]}</option>)}
              </optgroup>
              <optgroup label={products?.length ? "Products" : "Products (add them under Quotes → Products)"}>
                {service && !products?.some((p) => p.name === service) && <option value="product:kept">{service}</option>}
                {products?.map((p) => <option key={p.id} value={`product:${p.id}`}>{p.name}{p.price != null ? ` — ${formatINR(p.price)}` : ""}</option>)}
              </optgroup>
            </select>
            {service ? (
              <p className="mt-1 text-xs text-muted">Quote for {service}: its price is filled in below. Change anything, add more lines, hotels or flights as needed.</p>
            ) : (
              kind === "custom" && <p className="mt-1 text-xs text-muted">Write your own title, prices, hotels, flights and itinerary below. Starting from a package is optional.</p>
            )}
          </div>
          <div>
            <label htmlFor="q-package" className="label">{kind === "custom" ? "Start from a package" : `${quoteKindLabels[kind]} package`} <span className="font-normal text-muted">(optional)</span></label>
            <select id="q-package" value={packageId} onChange={(e) => choosePackage(e.target.value ? Number(e.target.value) : "")} className="field appearance-none">
              <option value="">{kind === "custom" ? "No package: fully custom" : "Choose a package…"}</option>
              {pkg && !packageChoices.includes(pkg) && <option value={pkg.id}>{pkg.title}</option>}
              {packageChoices.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="q-departure" className="label">Group date <span className="font-normal text-muted">(optional)</span></label>
            <select id="q-departure" value={departureId} disabled={!packageId} onChange={(e) => setDepartureId(e.target.value ? Number(e.target.value) : "")} className="field appearance-none disabled:opacity-50">
              <option value="">{packageId ? (departures?.length ? "No fixed date" : "No upcoming dates") : "Pick a package first"}</option>
              {departures?.map((d) => (
                <option key={d.id} value={d.id} disabled={d.status === "closed"}>
                  {d.title} · {formatDay(d.startDate)} · {Math.max(0, d.seats - d.booked)} seats left
                </option>
              ))}
            </select>
          </div>
          {pricedRooms.length > 0 && (
            <div className="sm:col-span-2">
              <label htmlFor="q-room" className="label">Room sharing</label>
              <select id="q-room" value={roomType} onChange={(e) => chooseRoom(e.target.value as RoomType | "")} className="field appearance-none">
                <option value="">{quote ? "Keep the price lines as they are" : "Starting price"}</option>
                {roomTypes.map((room) => (
                  <option key={room} value={room} disabled={pkg?.roomPrices?.[room] == null}>
                    {roomTypeLabels[room]} — {pkg?.roomPrices?.[room] != null ? `${formatINR(pkg.roomPrices[room]! * 100)} / person` : "no price set"}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">Sets the price of the first line below. Add more lines for mixed rooms (e.g. 2 quad + 2 double).</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <label htmlFor="q-title" className="label">Quote title</label>
            <input id="q-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} placeholder="e.g. 15-day Economy Umrah, Ramadan 2027" className="field" />
          </div>
          <div>
            <label htmlFor="q-month" className="label">Travel month</label>
            <input id="q-month" type="month" value={travelMonth} onChange={(e) => setTravelMonth(e.target.value)} className="field" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="q-adults" className="label">Adults</label>
              <input id="q-adults" type="number" min="1" max="200" value={adults} onChange={(e) => setAdults(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="q-children" className="label">Children</label>
              <input id="q-children" type="number" min="0" max="200" value={children} onChange={(e) => setChildren(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="q-infants" className="label">Infants</label>
              <input id="q-infants" type="number" min="0" max="200" value={infants} onChange={(e) => setInfants(e.target.value)} className="field" />
            </div>
          </div>
        </div>
      </Card>

      <Card title="Price">
        <div className="space-y-3">
          <datalist id="q-products">{products?.map((p) => <option key={p.id} value={p.name}>{[p.category, p.price != null && formatINR(p.price)].filter(Boolean).join(" · ")}</option>)}</datalist>
          {renaming && (
            <div className="grid gap-2 rounded-xl bg-sand p-3 sm:grid-cols-5">
              {(Object.keys(defaultQuoteColumns) as (keyof QuoteColumns)[]).map((k) => (
                <div key={k}>
                  <label htmlFor={`q-col-${k}`} className="text-xs text-muted">Heading for “{defaultQuoteColumns[k]}”</label>
                  <input id={`q-col-${k}`} value={columns[k]} onChange={(e) => setColumns((c) => ({ ...c, [k]: e.target.value }))} placeholder={defaultQuoteColumns[k]} maxLength={40} className="field mt-1 bg-white !px-3 !py-2 text-sm" />
                </div>
              ))}
              <p className="text-xs text-muted sm:col-span-5">These headings show on the quote page and the PDF. Leave one blank for the usual heading.</p>
            </div>
          )}
          <div className="hidden grid-cols-[1.3fr_1fr_70px_120px_110px_36px] gap-2 text-xs uppercase tracking-wide text-muted md:grid">
            <span>{columns.item || defaultQuoteColumns.item}</span>
            <span>{columns.detail || defaultQuoteColumns.detail} <span className="normal-case">(optional)</span></span>
            <span>{columns.quantity || defaultQuoteColumns.quantity}</span>
            <span>{columns.price || defaultQuoteColumns.price} (₹)</span>
            <span className="text-right">{columns.amount || defaultQuoteColumns.amount}</span>
            <span />
          </div>
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 md:grid-cols-[1.3fr_1fr_70px_120px_110px_36px] md:items-start md:border-0 md:p-0">
              <input aria-label={columns.item || "Description"} list="q-products" value={l.label} onChange={(e) => typeLabel(i, e.target.value)} required maxLength={300} placeholder="Anything: Umrah visa, air ticket, quad room…" className="field col-span-2 md:col-span-1" />
              <textarea aria-label={columns.detail || "Details"} value={l.detail} onChange={(e) => setLine(i, { detail: e.target.value })} rows={1} maxLength={300} placeholder="Dates, PNR, room, notes…" className="field col-span-2 resize-y md:col-span-1" />
              <input aria-label={columns.quantity || "Quantity"} type="number" min="0" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} placeholder="1" className="field" />
              <input aria-label={`${columns.price || "Price each"} in rupees`} type="number" min="0" step="any" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} placeholder="0" className="field" />
              <span className="self-center text-sm font-semibold md:pt-3 md:text-right">{formatINR((l.quantity === "" ? 1 : Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * 100)}</span>
              <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length === 1} className="justify-self-end rounded-full p-2 text-muted hover:bg-sand hover:text-brand disabled:opacity-30" aria-label="Remove line">
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="button" onClick={() => setLines((ls) => [...ls, { label: "", detail: "", quantity: "1", unitPrice: "" }])} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand">
              <Plus className="size-4" aria-hidden /> Add a line
            </button>
            <button type="button" onClick={() => setRenaming((r) => !r)} className="text-sm text-muted hover:text-brand">{renaming ? "Done renaming" : "Rename columns"}</button>
          </div>
          <p className="text-xs text-muted">Write anything in any line. Price can be left blank (₹0) for included items; quantity blank counts as 1.</p>
        </div>
        <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
          <div>
            <label htmlFor="q-discount" className="label">Discount (₹)</label>
            <input id="q-discount" type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="q-deposit" className="label">Deposit to confirm (₹)</label>
            <input id="q-deposit" type="number" min="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="Optional" className="field" />
          </div>
          <div>
            <label htmlFor="q-valid" className="label">Valid until</label>
            <input id="q-valid" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="field" />
          </div>
        </div>
        <p className="mt-4 text-right text-lg">Total <strong className="font-display text-2xl">{formatINR(total * 100)}</strong></p>
        <div className="mt-4 flex flex-wrap justify-end gap-x-6 gap-y-2 border-t border-line pt-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} className="size-4 accent-[var(--color-brand)]" /> Prices include GST
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={tcsEnabled} onChange={(e) => setTcsEnabled(e.target.checked)} className="size-4 accent-[var(--color-brand)]" /> Add TCS on the booking
          </label>
        </div>
        <p className="mt-1 text-right text-xs text-muted">
          {gstEnabled || tcsEnabled
            ? [gstEnabled && "The quote says prices include GST", tcsEnabled && "TCS (rate in Settings) is added when it becomes a booking"].filter(Boolean).join(". ") + "."
            : "Unticked: the quote and booking say nothing about GST or TCS."}
        </p>
      </Card>

      <Card title="Hotels">
        <HotelRows hotels={hotels} onChange={setHotels} saved={hotelList ?? []} />
        <p className="mt-2 text-xs text-muted">
          Any city and any hotel. Typing a name offers the hotels saved on the <Link href="/admin/hotels" className="text-brand hover:underline">Hotels</Link> page.
        </p>
      </Card>

      <Card title="Flights">
        <FlightsEditor idPrefix="q-flight" flights={flights} onChange={setFlights} />
        <p className="mt-2 text-xs text-muted">Filled in from the package when it has flight details; change them for this quote as needed.</p>
      </Card>

      <Card title="What the customer sees">
        <div className="grid gap-4">
          <div>
            <label htmlFor="q-inclusions" className="label">Included (one per line)</label>
            <textarea id="q-inclusions" rows={6} value={inclusions} onChange={(e) => setInclusions(e.target.value)} placeholder={"Return flights from Mumbai\nUmrah visa\nHotel 300m from Haram"} className="field" />
          </div>
          <ItineraryEditor days={itinerary} onChange={setItinerary} packages={packages ?? []} from={itineraryFrom} onFrom={setItineraryFrom} />
          <div>
            <label htmlFor="q-message" className="label">Personal message <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="q-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Hotel names, flight timings, anything special about this offer…" className="field" />
          </div>
        </div>
      </Card>

      <button type="submit" disabled={action.busy} className="btn btn-primary disabled:opacity-60">
        {action.busy && <Loader2 className="size-4 animate-spin" aria-hidden />} {quote ? "Save changes" : "Save draft"}
      </button>
    </form>
  );
}

/** Hotels on the quote: any city and any hotel, with saved hotels offered as you type. */
function HotelRows({ hotels, onChange, saved }: { hotels: QuoteHotel[]; onChange: (hotels: QuoteHotel[]) => void; saved: AdminHotel[] }) {
  const set = (i: number, patch: Partial<QuoteHotel>) => onChange(hotels.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  const cities = [...new Set([...mainHotelCities, ...saved.map((h) => cityLabel(h.city))])];
  return (
    <div>
      <datalist id="q-hotel-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      {hotels.length === 0 ? (
        <p className="text-sm text-muted">No hotels on this quote yet.</p>
      ) : (
        <ol className="space-y-3">
          {hotels.map((h, i) => {
            const options = saved.filter((o) => cityLabel(o.city).toLowerCase() === h.city.trim().toLowerCase());
            return (
              <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[160px_1fr_1fr_auto]">
                <div>
                  <label htmlFor={`q-hotel-${i}-city`} className="text-xs text-muted">City</label>
                  <input id={`q-hotel-${i}-city`} list="q-hotel-cities" value={h.city} onChange={(e) => set(i, { city: e.target.value })} placeholder="Makkah" maxLength={60} className="field !px-3 !py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor={`q-hotel-${i}-name`} className="text-xs text-muted">Hotel</label>
                  <input
                    id={`q-hotel-${i}-name`}
                    list={`q-hotel-${i}-names`}
                    value={h.name}
                    onChange={(e) => {
                      const match = options.find((o) => o.name === e.target.value);
                      set(i, { name: e.target.value, ...(match && !h.detail ? { detail: match.detail } : {}) });
                    }}
                    placeholder="Hotel name"
                    maxLength={120}
                    className="field !px-3 !py-2 text-sm"
                  />
                  <datalist id={`q-hotel-${i}-names`}>{options.map((o) => <option key={o.id} value={o.name}>{o.detail ?? ""}</option>)}</datalist>
                </div>
                <div>
                  <label htmlFor={`q-hotel-${i}-detail`} className="text-xs text-muted">Distance / details</label>
                  <input id={`q-hotel-${i}-detail`} value={h.detail ?? ""} onChange={(e) => set(i, { detail: e.target.value })} placeholder="650 m from the Haram" maxLength={200} className="field !px-3 !py-2 text-sm" />
                </div>
                <button type="button" onClick={() => onChange(hotels.filter((_, j) => j !== i))} aria-label={`Remove ${h.name || "hotel"}`} className="self-end justify-self-end rounded-md p-2 text-muted hover:text-brand">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <button type="button" onClick={() => onChange([...hotels, { city: hotels.length === 0 ? "Makkah" : hotels.length === 1 ? "Madinah" : "", name: "", detail: null }])} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand">
          <Plus className="size-4" aria-hidden /> Add a hotel
        </button>
      </div>
    </div>
  );
}

/** Day-by-day plan: copied from a website package, then edited freely, or written from scratch. */
function ItineraryEditor({
  days,
  onChange,
  packages,
  from,
  onFrom,
}: {
  days: ItineraryDay[];
  onChange: (days: ItineraryDay[]) => void;
  packages: AdminPackage[];
  from: number | "";
  onFrom: (id: number | "") => void;
}) {
  const set = (i: number, patch: Partial<ItineraryDay>) => onChange(days.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const source = packages.find((p) => p.id === from);
  return (
    <div>
      <p className="label">Itinerary</p>
      <div className="flex flex-col gap-2 rounded-xl bg-sand p-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="q-itin-from" className="text-xs text-muted">Use the itinerary of a website package</label>
          <select id="q-itin-from" value={from} onChange={(e) => onFrom(e.target.value ? Number(e.target.value) : "")} className="field mt-1 appearance-none bg-white">
            <option value="">Choose a package…</option>
            {packages.filter((p) => p.itinerary.length > 0).map((p) => (
              <option key={p.id} value={p.id}>{p.title} ({p.itinerary.length} days)</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={!source}
          onClick={() => {
            if (!source) return;
            if (days.length && !window.confirm(`Replace the itinerary below with ${source.title}'s?`)) return;
            onChange(source.itinerary.map((d) => ({ ...d })));
          }}
          className="btn btn-outline shrink-0 bg-white !py-2 disabled:opacity-50"
        >
          Load itinerary
        </button>
      </div>
      {days.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No itinerary yet. Load one from a package above, or write your own.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {days.map((d, i) => (
            <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[130px_1fr_auto]">
              <input aria-label="Day" value={d.day} onChange={(e) => set(i, { day: e.target.value })} placeholder="Day 1" maxLength={30} className="field" />
              <input aria-label="Title" value={d.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Arrival Jeddah & hotel transfer" maxLength={120} className="field" />
              <button type="button" onClick={() => onChange(days.filter((_, j) => j !== i))} aria-label={`Remove ${d.day || "day"}`} className="justify-self-end rounded-md p-2 text-muted hover:text-brand">
                <Trash2 className="size-4" aria-hidden />
              </button>
              <textarea aria-label="What happens" value={d.description} onChange={(e) => set(i, { description: e.target.value })} rows={2} maxLength={1000} placeholder="What happens that day" className="field resize-none sm:col-span-3" />
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        onClick={() => onChange([...days, { day: `Day ${days.length + 1}`, title: "", description: "" }])}
        className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand"
      >
        <Plus className="size-4" aria-hidden /> Add a day
      </button>
    </div>
  );
}

function CustomerPicker({ onPick }: { onPick: (c: { id: number; name: string }) => void }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data } = useAdminData<Paged<AdminCustomer>>(search ? `/customers?q=${encodeURIComponent(search)}` : null);
  return (
    <div>
      <div className="flex gap-2">
        <label htmlFor="q-customer" className="sr-only">Find a customer</label>
        <input
          id="q-customer"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              setSearch(q.trim());
            }
          }}
          placeholder="Search name or phone"
          className="field"
        />
        <button type="button" onClick={() => setSearch(q.trim())} className="btn btn-outline !py-2">Find</button>
      </div>
      {search && data && (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
          {data.items.length === 0 && <li className="px-3 py-2 text-sm text-muted">No customer found. Add them as a lead first.</li>}
          {data.items.slice(0, 8).map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick({ id: c.id, name: c.name })} className="w-full px-3 py-2 text-left text-sm hover:bg-sand">
                <span className="font-medium">{c.name}</span> <span className="text-muted">{c.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
