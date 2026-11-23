"use client";

import { Plus, Trash2 } from "lucide-react";
import type { FlightLeg } from "@dilruba/shared/catalog";

export const emptyFlight = (label = ""): FlightLeg => ({ label, airline: "", flightNo: "", from: "", to: "", departs: "", arrives: "" });

const fields: { key: keyof FlightLeg; label: string; placeholder: string }[] = [
  { key: "label", label: "Leg", placeholder: "Onward" },
  { key: "airline", label: "Airline", placeholder: "Saudia" },
  { key: "flightNo", label: "Flight no.", placeholder: "SV 763" },
  { key: "from", label: "From", placeholder: "Mumbai (BOM)" },
  { key: "to", label: "To", placeholder: "Jeddah (JED)" },
  { key: "departs", label: "Departs", placeholder: "10 Dec, 04:15" },
  { key: "arrives", label: "Arrives", placeholder: "10 Dec, 07:05" },
];

/** Flight details as free text: one row per leg (onward, return, connections). */
export function FlightsEditor({ flights, onChange, idPrefix }: { flights: FlightLeg[]; onChange: (flights: FlightLeg[]) => void; idPrefix: string }) {
  const set = (i: number, patch: Partial<FlightLeg>) => onChange(flights.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div>
      {flights.length === 0 ? (
        <p className="text-sm text-muted">No flight details yet.</p>
      ) : (
        <ol className="space-y-3">
          {flights.map((f, i) => (
            <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] lg:grid-cols-[110px_repeat(6,minmax(0,1fr))_auto]">
              {fields.map((field) => (
                <div key={field.key}>
                  <label htmlFor={`${idPrefix}-${i}-${field.key}`} className="text-xs text-muted">{field.label}</label>
                  <input
                    id={`${idPrefix}-${i}-${field.key}`}
                    value={f[field.key]}
                    onChange={(e) => set(i, { [field.key]: e.target.value })}
                    placeholder={field.placeholder}
                    maxLength={field.key === "flightNo" ? 20 : field.key === "label" ? 30 : 60}
                    className="field !px-3 !py-2 text-sm"
                  />
                </div>
              ))}
              <button type="button" onClick={() => onChange(flights.filter((_, j) => j !== i))} aria-label={`Remove ${f.label || "flight"}`} className="self-end justify-self-end rounded-md p-2 text-muted hover:text-brand">
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        onClick={() => onChange([...flights, emptyFlight(flights.length === 0 ? "Onward" : flights.length === 1 ? "Return" : "")])}
        className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand"
      >
        <Plus className="size-4" aria-hidden /> Add a flight
      </button>
    </div>
  );
}

/** Rows with nothing typed are dropped before saving. */
export const filledFlights = (flights: FlightLeg[]) => flights.filter((f) => f.airline.trim() || f.flightNo.trim() || f.from.trim() || f.to.trim());
