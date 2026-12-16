"use client";

import {initialStyle, type Identity} from "../brand-identity";
import { patchPictures, type PictureScope } from "./picture-tools";
import { collageInfo } from "./layout-module";
import { fileStem, slideFile } from "./file-names";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { contentApi, readAsset, uploadAsset, channels, type Asset, type Channel, type Item } from "../api";
import { TeamRequestError } from "../../team/api";
import { message } from "../../business/api";
import { afterConflict, hasCarouselEdits } from "../carousel-draft";
import { carouselRequest, estimateQuery, sameRequest, type CarouselBrief, type ImageChoice, type SkillChoice } from "../carousel-brief";
import { characterViews, keptCharacter, type CharacterView } from "./character-options";
import { appliedItselfNotice, appliesItself, arrivesApplied, costCheckIsDue, opensGenerate, refusalDropsEstimate, resultAtStake, resultBlock, saveWarning } from "./generate-flow";
import { type PictureRequest, automaticIllustrations, clampIllustrations, defaultImageChoice, illustrationsUnavailable, fallbackImageChoice, illustrationRoom, imageEstimateStale, imageQuery, imageRequest, withImageChoice } from "./image-options";
import type { CopywritingSkills } from "../copywriting";
import { renderSlide } from "../carousel-renderer";
import { canRedo, canUndo, createHistory, record, redo, select, undo, type History } from "./editor-history";
import { addSlide, changeEvery, changeOne, changedSlide, duplicateSlide, maxSlides, minSlides, moveBy, moveSlideById, removeKeepingSelection, stepSelection } from "./slide-ops";
import { applyStyle, type StyleSample } from "./picker-data";
import { copyLook } from "./editor-shell";
import type { CarouselOptions, Estimate, GenerationRequest, Job, JobKind, MediaLoader, SavedVersion, Slide, Studio, StudioProps } from "./types";
import { marketingProjectId } from "./types";

/** Which screen of the Generate dialog is open: the whole carousel, the copy or one illustration, or the results. */
export type GenerateStep = "make" | "cost" | "part" | "results";
export type StudioDialog = null | "generate" | "export" | "review" | "attached" | "checks" | "media" | "direction";

const sameSlides = (a: Slide[], b: Slide[]) => JSON.stringify(a) === JSON.stringify(b);
const makeSlide = (heading = "", brand?: Studio["brand"]): Slide => ({
  id: crypto.randomUUID(), type: "image", heading: heading.slice(0, 160), body: "", visualPrompt: "",
  background: "#FBF0F3", textColor: "#48232E", locked: false, sourceIds: [],
  // A project that is somebody's brand names it on every new slide; Maple's own slides carry no name and keep Maple's mark.
  ...(brand ? { brand: brand.name, footer: brand.footer } : {}),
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
function canvasBlob(canvas: HTMLCanvasElement, mime: "image/png" | "image/jpeg") {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The slide could not be exported."))), mime, 0.94));
}

/**
 * Everything the carousel workspace knows and can do: the saved deck, the local draft with its undo
 * history, generation, export and attachment. The rules are the ones the tabbed studio had; only
 * the presentation around them changed.
 */
// Kept for this browser session only, so nothing about a person's work stays in the browser after they leave.
const dismissedKey = "maple:carousel-results-set-aside", boxedKey = "maple:carousel-boxed-kept";
function readDismissed(key = dismissedKey): string[] {
  try { const saved = JSON.parse(window.sessionStorage.getItem(key) ?? "[]"); return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string").slice(-200) : []; } catch { return []; }
}

export function useCarouselStudio({ item, projectId, active, canEdit, canUpload, uploadsEnabled, otherDirty, onUpload, onSaved, reportDirty, onBusy, locked = false, start, onStartUsed }: StudioProps) {
  const path = `/projects/${projectId}/items/${item.id}/studio`;
  const [dialog, setDialog] = useState<StudioDialog>(null);
  const [pictureScope, setPictureScope] = useState<PictureScope>("one");
  const [picturePlan, setPicturePlan] = useState<PictureRequest>();
  const referenceFiles = useRef(new WeakMap<File, { path: string; assetId: string }>());
  const [partKind, setPartKind] = useState<"image" | "storyboard">("storyboard");
  const [generateStep, setGenerateStep] = useState<GenerateStep>("make");
  const [studio, setStudio] = useState<Studio | null>(null);
  const [history, setHistory] = useState<History<Slide[]>>(() => createHistory<Slide[]>([], ""));
  const slides = history.present.value;
  const selected = history.present.selected;
  const [restoredRevision, setRestoredRevision] = useState<number | null>(null);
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
  // A refused estimate is shown beside the control that asked for it, not at the top of the dialog.
  const [estimateError, setEstimateError] = useState<{ kind: JobKind; text: string } | null>(null);
  const dropEstimate = useCallback(() => { setEstimate(null); setEstimateError(null); }, []);
  // What the server said when it refused a confirmation. Kept beside the confirm button while the cost is checked again, so the new figure does not appear unexplained.
  const [confirmRefusal, setConfirmRefusal] = useState<{ kind: JobKind; text: string } | null>(null);
  // Whether the project keeps a slide's existing image in a new run. It decides how many slides can take a new illustration.
  const [reuseFirst, setReuseFirst] = useState(false);
  const [concepts,setConcepts]=useState<import("./ConceptStudio").SetOfConcepts>();
  const [preparing,setPreparing]=useState(false);
  const [chosenOptions, setGenerationOptions] = useState<CarouselOptions>({ slideCount: 5, imageCount: 0, styleId: "maple-retro-editorial" });
  // Until someone picks a number, a run asks for as many illustrations as suit the deck. A project that saved a number starts from it.
  const [autoImages, setAutoImages] = useState(true);
  // Results asked for on this visit that go onto the slides by themselves: one illustration, or a carousel for a deck that had no slides.
  const autoApply = useRef(new Set<string>());
  // Why an automatic count stepped back to none, said beside the choice.
  const [autoNote, setAutoNote] = useState("");
  // Size and quality of generated illustrations, for a complete carousel and for a single image alike.
  const [imageChoice, setImageChoiceState] = useState<ImageChoice>(fallbackImageChoice);
  // Approved characters of the project, or null where the server offers none (older server, or no access).
  const [characters, setCharacters] = useState<CharacterView[] | null>(null);
  const [characterId, setCharacterId] = useState("");
  const [briefDraft, setBriefDraft] = useState<CarouselBrief>({});
  const [skillLibrary, setSkillLibrary] = useState<CopywritingSkills | null>(null);
  const [skillChoice, setSkillChoice] = useState<SkillChoice>({ automatic: true, selected: [] });
  /** The styles API's active entries, kept whole so the picker can read whatever each one carries. */
  const [styles, setStyles] = useState<unknown[]>([]);
  const [identity,setIdentity]=useState<Identity>();
  const [stylesError, setStylesError] = useState("");
  const [defaultsLoading, setDefaultsLoading] = useState(true);
  const generationTouched = useRef(false);
  const startOpened = useRef(false);
  // The style chosen in the one-box start, read once when the project's usual choices arrive.
  const startStyle = useRef(start?.styleId);
  // Results the person chose not to use from the workspace. They stay in Results; this only stops the offer.
  const [dismissedResults, setDismissedResults] = useState<string[]>(() => (typeof window === "undefined" ? [] : readDismissed()));
  // Decks whose boxed pictures the person chose to keep as they are, so the offer does not stand in the way of the next step.
  const [boxedKept, setBoxedKept] = useState<string[]>(() => (typeof window === "undefined" ? [] : readDismissed(boxedKey)));
  const pristineInitial = useRef<Slide[]>([]);
  const [pending, setPending] = useState<GenerationRequest | null>(null);
  const [format, setFormat] = useState<"image/png" | "image/jpeg">("image/png");
  const [channel, setChannel] = useState<Channel>(item.variants[0]?.channel ?? "instagram");
  const [attachConfirm, setAttachConfirm] = useState(false);
  const [attachedAssets, setAttachedAssets] = useState<Asset[] | null>(null);
  const draftRef = useRef<{ dirty: boolean; base: Slide[] }>({ dirty: false, base: [] });
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const dirty = !!studio && (restoredRevision !== null || hasCarouselEdits(slides, studio.deck.slides, pristineInitial.current));
  const unsavedDeck = !!studio && !sameSlides(slides, studio.deck.slides);
  draftRef.current = { dirty, base: studio?.deck.slides ?? [] };
  const callbacks = useRef({ onBusy, onSaved, onStartUsed });
  callbacks.current = { onBusy, onSaved, onStartUsed };
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const media = useRef(new Map<string, Promise<HTMLImageElement | HTMLVideoElement>>());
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
  const loadMedia = useCallback<MediaLoader>((asset) => {
    const known = media.current.get(asset.id);
    if (known) return known;
    const request = readAsset(projectId, asset, mediaAbort.current.signal).then((blob) =>
      new Promise<HTMLImageElement | HTMLVideoElement>((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        mediaUrls.current.push(url);
        const element = asset.mime === "video/mp4" ? document.createElement("video") : new window.Image();
        const timer = window.setTimeout(() => reject(new Error("Media preview timed out. Reload to try again.")), 20000);
        const finish = () => { window.clearTimeout(timer); resolve(element); };
        element.onerror = () => { window.clearTimeout(timer); reject(new Error("This media could not be decoded.")); };
        if (element instanceof HTMLVideoElement) {
          element.muted = true;
          element.preload = "auto";
          element.onloadeddata = finish;
        } else element.onload = finish;
        element.src = url;
      }));
    media.current.set(asset.id, request);
    void request.catch(() => media.current.delete(asset.id));
    return request;
  }, [projectId]);
  const allAssets = useMemo(() => [
    ...new Map([
      ...item.variants.flatMap((v) => v.assets), ...(studio?.assets ?? []), ...assets, ...jobs.flatMap((j) => j.assets ?? []),
    ].map((a) => [a.id, a])).values(),
  ], [item.variants, studio?.assets, assets, jobs]);
  const assetFor = useCallback((value: Slide) => allAssets.find((a) => a.id === value.assetId), [allAssets]);
  const index = Math.max(0, slides.findIndex((slide) => slide.id === selected));
  const slide: Slide | undefined = slides[index];
  const canEditDeck = !!studio?.capabilities.edit && canEdit;
  // The server's capability is by role. Generating is switched on for one project for now, and the server
  // refuses a cost check anywhere else, so no generate control is offered where it could only be refused.
  // When that widens, or the capability starts to say so itself, this second condition goes.
  const canGenerate = !!studio?.capabilities.generate && canEdit && item.projectId === marketingProjectId;
  const pictureIds = canGenerate && canEditDeck && canUpload && uploadsEnabled
    ? slides.filter((value, i) => value.type === "image" && !value.locked && collageInfo(value.layout, slides, i)?.mode !== "collage").map(value => value.id)
    : [];
  const canGeneratePicture = !!slide && pictureIds.includes(slide.id);
  const uploadContext = useRef({ slides, path, allowed: false });
  uploadContext.current = { slides, path, allowed: !!studio?.capabilities.export && !!pictureIds.length && !locked && !conflict && !pending };
  // What the account and the deck's state allow, whatever is running right now.
  const mayEdit = canEditDeck && !conflict && !pending && !locked;
  // Edits stay possible while the studio's own save is in flight, so typing is not interrupted by Cmd/Ctrl+S.
  const editable = mayEdit && (!busy || busy === "save");
  const generationClean = !dirty && !otherDirty && !conflict;
  const clean = generationClean && !!studio?.deck.slides.length;

  useEffect(() => {
    let live = true;
    setDefaultsLoading(true);
    void Promise.all([
      contentApi<{ styles: unknown[] }>(`/studio/styles?projectId=${item.projectId}`),
      contentApi<{ defaults: CarouselOptions; identity?:Identity }>(`/projects/${item.projectId}/creative-defaults`),
    ]).then(([result, saved]) => {
      if (!live) return;
      const activeStyles = (Array.isArray(result.styles) ? result.styles : []).filter((style): style is { id: string; active: boolean } =>
        !!style && typeof style === "object" && typeof (style as { id?: unknown }).id === "string" && (style as { active?: unknown }).active === true);
      setIdentity(saved.identity);
      setStyles(activeStyles);
      if (!generationTouched.current) {
        setGenerationOptions({
          slideCount: saved.defaults.slideCount, imageCount: clampIllustrations(saved.defaults.imageCount, saved.defaults.slideCount),
          styleId: initialStyle(activeStyles, startStyle.current ?? undefined, saved.identity?.styleId, saved.defaults.styleId),
        });
        setAutoImages(!(saved.defaults.imageCount > 0));
        setImageChoiceState(defaultImageChoice(saved.defaults));
      }
      setReuseFirst((saved.defaults as { reuseFirst?: unknown }).reuseFirst === true);
      dropEstimate();
      setStylesError("");
    }).catch((e) => { if (live) setStylesError(message(e)); }).finally(() => { if (live) setDefaultsLoading(false); });
    return () => { live = false; };
  }, [path, attempt, item.projectId, dropEstimate]);
  useEffect(() => {
    let live = true;
    // The skills library is optional context. Without access to it the picker is hidden and the server sends no skills.
    void contentApi<CopywritingSkills>(`/projects/${item.projectId}/copywriting/skills`)
      .then((library) => { if (live) setSkillLibrary(library); }).catch(() => { if (live) setSkillLibrary(null); });
    return () => { live = false; };
  }, [item.projectId, attempt]);
  useEffect(() => {
    let live = true;
    // Characters are optional. A server without the route, or an account without access, leaves the dialog as it was.
    void contentApi<unknown>(`/projects/${item.projectId}/studio/characters`)
      .then((response) => { if (live) { const views = characterViews(response); setCharacters(views); setCharacterId((chosen) => keptCharacter(chosen, views)); } })
      .catch(() => { if (live) { setCharacters(null); setCharacterId(""); } });
    return () => { live = false; };
  }, [item.projectId, attempt]);
  useEffect(() => {
    reportDirty("studio", dirty || !!pending || !!attachedAssets);
    return () => reportDirty("studio", false);
  }, [dirty, pending, attachedAssets, reportDirty]);
  useEffect(() => {
    let live = true;
    void contentApi<Studio>(path).then((next) => {
      if (!live) return;
      if (draftRef.current.dirty && !sameSlides(draftRef.current.base, next.deck.slides)) {
        setConflict(true);
        setError("The saved deck changed. Your edits are still here. Copy any changes you need before reloading.");
        return;
      }
      setStudio(next);
      if (!draftRef.current.dirty) {
        setRestoredRevision(null);
        const initial = next.deck.slides.length ? next.deck.slides : canEdit && next.capabilities.edit ? [makeSlide(item.title, next.brand), makeSlide("", next.brand)] : [];
        pristineInitial.current = next.deck.slides.length ? [] : initial;
        // A deck that differs from what is on screen starts a new undo history. A refresh that returns the
        // same slides (for example the item reloading after a save) keeps it.
        setHistory((current) => sameSlides(current.present.value, initial)
          ? current
          : createHistory(initial, initial.some((s) => s.id === current.present.selected) ? current.present.selected : initial[0]?.id ?? ""));
      }
      dropEstimate();
      setConflict(false);
    }).catch((e) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [path, item.revision, attempt, canEdit, item.title, dropEstimate]);

  const loadJobs = useCallback(async () => {
    try {
      const result = await contentApi<{ jobs: Job[] }>(`${path}/jobs`);
      setJobs(result.jobs);
      setJobsError("");
      const request = pendingRef.current;
      if (request && result.jobs.some((job) => job._id.endsWith(`:${request.eventId}`))) {
        setPending(null);
        dropEstimate();
      }
    } catch (e) {
      setJobsError(message(e));
    }
  }, [path, dropEstimate]);
  useEffect(() => { if (active) void loadJobs(); }, [active, loadJobs]);
  const hasRunningJob = jobs.some((job) => ["queued", "running"].includes(job.state));
  const hasReadyJob = jobs.some((job) => job.state === "generated");
  // An illustration goes onto its slide when it is ready, which makes any other result for the same slides unusable,
  // so one is not started while anything else is running, whichever slide it is for.
  const requestInProgress = (kind: JobKind, ...[]: [slideId?: string]) =>
    jobs.some((job) => ["queued", "running"].includes(job.state) && (kind === "image" || job.kind === kind));
  useEffect(() => {
    if (!active || !hasRunningJob) return;
    const timer = window.setInterval(() => void loadJobs(), 3500);
    return () => window.clearInterval(timer);
  }, [active, hasRunningJob, loadJobs]);

  async function run(label: string, action: () => Promise<void>) {
    // The item-level lock covers every action here, including those started from a dialog or a shortcut.
    if (busy || lockedRef.current) return;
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
  async function accept(next: Studio, success: string, sent?: Slide[]) {
    setRestoredRevision(null);
    setStudio(next);
    // A save keeps the undo history: edits typed while it was in flight stay as unsaved changes, and
    // an unchanged draft stays as it is. Anything else the server returns starts a new history.
    setHistory((current) => (sent && !sameSlides(current.present.value, sent)) || sameSlides(current.present.value, next.deck.slides)
      ? current
      : createHistory(next.deck.slides, next.deck.slides.some((s) => s.id === current.present.selected) ? current.present.selected : next.deck.slides[0]?.id ?? ""));
    setConflict(false);
    dropEstimate();
    setAttachedAssets(null);
    setAttachConfirm(false);
    setNotice(success);
    draftRef.current = { dirty: false, base: next.deck.slides };
    await callbacks.current.onSaved();
  }

  /**
   * Every local edit goes through here so it lands in the undo history and invalidates stale estimates.
   * Returns whether the edit changes anything, judged against the slides on screen.
   */
  function commit(next: (current: Slide[]) => { slides: Slide[]; selected?: string } | null, group?: string) {
    if (!editable) return false;
    const preview = next(slides);
    if (!preview || (sameSlides(preview.slides, slides) && (preview.selected ?? selected) === selected)) return false;
    setHistory((current) => {
      const result = next(current.present.value);
      if (!result) return current;
      return record(current, result.slides, result.selected ?? current.present.selected, { group, at: Date.now() });
    });
    dropEstimate();
    setNotice("");
    setAttachConfirm(false);
    return true;
  }
  // An asynchronous proof belongs to the exact draft it measured. Commit all selected
  // slides together so a single Undo also restores the original typography and crop.
  function applyDirection(base:Slide[], replacements:Map<string,Slide>){
    if(!replacements.size||busy||conflict)return false;
    return commit(current=>sameSlides(current,base)?{
      slides:current.map(s=>s.locked||s.type!=="image"?s:replacements.get(s.id)??s)
    }:null);
  }
  function change(patch: Partial<Slide>, group?: string) {
    if (!slide) return;
    const id = slide.id;
    commit((current) => ({ slides: current.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), group ? `${group}:${id}` : undefined);
  }
  /** Changes a slide by id, for the controls that sit on a slide other than the selected one. */
  function changeSlide(id: string, patch: Partial<Slide>, group?: string) {
    return commit((current) => ({ slides: changeOne(current, id, patch) }), group ? `${group}:${id}` : undefined);
  }
  /** The same change on every unprotected slide, as one undo step. */
  function changeAll(patch: Partial<Slide>, group?: string) {
    return commit((current) => ({ slides: changeEvery(current, patch) }), group ? `${group}:all` : undefined);
  }
  /** Gives every unprotected slide the colours, type and style choices of one slide. One undo step. */
  function copyLookFrom(id: string) {
    return commit((current) => ({ slides: copyLook(current, id) }));
  }
  function selectSlide(id: string) {
    setHistory((current) => select(current, id));
    dropEstimate();
  }
  function step(offset: 1 | -1) {
    const next = stepSelection(slides, selected, offset);
    if (next === selected) return false;
    selectSlide(next);
    return true;
  }
  function reorder(offset: -1 | 1, id = slide?.id) {
    if (!id) return false;
    // The moved slide is the selection afterwards, whether it was moved by a key, a menu or a drag.
    return commit((current) => moveBy(current, id, offset));
  }
  function moveTo(id: string, overId: string, half: "before" | "after") {
    commit((current) => {
      const moved = moveSlideById(current, id, overId, half);
      return moved === current ? null : { slides: moved, selected: id };
    });
  }
  function add(afterId = selected) {
    const next = makeSlide("", studio?.brand);
    return commit((current) => addSlide(current, next, afterId));
  }
  function duplicate(id = slide?.id) {
    if (!id) return false;
    const copyId = crypto.randomUUID();
    return commit((current) => duplicateSlide(current, id, copyId));
  }
  function remove(id = slide?.id) {
    if (!id || !editable || slides.length <= minSlides) return false;
    const position = slides.findIndex((s) => s.id === id);
    if (position < 0 || !window.confirm(`Remove slide ${position + 1}? You can undo this until you reload the deck.`)) return false;
    return commit((current) => removeKeepingSelection(current, id, selected));
  }
  function applyStyleLook(sample: StyleSample, scope: "slide" | "deck") {
    const only = scope === "slide" ? slide?.id : undefined;
    if (scope === "slide" && !only) return;
    commit((current) => ({ slides: applyStyle(current, sample, only) }));
  }
  /** Undo and redo land on the slide they changed, so the change is visible. */
  function travel(move: (current: History<Slide[]>) => History<Slide[]>) {
    if (!editable || move(history) === history) return false;
    setHistory((current) => {
      const next = move(current);
      if (next === current) return current;
      const touched = changedSlide(current.present.value, next.present.value);
      return touched ? { ...next, present: { ...next.present, selected: touched } } : next;
    });
    dropEstimate();
    setAttachConfirm(false);
    return true;
  }
  const undoEdit = () => travel(undo);
  const redoEdit = () => travel(redo);
  function reload() {
    if ((dirty || attachedAssets) && !window.confirm("Discard your local slide changes and reload the saved deck? Uploaded files remain retained.")) return;
    draftRef.current.dirty = false;
    setStudio(null);
    setHistory(createHistory<Slide[]>([], ""));
    setError("");
    setAttachedAssets(null);
    setConflict(false);
    setAttempt((value) => value + 1);
  }
  const canSave = canEditDeck && unsavedDeck && !busy && !conflict && !pending && !otherDirty && !locked && slides.length >= minSlides;
  function save() {
    if (!studio || !canSave) return;
    const warning = saveWarning(resultAtStake(jobs, studio.deck.revision));
    if (warning && !window.confirm(warning)) return;
    const sent = slides;
    void run("save", async () => accept(
      await contentApi<Studio>(path, "PUT", { revision: studio.deck.revision, slides: sent, ...(restoredRevision !== null ? { restoreRevision: restoredRevision } : {}) }),
      "Saved. When you are ready, Prepare for review puts these slides on the post.", sent,
    ));
  }

  const chosenCharacter = picturePlan?.mode === "mask" && dialog === "generate" && generateStep === "part" ? "" : keptCharacter(characterId, characters);
  // Judged on the saved deck, which is what a run starts from.
  const room = illustrationRoom(studio?.deck.slides ?? [], chosenOptions.slideCount, reuseFirst);
  // Someone who cannot add media here, or a server whose uploads are not ready, would be refused any illustration: automatic asks for none.
  const imageCount = autoImages ? (canUpload && uploadsEnabled ? automaticIllustrations(chosenOptions.slideCount, room.free) : 0) : chosenOptions.imageCount;
  const generationOptions = useMemo(() => ({ ...chosenOptions, imageCount }), [chosenOptions, imageCount]);
  const requestOptions = { ...generationOptions, ...imageChoice, characterId: generationOptions.productId ? undefined : chosenCharacter };
  const currentRequest = carouselRequest(requestOptions, briefDraft, skillChoice);
  const latestRequest = useRef(currentRequest);
  latestRequest.current = currentRequest;
  /** A single-image estimate made for another size or quality is not one to generate from. */
  const imageEstimateCurrent = estimate?.kind !== "image" || (canGeneratePicture && estimate.slideId === slide?.id && !imageEstimateStale(estimate.imageOptions, imageChoice, chosenCharacter, picturePlan));
  const estimateCurrent = estimate?.kind === "carousel" && sameRequest(estimate.options, currentRequest);
  const requiredQuestion = estimate?.kind === "carousel" ? estimate.brief?.questions?.find((question) => question.required) : undefined;
  const activeSkills = skillLibrary?.skills.filter((skill) => skill.status === "active") ?? [];
  function setGeneration(patch: Partial<CarouselOptions>) {
    generationTouched.current = true;
    setGenerationOptions((current) => {
      const next = { ...current, ...patch };
      return { ...next, imageCount: clampIllustrations(next.imageCount, next.slideCount) };
    });
    dropEstimate();
  }
  /** A number of illustrations, none, or as many as suit the deck. */
  function setIllustrations(value: number | "auto") {
    generationTouched.current = true;
    setAutoNote("");
    setAutoImages(value === "auto");
    if (value !== "auto") setGenerationOptions((current) => ({ ...current, imageCount: clampIllustrations(value, current.slideCount) }));
    dropEstimate();
  }
  /** A character adds its reference images to every illustration and to the hold, so any estimate on screen is dropped. */
  function setCharacter(id: string) {
    generationTouched.current = true;
    setCharacterId(keptCharacter(id, characters));
    dropEstimate();
  }
  /** Changing the size or quality changes the hold, so any estimate on screen is dropped. */
  function setImageChoice(patch: Partial<ImageChoice>) {
    generationTouched.current = true;
    setImageChoiceState((current) => withImageChoice(current, patch));
    dropEstimate();
  }
  async function getEstimate(kind: JobKind) {
    if (kind === "image" && !canGeneratePicture) return;
    if (!(kind === "carousel" ? generationClean : clean) || !studio || requestInProgress(kind, kind === "image" ? slide?.id : undefined)) return;
    dropEstimate();
    const asked = currentRequest;
    await run("estimate", async () => {
      const slideId = kind === "image" ? slide?.id : undefined;
      try {
        const next = await contentApi<Omit<Estimate, "kind" | "slideId">>(
          `${path}/estimate?kind=${kind}${slideId ? `&slideId=${encodeURIComponent(slideId)}` : ""}${kind === "carousel" ? `&${estimateQuery(currentRequest)}` : kind === "image" ? `&${imageQuery(imageChoice, chosenCharacter, picturePlan)}` : ""}`,
        );
        if (kind === "image" && picturePlan && (!next.contextToken || next.image?.count !== picturePlan.slideIds.length ||
          JSON.stringify(next.image.targets?.map(t => t.slideId)) !== JSON.stringify(picturePlan.slideIds)))
          throw new Error("The estimate did not cover the chosen slides. Check the selection again.");
        if (next.revision !== studio.deck.revision) throw new Error("The deck changed. Reload before starting generation.");
        // The choices stay usable while a check runs. A figure for choices that have since changed is not shown; the check runs again for the new ones.
        if (kind === "carousel" && !sameRequest(asked, latestRequest.current)) return;
        setEstimate({ ...next, kind, ...(kind === "carousel" ? { options: currentRequest } : kind === "image" ? { imageOptions: imageRequest(imageChoice, chosenCharacter, picturePlan) } : {}), ...(slideId ? { slideId } : {}) });
        if (kind === "carousel") setGenerateStep((step) => (step === "results" || step === "part" ? step : "cost"));
      } catch (e) {
        // A count nobody chose is not worth a refusal: where only the illustrations are refused, the run is costed without them and the reason is said.
        if (kind === "carousel" && autoImages && asked.imageCount > 0 && illustrationsUnavailable(message(e))) {
          generationTouched.current = true;
          setAutoImages(false);
          setGenerationOptions((current) => ({ ...current, imageCount: 0 }));
          setAutoNote(`No illustrations in this run. ${message(e)}`);
          return;
        }
        // An estimate reserves nothing and changes nothing, so a refusal is kept beside the button that asked.
        setEstimateError({ kind, text: message(e) });
      }
    });
  }
  async function queue() {
    if(preparing)return;
    if (!pending && estimate?.kind === "carousel" && (!estimateCurrent || (currentRequest.agentChannel && !currentRequest.direction))) return;
    if (!pending && estimate && estimate.revision !== studio?.deck.revision) return;
    if (!pending && generateStep === "part" && estimate?.kind !== partKind) return;
    if ((!estimate && !pending)
      || (!pending && !imageEstimateCurrent)
      || (!pending && !(estimate?.kind === "carousel" ? generationClean : clean))
      || (!pending && estimate && requestInProgress(estimate.kind, estimate.slideId))) return;
    const request: GenerationRequest = pending ?? {
      revision: estimate!.revision, eventId: crypto.randomUUID(), kind: estimate!.kind,
      ...(estimate!.options ? { options: estimate!.options, contextToken: estimate!.contextToken } : estimate!.imageOptions ? { options: estimate!.imageOptions, contextToken: estimate!.contextToken } : {}),
      ...(estimate!.slideId ? { slideId: estimate!.slideId } : {}),
    };
    setPending(request);
    pendingRef.current = request;
    setConfirmRefusal(null);
    await run("generation", async () => {
      try {
        const { job } = await contentApi<{ job: { id: string; state: Job["state"] } }>(`${path}/jobs`, "POST", request);
        setJobs((current) => [
          { _id: job.id, kind: request.kind, state: job.state, revision: request.revision, ...(request.slideId ? { slideId: request.slideId } : {}) },
          ...current.filter((existing) => existing._id !== job.id),
        ]);
        if (request.kind === "image") setPicturePlan(undefined);
        if (appliesItself(request.kind, studio?.deck.slides.length ?? 1)) autoApply.current.add(job.id);
        setPending(null);
        dropEstimate();
        // Back to the slides: progress and then the result are shown there, with one action to use it.
        setGenerateStep("make");
        setDialog(null);
        await loadJobs();
      } catch (e) {
        if (e instanceof TeamRequestError && e.status < 500) setPending(null);
        // Refused for what it carried: the cost on screen is no longer one to confirm, so it is dropped and
        // checked again, and the server's reason stays beside the confirm button meanwhile.
        if (refusalDropsEstimate(e instanceof TeamRequestError ? e.status : undefined)) { dropEstimate(); setConfirmRefusal({ kind: request.kind, text: message(e) }); return; }
        throw e;
      }
    });
  }
  function applyJob(job: Job, itself = false) {
    if (!studio) return;
    void run("apply", async () => {
      await accept(
        await contentApi<Studio>(`${path}/jobs/${encodeURIComponent(job._id)}/apply`, "POST", { revision: studio.deck.revision }),
        itself && job.options?.picture && job.options.picture.slideIds.length > 1 ? `Saved ${job.options.picture.slideIds.length} pictures together. The previous version is in Results.` : itself ? appliedItselfNotice(job.kind, slides.findIndex((value) => value.id === job.slideId) + 1, job.quality?.warnings.length ?? 0)
          : "The generated result is now on your slides and saved. Check each slide, then export it or send it for review.",
      );
      setDialog(null);
      await loadJobs();
    });
  }
  function cancelJob(job: Job) {
    void run("cancel", async () => {
      await contentApi(`${path}/jobs/${encodeURIComponent(job._id)}/cancel`, "POST");
      await loadJobs();
      setNotice("Cancellation requested. A provider call already in progress may still incur a charge.");
    });
  }
  // A cover made of the deck's other pictures is exported and attached as it is drawn on the canvas.
  const deckForRender = { slides, asset: (value: Slide) => allAssets.find((asset) => asset.id === value.assetId) };
  async function raster(slidesToExport: Slide[]) {
    for (const value of slidesToExport) {
      const position = slides.findIndex((s) => s.id === value.id);
      const canvas = await renderSlide(value, position, slides.length, allAssets.find((a) => a.id === value.assetId), loadMedia, deckForRender);
      const blob = await canvasBlob(canvas, format);
      // Reauthorize at the download boundary even when media came from the local preview cache.
      const authorized = await contentApi<{ deckId: string; revision: number }>(`${path}/export`);
      if (!studio || authorized.deckId !== studio.deck.deckId || authorized.revision !== studio.deck.revision)
        throw new Error("The saved deck changed. No further files were downloaded. Your local slides are unchanged; reload when ready.");
      downloadBlob(blob, slideFile(item.title, position, slides.length, format === "image/png" ? "png" : "jpg", value.type === "video"));
    }
    setNotice(slidesToExport.length > 1 ? "Slide downloads started. Your browser may ask to allow multiple files." : "Slide download started.");
  }
  function exportImages(scope: "current" | "all") {
    // Checked here as well as on each button, because more than one place can ask for a download.
    if (!clean || !studio?.capabilities.export) return;
    if (scope === "current" && !slide) return;
    void run("export", () => raster(scope === "current" ? [slide!] : slides));
  }
  function exportFigma() {
    void run("figma-export", async () => {
      const value = await contentApi(`${path}/export`);
      downloadBlob(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }), `${fileStem(item.title)}-figma.json`);
      setNotice("Figma handoff JSON downloaded.");
    });
  }
  function importFigma(file: File) {
    void run("figma-import", async () => {
      if (file.size > 100 * 1024) throw new Error("Choose a Figma JSON file no larger than 100 KB.");
      let value: unknown;
      try {
        value = JSON.parse(await file.text());
      } catch {
        throw new Error("This file is not valid JSON. Export it from the Maple Content plugin.");
      }
      await accept(await contentApi<Studio>(`${path}/figma`, "POST", value), "Figma edits imported. Media retained and slides protected from AI edits.");
    });
  }
  /** `replace` takes the post's present files off it. What a reviewer was already sent keeps its own copy. */
  async function attach(replace: boolean) {
    if (!studio || !clean) return;
    // Pin both revisions before rendering; never append to a channel that changed while images were being uploaded.
    const fresh = (await contentApi<{ item: Item }>(`/projects/${projectId}/items/${item.id}`)).item;
    if (fresh.revision !== studio.deck.revision) throw new Error("The item changed. Reload before attaching rendered slides.");
    const variant = fresh.variants.find((v) => v.channel === channel);
    const existingIds = replace ? [] : variant?.assets.map((asset) => asset.id) ?? [];
    const additionalCount = slides.filter((value) => value.type !== "video" || !existingIds.includes(value.assetId ?? "")).length;
    if (existingIds.length + additionalCount > 10)
      throw new Error("A channel supports 10 assets. Remove unneeded channel attachments before appending this carousel.");
    const rendered: Asset[] = [...(attachedAssets ?? [])];
    for (let position = rendered.length; position < slides.length; position++) {
      const value = slides[position];
      if (value.type === "video") {
        const original = allAssets.find((asset) => asset.id === value.assetId);
        if (!original || original.mime !== "video/mp4") throw new Error(`Slide ${position + 1} needs a video asset before attaching.`);
        rendered.push(original);
      } else {
        const canvas = await renderSlide(value, position, slides.length, allAssets.find((asset) => asset.id === value.assetId), loadMedia, deckForRender);
        const file = new File([await canvasBlob(canvas, "image/jpeg")], `slide-${position + 1}.jpg`, { type: "image/jpeg" });
        rendered.push(await uploadAsset(`/projects/${projectId}/items/${item.id}`, file, () => {}));
      }
      setAttachedAssets([...rendered]);
    }
    await contentApi(`/projects/${projectId}/items/${item.id}/variants/${channel}`, "PUT", {
      revision: fresh.revision, variantRevision: variant?.revision ?? 0,
      assets: [...new Set([...existingIds, ...rendered.map((asset) => asset.id)])],
    });
    setAttachedAssets(null);
    setAttachConfirm(false);
    setNotice(`Your slides are saved on the ${channels[channel]} draft. Next, check the post and send it for review.`);
    await callbacks.current.onSaved(channel);
    if (dialog === "review") setDialog(current => current === "review" ? "attached" : current);
  }
  function attachSlides(replace = false) {
    void run("attach", () => attach(replace));
  }
  function clearPicturePlan(originals: Slide[], anchor: string) {
    if (!picturePlan || !editable || busy) return;
    // Changing scope starts again from the descriptions the designer opened.
    // Otherwise slides removed from this selection could retain the previous prompt.
    const active = new Set(picturePlan.slideIds);
    commit(current => ({
      slides: current.map(value => {
        if (value.locked || !active.has(value.id)) return value;
        const original = originals.find(v => v.id === value.id && (v.assetId === value.assetId || picturePlan.mode === "mask"));
        return original ? { ...value, visualPrompt: original.visualPrompt, assetId: original.assetId } : value;
      }),
      selected: current.some(value => value.id === anchor) ? anchor : selected,
    }));
    setPicturePlan(undefined);
    dropEstimate();
    setConfirmRefusal(null);
  }
  async function preparePictures(entries: { id: string; visualPrompt: string }[], mode: PictureRequest["mode"], files: File[], copies: Map<string, File> = new Map()) {
    if (!editable || busy || !entries.length || entries.some(p => !pictureIds.includes(p.id)) || !patchPictures(slides, entries)) return;
    if (mode === "mask" && (files.length !== entries.length || entries.some(entry => !slides.find(value => value.id === entry.id)?.assetId))) return;
    if ((mode === "reference" || mode === "mask") && (!files.length || !studio?.capabilities.export)) return;
    const normalized = new Map<string, string>();
    const apply = (ids: string[]) => {
      const patches = entries.map(entry => normalized.has(entry.id) ? { ...entry, assetId: normalized.get(entry.id)! } : entry);
      commit(current => {
        const next = patchPictures(current, patches);
        return next && { slides: next, selected: entries[0].id };
      });
      dropEstimate();
      setConfirmRefusal(null);
      setPicturePlan({ mode, slideIds: entries.map(p => p.id), referenceIds: mode === "mask" ? [] : ids, ...(mode === "mask" ? { maskIds: ids } : {}) });
    };
    if (mode !== "reference" && mode !== "mask") { apply([]); return; }
    await run("references", async () => {
      const ids: string[] = [];
      const check = () => {
        if (uploadContext.current.path !== path || !uploadContext.current.allowed || !sameSlides(uploadContext.current.slides, slides))
          throw Error("The deck changed. Review the selection again.");
      };
      for (const [id, file] of copies) {
        check();
        const asset = await uploadAsset(`/projects/${projectId}/items/${item.id}`, file, () => {});
        normalized.set(id, asset.id);
        setAssets(previous => [...previous, asset]);
      }
      for (const file of files) {
        check();
        const known = referenceFiles.current.get(file);
        if (known?.path === path) { ids.push(known.assetId); continue; }
        const asset = await uploadAsset(`/projects/${projectId}/items/${item.id}`, file, () => {});
        referenceFiles.current.set(file, { path, assetId: asset.id });
        if (mode !== "mask") setAssets(previous => [...previous, asset]);
        ids.push(asset.id);
      }
      check();
      apply(ids);
    });
  }
  async function placePictures(ids: string[], makeFile: (value: Slide) => Promise<File>) {
    if (!editable || busy || !studio?.capabilities.export || !ids.length || ids.some(id => !pictureIds.includes(id))) return;
    const current = () => uploadContext.current.path === path && uploadContext.current.allowed && sameSlides(uploadContext.current.slides, slides);
    await run("pictures", async () => {
      // Upload serially, using the same authenticated asset route as deck exports.
      // A partial transfer must never leave half the selection changed.
      const changes: { id: string; assetId: string }[] = [];
      for (const id of ids) {
        const file = await makeFile(slides.find(value => value.id === id)!);
        if (!current()) throw Error("The deck changed. Review the selection again.");
        const asset = await uploadAsset(`/projects/${projectId}/items/${item.id}`, file, () => {});
        setAssets(previous => [...previous, asset]);
        changes.push({ id, assetId: asset.id });
      }
      if (!current()) throw Error("The deck changed. Your uploaded pictures are in the library.");
      commit(values => {
        if (!sameSlides(values, slides)) return null;
        const next = patchPictures(values, changes);
        return next && { slides: next };
      });
      setDialog(null);

      setNotice("Pictures added to your draft. Save the carousel to keep them.");
    });
  }
  function uploadMedia(file: File) {
    if (!slide) return;
    const target = slide.id;
    void run("upload", async () => {
      const asset = await onUpload(file);
      if (!asset) return;
      setAssets((current) => [...current, asset]);
      setHistory((current) => record(current, current.present.value.map((s) => (s.id === target ? { ...s, assetId: asset.id } : s)), current.present.selected, { at: Date.now() }));
      setNotice("Media uploaded. Save the carousel to keep this placement.");
    });
  }
  function restoreVersion(version: SavedVersion) {
    if (!editable || busy || attachedAssets) return;
    if (dirty && !window.confirm("Replace your unsaved slide edits with this saved version? Protected slides will be kept unchanged.")) return;
    const protectedSlides = new Map(slides.filter((value) => value.locked).map((value) => [value.id, value]));
    const restored = version.slides.map((value) => protectedSlides.get(value.id) ?? structuredClone(value));
    restored.push(...slides.filter((value) => value.locked && !restored.some((old) => old.id === value.id)));
    if (restored.length > maxSlides) {
      setError("Restoring this version while keeping protected slides would exceed 10 slides. Unprotect or remove a slide explicitly first.");
      return;
    }
    // A restore is saved as a restore of that revision, so it replaces the undo history rather than joining it.
    setHistory(createHistory(restored, restored[0]?.id ?? ""));
    dropEstimate();
    setAttachConfirm(false);
    setError("");
    setRestoredRevision(version.revision);
    setNotice(`Revision ${version.revision} loaded as an unsaved draft. Protected current slides are unchanged. Save carousel to apply it.`);
  }
  /** Each action opens its own review. An earlier estimate never carries over to another scope. */
  function openGenerate(stepTo?: GenerateStep, check?: "image", scope: PictureScope = "one") {
    const next = stepTo ?? (hasRunningJob || !!pending ? "results" : "make");
    if (next === "part") {
      setPicturePlan(undefined);
      setPictureScope(scope);
      setPartKind(check ?? "storyboard");
      dropEstimate();
    }
    setGenerateStep(next);
    setDialog("generate");
    // A refusal from an earlier visit is not what this one is about; the cost is checked afresh.
    if (estimateError) dropEstimate();
    setConfirmRefusal(null);
  }
  /** Sets the layout of the named slide, or of every unprotected slide, to what `pick` returns for it. One undo step. */
  function setLayouts(pick: (value: Slide) => string | null | undefined, only?: string) {
    return commit((current) => {
      let changed = false;
      const next = current.map((value) => {
        if (only ? value.id !== only : value.locked) return value;
        const layout = pick(value);
        if (layout == null || (value.layout ?? "") === layout) return value;
        changed = true;
        const { layout: _old, ...rest } = value;
        void _old;
        return (layout ? { ...rest, layout } : rest) as Slide;
      });
      return changed ? { slides: next } : null;
    });
  }
  /** Puts the slides back to what is saved, so a result made for the saved slides can be used. Asks first. */
  function discardEdits() {
    if (!studio || !dirty || busy || lockedRef.current) return false;
    if (!window.confirm("Discard your unsaved slide edits and go back to the saved slides? This cannot be undone.")) return false;
    const saved = studio.deck.slides.length ? studio.deck.slides : pristineInitial.current;
    setRestoredRevision(null);
    setHistory(createHistory(saved, saved.some((value) => value.id === selected) ? selected : saved[0]?.id ?? ""));
    dropEstimate();
    setAttachConfirm(false);
    return true;
  }
  /** The person chose to keep this deck's boxed pictures; the offer stops for it in this browser session. */
  function keepBoxed() {
    const id = studio?.deck.deckId;
    if (!id) return;
    setBoxedKept((current) => {
      const next = [...current.filter((entry) => entry !== id), id].slice(-200);
      try { window.sessionStorage.setItem(boxedKey, JSON.stringify(next)); } catch { /* the offer simply returns after a reload */ }
      return next;
    });
  }
  function dismissResult(id: string) {
    setDismissedResults((current) => {
      const next = [...current.filter((entry) => entry !== id), id].slice(-200);
      try { window.sessionStorage.setItem(dismissedKey, JSON.stringify(next)); } catch { /* the offer simply returns after a reload */ }
      return next;
    });
  }
  // A result made for the deck as it is now, not yet used and not set aside: offered where the person is.
  const readyJob = jobs.find((job) => job.state === "generated" && !!job.result && (job.revision === undefined || job.revision === studio?.deck.revision) && !dismissedResults.includes(job._id));
  const runningJob = jobs.find((job) => ["queued", "running"].includes(job.state));
  // The one-box start opens the cost check straight away for someone who may generate.
  useEffect(() => {
    if (!start) { startOpened.current = false; return; }
    if (startOpened.current || !studio || defaultsLoading || !active) return;
    startOpened.current = true;
    if (start.agentChannel && canGenerate) {
      setGenerationOptions(current => ({ ...current, agentChannel: start.agentChannel, direction: undefined }));
      dropEstimate();
      setGenerateStep("make");
      setDialog("generate");
    } else if (opensGenerate(start, { canGenerate, savedSlides: studio.deck.slides.length, stylesFailed: !!stylesError })) { setGenerateStep("make"); setDialog("generate"); }
    // Used once: the item view forgets it, so a studio that is mounted again does not open the dialog a second time.
    callbacks.current.onStartUsed?.();
  }, [start, studio, defaultsLoading, active, canGenerate, stylesError, dropEstimate]);
  const previewVersion = studio?.deck.versions?.find((version) => version.revision === previewRevision);
  // With the Generate screen open and no cost on it, the cost is checked without being asked: on opening,
  // and again a moment after a choice changes. A check asks the server for a figure; it sets nothing aside.
  // It is not repeated after a refusal, nor for a request the editor already knows will be refused.
  const costCheckDue = costCheckIsDue({
    open: dialog === "generate", onResults: generateStep === "results", canGenerate, loaded: !!studio, defaultsLoading, stylesFailed: !!stylesError, hasStyle: !!generationOptions.styleId,
    // A cost for the copy or one illustration, left from the other screen, is not this screen's cost.
    hasEstimate: estimate?.kind === "carousel", refused: estimateError?.kind === "carousel", clean: generationClean, busy: !!busy, pending: !!pending, running: hasRunningJob, locked,
    overRoom: generationOptions.imageCount > room.free, partOnly: generateStep === "part",
  });
  useEffect(() => {
    if (!costCheckDue) return;
    const timer = window.setTimeout(() => void getEstimate("carousel"), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-armed by each choice that changes the request
  }, [costCheckDue, generationOptions, imageChoice, chosenCharacter, skillChoice]);
  // What this visit asked for and can go straight onto the slides does, the moment it arrives. Whether it may is decided
  // once, then: a result that has to wait stays an offer and is not applied later when whatever was in the way goes.
  const arrived = jobs.find((job) => autoApply.current.has(job._id) && job.state === "generated" && !!job.result);
  useEffect(() => {
    if (!arrived || busy || !studio) return;
    autoApply.current.delete(arrived._id);
    if (arrived.options?.agentChannel && arrived.quality?.warnings.length) {
      setNotice("Your draft needs a closer look. Open Results to review the flagged slides before applying.");
      return;
    }
    const forThisDeck = (job: Job) => job.revision === undefined || job.revision === studio.deck.revision;
    const others = jobs.filter((job) => job._id !== arrived._id);
    if (!forThisDeck(arrived) || !arrivesApplied({
      block: resultBlock({ canApply: canEdit, dirty, otherDirty, conflict }), locked, pending: !!pending, dialogOpen: !!dialog || attachConfirm,
      otherRunning: others.some((job) => ["queued", "running"].includes(job.state)), otherReady: others.some((job) => job.state === "generated" && !!job.result && forThisDeck(job)),
    })) return;
    applyJob(arrived, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- decided once per result, when it arrives and nothing else is being done
  }, [arrived?._id, busy]);

  return {
    item, projectId, path, studio, slides, selected, slide, index, allAssets, assetFor, loadMedia,
    concepts,setConcepts,preparing,setPreparing,canAddProduct:canUpload&&uploadsEnabled&&!!studio?.capabilities.export,
    addProduct:(asset:Asset)=>setAssets(previous=>previous.some(a=>a.id===asset.id)?previous:[...previous,asset]),
    dirty, unsavedDeck, editable, mayEdit, locked, canEditDeck, canGenerate, canApply: canEdit, generationClean, clean, otherDirty, conflict, pending,
    // While the item is locked every control that checks `busy` is disabled too, in the workspace and in its dialogs.
    error, notice, busy: busy || (locked ? "item" : ""), setError, setNotice,
    canUndo: editable && canUndo(history), canRedo: editable && canRedo(history), undoEdit, redoEdit,
    applyDirection, change, changeSlide, changeAll, copyLookFrom, selectSlide, step, reorder, moveTo, add, duplicate, remove, applyStyleLook, reload, save, canSave, restoredRevision,
    pictureIds, pictureScope, picturePlan, clearPicturePlan, preparePictures, placePictures,
    dialog, setDialog, partKind, canGeneratePicture, generateStep, setGenerateStep, openGenerate, setLayouts, readyJob, runningJob, dismissResult, discardEdits, keepBoxed, boxedKept: !!studio && boxedKept.includes(studio.deck.deckId),
    identity, styles, stylesError, defaultsLoading, generationOptions, illustrationsAuto: autoImages, illustrationsNote: autoNote, setGeneration, setIllustrations, imageChoice, setImageChoice, imageEstimateCurrent, characters, characterId: chosenCharacter, setCharacter, briefDraft, setBriefDraft,
    skillLibrary, skillChoice, setSkillChoice, activeSkills,
    estimate, estimateError, confirmRefusal, costCheckDue, resultStake: resultAtStake(jobs, studio?.deck.revision), illustrationRoom: room, estimateCurrent, requiredQuestion, getEstimate, queue, requestInProgress, hasRunningJob, hasReadyJob,
    jobs, jobsError, loadJobs, expandedResultId, setExpandedResultId, applyJob, cancelJob,
    previewRevision, setPreviewRevision, previewVersion, restoreVersion,
    format, setFormat, exportImages, exportFigma, importFigma,
    channel, setChannel, attachConfirm, setAttachConfirm, attachedAssets, attachSlides, uploadMedia,
  };
}
export type StudioController = ReturnType<typeof useCarouselStudio>;
