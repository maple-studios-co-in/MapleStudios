"use client";
import type { StillsView } from "./reel-stills";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { message, type Person } from "../business/api";
import {
  channels,
  contentApi,
  dayKey,
  getItems,
  itemCollection,
  localInput,
  toInstant,
  readAsset,
  type Item,
} from "./api";
import { conflicting, feedRows, movable, workItems } from "./planner-tools";
import { CreativeThumb, type Row } from "./views";
import { PlatformLogo } from "./PlatformLogo";

export type Ops = {
  people: Person[];
  save: (item: Item) => void;
  refresh: () => void;
  canAssign: boolean;
  canMove: boolean;
  download: boolean;
  projectId: string;
};
export type Move = { row: Row; day: string };
export function MoveDraft({
  move,
  ops,
  close,
  done,
}: {
  move: Move;
  ops: Ops;
  close: () => void;
  done: (day: string) => void;
}) {
  const { row, day } = move,
    { variant: v, item } = row;
  const [date, set] = useState(day + "T" + localInput(v!.intendedAt).slice(11)),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function submit() {
    if (!movable(row) || !ops.canMove || busy) return;
    wait(true);
    fail("");
    try {
      const when = toInstant(date);
      if (!when || dayKey(when) !== date.slice(0, 10)) throw Error("Choose a valid date and time.");
      if (conflicting(await getItems(ops.projectId), row, when))
        throw Error("Another post already uses that time on this platform.");
      const { item: fresh } = await contentApi<{ item: Item }>(
        itemCollection(ops.projectId) + "/" + item.id + "/variants/" + v!.channel,
        "PUT",
        { revision: item.revision, variantRevision: v!.revision, intendedAt: when },
      );
      ops.save(fresh);
      done(dayKey(when));
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent>
        <DialogTitle>Move planned post</DialogTitle>
        <DialogDescription>
          {item.title} · {channels[v!.channel]} · Changes the draft date only. No publishing job will be created.
        </DialogDescription>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="grid gap-2 text-sm">
            New time (IST)
            <Input type="datetime-local" required value={date} disabled={busy} onChange={(e) => set(e.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy || !date || date === localInput(v!.intendedAt)}>
            {busy ? "Moving…" : "Move draft"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Workload({
  rows,
  ops,
  person,
  onOpen,
}: {
  rows: Row[];
  ops: Ops;
  person: (id: string | null) => string;
  onOpen: (row: Row) => void;
}) {
  const work = workItems(rows);
  const [pick, set] = useState<string[]>([]),
    [owner, assign] = useState(""),
    [busy, wait] = useState(false),
    [notice, note] = useState("");
  const available = work.filter((i) => !i.publishingLock);
  const selected = available.filter((i) => pick.includes(i.id) && i.ownerId !== owner);
  const loads = new Map<string | null, number>(ops.people.map((p) => [p.id, 0]));
  for (const i of work) loads.set(i.ownerId, (loads.get(i.ownerId) ?? 0) + 1);
  async function transfer() {
    if (busy || !owner || !ops.canAssign || !selected.length) return;
    wait(true);
    note("");
    let done = 0;
    try {
      for (const entry of selected) {
        const { item } = await contentApi<{ item: Item }>(
          itemCollection(ops.projectId) + "/" + entry.id + "/handoff",
          "POST",
          { revision: entry.revision, ownerId: owner },
        );
        ops.save(item);
        set((old) => old.filter((id) => id !== item.id));
        done++;
      }
      note("Assigned " + done + " to " + person(owner) + ".");
    } catch (e) {
      note(done + " assigned. Stopped at “" + selected[done].title + "”. " + message(e));
      ops.refresh();
    } finally {
      wait(false);
    }
  }
  return (
    <section aria-label="Team workload" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Open work in this view, counted once per creative. Assigning changes the owner for every platform of that
        creative.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {Array.from(loads, ([id, n]) => (
          <div key={id ?? "none"} className="rounded-xl border p-3 text-sm">
            <div className="flex justify-between gap-2">
              <span>{person(id)}</span>
              <strong>{n}</strong>
            </div>
            <div className="mt-3 h-1 rounded bg-muted">
              <div
                className="h-full rounded bg-primary"
                style={{ width: (n / Math.max(1, ...loads.values())) * 100 + "%" }}
              />
            </div>
          </div>
        ))}
      </div>
      {ops.canAssign && (
        <fieldset disabled={busy} className="flex flex-wrap items-center gap-2 text-sm">
          <Button
            size="sm"
            variant="outline"
            onClick={() => set(available.every((i) => pick.includes(i.id)) ? [] : available.map((i) => i.id))}
          >
            {available.length && available.every((i) => pick.includes(i.id)) ? "Clear selection" : "Select all"}
          </Button>
          <select
            aria-label="New owner"
            className="min-h-10 rounded-lg border bg-background px-2"
            value={owner}
            onChange={(e) => assign(e.target.value)}
          >
            <option value="">Choose owner</option>
            {ops.people.map((p) => (
              <option value={p.id} key={p.id}>
                {person(p.id)}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={!owner || !selected.length} onClick={() => void transfer()}>
            {busy ? "Assigning…" : "Assign " + selected.length}
          </Button>
        </fieldset>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {!work.length && <p>No open work in this period.</p>}
      <ul className="divide-y">
        {work.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-3 text-sm">
            {ops.canAssign && (
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                disabled={busy || !!i.publishingLock}
                aria-label={"Assign " + i.title}
                checked={pick.includes(i.id)}
                onChange={(e) => set(e.target.checked ? [...pick, i.id] : pick.filter((id) => id !== i.id))}
              />
            )}
            <button
              disabled={busy}
              className="min-w-0 flex-1 text-left font-medium hover:underline"
              onClick={() => onOpen(rows.find((r) => r.item.id === i.id && r.variant?.status !== "published")!)}
            >
              {i.title}
              <span className="block text-xs font-normal text-muted-foreground">
                {i.format} · <span className="inline-flex gap-1.5">{i.variants.map(v=><PlatformLogo key={v.channel} channel={v.channel}/>)}</span>
              </span>
            </button>
            <span>{person(i.ownerId)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeedCover({ row, download }: { row: Row; download: boolean }) {
  const [url, set] = useState("");
  const { id, projectId } = row.item;
  useEffect(() => {
    if (!download) return;
    const controller = new AbortController();
    let local = "";
    void contentApi<{ item: Item }>(itemCollection(projectId) + "/" + id)
      .then(async ({ item }) => {
        const v = item.variants.find((v) => v.channel === "instagram");
        let file = (v?.snapshot?.assets ?? v?.assets)?.[0];
        if (item.format==="reel" && !file?.mime.startsWith("image/") && !controller.signal.aborted) {
          const view=await contentApi<StillsView>(itemCollection(projectId)+"/"+id+"/reel/instagram/generated-stills");
          const first=view.scenes[0]?.still;
          if(first&&!first.outdated)file={id:first.assetId,mime:first.mime,size:first.size};
        }
        if (!file?.mime.startsWith("image/") || controller.signal.aborted) return;
        const blob = await readAsset(projectId, file, controller.signal);
        if (!controller.signal.aborted) {
          local = URL.createObjectURL(blob);
          set(local);
        }
      })
      .catch(() => {
        /* Keep the draft cover or format tile. */
      });
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [id, projectId, download]);
  return url ? (
    <span className="block size-full bg-cover bg-center" style={{ backgroundImage: "url(" + url + ")" }} />
  ) : (
    <span className="relative grid size-full place-items-center bg-accent">
      {download && row.item.format === "carousel" ? (
        <CreativeThumb row={row} className="w-full" />
      ) : (
        <span className="px-1 text-center text-xs font-medium">{row.item.format} · Cover pending</span>
      )}
    </span>
  );
}
export function Feed({ rows, download, onOpen }: { rows: Row[]; download: boolean; onOpen: (r: Row) => void }) {
  const posts = feedRows(rows);
  const [limit, more] = useState(12);
  return (
    <section aria-label="Instagram grid preview" className="mx-auto max-w-xl space-y-3">
      <h3 className="font-semibold"><PlatformLogo channel="instagram"/> Grid · {posts.length}</h3>
      <p className="text-xs text-muted-foreground">
        Planned order, newest first. Uses saved images, draft covers and the first storyboard still for Reels. Stories and pinned positions are excluded.
        Select a tile to edit.
      </p>
      {!posts.length && <p>No grid posts in this period.</p>}
      <div className="grid grid-cols-3 gap-1">
        {posts.slice(0, limit).map((r) => (
          <button className="group min-w-0 text-left" key={r.item.id + ":" + r.item.revision} onClick={() => onOpen(r)}>
            <span className="block aspect-[3/4] overflow-hidden rounded-lg">
              <FeedCover row={r} download={download} />
            </span>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {new Date(r.variant!.intendedAt!).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"Asia/Kolkata"})} · {r.item.format}
            </span>
            <span className="mb-3 line-clamp-2 text-xs font-medium group-hover:underline">{r.item.title}</span>
          </button>
        ))}
      </div>
      {posts.length > limit && (
        <Button variant="outline" onClick={() => more(limit + 12)}>
          Show more
        </Button>
      )}
    </section>
  );
}
