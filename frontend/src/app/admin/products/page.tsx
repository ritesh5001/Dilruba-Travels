"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { formatINR } from "@dilruba/shared/booking";
import type { AdminProduct, ProductInput } from "@dilruba/shared/ops";
import { adminFetch, useAction, useAdminData } from "@/lib/admin-api";
import { QuoteTabs } from "@/components/admin/quote-tabs";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "@/components/admin/ui";
import { useCan } from "@/components/admin/shell";

/** Products added to quotes (visa, air ticket, insurance…), each with an optional default price. */
export default function ProductsPage() {
  const { data, setData, error, reload } = useAdminData<AdminProduct[]>("/products");
  const action = useAction();
  const can = useCan();
  const [editing, setEditing] = useState<number | null>(null);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const canWrite = can("quotes.write");

  async function save(body: ProductInput, id?: number) {
    const saved = await action.run(() => adminFetch<AdminProduct>(id ? `/products/${id}` : "/products", { method: id ? "PUT" : "POST", body }));
    if (saved && data) setData(id ? data.map((p) => (p.id === id ? saved : p)) : [...data, saved]);
    if (saved) setEditing(null);
    return !!saved;
  }

  function remove(p: AdminProduct) {
    if (!window.confirm(`Delete ${p.name}? Quotes already written with it keep it.`)) return;
    void action.run(async () => {
      await adminFetch(`/products/${p.id}`, { method: "DELETE" });
      setData(data!.filter((x) => x.id !== p.id));
    });
  }

  const groups = [...new Set(data.map((p) => p.category ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));

  return (
    <>
      <PageHeader title="Quotes" subtitle="What you sell besides packages: visa, air ticket, holidays, insurance… Each one shows under “Quote for” when you make a new quote." />
      <QuoteTabs />
      {action.error && <div className="mb-4"><ErrorBox message={action.error} /></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px] [&>*]:min-w-0">
        <Card title={`Products (${data.length})`}>
          {data.length === 0 ? (
            <Empty>No products yet. Add your first one, e.g. “Umrah visa” or “Air ticket Mumbai–Jeddah”.</Empty>
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <div key={g || "other"}>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">{g || (groups.length > 1 ? "Other" : "All products")}</p>
                  <ul className="mt-1 divide-y divide-line">
                    {data.filter((p) => (p.category ?? "") === g).map((p) =>
                      editing === p.id ? (
                        <li key={p.id} className="py-3">
                          <ProductForm initial={p} busy={action.busy} onSave={(body) => save(body, p.id)} onCancel={() => setEditing(null)} categories={groups} />
                        </li>
                      ) : (
                        <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="font-medium">{p.name}</p>
                            {p.detail && <p className="text-sm text-muted">{p.detail}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="mr-2 text-sm font-semibold">{p.price == null ? <span className="font-normal text-muted">No price</span> : formatINR(p.price)}</span>
                            {canWrite && (
                              <>
                                <button type="button" onClick={() => setEditing(p.id)} aria-label={`Edit ${p.name}`} className="rounded-md p-2 text-muted hover:bg-sand hover:text-ink">
                                  <Pencil className="size-4" aria-hidden />
                                </button>
                                <button type="button" disabled={action.busy} onClick={() => remove(p)} aria-label={`Delete ${p.name}`} className="rounded-md p-2 text-muted hover:bg-sand hover:text-brand disabled:opacity-50">
                                  <Trash2 className="size-4" aria-hidden />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
        {canWrite && (
          <Card title="Add a product">
            <ProductForm key={data.length} busy={action.busy} onSave={(body) => save(body)} categories={groups} />
          </Card>
        )}
      </div>
    </>
  );
}

function ProductForm({
  initial,
  busy,
  categories,
  onSave,
  onCancel,
}: {
  initial?: AdminProduct;
  busy: boolean;
  categories: string[];
  onSave: (body: ProductInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const id = (k: string) => `p-${initial?.id ?? "new"}-${k}`;
  const suggestions = [...new Set([...categories.filter(Boolean), "Visa", "Ticket", "Insurance", "Hotel", "Transport", "Forex"])];
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const price = String(f.get("price") ?? "").trim();
        const ok = await onSave({ name: String(f.get("name")), category: String(f.get("category")), price: price === "" ? null : Number(price), detail: String(f.get("detail")) });
        if (ok) form.reset();
      }}
      className="grid gap-3"
    >
      <div>
        <label htmlFor={id("name")} className="label">Product</label>
        <input id={id("name")} name="name" defaultValue={initial?.name} required minLength={2} maxLength={120} placeholder="e.g. Umrah visa" className="field" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={id("category")} className="label">Type <span className="font-normal text-muted">(optional)</span></label>
          <input id={id("category")} name="category" list={id("categories")} defaultValue={initial?.category ?? ""} maxLength={60} placeholder="Visa" className="field" />
          <datalist id={id("categories")}>{suggestions.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div>
          <label htmlFor={id("price")} className="label">Price (₹) <span className="font-normal text-muted">(optional)</span></label>
          <input id={id("price")} name="price" type="number" min="0" step="any" defaultValue={initial?.price == null ? "" : initial.price / 100} placeholder="e.g. 12000" className="field" />
        </div>
      </div>
      <div>
        <label htmlFor={id("detail")} className="label">Details <span className="font-normal text-muted">(optional)</span></label>
        <input id={id("detail")} name="detail" defaultValue={initial?.detail ?? ""} maxLength={200} placeholder="e.g. 30 days, single entry" className="field" />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn btn-primary !py-2 disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : !initial && <Plus className="size-4" aria-hidden />} {initial ? "Save" : "Add product"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-outline !py-2">Cancel</button>}
      </div>
    </form>
  );
}
