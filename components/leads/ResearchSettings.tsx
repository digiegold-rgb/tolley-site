"use client";
import { useState } from "react";
import { METRO_COUNTIES } from "@/lib/leads/territory";
export default function ResearchSettings({
  initial,
}: {
  initial: readonly string[];
}) {
  const [selected, setSelected] = useState([...initial]),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false);
  return (
    <section className="space-y-3 rounded-xl border border-white/15 p-5">
      <h2 className="text-lg font-semibold">Daily research territory</h2>
      <p className="text-sm">
        County evidence takes precedence. Records without county data require a
        recognized city; uncertain locations stay outside the daily selection.
        Collection remains bounded, not a complete county inventory.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {METRO_COUNTIES.map((c) => (
          <label key={c}>
            <input
              type="checkbox"
              checked={selected.includes(c)}
              onChange={(e) =>
                setSelected((a) =>
                  e.target.checked ? [...a, c] : a.filter((v) => v !== c),
                )
              }
            />{" "}
            {c.replace(":", ": ")}
          </label>
        ))}
      </div>
      <button
        disabled={saving || !selected.length}
        className="rounded bg-teal-700 px-4 py-2"
        onClick={async () => {
          setSaving(true);
          try {
            const r = await fetch("/api/leads/research-settings", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ counties: selected }),
            });
            if (!r.ok) throw Error("Could not save");
            setMessage(
              "Saved for future daily selections. Existing drafts are preserved.",
            );
          } catch {
            setMessage("Could not save. Your previous settings remain in use.");
          } finally {
            setSaving(false);
          }
        }}
      >
        Save territory
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
