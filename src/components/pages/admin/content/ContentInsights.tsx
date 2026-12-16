"use client";
import { useState } from "react";
import {Results,type ResultsProps} from "./PostResults";
import { productionBreakdown } from "./project-home";
import { channels, type Channel, type ItemSummary } from "./api";
import { WorkList, type Row } from "./views";
import { PlatformLogo } from "./PlatformLogo";
const stages = [
  ["draft", "In progress", "#97b4ac"],
  ["review", "In review", "#bc761d"],
  ["approved", "Approved", "#216453"],
  ["published", "Published", "#233345"],
] as const;
export function ContentInsights({
  items,
  onOpen,
  person,
  ...results
}: ResultsProps & {
  items: ItemSummary[];
  onOpen: (row: Row) => void;
  person: (id: string | null) => string;
}) {
  const counts = productionBreakdown(items);
  const [selected, set] = useState<Channel>();
  const active = selected && counts.has(selected) ? selected : undefined;
  const max = Math.max(1, ...Array.from(counts.values()).map((o) => Object.values(o).reduce((a, b) => a + b, 0)));
  const rows = items
    .filter((i) => !i.archived)
    .flatMap((item) =>
      item.variants.filter((v) => !active || v.channel === active).map((variant) => ({ item, variant })),
    );
  return (
    <section className="space-y-6">
      <Results items={items} {...results}/>
      <header>
        <h2 className="text-2xl font-semibold tracking-tight">Production by channel</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Current status of each channel version across active briefs. Select a channel to see its posts.
        </p>
      </header>
      {!rows.length ? (
        <p>No channel versions yet. Add a platform to a brief to include it here.</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {stages.map(([id, label, color]) => (
              <li className="flex items-center gap-2" key={id}>
                <span className="size-3 rounded-sm" style={{ background: color }} />
                {label}
              </li>
            ))}
          </ul>
          <div className="divide-y border-y">
            {(Object.keys(channels) as Channel[]).map((c) => {
              const row = counts.get(c);
              if (!row) return null;
              return (
                <button
                  type="button"
                  key={c}
                  aria-pressed={active === c}
                  onClick={() => set(active === c ? undefined : c)}
                  className="grid w-full grid-cols-[6rem_1fr] items-center gap-3 px-2 py-4 text-left text-sm hover:bg-muted aria-pressed:bg-muted md:grid-cols-[7rem_1fr_24rem]"
                >
                  <span className="font-medium"><PlatformLogo channel={c} className="size-5" /></span>
                  <span aria-hidden className="flex h-5 overflow-hidden rounded bg-muted">
                    {stages.map(([id, , color]) => (
                      <span key={id} style={{ width: (100 * row[id]) / max + "%", background: color }} />
                    ))}
                  </span>
                  <span className="col-span-2 flex flex-wrap justify-between gap-1 text-xs tabular-nums md:col-span-1">
                    {stages.map(([id, label]) => (
                      <span key={id}>
                        <b>{row[id]}</b> {label}
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          <h3 className="font-semibold">
            {active ? <PlatformLogo channel={active} /> : "All platforms"} · {rows.length}
          </h3>
          <WorkList rows={rows} onOpen={onOpen} person={person} />
        </>
      )}
    </section>
  );
}
