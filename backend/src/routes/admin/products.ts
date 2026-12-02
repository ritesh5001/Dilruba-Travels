import { productInputSchema, type AdminProduct } from "@dilruba/shared/ops";
import { Router } from "express";
import { db } from "../../db/index.ts";
import type { ProductTable } from "../../db/schema.ts";
import { parseBody, parseId } from "../../lib/util.ts";

// Products added to quotes (visa, air ticket, insurance…). A quote copies the name and price into
// its own line, so editing or deleting a product never changes a quote already written.
export const productsRouter = Router();

const columns = ["id", "name", "category", "price", "detail"] as const;
const toProduct = (p: Pick<ProductTable, "name" | "category" | "price" | "detail"> & { id: number }): AdminProduct => ({ id: p.id, name: p.name, category: p.category, price: p.price, detail: p.detail });
const values = (d: { name: string; category: string | null; price: number | null; detail: string | null }) => ({
  name: d.name,
  category: d.category,
  price: d.price == null ? null : Math.round(d.price * 100),
  detail: d.detail,
});

productsRouter.get("/", async (_req, res) => {
  const rows = await db.selectFrom("products").select(columns).orderBy("category").orderBy("name").execute();
  res.json(rows.map(toProduct));
});

productsRouter.post("/", async (req, res) => {
  const data = parseBody(productInputSchema, req.body, res);
  if (!data) return;
  const row = await db.insertInto("products").values(values(data)).returning(columns).executeTakeFirstOrThrow();
  res.status(201).json(toProduct(row));
});

productsRouter.put("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  const data = parseBody(productInputSchema, req.body, res);
  if (!id || !data) return;
  const row = await db.updateTable("products").set(values(data)).where("id", "=", id).returning(columns).executeTakeFirst();
  if (!row) return void res.status(404).json({ ok: false, error: "Product not found" });
  res.json(toProduct(row));
});

productsRouter.delete("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return void res.status(404).json({ ok: false, error: "Product not found" });
  const row = await db.deleteFrom("products").where("id", "=", id).returning("id").executeTakeFirst();
  if (!row) return void res.status(404).json({ ok: false, error: "Product not found" });
  res.json({ ok: true });
});
