"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { channels, dayKey, formatInstant, type Channel, type ItemSummary } from "./api";
import { CampaignStudio } from "./CampaignStudio";
import { nextMonth } from "./month-plan";
import { performance } from "./planner-tools";
import { PlatformLogo } from "./PlatformLogo";

export type Entry = { publishedAt: string; views: number; interactions: number };
export function ResultEntry({
  publishedAt,
  item,
  channel,
  allowed,
  onLog,
}: {
  publishedAt: string;
  item: ItemSummary;
  channel: Channel;
  allowed: boolean;
  onLog: (entry: Entry) => void;
}) {
  const row = item.results?.find((r) => r.publishedAt === publishedAt && r.channel === channel);
  return (
    <div className="my-3 space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
      <h4 className="font-semibold">Post performance</h4>
      {row && (
        <p>
          {row.views.toLocaleString()} views · {row.interactions.toLocaleString()} interactions · Updated{" "}
          {formatInstant(row.recordedAt)}
        </p>
      )}
      {allowed && (
        <form
          key={row?.recordedAt ?? "new"}
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            onLog({ publishedAt, views: Number(data.get("views")), interactions: Number(data.get("actions")) });
          }}
        >
          <p className="basis-full text-xs text-muted-foreground">
            Enter cumulative counts from this post’s platform report. Count likes, comments, shares and saves. A new
            reading replaces the old one.
          </p>
          <label className="min-w-32 flex-1">
            Views
            <Input name="views" type="number" min={1} max={1e12} required defaultValue={row?.views} />
          </label>
          <label className="min-w-32 flex-1">
            Interactions
            <Input name="actions" type="number" min={0} max={1e12} required defaultValue={row?.interactions} />
          </label>
          <Button type="submit" size="sm">
            Save results
          </Button>
        </form>
      )}
    </div>
  );
}
export type ResultsProps = {
  projectId: string;
  run: boolean;
  refresh: () => void;
  onCalendar: (day: string) => void;
  onOpenId: (id: string) => void;
};
export function Results({
  items,
  projectId,
  run,
  refresh,
  onCalendar,
  onOpenId,
}: { items: ItemSummary[] } & ResultsProps) {
  const results = items.filter((i) => !i.archived).flatMap((i) => i.results ?? []);
  const months = Array.from(new Set(results.map((r) => dayKey(r.publishedAt).slice(0, 7))))
    .sort()
    .reverse();
  const [choice, choose] = useState("");
  const month = months.includes(choice) ? choice : months[0];
  const { groups, suggestions } = performance(results, month);
  const following = month ? nextMonth(month + "-01") : "";
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6" aria-label="Monthly results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">What to try next</h2>
        {month && (
          <select
            aria-label="Publication month"
            className="rounded-md border bg-background p-2 text-sm"
            value={month}
            onChange={(e) => choose(e.target.value)}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {new Date(m + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Manually reported interactions per 100 views, grouped by publication month. Add results under Publish →
        Publication history. Compare posts at similar ages.
      </p>
      {groups.map((g) => (
        <div key={g.channel + g.format} className="grid grid-cols-[1fr_auto] gap-2 text-sm">
          <span>
            <PlatformLogo channel={g.channel} /> · {g.format} · {g.posts} posts · {g.views.toLocaleString()} views
          </span>
          <strong>{g.rate.toFixed(2)}%</strong>
          <div className="col-span-2 h-2 rounded bg-muted">
            <div
              className="h-full rounded bg-primary"
              style={{ width: (100 * g.rate) / Math.max(groups[0].rate, 0.01) + "%" }}
            />
          </div>
        </div>
      ))}
      {!suggestions.length && (
        <p className="text-sm">
          A comparison needs at least two measured posts per format, two formats on the same platform and a difference
          in rates.
        </p>
      )}
      {suggestions.map(({ first, next }) => {
        const goal =
          "Test one additional " +
          first.format +
          " against a " +
          next.format +
          " on " +
          channels[first.channel] +
          ". Use the same audience, topic and call to action. Compare interactions per 100 views after seven days.";
        return (
          <article key={month + first.channel} className="space-y-3 rounded-xl bg-accent p-4 text-sm">
            <strong>
              <PlatformLogo channel={first.channel} /> · {first.format} led by {(first.rate - next.rate).toFixed(2)} percentage points
            </strong>
            <p>{goal}</p>
            {run && (
              <CampaignStudio
                experiment={{ goal, channel: first.channel }}
                plannerDay={following}
                enabled
                projectId={projectId}
                canCreate
                disabled={false}
                onCalendar={onCalendar}
                onOpen={onOpenId}
                onDraft={refresh}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}
