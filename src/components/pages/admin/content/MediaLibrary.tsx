"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  FileText,
  Film,
  FolderOpen,
  ImageIcon,
  Music,
  Search,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { contentApi, readAsset, uploadAsset, type Asset, type ItemSummary } from "./api";
import { message } from "../business/api";

const categories = {
  general: "General",
  product: "Product",
  reference: "Reference",
  logo: "Logo",
  campaign: "Campaign",
};
type Media = Asset & {
  itemId: string;
  title: string;
  campaign: string;
  source: string;
  createdAt: string;
  revision: number;
  favorite: boolean;
  retain: boolean;
  category: keyof typeof categories;
};
type Page = { entries: Media[]; next: string | null };
const name = (file: Media) => file.title || file.source;
const control =
  "min-w-0 max-w-full h-10 rounded-lg border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";
const bytes = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB");
function MediaThumb({ projectId, file }: { projectId: string; file: Media }) {
  const box = useRef<HTMLSpanElement>(null);
  const [src, set] = useState("");
  const [failed, fail] = useState(false);
  const image = file.mime.startsWith("image/");
  const Icon = image
    ? ImageIcon
    : file.mime.startsWith("video/")
      ? Film
      : file.mime.startsWith("audio/")
        ? Music
        : FileText;
  useEffect(() => {
    if (!image || !box.current) return;
    const controller = new AbortController();
    let url = "";
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      readAsset(projectId, file, controller.signal)
        .then((blob) => {
          if (controller.signal.aborted) return;
          url = URL.createObjectURL(blob);
          set(url);
        })
        .catch(() => {
          if (!controller.signal.aborted) fail(true);
        });
    });
    io.observe(box.current);
    return () => {
      io.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, image, projectId]);
  return (
    <span
      ref={box}
      className="relative grid aspect-[5/4] w-full place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground"
    >
      {src && !failed ? (
        <span
          className="absolute inset-0 bg-cover bg-center motion-safe:transition-transform group-hover:scale-[1.03]"
          style={{ backgroundImage: 'url("' + src + '")' }}
        />
      ) : (
        <span className="grid justify-items-center gap-1 text-xs">
          <Icon className="size-6" aria-hidden />
          {failed ? "No preview" : file.mime.split("/")[1].toUpperCase()}
        </span>
      )}
      {file.favorite && (
        <span className="absolute right-2 top-2 rounded-full bg-white p-1.5 text-[#145342]">
          <Bookmark className="size-4" fill="currentColor" aria-label="Saved" />
        </span>
      )}
    </span>
  );
}

type Props = {
  projectId: string;
  items?: ItemSummary[];
  onOpen?: (id: string) => void;
  onUse?: (file: Asset) => void;
  /** Omit for scene framing. A carousel passes the destination to obtain an item-local copy. */
  targetId?: string;
  useLabel?: string;
  canManage?: boolean;
  canUpload?: boolean;
  disabled?: boolean;
};
export function MediaLibrary({
  projectId,
  items = [],
  onOpen,
  onUse,
  targetId,
  useLabel = targetId ? "Use on this slide" : "Use in this scene",
  canManage,
  canUpload,
  disabled,
}: Props) {
  const [data, setData] = useState<Page>(),
    [query, search] = useState(""),
    [kind, filter] = useState(onUse ? "image" : ""),
    [category, group] = useState(""),
    [saved, star] = useState(false);
  const [selected, select] = useState<Media>(),
    [busy, work] = useState(false),
    [error, fail] = useState(""),
    [notice, note] = useState(""),
    [revision, reload] = useState(0);
  const [destination, choose] = useState(""),
    [uploading, promptUpload] = useState(false);
  const [loading, load] = useState(true);
  const ref = useRef({ version: 0 }),
    preview = useRef<HTMLElement>(null);
  const path = "/projects/" + projectId;
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (kind) params.set("kind", kind);
  if (category) params.set("category", category);
  if (saved) params.set("favorite", "true");
  const key = path + "/media?" + params.toString();
  useEffect(() => {
    const request = ref.current;
    const current = ++request.version;
    load(true);
    setData(undefined);
    select(undefined);
    fail("");
    const timer = setTimeout(() => {
      void contentApi<Page>(key)
        .then((p) => {
          if (current === request.version) setData(p);
        })
        .catch((e) => {
          if (current === request.version) fail(message(e));
        })
        .finally(() => {
          if (current === request.version) load(false);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      ++request.version;
    };
  }, [key, revision]);
  const action = async (fn: () => Promise<void>) => {
    if (busy || disabled) return;
    work(true);
    fail("");
    note("");
    try {
      await fn();
    } catch (e) {
      fail(message(e));
    } finally {
      work(false);
    }
  };
  const editableItems = items.filter((i) => !i.archived);
  function inspect(file: Media) {
    select(file);
    note("");
    fail("");
    requestAnimationFrame(() => preview.current?.focus());
  }
  async function applyPhoto(file: Media) {
    if (!onUse) return;
    const version = ref.current.version;
    const asset =
      !targetId || file.itemId === targetId
        ? file
        : (
            await contentApi<{ asset: Asset }>(path + "/items/" + targetId + "/media/copy", "POST", {
              assetId: file.id,
              sourceId: file.itemId,
            })
          ).asset;
    if (version === ref.current.version) onUse({ id: asset.id, mime: asset.mime, size: asset.size });
  }
  async function save(file: Media) {
    const version = ref.current.version;
    const details = {
      title: file.title.trim(),
      category: file.category,
      favorite: file.favorite,
      retain: file.favorite || file.retain || !file.revision,
      revision: file.revision,
    };
    const result = await contentApi<{ revision: number }>(
      path + "/items/" + file.itemId + "/media/" + file.id,
      "PATCH",
      details,
    );
    const updated = { ...file, ...details, revision: result.revision };
    if (version !== ref.current.version) return;
    select(updated);
    setData((old) => old && { ...old, entries: old.entries.map((e) => (e.id === file.id ? updated : e)) });
    note("Saved to the project library.");
    if (query || category || saved) reload((n) => n + 1);
  }
  return (
    <section aria-label="Project media" className="min-w-0 space-y-5">
      {!onUse && (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Asset library</h2>
            <p className="mt-1 text-sm text-muted-foreground">Photos, video and files from active project briefs.</p>
          </div>
          {canManage && canUpload && editableItems.length > 0 && (
            <Button
              variant="outline"
              disabled={busy || disabled}
              aria-expanded={uploading}
              onClick={() => promptUpload(!uploading)}
            >
              <Upload />
              Add a file
            </Button>
          )}
        </header>
      )}
      {uploading && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl bg-muted p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const file = new FormData(e.currentTarget).get("file");
            if (!destination || !(file instanceof File) || !file.size) return;
            void action(async () => {
              const itemPath = path + "/items/" + destination;
              const asset = await uploadAsset(itemPath, file, () => {});
              try {
                await contentApi(itemPath + "/media/" + asset.id, "PATCH", {
                  revision: 0,
                  title: "",
                  category: "general",
                  favorite: false,
                  retain: true,
                });
              } catch {
                reload((n) => n + 1);
                promptUpload(false);
                note("File uploaded. Open it and save its details to keep it in the library.");
                return;
              }
              search("");
              filter("");
              group("");
              star(false);
              reload((n) => n + 1);
              promptUpload(false);
              note("File added to the selected brief.");
            });
          }}
        >
          <label className="grid min-w-0 gap-1 text-sm">
            File belongs to
            <select
              required
              disabled={busy}
              className={control}
              value={destination}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Choose a brief</option>
              {editableItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </label>
          <input
            aria-label="Project file"
            className="w-full max-w-64 text-sm"
            required
            type="file"
            name="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,audio/mpeg,audio/mp4,video/mp4"
            disabled={busy}
          />
          <Button disabled={busy || !destination || disabled}>Upload</Button>
        </form>
      )}
      <fieldset disabled={busy || disabled} className="flex min-w-0 flex-wrap items-center gap-2">
        <label className="relative min-w-0 grow basis-52">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
          <input
            type="search"
            aria-label="Search media"
            maxLength={80}
            placeholder="Search files, briefs or campaigns"
            className={cn(control, "w-full pl-9")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {!onUse && (
          <select aria-label="File type" className={control} value={kind} onChange={(e) => filter(e.target.value)}>
            {["", "image", "video", "audio", "document"].map((k) => (
              <option key={k} value={k}>
                {k ? k[0].toUpperCase() + k.slice(1) : "All files"}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Collection" className={control} value={category} onChange={(e) => group(e.target.value)}>
          <option value="">All collections</option>
          {Object.entries(categories)
            .filter(([k]) => k !== "general")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
        <Button type="button" variant={saved ? "default" : "outline"} aria-pressed={saved} onClick={() => star(!saved)}>
          <Bookmark />
          Saved
        </Button>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}{" "}
          <button type="button" className="underline" onClick={() => reload((n) => n + 1)}>
            Refresh
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {loading && (
        <div role="status" className="py-9 text-center text-sm">
          Loading project files…
        </div>
      )}
      {data && !data.entries.length && (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed p-10 text-center">
          <FolderOpen aria-hidden />
          <h3 className="font-medium">
            {params.size > (onUse ? 1 : 0) ? "No matching files" : "No files available yet"}
          </h3>
          <p className="text-sm text-muted-foreground">
            {params.size > (onUse ? 1 : 0)
              ? "Try another collection or search."
              : "Upload a file to a brief to see it here."}
          </p>
        </div>
      )}
      <div className={cn("grid min-w-0 items-start gap-6", selected && "md:grid-cols-[minmax(0,1fr)_16rem]")}>
        <div className="min-w-0 space-y-4">
          <div
            className={cn(
              "grid grid-cols-2 gap-x-4 gap-y-5",
              selected ? "xl:grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-4",
            )}
          >
            {data?.entries.map((file) => (
              <button
                key={file.id}
                disabled={busy || disabled}
                type="button"
                aria-pressed={selected?.id === file.id}
                onClick={() => inspect(file)}
                className="group min-w-0 rounded-xl text-left outline-offset-4 focus-visible:outline-2 aria-pressed:outline-2 aria-pressed:outline-current"
              >
                <MediaThumb projectId={projectId} file={file} />
                <span className="mt-2 block truncate text-sm font-medium">{name(file)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {file.category !== "general" ? categories[file.category] : file.mime.split("/")[1].toUpperCase()} ·{" "}
                  {bytes(file.size)}
                </span>
              </button>
            ))}
          </div>
          {data?.next && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || disabled}
              onClick={() =>
                void action(async () => {
                  const version = ref.current.version;
                  const page = await contentApi<Page>(key + "&before=" + data.next);
                  if (version !== ref.current.version) return;
                  setData({ entries: [...data.entries, ...page.entries], next: page.next });
                })
              }
            >
              Show more
            </Button>
          )}
        </div>
        {selected && (
          <aside
            ref={preview}
            tabIndex={-1}
            className="order-first min-w-0 space-y-4 rounded-xl border bg-card p-4 outline-none md:sticky md:top-4 md:order-last"
          >
            <div className="flex items-start justify-between gap-1">
              <h3 className="min-w-0 break-words font-semibold">{name(selected)}</h3>
              <button type="button" className="p-1" aria-label="Close details" onClick={() => select(undefined)}>
                <X className="size-4" />
              </button>
            </div>
            <div className="text-xs leading-5 text-muted-foreground">
              <p className="break-words">{selected.source}</p>
              <p>
                {selected.mime} · {bytes(selected.size)}
              </p>
            </div>
            {onUse ? (
              <>
                <p className="text-sm">
                  {!targetId
                    ? "The scene will use a framed copy. The original stays in place."
                    : selected.itemId === targetId
                      ? "Use this picture from the current brief."
                      : "A private copy will be saved with this brief. The original stays in place."}
                </p>
                <Button
                  className="w-full"
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => void action(() => applyPhoto(selected))}
                >
                  {busy ? "Adding…" : useLabel}
                </Button>
              </>
            ) : (
              <>
                {canManage && (
                  <form
                    className="space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void action(() => save(selected));
                    }}
                  >
                    <label className="grid gap-1 text-sm">
                      File title
                      <input
                        className={control}
                        maxLength={96}
                        value={selected.title}
                        placeholder={selected.source}
                        onChange={(e) => select({ ...selected, title: e.target.value })}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      Collection
                      <select
                        className={control}
                        value={selected.category}
                        onChange={(e) => select({ ...selected, category: e.target.value as Media["category"] })}
                      >
                        {Object.entries(categories).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selected.favorite}
                        onChange={(e) => select({ ...selected, favorite: e.target.checked })}
                      />
                      Save to favourites
                    </label>
                    {selected.revision > 0 && !selected.favorite && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={selected.retain}
                          onChange={(e) => select({ ...selected, retain: e.target.checked })}
                        />
                        Keep even when unused
                      </label>
                    )}
                    <Button className="w-full" type="submit" disabled={busy || disabled}>
                      <Check />
                      Save changes
                    </Button>
                  </form>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={busy || disabled}
                  onClick={() => onOpen?.(selected.itemId)}
                >
                  Open source brief
                  <ArrowUpRight />
                </Button>
              </>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

export function ProjectStrip({ projectId, onOpen }: { projectId: string; onOpen: (id: string) => void }) {
  const [photos, set] = useState<Media[]>([]);
  useEffect(() => {
    let live = true;
    void contentApi<Page>("/projects/" + projectId + "/media?kind=image")
      .then((page) => {
        if (!live) return;
        const pool = page.entries
          .filter((f) => f.size < 6 * 1024 * 1024)
          .sort((a, b) => Number(b.favorite) - Number(a.favorite));
        const unique = pool.filter((file, index) => pool.findIndex((f) => f.itemId === file.itemId) === index);
        set([...unique, ...pool.filter((f) => !unique.includes(f))].slice(0, 3));
      })
      .catch(() => {
        if (live) set([]);
      });
    return () => {
      live = false;
    };
  }, [projectId]);
  if (!photos.length) return null;
  return (
    <div className="project-photos grid min-w-0 grid-cols-3 gap-2 md:relative md:min-h-44 md:grid-cols-5 md:grid-rows-2 md:gap-2">
      {photos.map((file, i) => (
        <button
          type="button"
          key={file.id}
          aria-label={"Open " + file.source}
          title={name(file)}
          onClick={() => onOpen(file.itemId)}
          className={cn(
            "group relative min-w-0 overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 [&>span]:h-full md:[&>span]:absolute md:[&>span]:inset-0 md:[&>span]:aspect-auto",
            !i
              ? photos.length === 1
                ? "col-span-3 md:col-span-5 md:row-span-2"
                : "md:col-span-3 md:row-span-2"
              : photos.length === 2
                ? "md:col-span-2 md:row-span-2"
                : "md:col-span-2",
          )}
        >
          <MediaThumb projectId={projectId} file={file} />
        </button>
      ))}
    </div>
  );
}
