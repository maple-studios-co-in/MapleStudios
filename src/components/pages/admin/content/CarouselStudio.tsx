"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FileJson,
  ImagePlus,
  Layers,
  LockKeyhole,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  UnlockKeyhole,
  Upload,
} from "lucide-react";
import {Tabs,TabsList,TabsTrigger,TabsContent} from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  contentApi,
  readAsset,
  uploadAsset,
  channels,
  type Asset,
  type Channel,
  type Item,
} from "./api";
import { TeamRequestError } from "../team/api";
import { message } from "../business/api";

import { CarouselResultPreview } from "./CarouselResultPreview";
import { afterConflict, hasCarouselEdits } from "./carousel-draft";
import { briefFieldValue, briefSourceLabel, carouselRequest, guidanceSummary, editableBrief, estimateQuery, sameRequest, skillSummary, type CarouselBrief, type CarouselRequestOptions, type Guidance, type ResolvedBrief, type SkillChoice, type SkillUse } from "./carousel-brief";
import type { CopywritingSkills } from "./copywriting";
import { renderSlide, type CarouselSlide as Slide, type MediaLoader as CarouselMediaLoader } from "./carousel-renderer";
type MediaLoader = CarouselMediaLoader<Asset>;
type CarouselOptions = CarouselRequestOptions;
type CarouselNotes = { takeaway?: string; assumptions: string[]; proofWanted: { slideId: string; need: string }[]; decisions: string[] };
const readOnlyBrief: ["platform" | "proof", string][] = [["platform", "Platform"], ["proof", "Proof"]];
type StyleOption = { id: string; revision: number; name: string; active: boolean };
type SavedVersion = {
  revision: number;
  slides: Slide[];
  updatedAt: string;
  updatedBy: string;
};
type Deck = {
  schemaVersion: 1;
  deckId: string;
  revision: number;
  title: string;
  width: number;
  height: number;
  slides: Slide[];
  storyboardApproved: boolean;
  versions?: SavedVersion[];
};
type Studio = {
  deck: Deck;
  capabilities: { edit: boolean; export: boolean; generate: boolean };
  assets?: Asset[];
};
type JobKind = "storyboard" | "image" | "carousel";
type Job = {
  _id: string;
  kind: JobKind;
  slideId?: string;
  state:
    | "queued"
    | "running"
    | "generated"
    | "applied"
    | "failed"
    | "uncertain"
    | "cancelled";
  revision?: number;
  error?: string;
  result?: Slide[];
  assets?: Asset[];
  reservationMicros?: number;
  costMicros?: number;
  cacheHit?: boolean;
  cancelRequested?: boolean;
  progress?: { stage: string; completedImages: number; totalImages: number };
  resultStyle?: { id: string; revision: number; name: string };
  quality?: { checks: string[]; warnings: string[]; repairs?: string[] };
  notes?: CarouselNotes;
  brief?: ResolvedBrief;
  skills?: SkillUse[];
};
type Estimate = {
  brief?: ResolvedBrief;
  ready?: boolean;
  guidance?: Guidance;
  repairReserveMicros?: number;
  skills?: SkillUse[];
  options?: CarouselOptions;
  contextToken?: string;
  slideCount?: number;
  imageCount?: number;
  stages?: string[];
  reservationMicros?: number;
  model: string;
  revision: number;
  kind: JobKind;
  slideId?: string;
};
type GenerationRequest = {
  options?: CarouselOptions;
  contextToken?: string;
  revision: number;
  eventId: string;
  kind: JobKind;
  slideId?: string;
};
type Props = {
  item: Item;
  projectId: string;
  active: boolean;
  canEdit: boolean;
  canUpload: boolean;
  otherDirty: boolean;
  uploadsEnabled: boolean;
  onUpload: (file: File) => Promise<Asset | null>;
  onSaved: (channel?: Channel) => Promise<void>;
  reportDirty: (section: string, dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
};
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const sameSlides = (a: Slide[], b: Slide[]) =>
  JSON.stringify(a) === JSON.stringify(b);
const usd = (micros: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(micros / 1_000_000);
const makeSlide = (heading = ""): Slide => ({
  id: crypto.randomUUID(),
  type: "image",
  heading: heading.slice(0, 160),
  body: "",
  visualPrompt: "",
  background: "#FBF0F3",
  textColor: "#48232E",
  locked: false,
  sourceIds: [],
});
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function canvasBlob(
  canvas: HTMLCanvasElement,
  mime: "image/png" | "image/jpeg",
) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("The slide could not be exported.")),
      mime,
      0.94,
    ),
  );
}
function SlideCanvas({
  slide,
  index,
  total,
  asset,
  loadMedia,
  previewAllowed,
}: {
  slide: Slide;
  index: number;
  total: number;
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    const drawing =
      !previewAllowed && slide.assetId
        ? { ...slide, assetId: undefined }
        : slide;
    void renderSlide(drawing, index, total, asset, loadMedia)
      .then((canvas) => {
        if (live && ref.current) {
          ref.current.width = 1080;
          ref.current.height = 1350;
          ref.current.getContext("2d")?.drawImage(canvas, 0, 0);
          setLoading(false);
        }
        // Rendering creates a temporary full-size bitmap; release it after copying.
        canvas.width = 0;
        canvas.height = 0;
      })
      .catch((e) => {
        if (live) {
          setError(message(e));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [slide, index, total, asset, loadMedia, previewAllowed]);
  useEffect(() => {
    const canvas = ref.current;
    return () => {
      // Closing a result gallery releases its backing stores immediately.
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    };
  }, []);
  return (
    <div className="relative mx-auto w-full max-w-[420px]">
      <canvas
        ref={ref}
        width={1080}
        height={1350}
        className={`aspect-[4/5] w-full rounded-md shadow-sm ${error || loading ? "invisible" : ""}`}
        role="img"
        aria-label={`Slide ${index + 1}: ${slide.heading || "Untitled slide"}. ${slide.body}`}
      />
      {loading && (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-md bg-muted text-sm text-muted-foreground"
          role="status"
        >
          Rendering slide…
        </div>
      )}
      {error && (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-md border bg-background p-5 text-center text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      )}
      {!previewAllowed && slide.assetId && (
        <p className="mt-2 text-xs text-muted-foreground">
          Media preview requires download access.
        </p>
      )}
    </div>
  );
}

export default function CarouselStudio({
  item,
  projectId,
  active,
  canEdit,
  canUpload,
  otherDirty,
  uploadsEnabled,
  onUpload,
  onSaved,
  reportDirty,
  onBusy,
}: Props) {
  const path = `/projects/${projectId}/items/${item.id}/studio`;
  const field = useId();
  const [panel,setPanel]=useState("create");
  const initialPanelChosen = useRef(false);
  const [studio, setStudio] = useState<Studio | null>(null);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [selected, setSelected] = useState("");
  const [restoredRevision,setRestoredRevision]=useState<number|null>(null);
  const [previewRevision, setPreviewRevision] = useState<number | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [conflict, setConflict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);
  const [jobsError, setJobsError] = useState("");
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [generationOptions, setGenerationOptions] = useState<CarouselOptions>({ slideCount: 5, imageCount: 0, styleId: "maple-retro-editorial" });
  const [briefDraft, setBriefDraft] = useState<CarouselBrief>({});
  const [skillLibrary, setSkillLibrary] = useState<CopywritingSkills | null>(null);
  const [skillChoice, setSkillChoice] = useState<SkillChoice>({ automatic: true, selected: [] });
  const [styles, setStyles] = useState<StyleOption[]>([]);
  const [stylesError, setStylesError] = useState("");
  const [defaultsLoading,setDefaultsLoading]=useState(true);
  const generationTouched=useRef(false);
  const pristineInitial = useRef<Slide[]>([]);
  const [pending, setPending] = useState<GenerationRequest | null>(null);
  const [format, setFormat] = useState<"image/png" | "image/jpeg">("image/png");
  const [channel, setChannel] = useState<Channel>(
    item.variants[0]?.channel ?? "instagram",
  );
  const [attachConfirm, setAttachConfirm] = useState(false);
  const [attachedAssets, setAttachedAssets] = useState<Asset[] | null>(null);
  const draftRef = useRef<{ dirty: boolean; base: Slide[] }>({
    dirty: false,
    base: [],
  });
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const dirty = !!studio && (restoredRevision!==null || hasCarouselEdits(slides, studio.deck.slides, pristineInitial.current));
  const unsavedDeck = !!studio && !sameSlides(slides, studio.deck.slides);
  draftRef.current = { dirty, base: studio?.deck.slides ?? [] };
  const callbacks = useRef({ onBusy, onSaved });
  callbacks.current = { onBusy, onSaved };
  const media = useRef(
    new Map<string, Promise<HTMLImageElement | HTMLVideoElement>>(),
  );
  const mediaUrls = useRef<string[]>([]);
  const mediaAbort = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    mediaAbort.current = controller;
    const pool = media.current;
    return () => {
      controller.abort();
      mediaUrls.current.forEach((url) => URL.revokeObjectURL(url));
      mediaUrls.current = [];
      pool.clear();
    };
  }, []);
  const loadMedia = useCallback<MediaLoader>(
    (asset) => {
      const known = media.current.get(asset.id);
      if (known) return known;
      const request = readAsset(
        projectId,
        asset,
        mediaAbort.current.signal,
      ).then(
        (blob) =>
          new Promise<HTMLImageElement | HTMLVideoElement>(
            (resolve, reject) => {
              const url = URL.createObjectURL(blob);
              mediaUrls.current.push(url);
              const element =
                asset.mime === "video/mp4"
                  ? document.createElement("video")
                  : new window.Image();
              const timer = window.setTimeout(
                () =>
                  reject(
                    new Error("Media preview timed out. Reload to try again."),
                  ),
                20000,
              );
              const finish = () => {
                window.clearTimeout(timer);
                resolve(element);
              };
              element.onerror = () => {
                window.clearTimeout(timer);
                reject(new Error("This media could not be decoded."));
              };
              if (element instanceof HTMLVideoElement) {
                element.muted = true;
                element.preload = "auto";
                element.onloadeddata = finish;
              } else element.onload = finish;
              element.src = url;
            },
          ),
      );
      media.current.set(asset.id, request);
      void request.catch(() => media.current.delete(asset.id));
      return request;
    },
    [projectId],
  );
  const allAssets = useMemo(
    () => [
      ...new Map(
        [
          ...item.variants.flatMap((v) => v.assets),
          ...(studio?.assets ?? []),
          ...assets,
          ...jobs.flatMap((j) => j.assets ?? []),
        ].map((a) => [a.id, a]),
      ).values(),
    ],
    [item.variants, studio?.assets, assets, jobs],
  );
  const index = Math.max(
    0,
    slides.findIndex((slide) => slide.id === selected),
  );
  const slide = slides[index];
  const editable =
    !!studio?.capabilities.edit && canEdit && !busy && !conflict && !pending;
  const generationClean = !dirty && !otherDirty && !conflict;
  const clean = generationClean && !!studio?.deck.slides.length;
  useEffect(() => {
    let live = true;
    setDefaultsLoading(true);
    void Promise.all([contentApi<{ styles: StyleOption[] }>(`/studio/styles?projectId=${item.projectId}`), contentApi<{defaults:CarouselOptions}>(`/projects/${item.projectId}/creative-defaults`)]).then(([result, saved]) => {
      if (!live) return;
      const activeStyles = result.styles.filter(style => style.active);
      setStyles(activeStyles);
      if(!generationTouched.current)setGenerationOptions({slideCount:saved.defaults.slideCount,imageCount:saved.defaults.imageCount,styleId:activeStyles.some(s=>s.id===saved.defaults.styleId)?saved.defaults.styleId:activeStyles[0]?.id??""});
      setEstimate(null);
      setStylesError("");
    }).catch(e => { if (live) setStylesError(message(e)); }).finally(()=>{if(live)setDefaultsLoading(false);});
    return () => { live = false; };
  }, [path, attempt, item.projectId]);
  useEffect(() => {
    let live = true;
    // The skills library is optional context. Without access to it the picker is hidden and the server sends no skills.
    void contentApi<CopywritingSkills>(`/projects/${item.projectId}/copywriting/skills`).then(library => { if (live) setSkillLibrary(library); }).catch(() => { if (live) setSkillLibrary(null); });
    return () => { live = false; };
  }, [item.projectId, attempt]);
  useEffect(() => {
    reportDirty("studio", dirty || !!pending || !!attachedAssets);
    return () => reportDirty("studio", false);
  }, [dirty, pending, attachedAssets, reportDirty]);
  useEffect(() => {
    let live = true;
    void contentApi<Studio>(path)
      .then((next) => {
        if (!live) return;
        if (
          draftRef.current.dirty &&
          !sameSlides(draftRef.current.base, next.deck.slides)
        ) {
          setConflict(true);
          setError(
            "The saved deck changed. Your edits are still here. Copy any changes you need before reloading.",
          );
          return;
        }
        setStudio(next);
        if (!initialPanelChosen.current) {
          initialPanelChosen.current = true;
          if (next.deck.slides.length || !next.capabilities.generate || !canEdit) setPanel("edit");
        }
        if (!draftRef.current.dirty) {
          setRestoredRevision(null);
          const initial = next.deck.slides.length
            ? next.deck.slides
            : canEdit && next.capabilities.edit
              ? [makeSlide(item.title), makeSlide()]
              : [];
          pristineInitial.current = next.deck.slides.length ? [] : initial;
          setSlides(initial);
          setSelected((current) =>
            initial.some((s) => s.id === current)
              ? current
              : (initial[0]?.id ?? ""),
          );
        }
        setEstimate(null);
        setConflict(false);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [path, item.revision, attempt, canEdit, item.title]);
  const loadJobs = useCallback(async () => {
    try {
      const result = await contentApi<{ jobs: Job[] }>(`${path}/jobs`);
      setJobs(result.jobs);
      setJobsError("");
      const request = pendingRef.current;
      if (
        request &&
        result.jobs.some((job) => job._id.endsWith(`:${request.eventId}`))
      ) {
        setPending(null);
        setEstimate(null);
      }
    } catch (e) {
      setJobsError(message(e));
    }
  }, [path]);
  useEffect(() => {
    if (active) void loadJobs();
  }, [active, loadJobs]);
  const hasRunningJob = jobs.some((job) =>
    ["queued", "running"].includes(job.state),
  );
  const requestInProgress = (kind: JobKind, slideId?: string) =>
    jobs.some(
      (job) =>
        ["queued", "running"].includes(job.state) &&
        job.kind === kind &&
        (kind !== "image" || job.slideId === slideId),
    );
  useEffect(() => {
    if (!active || !hasRunningJob) return;
    const timer = window.setInterval(() => void loadJobs(), 3500);
    return () => window.clearInterval(timer);
  }, [active, hasRunningJob, loadJobs]);
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    callbacks.current.onBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(message(e));
      if (e instanceof TeamRequestError && e.status === 409) {
        const next = afterConflict(label, draftRef.current.dirty);
        if (next === "lock") setConflict(true);
        else if (next === "refresh") setAttempt((value) => value + 1);
      }
    } finally {
      setBusy("");
      callbacks.current.onBusy(false);
    }
  }
  async function accept(next: Studio, success: string) {
    setRestoredRevision(null);
    setStudio(next);
    setSlides(next.deck.slides);
    setConflict(false);
    setEstimate(null);
    setAttachedAssets(null);
    setAttachConfirm(false);
    setNotice(success);
    draftRef.current = { dirty: false, base: next.deck.slides };
    await callbacks.current.onSaved();
  }
  function change(patch: Partial<Slide>) {
    if (!editable) return;
    setSlides((current) =>
      current.map((s) => (s.id === slide.id ? { ...s, ...patch } : s)),
    );
    setEstimate(null);
    setNotice("");
    setAttachConfirm(false);
  }
  function reorder(offset: -1 | 1) {
    if (!editable || index + offset < 0 || index + offset >= slides.length)
      return;
    const next = [...slides];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setSlides(next);
    setEstimate(null);
  }
  function reload() {
    if (
      (dirty || attachedAssets) &&
      !window.confirm(
        "Discard your local slide changes and reload the saved deck? Uploaded files remain retained.",
      )
    )
      return;
    draftRef.current.dirty = false;
    setStudio(null);
    setSlides([]);
    setError("");
    setAttachedAssets(null);
    setConflict(false);
    setAttempt((value) => value + 1);
  }
  const currentRequest = carouselRequest(generationOptions, briefDraft, skillChoice);
  const estimateCurrent = estimate?.kind === "carousel" && sameRequest(estimate.options, currentRequest);
  const requiredQuestion = estimate?.kind === "carousel" ? estimate.brief?.questions?.find(question => question.required) : undefined;
  const activeSkills = skillLibrary?.skills.filter(skill => skill.status === "active") ?? [];
  async function getEstimate(kind: JobKind) {
    if (
      !(kind === "carousel" ? generationClean : clean) ||
      !studio ||
      requestInProgress(kind, kind === "image" ? slide?.id : undefined)
    )
      return;
    await run("estimate", async () => {
      const slideId = kind === "image" ? slide.id : undefined;
      const next = await contentApi<Omit<Estimate, "kind" | "slideId">>(
        `${path}/estimate?kind=${kind}${slideId ? `&slideId=${encodeURIComponent(slideId)}` : ""}${kind === "carousel" ? `&${estimateQuery(carouselRequest(generationOptions, briefDraft, skillChoice))}` : ""}`,
      );
      if (next.revision !== studio.deck.revision)
        throw new Error("The deck changed. Reload before starting generation.");
      setEstimate({ ...next, kind, ...(kind === "carousel" ? { options: carouselRequest(generationOptions, briefDraft, skillChoice) } : {}), ...(slideId ? { slideId } : {}) });
    });
  }
  async function queue() {
    if (
      (!estimate && !pending) ||
      (!pending && !(estimate?.kind === "carousel" ? generationClean : clean)) ||
      (!pending &&
        estimate &&
        requestInProgress(estimate.kind, estimate.slideId))
    )
      return;
    const request: GenerationRequest = pending ?? {
      revision: estimate!.revision,
      eventId: crypto.randomUUID(),
      kind: estimate!.kind,
      ...(estimate!.options ? { options: estimate!.options, contextToken: estimate!.contextToken } : {}),
      ...(estimate!.slideId ? { slideId: estimate!.slideId } : {}),
    };
    setPending(request);
    pendingRef.current = request;
    await run("generation", async () => {
      try {
        const { job } = await contentApi<{
          job: { id: string; state: Job["state"] };
        }>(`${path}/jobs`, "POST", request);
        setJobs((current) => [
          {
            _id: job.id,
            kind: request.kind,
            state: job.state,
            revision: request.revision,
            ...(request.slideId ? { slideId: request.slideId } : {}),
          },
          ...current.filter((existing) => existing._id !== job.id),
        ]);
        setPending(null);
        setEstimate(null);
        setPanel("results");
        setNotice("Generation queued. Review the result before applying it.");
        await loadJobs();
      } catch (e) {
        if (e instanceof TeamRequestError && e.status < 500) setPending(null);
        throw e;
      }
    });
  }
  async function raster(slidesToExport: Slide[]) {
    for (const value of slidesToExport) {
      const position = slides.findIndex((s) => s.id === value.id);
      const canvas = await renderSlide(
        value,
        position,
        slides.length,
        allAssets.find((a) => a.id === value.assetId),
        loadMedia,
      );
      const blob = await canvasBlob(canvas, format);
      // Reauthorize at the download boundary even when media came from the local preview cache.
      const authorized = await contentApi<{ deckId: string; revision: number }>(
        `${path}/export`,
      );
      if (
        !studio ||
        authorized.deckId !== studio.deck.deckId ||
        authorized.revision !== studio.deck.revision
      )
        throw new Error(
          "The saved deck changed. No further files were downloaded. Your local slides are unchanged; reload when ready.",
        );
      downloadBlob(
        blob,
        `maple-${item.id}-slide-${position + 1}${value.type === "video" ? "-poster" : ""}.${format === "image/png" ? "png" : "jpg"}`,
      );
    }
    setNotice(
      slidesToExport.length > 1
        ? "Slide downloads started. Your browser may ask to allow multiple files."
        : "Slide download started.",
    );
  }
  async function attach() {
    if (!studio || !clean) return;
    // Pin both revisions before rendering; never append to a channel that changed while images were being uploaded.
    const fresh = (
      await contentApi<{ item: Item }>(
        `/projects/${projectId}/items/${item.id}`,
      )
    ).item;
    if (fresh.revision !== studio.deck.revision)
      throw new Error(
        "The item changed. Reload before attaching rendered slides.",
      );
    const variant = fresh.variants.find((v) => v.channel === channel);
    const existingIds = variant?.assets.map((asset) => asset.id) ?? [];
    const additionalCount = slides.filter(
      (value) =>
        value.type !== "video" || !existingIds.includes(value.assetId ?? ""),
    ).length;
    if (existingIds.length + additionalCount > 10)
      throw new Error(
        "A channel supports 10 assets. Remove unneeded channel attachments before appending this carousel.",
      );
    const rendered: Asset[] = [...(attachedAssets ?? [])];
    for (let position = rendered.length; position < slides.length; position++) {
      const value = slides[position];
      if (value.type === "video") {
        const original = allAssets.find((asset) => asset.id === value.assetId);
        if (!original || original.mime !== "video/mp4")
          throw new Error(
            `Slide ${position + 1} needs a video asset before attaching.`,
          );
        rendered.push(original);
      } else {
        const canvas = await renderSlide(
          value,
          position,
          slides.length,
          allAssets.find((asset) => asset.id === value.assetId),
          loadMedia,
        );
        const file = new File(
          [await canvasBlob(canvas, "image/jpeg")],
          `slide-${position + 1}.jpg`,
          { type: "image/jpeg" },
        );
        rendered.push(
          await uploadAsset(
            `/projects/${projectId}/items/${item.id}`,
            file,
            () => {},
          ),
        );
      }
      setAttachedAssets([...rendered]);
    }
    await contentApi(
      `/projects/${projectId}/items/${item.id}/variants/${channel}`,
      "PUT",
      {
        revision: fresh.revision,
        variantRevision: variant?.revision ?? 0,
        assets: [
          ...new Set([...existingIds, ...rendered.map((asset) => asset.id)]),
        ],
      },
    );
    setAttachedAssets(null);
    setAttachConfirm(false);
    setNotice(
      `Slides appended to ${channels[channel]}. Open the channel to review and submit.`,
    );
    await callbacks.current.onSaved(channel);
  }
  function restoreVersion(version: SavedVersion) {
    if (!editable || attachedAssets) return;
    if (
      dirty &&
      !window.confirm(
        "Replace your unsaved slide edits with this saved version? Protected slides will be kept unchanged.",
      )
    )
      return;
    const protectedSlides = new Map(
      slides.filter((value) => value.locked).map((value) => [value.id, value]),
    );
    const restored = version.slides.map(
      (value) => protectedSlides.get(value.id) ?? structuredClone(value),
    );
    restored.push(
      ...slides.filter(
        (value) => value.locked && !restored.some((old) => old.id === value.id),
      ),
    );
    if (restored.length > 10) {
      setError(
        "Restoring this version while keeping protected slides would exceed 10 slides. Unprotect or remove a slide explicitly first.",
      );
      return;
    }
    setSlides(restored);
    setSelected(restored[0]?.id ?? "");
    setEstimate(null);
    setAttachConfirm(false);
    setError("");
    setRestoredRevision(version.revision);
    setNotice(
      `Revision ${version.revision} loaded as an unsaved draft. Protected current slides are unchanged. Save carousel to apply it.`,
    );
  }
  const previewVersion = studio?.deck.versions?.find(
    (version) => version.revision === previewRevision,
  );
  if (!studio)
    return (
      <div className="space-y-4">
        {error ? (
          <>
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button variant="outline" onClick={reload}>
              Retry loading studio
            </Button>
          </>
        ) : (
          <div role="status" aria-label="Loading carousel studio">
            <Skeleton className="h-12" />
            <Skeleton className="mt-4 h-96" />
          </div>
        )}
      </div>
    );
  return (
    <section className="space-y-4" aria-label="Carousel studio">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Layers className="size-5 text-primary" aria-hidden="true" />
            Carousel studio
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            1080 × 1350 · {slides.length} slides · Revision{" "}
            {studio.deck.revision}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy || !!pending}
            onClick={reload}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Reload
          </Button>
          {studio.capabilities.edit && canEdit && (
            <Button
              size="sm"
              disabled={
                !unsavedDeck ||
                !!busy ||
                conflict ||
                !!pending ||
                otherDirty ||
                slides.length < 2
              }
              onClick={() =>
                void run("save", async () =>
                  accept(
                    await contentApi<Studio>(path, "PUT", {
                      revision: studio.deck.revision,
                      slides,
                      ...(restoredRevision!==null?{restoreRevision:restoredRevision}:{}),
                    }),
                    "Carousel saved. Channel review must use fresh rendered assets.",
                  ),
                )
              }
            >
              <Save className="size-4" aria-hidden="true" />
              {busy === "save" ? "Saving…" : "Save carousel"}
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-accent p-3 text-sm text-accent-foreground"
        >
          {notice}
        </p>
      )}
      {otherDirty && (
        <p className="text-xs text-muted-foreground">
          Save edits in the other sections before saving, generating or
          attaching slides.
        </p>
      )}
      {conflict && (
        <p className="text-sm text-muted-foreground">
          Local edits are preserved. Copy any changes you need, then reload the
          latest deck.
        </p>
      )}
          {pending && (
            <div className="space-y-3 rounded-lg border p-3">
              <p className="text-sm">
                {busy === "generation"
                  ? "Submitting your request…"
                  : "The request could not be confirmed. Check jobs or retry the same request; its request ID is retained to prevent a duplicate job."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => void loadJobs()}
                >
                  Check jobs
                </Button>
                <Button
                  size="sm"
                  disabled={!!busy}
                  onClick={() => void queue()}
                >
                  Retry same request
                </Button>
              </div>
            </div>
          )}
      <Tabs value={panel} onValueChange={setPanel} className="gap-5">
      <div className="max-w-full overflow-x-auto pb-1"><TabsList className="studio-view-tabs" aria-label="Carousel workflow"><TabsTrigger value="create">Create</TabsTrigger><TabsTrigger value="edit">Edit slides</TabsTrigger><TabsTrigger value="results">Results{jobs.some(j=>['queued','running'].includes(j.state)) ? ' · Running' : jobs.some(j=>j.state==='generated') ? ' · Ready' : ''}</TabsTrigger><TabsTrigger value="export">Export</TabsTrigger></TabsList></div>
      <TabsContent value="create" forceMount className="space-y-4 data-[state=inactive]:hidden">
      <details className="border-b pb-3"><summary className="cursor-pointer text-sm font-medium">Source brief</summary><p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{item.brief||'Add the audience, objective and references in Brief before generating.'}</p></details>
      {(!studio.capabilities.generate||!canEdit)&&<p className="text-sm text-muted-foreground">Your role can view this carousel. Open Edit slides to inspect the saved design.</p>}
      {studio.capabilities.generate && canEdit && (
        <section className="space-y-4" aria-labelledby={`${field}-generate-title`}>
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h4 id={`${field}-generate-title`} className="font-semibold">Generate a complete carousel</h4>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Choose a style and slide count, then review the cost before generating.</p>
            </div>
          </div>
          <fieldset disabled={defaultsLoading || !!busy || !!pending || hasRunningJob} className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
            <div className="space-y-2">
              <Label htmlFor={`${field}-slide-count`}>Slides</Label>
              <select id={`${field}-slide-count`} className={selectClass} value={generationOptions.slideCount} onChange={e => {
                generationTouched.current=true;
                const slideCount = Number(e.target.value);
                setGenerationOptions(current => ({ ...current, slideCount, imageCount: Math.min(current.imageCount, slideCount) })); setEstimate(null);
              }}>
                {Array.from({ length: 9 }, (_, n) => n + 2).map(n => <option key={n} value={n}>{n} slides</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${field}-image-count`}>Generated illustrations</Label>
              <select id={`${field}-image-count`} className={selectClass} value={generationOptions.imageCount} onChange={e => { generationTouched.current=true; setGenerationOptions(current => ({ ...current, imageCount: Number(e.target.value) })); setEstimate(null); }}>
                {Array.from({ length: Math.min(6, generationOptions.slideCount) + 1 }, (_, n) => n).map(n => <option key={n} value={n}>{n === 0 ? "None · reuse / typography" : `${n} illustration${n === 1 ? "" : "s"}`}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${field}-style`}>Carousel style</Label>
              <select id={`${field}-style`} className={selectClass} value={generationOptions.styleId} onChange={e => { generationTouched.current=true; setGenerationOptions(current => ({ ...current, styleId: e.target.value })); setEstimate(null); }}>
                {!styles.length && <option value="maple-editorial">Maple Editorial</option>}
                {styles.map(style => <option key={style.id} value={style.id}>{style.name} · v{style.revision}</option>)}
              </select>
            </div>
          </fieldset>
          <details className="rounded-lg border bg-background p-3">
            <summary className="cursor-pointer text-sm font-medium">Tell the generator more (optional)</summary>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Leave anything blank and the estimate will show what is taken from the project or assumed instead. Facts are never assumed: without a source, the carousel is written without statistics or quotations.</p>
            <fieldset disabled={defaultsLoading || !!busy || !!pending || hasRunningJob} className="mt-3 grid gap-3 sm:grid-cols-2">
              {editableBrief.map(([key, label, placeholder]) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={`${field}-brief-${key}`}>{label}</Label>
                  <Input id={`${field}-brief-${key}`} maxLength={300} placeholder={placeholder} value={briefDraft[key] ?? ""} onChange={e => setBriefDraft(current => ({ ...current, [key]: e.target.value }))} />
                </div>
              ))}
            </fieldset>
          </details>
          {skillLibrary && (
            <details className="rounded-lg border bg-background p-3">
              <summary className="cursor-pointer text-sm font-medium">Writing skills · {skillChoice.automatic ? "Automatic" : `${skillChoice.selected.length} selected`}</summary>
              <fieldset disabled={defaultsLoading || !!busy || !!pending || hasRunningJob} className="mt-3 space-y-2">
                <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={skillChoice.automatic} onChange={e => setSkillChoice(current => ({ ...current, automatic: e.target.checked }))} /><span>Automatically choose relevant approved skills (up to six)</span></label>
                {activeSkills.map(skill => (
                  <label key={skill.id} className="flex items-start gap-2 text-xs">
                    <input type="checkbox" checked={skillChoice.selected.includes(skill.id)} disabled={skillChoice.automatic || (!skillChoice.selected.includes(skill.id) && skillChoice.selected.length >= 6)} onChange={e => setSkillChoice(current => ({ ...current, selected: e.target.checked ? [...current.selected, skill.id] : current.selected.filter(value => value !== skill.id) }))} />
                    <span>{skill.name} · v{skill.version}</span>
                  </label>
                ))}
                {!activeSkills.length && <p className="text-xs text-muted-foreground">No approved skills yet. An owner activates them in Content settings; the style profile and brand settings still apply.</p>}
                <p className="text-xs text-muted-foreground">Turn automatic selection off to choose specific skills, or none. Skill text is part of the request, so it counts toward the reservation.</p>
              </fieldset>
            </details>
          )}
          {stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {stylesError} Reload to try again.</p>}
          <p className="text-xs leading-5 text-muted-foreground">Protected and video slides stay in the deck. Apply a result when you are ready; approval is separate.</p>
          {!generationClean && <p className="text-sm text-muted-foreground">Save your edits before generating a complete carousel.</p>}
          <Button variant="outline" size="sm" disabled={defaultsLoading || !generationClean || !!busy || !!pending || hasRunningJob || !!stylesError || !styles.length} onClick={() => void getEstimate("carousel")}>
            {busy === "estimate" ? "Estimating…" : "Estimate full carousel"}
          </Button>
          {estimate?.kind === "carousel" && !pending && (
            <div className="space-y-3 rounded-lg border bg-background p-4">
              <p className="text-sm font-medium">{estimate.slideCount ?? estimate.options?.slideCount} slides · {estimate.imageCount ?? estimate.options?.imageCount} illustrations · {estimate.model}</p>
              <p className="text-sm leading-6">{estimate.reservationMicros === undefined ? "Your role cannot view cost estimates. Ask an owner to review this request." : <>Full-run reservation: <strong>{usd(estimate.reservationMicros)}</strong>. Includes all slide copy, selected illustrations{estimate.repairReserveMicros ? <> and up to {usd(estimate.repairReserveMicros)} for one repair pass, sent only if the self-check finds a problem</> : null}. Actual charges may differ; unused reservation is released.</>}</p>
              {estimate.brief && (
                <div className="space-y-3 rounded-md border p-3">
                  <div>
                    <p className="text-sm font-medium">What the generator will work from</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">Check these along with the cost. Change a line and update the estimate, or clear it to go back to the default. Facts are never assumed.</p>
                  </div>
                  {requiredQuestion && <p role="alert" className="text-sm text-destructive">{requiredQuestion.question}</p>}
                  <fieldset disabled={!!busy || hasRunningJob} className="grid gap-3 sm:grid-cols-2">
                    {editableBrief.map(([key, label]) => {
                      const entry = estimate.brief!.fields[key], asked = estimate.brief!.questions?.find(question => question.field === key);
                      const edited = key in briefDraft && (briefDraft[key] ?? "").trim() !== (estimate.options?.brief?.[key] ?? "");
                      return (
                        <div key={key} className="space-y-1">
                          <Label htmlFor={`${field}-resolved-${key}`}>{label}</Label>
                          <Input id={`${field}-resolved-${key}`} maxLength={300} aria-invalid={asked?.required && !edited ? true : undefined} aria-describedby={`${field}-resolved-${key}-source`} placeholder={entry.source === "missing" ? (asked?.required ? "Needed before generating" : "Left to the generator, which will say what it chose") : entry.source === "request" ? "" : entry.value} value={briefFieldValue(briefDraft, key, entry)} onChange={e => setBriefDraft(current => ({ ...current, [key]: e.target.value }))} />
                          <p id={`${field}-resolved-${key}-source`} className="text-xs text-muted-foreground">{edited ? "Changed. Update the estimate to use it." : briefSourceLabel[entry.source]}</p>
                        </div>
                      );
                    })}
                  </fieldset>
                  <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[8rem_1fr]">
                    {readOnlyBrief.map(([key, label]) => { const entry = estimate.brief!.fields[key]; return (
                      <div key={key} className="contents">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd>{entry.value || "—"} <span className="text-muted-foreground">({briefSourceLabel[entry.source]})</span></dd>
                      </div>
                    ); })}
                  </dl>
                  {!!estimate.brief.gaps.length && <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{estimate.brief.gaps.map((gap, n) => <li key={n}>{gap}</li>)}</ul>}
                  <p className="text-xs leading-5 text-muted-foreground">{skillSummary(estimate.skills, estimate.guidance)} {guidanceSummary(estimate.guidance)}</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Uses the existing project budget. {(estimate.stages ?? ["Plan and write", "Create illustrations", "Compose layouts"]).join(" → ")}</p>
              {estimateCurrent ? (
                <Button size="sm" disabled={!!busy || !generationClean || hasRunningJob || estimate.reservationMicros === undefined || !estimate.contextToken || estimate.ready === false} onClick={() => void queue()}>
                  <Sparkles className="size-4" aria-hidden="true" /> Generate carousel{estimate.reservationMicros !== undefined ? ` · reserve ${usd(estimate.reservationMicros)}` : ""}
                </Button>
              ) : (
                <div className="space-y-2">
                  <p role="status" className="text-sm">You changed what the generator will work from. Update the estimate to see the new brief and cost before generating.</p>
                  <Button variant="outline" size="sm" disabled={defaultsLoading || !generationClean || !!busy || hasRunningJob} onClick={() => void getEstimate("carousel")}>{busy === "estimate" ? "Estimating…" : "Update estimate"}</Button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      </TabsContent>
      <TabsContent value="edit" forceMount className="space-y-4 data-[state=inactive]:hidden">
      {slides.length ? (
        <>
          <div
            className="flex gap-2 overflow-x-auto rounded-xl border bg-card p-3"
            aria-label="Slides"
          >
            {slides.map((value, position) => (
              <button
                type="button"
                key={value.id}
                aria-pressed={value.id === slide?.id}
                onClick={() => {
                  setSelected(value.id);
                  setEstimate(null);
                }}
                className={`w-28 shrink-0 rounded-lg border p-2 text-left focus-visible:outline-2 focus-visible:outline-ring ${value.id === slide?.id ? "border-primary bg-accent" : "hover:bg-muted"}`}
              >
                <span className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                  <span>Slide {position + 1}</span>
                  {value.locked && (
                    <LockKeyhole
                      className="size-3"
                      aria-label="Protected from AI"
                    />
                  )}
                </span>
                <div className="pointer-events-none mt-2">
                  <SlideCanvas
                    slide={value}
                    index={position}
                    total={slides.length}
                    asset={allAssets.find(
                      (asset) => asset.id === value.assetId,
                    )}
                    loadMedia={loadMedia}
                    previewAllowed={studio.capabilities.export}
                  />
                </div>
              </button>
            ))}
            {studio.capabilities.edit && canEdit && (
              <Button
                variant="ghost"
                className="h-auto min-h-24 shrink-0 self-stretch"
                disabled={!editable || slides.length >= 10}
                onClick={() => {
                  const next = makeSlide();
                  setSlides([...slides, next]);
                  setSelected(next.id);
                  setEstimate(null);
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add slide
              </Button>
            )}
          </div>
          {slide && (
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-3 rounded-xl border bg-muted/50 p-4 sm:p-6">
                <SlideCanvas
                  slide={slide}
                  index={index}
                  total={slides.length}
                  asset={allAssets.find((a) => a.id === slide.assetId)}
                  loadMedia={loadMedia}
                  previewAllowed={studio.capabilities.export}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Slide {index + 1} of {slides.length}
                    {slide.type === "video" ? " · Video poster" : ""}
                  </span>
                  <span>{dirty ? "Unsaved changes" : unsavedDeck ? "New draft" : "Saved"}</span>
                </div>
                <div className="flex flex-wrap justify-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!editable || index === 0}
                    onClick={() => reorder(-1)}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                    Earlier
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!editable || index === slides.length - 1}
                    onClick={() => reorder(1)}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                    Later
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!editable || slides.length <= 2}
                    onClick={() => {
                      setSlides(slides.filter((s) => s.id !== slide.id));
                      setSelected(slides[Math.max(0, index - 1)].id);
                      setEstimate(null);
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
              <fieldset
                disabled={!editable}
                className="min-w-0 space-y-4 rounded-xl border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">Slide details</h4>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={
                      slide.locked
                        ? "Allow AI changes to this slide"
                        : "Protect this slide from AI changes"
                    }
                    aria-pressed={slide.locked}
                    onClick={() => change({ locked: !slide.locked })}
                  >
                    {slide.locked ? (
                      <LockKeyhole className="size-4" />
                    ) : (
                      <UnlockKeyhole className="size-4" />
                    )}
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${field}-type`}>Media type</Label>
                  <select
                    id={`${field}-type`}
                    className={selectClass}
                    value={slide.type}
                    onChange={(e) =>
                      change({
                        type: e.target.value as Slide["type"],
                        assetId: undefined,
                      })
                    }
                  >
                    <option value="image">Image / text</option>
                    <option value="video">Video</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${field}-heading`}>Heading</Label>
                  <Textarea
                    id={`${field}-heading`}
                    value={slide.heading}
                    maxLength={160}
                    rows={3}
                    onChange={(e) => change({ heading: e.target.value })}
                  />
                  <p className="text-right text-xs tabular-nums text-muted-foreground">
                    {slide.heading.length}/160
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${field}-body`}>Body</Label>
                  <Textarea
                    id={`${field}-body`}
                    value={slide.body}
                    maxLength={800}
                    rows={5}
                    onChange={(e) => change({ body: e.target.value })}
                  />
                  <p className="text-right text-xs tabular-nums text-muted-foreground">
                    {slide.body.length}/800
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["background", "Background"],
                      ["textColor", "Text color"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-2">
                      <Label htmlFor={`${field}-${key}`}>{label}</Label>
                      <Input
                        id={`${field}-${key}`}
                        type="color"
                        value={slide[key]}
                        onChange={(e) => change({ [key]: e.target.value })}
                        className="h-10 cursor-pointer p-1"
                      />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2"><Label htmlFor={`${field}-layout`}>Layout</Label>
                    <select id={`${field}-layout`} className={selectClass} value={slide.layout ?? ""} onChange={e => change({ layout: (e.target.value || undefined) as Slide["layout"] })}>
                      <option value="">Classic</option>{["cover", "split", "editorial", "quote", "steps", "closing"].map(layout => <option key={layout} value={layout}>{layout[0].toUpperCase() + layout.slice(1)}</option>)}
                    </select>
                  </div>
                  <div className="space-y-2"><Label htmlFor={`${field}-font`}>Type style</Label>
                    <select id={`${field}-font`} className={selectClass} value={slide.font ?? "sans"} onChange={e => change({ font: e.target.value as Slide["font"] })}><option value="sans">Sans serif</option><option value="serif">Serif</option></select>
                  </div>
                </div>
                {slide.layout && <>
                  <div className="space-y-2"><Label htmlFor={`${field}-accent`}>Accent</Label><Input id={`${field}-accent`} type="color" value={slide.accent ?? "#B75B77"} onChange={e => change({ accent: e.target.value })} className="h-10 cursor-pointer p-1" /></div>
                  <div className="space-y-2"><Label htmlFor={`${field}-footer`}>Footer</Label><Input id={`${field}-footer`} value={slide.footer ?? "Maple Studios"} maxLength={60} onChange={e => change({ footer: e.target.value })} /></div>
                </>}
                <div className="space-y-2">
                  <Label htmlFor={`${field}-asset`}>Attached media</Label>
                  <select
                    id={`${field}-asset`}
                    className={selectClass}
                    value={slide.assetId ?? ""}
                    onChange={(e) =>
                      change({ assetId: e.target.value || undefined })
                    }
                  >
                    <option value="">
                      {slide.type === "image" ? "Text only" : "Choose a video"}
                    </option>
                    {slide.assetId &&
                      !allAssets.some((a) => a.id === slide.assetId) && (
                        <option value={slide.assetId}>
                          Media unavailable — reload
                        </option>
                      )}
                    {allAssets
                      .filter((a) =>
                        slide.type === "video"
                          ? a.mime === "video/mp4"
                          : a.mime.startsWith("image/"),
                      )
                      .map((asset, n) => (
                        <option value={asset.id} key={asset.id}>
                          Asset {n + 1} · {asset.mime.split("/")[1]} ·{" "}
                          {asset.id.slice(-6)}
                        </option>
                      ))}
                  </select>
                </div>
                {canUpload && uploadsEnabled && (
                  <div className="space-y-2">
                    <Label
                      htmlFor={`${field}-upload`}
                      className="flex items-center gap-2"
                    >
                      <ImagePlus className="size-4" aria-hidden="true" />
                      Upload {slide.type === "video" ? "video" : "image"}
                    </Label>
                    <Input
                      id={`${field}-upload`}
                      type="file"
                      accept={
                        slide.type === "video"
                          ? "video/mp4"
                          : "image/png,image/jpeg,image/webp"
                      }
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const target = slide.id;
                        void run("upload", async () => {
                          const asset = await onUpload(file);
                          if (asset) {
                            setAssets((current) => [...current, asset]);
                            setSlides((current) =>
                              current.map((s) =>
                                s.id === target
                                  ? { ...s, assetId: asset.id }
                                  : s,
                              ),
                            );
                            setNotice(
                              "Media uploaded. Save the carousel to keep this placement.",
                            );
                          }
                        });
                      }}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor={`${field}-prompt`}>Visual direction</Label>
                  <Textarea
                    id={`${field}-prompt`}
                    rows={4}
                    value={slide.visualPrompt}
                    maxLength={3000}
                    placeholder="Describe the illustration. Text is added separately."
                    onChange={(e) => change({ visualPrompt: e.target.value })}
                  />
                </div>
                <Label className="items-start text-xs leading-5">
                  <Checkbox
                    checked={slide.locked}
                    onCheckedChange={(value) =>
                      change({ locked: value === true })
                    }
                  />
                  Protect from AI edits. You can still edit this slide manually.
                </Label>
                {!!slide.sourceIds.length && (
                  <p className="break-all text-xs text-muted-foreground">
                    Source references: {slide.sourceIds.join(", ")}
                  </p>
                )}
              </fieldset>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No carousel has been created for this item.
        </div>
      )}
      {studio.capabilities.generate && canEdit && (
        <section
          className="space-y-3 rounded-xl border bg-card p-4"
          aria-label="Assisted creation"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              Assisted creation
            </h4>
            <Badge
              variant={
                studio.deck.storyboardApproved && !dirty
                  ? "secondary"
                  : "outline"
              }
            >
              {studio.deck.storyboardApproved && !dirty
                ? "Storyboard approved"
                : "Storyboard not approved"}
            </Badge>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Save your slides, estimate the request, then start generation.
            Results stay separate until you apply them. Models and spending caps
            are managed in Settings.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={
                !clean ||
                !!busy ||
                !!pending ||
                requestInProgress("storyboard") ||
                slides.every((s) => s.locked)
              }
              onClick={() => void getEstimate("storyboard")}
            >
              Estimate storyboard
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                !clean || !!busy || !!pending || studio.deck.storyboardApproved
              }
              onClick={() =>
                void run("approve", async () =>
                  accept(
                    await contentApi<Studio>(
                      `${path}/storyboard-approval`,
                      "POST",
                      { revision: studio.deck.revision },
                    ),
                    "Storyboard approved for image generation.",
                  ),
                )
              }
            >
              <Check className="size-4" aria-hidden="true" />
              Approve storyboard
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                !clean ||
                !!busy ||
                !!pending ||
                !studio.deck.storyboardApproved ||
                !slide ||
                slide.locked ||
                slide.type !== "image" ||
                !slide.visualPrompt.trim() ||
                requestInProgress("image", slide.id)
              }
              onClick={() => void getEstimate("image")}
            >
              Estimate this image
            </Button>
          </div>
          {hasRunningJob && (
            <p className="text-xs text-muted-foreground">
              An active request disables another request of the same kind for
              that slide. Wait for it to finish or cancel it in Generation
              history.
            </p>
          )}
          {!clean && (
            <p className="text-xs text-muted-foreground">
              Save all edits before requesting a generation estimate.
            </p>
          )}
          {estimate && estimate.kind !== "carousel" && !pending && (
            <div className="space-y-3 rounded-lg bg-accent p-3 text-accent-foreground">
              <p className="text-sm font-medium">
                {estimate.kind === "image" ? "Image" : "Storyboard"} ·{" "}
                {estimate.model}
              </p>
              <p className="text-xs leading-5">
                {estimate.reservationMicros === undefined
                  ? "Your role cannot view cost estimates. Ask an owner to review this request."
                  : `Conservative reservation: ${usd(estimate.reservationMicros)}. Actual provider charges may differ; this uses the existing project budget.`}
              </p>
              <Button
                size="sm"
                disabled={
                  !!busy ||
                  !clean ||
                  estimate.reservationMicros === undefined ||
                  requestInProgress(estimate.kind, estimate.slideId)
                }
                onClick={() => void queue()}
              >
                Generate {estimate.kind === "image" ? "image" : "storyboard"}
                {estimate.reservationMicros !== undefined
                  ? ` · reserve ${usd(estimate.reservationMicros)}`
                  : ""}
              </Button>
            </div>
          )}

        </section>
      )}
      </TabsContent>
      <TabsContent value="results" forceMount className="space-y-4 data-[state=inactive]:hidden">
      {!!studio.deck.versions?.length && (
        <details className="space-y-3 rounded-xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Saved versions{" "}
            <span className="ml-1 font-normal text-muted-foreground">
              ({studio.deck.versions.length})
            </span>
          </summary>
          <p className="text-xs leading-5 text-muted-foreground">
            Preview a saved revision or restore it as an unsaved draft. Current
            protected slides remain unchanged. Restore never saves
            automatically.
          </p>
          <ul className="divide-y">
            {[...studio.deck.versions].reverse().map((version) => (
              <li
                key={version.revision}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    Revision {version.revision} · {version.slides.length} slides
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(version.updatedAt).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    IST
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-pressed={previewRevision === version.revision}
                    onClick={() =>
                      setPreviewRevision((current) =>
                        current === version.revision ? null : version.revision,
                      )
                    }
                  >
                    {previewRevision === version.revision
                      ? "Hide preview"
                      : "Preview"}
                  </Button>
                  {studio.capabilities.edit && canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!editable || !!attachedAssets}
                      onClick={() => restoreVersion(version)}
                    >
                      Restore as draft
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {previewVersion && (
            <div className="space-y-3 border-t pt-4">
              <h5 className="text-sm font-medium">
                Revision {previewVersion.revision} preview
              </h5>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {previewVersion.slides.map((value, position) => (
                  <div key={value.id}>
                    <SlideCanvas
                      slide={value}
                      index={position}
                      total={previewVersion.slides.length}
                      asset={allAssets.find(
                        (asset) => asset.id === value.assetId,
                      )}
                      loadMedia={loadMedia}
                      previewAllowed={studio.capabilities.export}
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Slide {position + 1}
                      {value.locked ? " · Protected" : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </details>
      )}
      <section
        className="space-y-3 rounded-xl border bg-card p-4"
        aria-label="Generation jobs"
      >
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-sm font-semibold">Generation history</h4>
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={() => void loadJobs()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>
        {jobsError && (
          <p role="alert" className="text-sm text-destructive">
            {jobsError}
          </p>
        )}
        {!jobs.length && !jobsError && (
          <p className="text-xs text-muted-foreground">
            No generation requests yet. Start in Create, then preview and apply your results here.
          </p>
        )}
        <div className="divide-y">
          {jobs.map((job) => (
            <article key={job._id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {job.kind === "carousel" ? "Complete carousel" : job.kind === "image" ? "Image" : "Storyboard"}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    {job.cacheHit ? "· Reused result" : ""}
                  </span>
                </p>
                <Badge variant="outline">
                  {job.cancelRequested ? "Cancellation requested" : job.state}
                </Badge>
              </div>
              {job.progress && <p role="status" className="text-xs text-muted-foreground">{job.progress.stage.replace(/[_-]/g, " ")} · {job.progress.completedImages} / {job.progress.totalImages} illustrations</p>}
              {job.resultStyle && <p className="text-xs text-muted-foreground">{job.resultStyle.name} · style v{job.resultStyle.revision}</p>}
              {!!job.quality?.repairs?.length && <div className="text-xs"><p className="text-muted-foreground">Fixed by the self-check before you saw it</p><ul className="list-disc space-y-1 pl-4">{job.quality.repairs.map((repair, n) => <li key={n}>{repair}</li>)}</ul></div>}
              {!!job.quality?.warnings.length && <div className="text-xs"><p className="text-muted-foreground">Check before you apply</p><ul className="list-disc space-y-1 pl-4">{job.quality.warnings.map((warning, n) => <li key={n}>{warning}</li>)}</ul></div>}
              {job.notes && (!!job.notes.takeaway || !!job.notes.assumptions.length || !!job.notes.proofWanted.length || !!job.notes.decisions.length) && (
                <div className="space-y-2 rounded-md border p-3 text-xs">
                  <p className="text-sm font-medium">For your review</p>
                  {job.notes.takeaway && <p><span className="text-muted-foreground">Takeaway it wrote toward:</span> {job.notes.takeaway}</p>}
                  {!!job.notes.assumptions.length && <div><p className="text-muted-foreground">Assumptions made</p><ul className="list-disc space-y-1 pl-4">{job.notes.assumptions.map((note, n) => <li key={n}>{note}</li>)}</ul></div>}
                  {!!job.notes.proofWanted.length && <div><p className="text-muted-foreground">Proof that would strengthen it</p><ul className="list-disc space-y-1 pl-4">{job.notes.proofWanted.map((note, n) => { const position = job.result?.findIndex(s => s.id === note.slideId) ?? -1; return <li key={n}>{position >= 0 ? `Slide ${position + 1}: ` : ""}{note.need}</li>; })}</ul></div>}
                  {!!job.notes.decisions.length && <div><p className="text-muted-foreground">Decisions for you</p><ul className="list-disc space-y-1 pl-4">{job.notes.decisions.map((note, n) => <li key={n}>{note}</li>)}</ul></div>}
                </div>
              )}
              {job.costMicros !== undefined && (
                <p className="text-xs text-muted-foreground">
                  Recorded cost: {usd(job.costMicros)}
                </p>
              )}
              {job.state === "generated" &&
                job.revision !== undefined &&
                job.revision !== studio.deck.revision && (
                  <p className="text-xs text-muted-foreground">
                    The saved item changed after this request. This result
                    cannot replace the newer revision.
                  </p>
                )}
              {job.error && (
                <p className="text-xs text-destructive">{job.error}</p>
              )}
              {job.state === "uncertain" && (
                <p className="text-xs text-muted-foreground">
                  The provider outcome is uncertain. Review usage in Settings
                  before starting another paid request.
                </p>
              )}
              {job.result && job.state === "generated" && (
                <CarouselResultPreview
                  open={expandedResultId === job._id}
                  onToggle={() => setExpandedResultId(current => current === job._id ? null : job._id)}
                  label={`proposed ${job.kind === "carousel" ? "complete carousel" : job.kind === "image" ? "image" : "slide copy"} · ${job.result.length} slides`}
                >
                    {job.kind === "carousel" ? (
                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {job.result.map((value, position) => <div key={value.id} className="space-y-2">
                          <SlideCanvas slide={value} index={position} total={job.result!.length} asset={allAssets.find(a => a.id === value.assetId)} loadMedia={loadMedia} previewAllowed={studio.capabilities.export} />
                          <p className="text-xs text-muted-foreground">Slide {position + 1}{value.locked || value.type === "video" ? " · Protected" : ""}{value.layout ? ` · ${value.layout}` : ""}</p>
                        </div>)}
                      </div>
                    ) : job.kind === "image"
                      ? (() => {
                          const proposed =
                            job.result.find((s) => s.id === job.slideId) ??
                            job.result.find(
                              (s) =>
                                s.assetId &&
                                !slides.some(
                                  (old) =>
                                    old.id === s.id &&
                                    old.assetId === s.assetId,
                                ),
                            );
                          return proposed &&
                            allAssets.some((a) => a.id === proposed.assetId) ? (
                            <SlideCanvas
                              slide={proposed}
                              index={job.result.findIndex(
                                (s) => s.id === proposed.id,
                              )}
                              total={job.result.length}
                              asset={allAssets.find(
                                (a) => a.id === proposed.assetId,
                              )}
                              loadMedia={loadMedia}
                              previewAllowed={studio.capabilities.export}
                            />
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              Image result is ready. Apply it to view the
                              attached image in the canvas.
                            </p>
                          );
                        })()
                      : job.result.map((value, n) => (
                          <div
                            key={value.id}
                            className="border-b pb-3 last:border-0"
                          >
                            <p className="text-xs text-muted-foreground">
                              Slide {n + 1}
                              {value.locked ? " · Protected" : ""}
                            </p>
                            <p className="mt-1 text-sm font-medium">
                              {value.heading}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">
                              {value.body}
                            </p>
                          </div>
                        ))}
                </CarouselResultPreview>
              )}
              {job.state === "generated" && (
                <Button
                  size="sm"
                  disabled={
                    !(job.kind === "carousel" ? generationClean : clean) ||
                    !canEdit ||
                    !!busy ||
                    !!pending ||
                    (job.revision !== undefined &&
                      job.revision !== studio.deck.revision)
                  }
                  onClick={() =>
                    void run("apply", async () => {
                      await accept(
                        await contentApi<Studio>(
                          `${path}/jobs/${encodeURIComponent(job._id)}/apply`,
                          "POST",
                          { revision: studio.deck.revision },
                        ),
                        "Generated result applied. Review your slides before delivery.",
                      );
                      setPanel("edit");
                      await loadJobs();
                    })
                  }
                >
                  Apply result
                </Button>
              )}
              {["queued", "running"].includes(job.state) && canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy || job.cancelRequested}
                  onClick={() =>
                    void run("cancel", async () => {
                      await contentApi(
                        `${path}/jobs/${encodeURIComponent(job._id)}/cancel`,
                        "POST",
                      );
                      await loadJobs();
                      setNotice(
                        "Cancellation requested. A provider call already in progress may still incur a charge.",
                      );
                    })
                  }
                >
                  Cancel request
                </Button>
              )}
            </article>
          ))}
        </div>
      </section>
      </TabsContent>
      <TabsContent value="export" forceMount className="space-y-4 data-[state=inactive]:hidden">
      <section
        className="space-y-4 rounded-xl border bg-card p-4"
        aria-label="Export and review"
      >
        <div>
          <h4 className="text-sm font-semibold">Export & review</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Save first. PNG and JPEG exports match the canvas. Video downloads
            here are still posters; the original video stays attached.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Slide image format"
            className={`${selectClass} max-w-32`}
            value={format}
            onChange={(e) => setFormat(e.target.value as typeof format)}
          >
            <option value="image/png">PNG</option>
            <option value="image/jpeg">JPEG</option>
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={!studio.capabilities.export || !clean || !slide || !!busy}
            onClick={() => void run("export", () => raster([slide]))}
          >
            <Download className="size-4" aria-hidden="true" />
            Current slide
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!studio.capabilities.export || !clean || !!busy}
            onClick={() => void run("export", () => raster(slides))}
          >
            Download each slide
          </Button>
        </div>
        <div className="space-y-3 border-t pt-4">
          <h5 className="text-sm font-medium">Figma handoff</h5>
          <p className="text-xs leading-5 text-muted-foreground">
            Import the exported JSON with the Maple Content plugin, then return
            its JSON here. Text, colors, supported layout settings and slide order sync; media is
            retained. Imported slides are protected from AI edits.
          </p>
          <a
            href="/downloads/maple-content-figma.zip"
            download
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Download className="size-4" aria-hidden="true" />
            Download the Maple Content Figma plugin
          </a>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              disabled={!studio.capabilities.export || !clean || !!busy}
              onClick={() =>
                void run("figma-export", async () => {
                  const value = await contentApi(`${path}/export`);
                  downloadBlob(
                    new Blob([JSON.stringify(value, null, 2)], {
                      type: "application/json",
                    }),
                    `maple-${item.id}-figma.json`,
                  );
                  setNotice("Figma handoff JSON downloaded.");
                })
              }
            >
              <FileJson className="size-4" aria-hidden="true" />
              Export to Figma
            </Button>
            {studio.capabilities.edit && canEdit && (
              <div className="min-w-0 space-y-1">
                <Label htmlFor={`${field}-figma`} className="text-xs">
                  Return Figma JSON · up to 100 KB
                </Label>
                <Input
                  id={`${field}-figma`}
                  type="file"
                  accept="application/json,.json"
                  disabled={!clean || !!busy || !!pending}
                  className="max-w-xs"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    void run("figma-import", async () => {
                      if (file.size > 100 * 1024)
                        throw new Error(
                          "Choose a Figma JSON file no larger than 100 KB.",
                        );
                      let value: unknown;
                      try {
                        value = JSON.parse(await file.text());
                      } catch {
                        throw new Error(
                          "This file is not valid JSON. Export it from the Maple Content plugin.",
                        );
                      }
                      await accept(
                        await contentApi<Studio>(
                          `${path}/figma`,
                          "POST",
                          value,
                        ),
                        "Figma edits imported. Media retained and slides protected from AI edits.",
                      );
                    });
                  }}
                />
              </div>
            )}
          </div>
        </div>
        {canEdit && canUpload && uploadsEnabled && (
          <div className="space-y-3 border-t pt-4">
            <h5 className="text-sm font-medium">Attach slides to a channel</h5>
            <p className="text-xs leading-5 text-muted-foreground">
              Append rendered JPEG slides and original video assets to the
              selected channel, preserving existing attachments. Videos retain
              their original audio and picture; canvas text is not burned into
              video. Review and submit from the channel section.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Channel for rendered slides"
                className={`${selectClass} max-w-48`}
                disabled={!!busy || !!attachedAssets}
                value={channel}
                onChange={(e) => {
                  setChannel(e.target.value as Channel);
                  setAttachConfirm(false);
                }}
              >
                {Object.entries(channels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  !clean || !!busy || !!pending || !studio.capabilities.export
                }
                onClick={() => setAttachConfirm(true)}
              >
                <Upload className="size-4" aria-hidden="true" />
                Prepare review assets
              </Button>
            </div>
            {attachConfirm && (
              <div className="space-y-3 rounded-lg bg-accent p-3">
                <p className="text-sm text-accent-foreground">
                  Append {slides.length} slide assets to {channels[channel]}?
                  This uploads rendered images and returns an approved channel
                  to production.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!!busy || !clean}
                    onClick={() => void run("attach", attach)}
                  >
                    {busy === "attach"
                      ? "Preparing assets…"
                      : attachedAssets
                        ? "Retry attaching uploaded assets"
                        : "Render and attach"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!busy}
                    onClick={() => setAttachConfirm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
      </TabsContent></Tabs>
    </section>
  );
}
