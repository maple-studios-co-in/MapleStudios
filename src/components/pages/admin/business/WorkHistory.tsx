"use client";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { api, message, type List } from "./api";
import { ErrorBox } from "./shared";
type Entry = {
  at: string;
  actor: string;
  action: string;
  status: string;
  reference?: string;
  changed?: string[];
  comment?: string;
};
export function WorkHistory({ path }: { path: string }) {
  const [page, setPage] = useState(1),
    [data, setData] = useState<List<Entry>>(),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setData(undefined);
    setError("");
    api<List<Entry>>(path + "?page=" + page + "&limit=10")
      .then((r) => {
        if (live) setData(r);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [path, page]);
  return (
    <section aria-label="Work history" className="space-y-2">
      <h3 className="font-semibold">
        History{data && " (" + data.meta.total + ")"}
      </h3>
      <ErrorBox error={error} />
      {!data && !error && <p role="status">Loading history…</p>}
      <ol className="space-y-2">
        {data?.items.map((h, i) => (
          <li key={i} className="rounded-md border p-3 text-sm">
            <b className="capitalize">{h.action}</b> · {h.actor}
            <div className="text-xs text-muted-foreground">
              {new Date(h.at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </div>
            <p>Status · {h.status?.replaceAll("-", " ")}</p>
            {!!h.changed?.length && <p>Changed · {h.changed.join(", ")}</p>}
            {h.reference && (
              <p className="break-all">Reference · {h.reference}</p>
            )}
            {h.comment && (
              <p className="mt-1 whitespace-pre-wrap">{h.comment}</p>
            )}
          </li>
        ))}
      </ol>
      {data && data.meta.pages > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Newer events
          </Button>
          <span>
            {page} / {data.meta.pages}
          </span>
          <Button
            type="button"
            variant="outline"
            disabled={page >= data.meta.pages}
            onClick={() => setPage(page + 1)}
          >
            Older events
          </Button>
        </div>
      )}
    </section>
  );
}
