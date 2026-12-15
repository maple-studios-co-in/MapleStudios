"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ImagePlus, Images, LockKeyhole, Plus, SlidersHorizontal, Smartphone, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { PartConfirm } from "./AssistedCreation";
import { CharacterPicker } from "./CharacterPicker";
import { surface, useEditorTheme } from "./editor-theme";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { colours, composite, decodePicture } from "./picture-composite";
import { initialAdjustments, picturePrompt, pictureTargets, type Adjustments, type PictureMode, type PictureScope } from "./picture-tools";
import { SlideCanvas } from "./SlideCanvas";
import { StudioAlerts } from "./StudioAlerts";
import { touchTargets, type Slide } from "./types";
import type { StudioController } from "./useCarouselStudio";

const modes = [
  ["generate", "Generate", Sparkles], ["edit", "Edit", SlidersHorizontal],
  ["add", "Add element", Plus], ["reference", "Reference", Images], ["mockup", "Mockup", Smartphone],
] as const;
const scopes = [["one", "This slide"], ["some", "Selected slides"], ["all", "All slides"]] as const;
const focus = "rounded-lg focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const segment = focus + " px-2 py-2 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-[var(--studio-select)] aria-pressed:shadow-sm sm:text-sm";
const group = "flex gap-1 rounded-xl bg-muted p-1 [&>button]:flex-1";
const hint = "text-xs leading-5 text-muted-foreground";
const empty = { name: "", image: undefined, palette: [] };
type Input = { name: string; image?: HTMLImageElement; palette: string[] };
type Local = "edit" | "mockup" | "add";
type Props = { s: StudioController; onCloseAutoFocus?: (event: Event) => void };

function PicturePreview({ s, slide, build, active }: {
  s: StudioController; slide: Slide; build: (slide: Slide) => Promise<File>; active: boolean;
}) {
  const [result, show] = useState<{ image?: HTMLImageElement; error?: string }>();
  const asset = s.assetFor(slide);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void build(slide).then(decodePicture).then(image => {
        if (live) show({ image });
      }).catch(() => { if (live) show({ error: "Can’t preview this picture. Check the source file." }); });
    }, 110);
    return () => { live = false; window.clearTimeout(timer); };
  }, [active, build, slide]);
  const image = active && result?.image;
  const { loadMedia } = s;
  const load = useCallback<typeof loadMedia>(source => source.id === "local-preview" && image ? Promise.resolve(image) : loadMedia(source), [image, loadMedia]);
  const index = s.slides.indexOf(slide);
  return <>
    <div className="w-full overflow-hidden rounded-lg shadow-lg">
      <SlideCanvas slide={image ? { ...slide, assetId: "local-preview" } : slide} index={index} total={s.slides.length}
        asset={image ? { id: "local-preview", mime: "image/png", size: 1 } : asset}
        deck={{ slides: s.slides, assetFor: s.assetFor }} loadMedia={load} previewAllowed={!!s.studio?.capabilities.export}
        size="mid" label={"Preview of slide " + (index + 1)} explain />
    </div>
    {active && result?.error && <p className="text-xs text-destructive" role="alert">{result.error}</p>}
  </>;
}

function Controls({ mode, value, change }: { mode: Local; value: Adjustments; change: (value: Adjustments) => void }) {
  const fields = mode === "edit" ? [["light", "Brightness", 40, 160], ["contrast", "Contrast", 40, 160], ["colour", "Saturation", 0, 200]] as const
    : [["scale", "Size", 12, 98], ["x", "Horizontal", 0, 100], ["y", "Vertical", 0, 100]] as const;
  return <div className="space-y-2">
    {mode === "mockup" && <div role="group" aria-label="Device" className={group}>
      {(["Phone", "Tablet", "Laptop"] as const).map(frame => <button key={frame} className={segment} aria-pressed={value.frame === frame} onClick={() => change({ ...value, frame })}>{frame}</button>)}
    </div>}
    {mode !== "edit" && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-primary" checked={value.auto} onChange={e => change({ ...value, auto: e.target.checked })} />
      Position for each layout
    </label>}
    {fields.filter(([key]) => !value.auto || key !== "x" && key !== "y").map(([key, name, min, max]) => <label key={key} className="flex items-center gap-2 text-xs font-medium sm:text-sm">
      <span className="w-20 sm:w-24">{name}</span>
      <input type="range" min={min} max={max} step={1} value={value[key]} className="h-6 min-w-0 flex-1 accent-primary"
        onChange={e => change({ ...value, [key]: e.currentTarget.valueAsNumber })} />
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{value[key]}%</span>
    </label>)}
  </div>;
}

export function PictureStudio({ s, onCloseAutoFocus }: Props) {
  const theme = useEditorTheme();
  const id = useId();
  const { slides, slide, studio, selected, assetFor, loadMedia } = s;
  const [mode, setMode] = useState<PictureMode>("generate");
  const [scope, setScope] = useState(s.pictureScope);
  const [picked, pick] = useState([selected]);
  const [view, setView] = useState(selected);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [localTools, setLocal] = useState({ edit: true, add: false });
  const [adjustments, setAdjustments] = useState<Partial<Record<PictureMode, Adjustments>>>({});
  const settings = adjustments[mode] ?? initialAdjustments;
  const adjust = (next: Adjustments) => setAdjustments(old => ({ ...old, [mode]: next }));
  const [inputs, setInputs] = useState<Partial<Record<PictureMode, Input>>>({});
  const [failed, fail] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const input = inputs[mode] ?? empty;
  const canPreview = !!studio?.capabilities.export;
  const local = canPreview && (mode === "mockup" || ((mode === "edit" || mode === "add") && localTools[mode])) ? mode as Local : undefined;
  const upload = local === "mockup" || local === "add" || mode === "reference";
  const build = useCallback((value: Slide) => composite(value, assetFor(value), loadMedia, local ?? "edit", input.image, settings),
    [assetFor, loadMedia, local, input.image, settings]);
  if (!slide || !studio) return null;
  const skipped = new Set(slides.filter(entry => !s.pictureIds.includes(entry.id)).map(entry => entry.id));
  const needsPicture = local === "edit";
  const eligible = pictureTargets(slides, "all", selected, picked, skipped, needsPicture);
  const targets = pictureTargets(slides, scope, selected, picked, skipped, needsPicture);
  const count = targets.length;
  const current = targets.find(t => t.id === view) ?? targets[0] ?? slide;
  const position = slides.indexOf(current);
  const single = scope === "one";
  const direct = mode === "generate" && single;
  const key = direct ? "slide:" + selected : mode;
  const text = drafts[key] ?? (direct ? slide.visualPrompt : "");
  const entries = targets.map(t => ({ id: t.id, visualPrompt: picturePrompt(t, mode, text, input.palette, single) }));
  const tooLong = entries.some(p => p.visualPrompt.length > 3000);
  const promptReady = direct && text === slide.visualPrompt && !!count;
  const disabled = !!s.pending || !!s.busy && s.busy !== "estimate" || !s.mayEdit;
  const working = s.busy === "pictures";
  const valid = count > 0 && !loading && (!upload || !!input.image) && (local ? !needsPicture ||
    settings.light !== 100 || settings.contrast !== 100 || settings.colour !== 100 : !tooLong && (direct || mode === "reference" || !!text.trim()));
  const countLabel = count === 1 ? "slide " + (slides.indexOf(targets[0]) + 1) : count + " slides";
  const label = direct ? "Picture description" : mode === "edit" ? "What should change?" : mode === "add" ? "What would you like to add?" : mode === "reference" ? "Style notes (optional)" : "Direction for each slide";
  const placeholder = mode === "edit" ? "Change the light to a soft winter sunset" : mode === "add" ? "Santa placing a gift under a tree, on the right" : mode === "reference" ? "Soft grain, warm shadows, editorial photography" : single ? "Describe the subject, setting and light" : "Give each scene a festive feel with snow and warm lights";
  const changeScope = (next: PictureScope) => { setScope(next); setView(selected); };
  const close = () => {
    if (working || s.busy === "generation") return;
    if (Object.keys(drafts).length && !window.confirm("Discard the picture instructions you haven’t applied?")) return;
    s.setDialog(null);
  };
  const review = (target: string) => {
    s.selectSlide(target);
    setView(target);
    setScope("one");
    setMode("generate");
  };
  const unused = Object.keys(drafts).some(entry => local || entry !== key);
  const apply = () => {
    if (!valid || disabled || s.busy) return;
    if (unused && !window.confirm("Discard unapplied instructions from the other tools and continue?")) return;
    if (local) void s.placePictures(targets.map(t => t.id), build);
    else {
      s.preparePictures(entries);
      setDrafts({});
      const first = targets.includes(slide) ? slide : targets[0];
      setView(first.id);
      setScope("one");
      setMode("generate");
    }
  };
  const read = async (file: File) => {
    const token = ++request.current;
    setLoading(true);
    fail("");
    setInputs(old => ({ ...old, [mode]: undefined }));
    try {
      const image = await decodePicture(file);
      const palette = mode === "reference" ? colours(image) : [];
      if (mode === "reference" && !palette.length) throw Error("This reference is transparent. Choose another picture.");
      if (request.current === token) setInputs(old => ({ ...old, [mode]: { image, name: file.name, palette } }));
    } catch (e) { if (request.current === token) fail(e instanceof Error ? e.message : "Choose another picture."); }
    finally { if (request.current === token) setLoading(false); }
  };
  const adjacent = (offset: number) => setView(targets[(targets.indexOf(current) + offset + count) % count].id);
  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent style={surface(theme)} onCloseAutoFocus={onCloseAutoFocus} className={cn("maple-workspace maple-studio flex max-h-[94dvh] flex-col gap-0 overflow-hidden rounded-2xl bg-background p-0 text-foreground sm:max-w-[min(94vw,960px)] max-sm:[&>button.absolute]:right-1 max-sm:[&>button.absolute]:top-0.5 max-sm:[&>button.absolute]:grid max-sm:[&>button.absolute]:place-items-center", touchTargets)}>
        <DialogHeader className="border-b px-4 py-3 text-left sm:px-6 sm:py-4">
          <DialogTitle className="flex items-center gap-2"><Sparkles className="size-5 text-[var(--studio-select)]" aria-hidden="true" />Picture studio</DialogTitle>
          <DialogDescription className="sr-only">Choose a tool and slides. AI pictures require separate cost confirmation.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto max-sm:scroll-pt-40 sm:grid sm:grid-cols-[36%_1fr] sm:overflow-hidden">
          <div className="flex shrink-0 items-center justify-center gap-3 bg-[var(--studio-stage)] max-sm:sticky max-sm:top-0 max-sm:z-10 max-sm:shadow-xs p-3 sm:min-h-0 sm:flex-col sm:gap-4 sm:p-5">
            <div className="w-24 shrink-0 sm:w-[min(100%,32dvh)]">
              <PicturePreview key={current.id + mode} s={s} slide={current} build={build} active={!!local && valid} />
            </div>
            <div className="min-w-0 space-y-1 sm:text-center">
              <span className={hint}>{local && valid ? "Preview" : "Current picture"} · Slide {position + 1}</span>
              <p className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{current.heading || "Untitled slide"}</p>
              {count > 1 && <div className="flex items-center gap-3 sm:justify-center">
                <button className={focus + " grid size-8 place-items-center hover:bg-card"} aria-label="Previous preview" onClick={() => adjacent(-1)}><ChevronLeft className="size-4" /></button>
                <span className="text-xs tabular-nums">{targets.indexOf(current) + 1} / {count}</span>
                <button className={focus + " grid size-8 place-items-center hover:bg-card"} aria-label="Next preview" onClick={() => adjacent(1)}><ChevronRight className="size-4" /></button>
              </div>}
            </div>
          </div>
          <div className="min-w-0 space-y-4 p-4 sm:overflow-y-auto sm:p-5 [scrollbar-width:thin]">
            <div className="grid grid-cols-5 gap-0.5 border-b pb-2" role="group" aria-label="Picture tools">
              {modes.map(([value, name, Icon]) => <button key={value} aria-pressed={value === mode} disabled={disabled || loading || value === "mockup" && !canPreview}
                className={cn(focus, "flex min-w-0 flex-col items-center justify-start gap-1.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground sm:text-xs lg:text-sm")}
                onClick={() => { setMode(value); fail(""); }}><Icon aria-hidden="true" className="size-5" />{name}</button>)}
            </div>
            <StudioAlerts s={s} show="others" />
            <fieldset disabled={disabled} className="min-w-0 space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between text-sm font-medium"><span>Apply to</span><span role="status" className="text-[var(--studio-select)]">{count} of {slides.length} slides</span></div>
                <div role="group" aria-label="Apply to" className={cn(group, "[&>button:nth-child(2)]:flex-[1.45]")}>
                  {scopes.map(([value, name]) => <button key={value} aria-pressed={value === scope} className={cn(segment, "px-0.5")} onClick={() => changeScope(value)}>{name}</button>)}
                </div>
                {!single && <div className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin]" role="group" aria-label="Slide selection">
                  {slides.map((entry, i) => {
                    const checked = targets.includes(entry), allowed = eligible.includes(entry);
                    const reason = entry.locked ? "Protected" : skipped.has(entry.id) ? "Unavailable" : "No picture";
                    return <button key={entry.id} disabled={!allowed}
                      aria-label={(scope === "some" ? "Select" : "Preview") + " slide " + (i + 1) + (allowed ? "" : " · " + reason)}
                      aria-pressed={scope === "some" ? checked : current === entry}
                      className={cn(focus, "relative w-[17%] min-w-12 shrink-0 p-0.5 text-[10px] sm:max-w-20 sm:text-xs disabled:text-muted-foreground disabled:opacity-100", checked && "text-[var(--studio-select)]")}
                      onClick={() => {
                        if (scope === "some") pick(prev => checked ? prev.filter(value => value !== entry.id) : [...prev, entry.id]);
                        setView(entry.id);
                      }}>
                      <div className={cn("mb-1 overflow-hidden rounded-md border", !allowed && "opacity-50", checked && "border-ring ring-1 ring-ring", scope === "all" && current === entry && "ring-offset-2")}>
                        <SlideCanvas slide={entry} index={i} total={slides.length} asset={assetFor(entry)} deck={{ slides, assetFor }} loadMedia={loadMedia} previewAllowed={canPreview} size="thumb" label={"Slide " + (i+1)} />
                      </div>
                      {checked && <Check aria-hidden="true" className="absolute right-1.5 top-1.5 size-4 rounded-full bg-primary p-0.5 text-primary-foreground" />}
                      {entry.locked && <LockKeyhole aria-hidden="true" className="absolute right-1 top-1 size-5 rounded bg-card p-1" />}
                      {allowed ? i + 1 : reason}
                    </button>;
                  })}
                </div>}
                {!count && <p className={hint}>{scope === "some" ? "Pick at least one available slide." : needsPicture ? "Choose a slide with an existing picture." : "Choose an unlocked image slide."}</p>}
              </div>
              {(mode === "edit" || mode === "add") && canPreview && <div role="group" aria-label="Method" className={group}>
                <button aria-pressed={!!local} className={segment} onClick={() => setLocal({ ...localTools, [mode]: true })}>{mode === "edit" ? "Adjust picture" : "Upload element"}</button>
                <button aria-pressed={!local} className={segment} onClick={() => setLocal({ ...localTools, [mode]: false })}>Use a prompt</button>
              </div>}
              {upload && <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-input p-3 text-sm hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                  <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) void read(file);
                    e.target.value = "";
                  }} />
                  {input.image ? <ImagePlus className="size-5 shrink-0" /> : <Upload className="size-5 shrink-0 text-[var(--studio-select)]" />}
                  <span className="min-w-0"><span className="block truncate font-medium">{loading ? "Reading file…" : input.name || (mode === "mockup" ? "Choose a screenshot" : mode === "reference" ? "Choose a reference image" : "Choose an element")}</span>
                    <span className={hint}>{input.image ? "Choose a different file" : "PNG, JPEG or WebP up to 12 MB"}</span>
                  </span>
                </label>
                {failed && <p className="text-sm text-destructive" role="alert">{failed}</p>}
                {mode === "reference" && <>
                  <div className="flex overflow-hidden rounded-lg">{input.palette.map(hex => <span key={hex} aria-label={hex} title={hex} className="h-8 flex-1" style={{ background: hex }} />)}</div>
                  <p className={hint}>Only the sampled colours and your notes go into each prompt. The reference stays on this device.</p>
                </>}
              </div>}
              {local ? <>
                <Controls mode={local} value={settings} change={adjust} />
                <div className="flex items-start justify-between gap-2">
                  <p className={hint}>{local === "add" ? "Use a transparent PNG for a cutout. " : ""}These changes become part of the picture. Slide text stays editable.</p>
                  <button className={focus + " px-2 text-xs font-medium underline"} onClick={() => adjust(initialAdjustments)}>Reset</button>
                </div>
              </> : <>
                <div className="space-y-1.5">
                  <label htmlFor={id} className="text-sm font-medium">{label}</label>
                  <Textarea id={id} rows={3} className="max-h-36 resize-y" maxLength={3000} placeholder={placeholder}
                    value={text} onChange={event => {
                      const next = event.currentTarget.value;
                      setDrafts(prev => {
                        const update = { ...prev, [key]: next };
                        if (next === (direct ? slide.visualPrompt : "")) delete update[key];
                        return update;
                      });
                    }} />
                  <p className={hint}>{direct ? "Leave blank to use the brief and this slide’s text. A new picture replaces this one." :
                    "Each prompt builds on that slide’s description or text. AI redraws the whole picture."}</p>
                  {tooLong && <p role="alert" className="text-xs text-destructive">Shorten the instructions so each prompt fits 3,000 characters.</p>}
                </div>
                {!direct && valid && <details className="text-sm">
                  <summary className="cursor-pointer font-medium">Review {count === 1 ? "prompt" : count + " prompts"}</summary>
                  {entries.map((entry, i) => <p className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-2 text-xs leading-5 [overflow-wrap:anywhere]" key={entry.id}>
                    <strong>Slide {slides.indexOf(targets[i]) + 1}</strong>{"\n"}{entry.visualPrompt}
                  </p>)}
                </details>}
                {direct && (s.picturePlan.length > 1 || s.picturePlan.length === 1 && s.picturePlan[0].id !== selected) && <div className="space-y-1">
                  <p className={hint}>Prepared pictures · Check and confirm one slide at a time.</p>
                  <div className="flex flex-wrap gap-1">{s.picturePlan.map(p => <button key={p.id} disabled={!!s.busy} className={cn(segment, "border aria-pressed:bg-accent")} aria-pressed={selected === p.id} onClick={() => review(p.id)}>Slide {slides.findIndex(entry => entry.id === p.id) + 1}</button>)}</div>
                </div>}
                <ImageChoiceFields value={s.imageChoice} disabled={!!s.busy || s.defaultsLoading} onChange={s.setImageChoice} />
                {!!s.characters?.length && <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={!!s.busy || s.defaultsLoading} onChoose={s.setCharacter} />}
                {promptReady && s.estimate?.kind === "image" && s.estimate.image?.layout && <p className={hint}>The new picture will fill the slide behind the text.</p>}
                {promptReady && s.estimate?.kind === "image" && s.estimate.image?.boxed && <p className={hint}>This layout keeps the new picture in a frame.</p>}
              </>}
            </fieldset>
          </div>
        </div>
        {promptReady ? <PartConfirm s={s} onClose={close} confirmOtherDrafts={unused} /> : <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-6 sm:py-4">
          <p className={cn(hint,"sm:max-w-[48%]")}>{local ? "Uploads a copy per slide. No AI charge. Undo in one step." : "Prepare prompts in your draft. Confirm the cost for each picture separately."}</p>
          <Button className="max-sm:w-full" disabled={!valid || disabled || !!s.busy} onClick={apply}>
            {working ? "Adding pictures…" : local ? "Apply to " + countLabel : direct ? "Apply description" : "Prepare " + (count === 1 ? "prompt for " + countLabel : count + " prompts")}
          </Button>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
