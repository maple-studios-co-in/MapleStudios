"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import { Brush, Eraser, Scan, Undo2, Redo2, Eye, EyeOff, Minus, Plus, ChevronLeft, Check, Hand, LockKeyhole, MousePointerSquareDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useObjectPicker } from "./useObjectPicker";
import { objectStroke, type ObjectMode, addStroke, alphaMask, emptyMask, paint, pixel, raster, type MaskHistory, type Point, type Stroke, type Tool } from "./mask-paint";
import { PartConfirm } from "./AssistedCreation";
import { surface, type EditorTheme } from "./editor-theme";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { StudioAlerts } from "./StudioAlerts";
import { touchTargets, type Slide } from "./types";
import type { StudioController } from "./useCarouselStudio";

type Selection = { history: MaskHistory; count: number; total: number };
type Source = { id: string; image: HTMLImageElement; width: number; height: number };
type Props = { s: StudioController; targets: Slide[]; anchor: string; theme: EditorTheme; initialPrompt: string;
  otherDrafts: boolean; onBack: () => void; onCloseAutoFocus?: (event: Event) => void };
type ActiveTool = Tool | "pan" | "object";
const tools = [["object", "Object", MousePointerSquareDashed], ["brush", "Brush", Brush], ["box", "Rectangle", Scan], ["erase", "Erase", Eraser], ["pan", "Pan", Hand]] as const;
const button = "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg p-2 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40 aria-pressed:bg-accent aria-pressed:text-accent-foreground";
const hint = "text-xs leading-5 text-muted-foreground";

async function original(slide: Slide, assetFor: StudioController["assetFor"], load: StudioController["loadMedia"]): Promise<Source> {
  const asset = assetFor(slide);
  const image = asset && await load(asset);
  if (!(image instanceof HTMLImageElement)) throw Error("Choose a slide with an available picture.");
  const { naturalWidth: width, naturalHeight: height } = image;
  if (width > 4096 || height > 4096 || width * height > 6000000) throw Error("Choose a picture up to 4096 pixels per side and 6 megapixels.");
  return { id: slide.id, width, height, image };
}

function png(canvas: HTMLCanvasElement, name: string) {
  return new Promise<File>((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: "image/png" }))
    : reject(Error("Couldn’t save the selection. Please try again.")), "image/png"));
}

async function filesFor(source: Source, selection: Selection, normalize: boolean) {
  const { width, height, image } = source;
  const node = document.createElement("canvas");
  node.width = width; node.height = height;
  const ctx = node.getContext("2d");
  if (!ctx) throw Error("Can’t prepare this picture on your device.");
  const pixels = ctx.createImageData(width, height);
  const count = alphaMask(raster(width, height, selection.history), pixels.data);
  if (!count || count === width * height || count !== selection.count) throw Error("Select only the part of the picture you want to change.");
  ctx.putImageData(pixels, 0, 0);
  const mask = await png(node, "selection.png");
  if (mask.size >= 4 * 1024 * 1024) throw Error("Simplify the selection and try again.");
  if (!normalize) return { mask };
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0);
  return { mask, copy: await png(node, "picture.png") };
}

// Tint the exact working bitmap. The hatch and white edge are preview-only.
function overlay(node: HTMLCanvasElement, mask: Uint8Array) {
  const ctx = node.getContext("2d")!;
  const w = node.width, h = node.height;
  const pixels = ctx.createImageData(w, h), data = pixels.data;
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const edge = !mask[i-w] || !mask[i+w] || !mask[i-1] || !mask[i+1] || !(i%w) || i%w === w-1;
    count++;
    data[4*i] = 255;
    data[4*i+1] = edge ? 255 : 29;
    data[4*i+2] = edge ? 255 : 113;
    data[4*i+3] = edge ? 255 : (i%w + Math.floor(i/w)) % 26 < 5 ? 204 : 118;
  }
  ctx.putImageData(pixels, 0, 0);
  return count;
}

function Drawing({ source, history, commit, readOnly, hidden, tool, size, zoom, pick }: {
  source: Source; history: MaskHistory; commit: (next: Selection) => void; readOnly: boolean;
  hidden: boolean; pick: (p: Point) => void; tool: ActiveTool; size: number; zoom: number;
}) {
  const { image, width, height } = source;
  const background = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const active = useRef<{ stroke: Stroke; bitmap: Uint8Array; pointer: number } | null>(null);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [fit, setFit] = useState(0);
  const keyboard = useRef({ x: Math.floor(width/2), y: Math.floor(height/2) });
  const frame = useRef(0);
  useEffect(() => {
    const box = viewport.current!;
    const observer = new ResizeObserver(() => setFit(Math.min((box.clientWidth - 24) / width, (box.clientHeight - 24) / height)));
    observer.observe(box);
    background.current!.getContext("2d")!.drawImage(image, 0, 0);
    return () => observer.disconnect();
  }, [image, width, height]);
  useEffect(() => {
    overlay(layer.current!, raster(width, height, history));
    active.current = null;
    return () => cancelAnimationFrame(frame.current);
  }, [width, height, history, readOnly, tool, hidden]);
  const show = (p: Point) => {
    keyboard.current = p;
    const ring = cursor.current!;
    ring.style.left = (p.x + .5) / width * 100 + "%";
    ring.style.top = (p.y + .5) / height * 100 + "%";
    ring.style.display = "block";
  };
  const position = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: pixel((event.clientX - rect.left) * width / rect.width, width), y: pixel((event.clientY - rect.top) * height / rect.height, height) };
  };
  const start = (p: Point, pointer: number) => {
    if (readOnly || hidden || tool === "pan") return;
    if (tool === "object") { pick(p); return; }
    const stroke = { tool, size, points: [p] };
    const bitmap = raster(width, height, history);
    paint(bitmap, width, height, stroke);
    active.current = { stroke, bitmap, pointer };
    overlay(layer.current!, bitmap);
  };
  const extend = (p: Point) => {
    const drag = active.current;
    if (!drag) return;
    const points = drag.stroke.points, last = points[points.length-1];
    if (last.x === p.x && last.y === p.y) return;
    if (drag.stroke.tool === "box") {
      points[1] = p;
      drag.bitmap = raster(width, height, history);
      paint(drag.bitmap, width, height, drag.stroke);
    } else {
      points.push(p);
      paint(drag.bitmap, width, height, { ...drag.stroke, points: [last, p] });
    }
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => { if (layer.current) overlay(layer.current, drag.bitmap); });
  };
  const end = (cancel = false) => {
    const drag = active.current;
    pan.current = null;
    if (!drag) return;
    active.current = null;
    cancelAnimationFrame(frame.current);
    if (cancel) { overlay(layer.current!, raster(width, height, history)); return; }
    commit({ history: addStroke(history, drag.stroke), count: overlay(layer.current!, drag.bitmap), total: width * height });
  };
  const key = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (readOnly || hidden || tool === "pan") return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) { if (active.current) end(); else start(keyboard.current, -1); }
    } else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      const amount = event.shiftKey ? 10 : 1;
      const x = event.key === "ArrowLeft" ? -amount : event.key === "ArrowRight" ? amount : 0;
      const y = event.key === "ArrowUp" ? -amount : event.key === "ArrowDown" ? amount : 0;
      const p = { x: pixel(keyboard.current.x + x, width), y: pixel(keyboard.current.y + y, height) };
      show(p); extend(p);
      cursor.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };
  // Keep the centre of the visible region in place when changing magnification.
  const previous = useRef(zoom);
  useEffect(() => {
    const box = viewport.current!;
    const ratio = zoom / previous.current;
    previous.current = zoom;
    if (ratio !== 1) box.scrollTo((box.scrollLeft + box.clientWidth/2)*ratio - box.clientWidth/2,
      (box.scrollTop + box.clientHeight/2)*ratio - box.clientHeight/2);
  }, [zoom]);
  const scale = Math.max(.01, fit) * zoom;
  const radius = tool === "object" ? 14 : Math.max(5, size * scale);
  return <div ref={viewport} className="relative min-h-0 flex-1 overflow-auto bg-[var(--studio-stage)]">
    <div className="flex min-h-full min-w-full items-center justify-center p-3" style={{ width: width * scale + 24, height: height * scale + 24 }}>
      <div className="relative shrink-0 shadow-md" style={{ width: width * scale, height: height * scale }}>
        <canvas ref={background} aria-hidden="true" width={width} height={height} className="absolute inset-0 size-full" />
        <canvas ref={layer} width={width} height={height} tabIndex={readOnly ? -1 : 0}
          aria-label={tool === "object" ? "Select pixels. Move with arrow keys and press Space to select an object." : "Select pixels. Move with arrow keys, Shift moves ten pixels. Press Space to start and finish."}
          className={cn("absolute inset-0 size-full touch-none focus-visible:outline-2 focus-visible:outline-ring", hidden && "opacity-0",
            tool === "pan" ? "cursor-grab active:cursor-grabbing" : tool === "object" && readOnly ? "cursor-progress" : tool === "box" ? "cursor-crosshair" : !hidden && !readOnly && "cursor-none")}
          onFocus={() => show(keyboard.current)} onBlur={() => { cursor.current!.style.display = "none"; end(true); }}
          onKeyDown={key} onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            if (tool === "pan") {
              pan.current = { x: event.clientX, y: event.clientY, left: viewport.current!.scrollLeft, top: viewport.current!.scrollTop };
              return;
            }
            const p = position(event); show(p); start(p,event.pointerId);
          }}
          onPointerMove={event => {
            if (!event.isPrimary) return;
            if (pan.current) {
              viewport.current!.scrollTo(pan.current.left + pan.current.x - event.clientX, pan.current.top + pan.current.y - event.clientY);
              return;
            }
            const p = position(event); show(p);
            if (active.current?.pointer === event.pointerId) extend(p);
          }}
          onPointerLeave={() => { cursor.current!.style.display = "none"; }}
          onPointerUp={event => { if (event.isPrimary) { if (active.current) extend(position(event)); end(); } }}
          onPointerCancel={() => end(true)} onLostPointerCapture={() => end(true)} />
        <div ref={cursor} className="pointer-events-none absolute hidden -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#222]"
          style={{ width: radius, height: radius, visibility: hidden || readOnly || tool === "pan" || tool === "box" ? "hidden" : "visible" }} />
      </div>
    </div>
  </div>;
}

export function AreaEditor({ s, targets, anchor, theme, initialPrompt, otherDrafts, onBack, onCloseAutoFocus }: Props) {
  const field = useId();
  const { assetFor, loadMedia, picturePlan } = s;
  const [active, select] = useState(targets.find(t => t.id === anchor) ?? targets[0]);
  const [source, setSource] = useState<Source>();
  const [selections, update] = useState<Record<string, Selection>>({});
  const [text, setText] = useState(initialPrompt);
  const [hidden, hide] = useState(false);
  const [tool, setTool] = useState<ActiveTool>("object");
  const [mode, setMode] = useState<ObjectMode>("replace");
  const picker = useObjectPicker();
  const [size, setSize] = useState(90);
  const [zoom, magnify] = useState(1);
  const [preparing, setPreparing] = useState(false);
  const [error, fail] = useState("");
  const reviewing = picturePlan?.mode === "mask";
  const busy = preparing || !!s.busy || !!s.pending;
  const disabled = busy || !!picker.status || reviewing || !s.editable;
  const current = source?.id === active.id ? source : undefined;
  const history = selections[active.id]?.history ?? emptyMask;
  const count = selections[active.id]?.count ?? 0;
  const complete = (id: string) => selections[id]?.count > 0 && selections[id].count < selections[id].total;
  const ready = targets.filter(t => complete(t.id)).length;
  const position = (t: Slide) => s.slides.findIndex(v => v.id === t.id) + 1;
  const copy = targets.some(t => assetFor(t)?.mime !== "image/png");
  useEffect(() => {
    let live = true;
    original(active, assetFor, loadMedia).then(value => {
      if (live) setSource(value);
    }).catch(e => { if (live) fail(e.message); });
    return () => { live = false; };
  }, [active, assetFor, loadMedia]);
  const commit = (value: Selection) => {
    if (disabled) return;
    update(old => ({ ...old, [active.id]: value }));
    hide(false);
  };
  const pick = (point: Point) => {
    if (!current || disabled) return;
    void picker.pick(current.image, point, mask => {
      const next = addStroke(history, objectStroke(mask, count ? mode : "replace"));
      const bitmap = raster(current.width, current.height, next);
      const selected = bitmap.reduce((sum, v) => sum + v, 0);
      if (selected === bitmap.length) {
        picker.setNotice("That covers the whole picture. Try another point or use Brush.");
        return;
      }
      if (selected === count && mode !== "replace") {
        picker.setNotice(mode === "add" ? "That object is already selected." : "That object is outside the selection.");
        return;
      }
      if (!selected || !count) setMode("replace");
      commit({ history: next, total: bitmap.length, count: selected });
    });
  };
  const restore = (cursor: number) => {
    if (!current || disabled || cursor < 0 || cursor > history.strokes.length) return;
    picker.setNotice("");
    if (cursor === 0) setMode("replace");
    const next = { ...history, cursor };
    commit({ history: next, total: current.width * current.height, count: raster(current.width, current.height, next).reduce((sum,v) => sum + v, 0) });
  };
  const startReview = async () => {
    if (disabled || ready !== targets.length || !text.trim()) return;
    fail("");
    setPreparing(true);
    try {
      const files: File[] = [], copies = new Map<string,File>();
      for (const target of targets) {
        const value = await original(target,assetFor,loadMedia);
        const { mask, copy } = await filesFor(value,selections[target.id],assetFor(target)?.mime !== "image/png");
        files.push(mask);
        if (copy) copies.set(target.id,copy);
      }
      hide(false);
      await s.preparePictures(targets.map(t => ({ id:t.id, visualPrompt:text.trim() })), "mask", files, copies);
    } catch (e) { fail(e instanceof Error ? e.message : "Couldn’t prepare the selection. Try again."); }
    finally { setPreparing(false); }
  };
  const leave = (back: boolean) => {
    if (busy) return;
    if ((Object.values(selections).some(v => v.count > 0) || text !== initialPrompt || !back && otherDrafts) && !window.confirm("Leave this area edit? The selection will be discarded. Any saved changes stay in the deck.")) return;
    if (back) onBack();
    else s.setDialog(null);
  };
  const zoomBy = (step: number) => magnify(value => Math.max(1, Math.min(64, value < 2 || value === 2 && step < 0 ? value + step : step > 0 ? value * 2 : value / 2)));
  return <Dialog open onOpenChange={open => { if (!open) leave(false); }}>
    <DialogContent style={surface(theme)} onCloseAutoFocus={onCloseAutoFocus}
      onKeyDown={event => {
        if (event.target instanceof HTMLTextAreaElement || disabled) return;
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
          event.preventDefault(); restore(history.cursor + (event.shiftKey ? 1 : -1));
        }
      }}
      className={cn("maple-workspace maple-studio flex h-[min(94dvh,780px)] max-h-[96dvh] flex-col gap-0 overflow-hidden rounded-2xl bg-background p-0 text-foreground sm:max-w-[min(96vw,1100px)] max-sm:max-w-[calc(100%-1rem)] max-sm:[&>button.absolute]:right-1 max-sm:[&>button.absolute]:top-1 max-sm:[&>button.absolute]:grid max-sm:[&>button.absolute]:place-items-center",touchTargets)}>
      <DialogHeader className="border-b px-3 py-2 text-left sm:px-5 sm:py-3">
        <div className="flex items-center gap-2 pr-10">
          {!reviewing && <button className={button} disabled={busy} onClick={() => leave(true)} aria-label="Back to picture tools"><ChevronLeft className="size-4" /></button>}
          <DialogTitle className="text-base">{reviewing ? "Review area edit" : "Edit an area"}</DialogTitle>
          <span className="text-sm text-muted-foreground">· Slide {position(active)}</span>
        </div>
        <DialogDescription className="sr-only">Click an object or paint the area to edit on the original image. Slide text stays separate.</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_310px]">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden max-md:min-h-[min(46dvh,440px)] md:border-r">
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1.5 max-sm:gap-0 max-sm:px-0.5 sm:px-4 sm:py-2 [scrollbar-width:thin]">
            {!reviewing && tools.map(([key,label,Icon]) => <button key={key} aria-label={label} title={label}
              aria-pressed={tool===key} disabled={disabled} className={button}
              onClick={() => {setTool(key);hide(false);picker.setNotice("");}}><Icon className="size-4" /><span className="max-[1130px]:hidden">{label}</span></button>)}
            {!reviewing && <div className="mx-1 h-5 w-px shrink-0 bg-border max-sm:hidden" />}
            {!reviewing && <button title="Undo" aria-label="Undo selection" disabled={disabled || !history.cursor} className={button} onClick={() => restore(history.cursor-1)}><Undo2 className="size-4" /></button>}
            {!reviewing && <button title="Redo" aria-label="Redo selection" disabled={disabled || history.cursor === history.strokes.length} className={button} onClick={() => restore(history.cursor+1)}><Redo2 className="size-4" /></button>}
            <button disabled={!!picker.status} aria-pressed={hidden} title={hidden ? "Show selection" : "Hide selection"} aria-label={hidden ? "Show selection" : "Hide selection"} className={cn(button,"ml-auto")} onClick={() => hide(!hidden)}>
              {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}<span className="max-[1130px]:hidden">{hidden ? "Show" : "Hide"} selection</span>
            </button>
          </div>
          {current ? <Drawing key={current.id} source={current} history={history} pick={pick} commit={commit} readOnly={disabled}
            hidden={hidden} tool={reviewing ? "pan" : tool} size={size} zoom={zoom} />
            : <div className="grid flex-1 place-items-center text-sm text-muted-foreground">{error ? "Preview unavailable" : "Loading picture…"}</div>}
          <div className="flex shrink-0 items-center justify-between gap-1 border-t px-3 py-0.5 text-xs text-muted-foreground sm:px-5">
            <span aria-live="polite" className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm bg-[#e92070]", picker.status && "motion-safe:animate-pulse")} />
              {picker.status || (current && count ? (100*count/current.width/current.height).toLocaleString(undefined,{maximumFractionDigits:2}) + "% selected" : "No selection")}</span>
            {current && <span className="max-sm:hidden">{current.width} × {current.height} px</span>}
            <div className="flex items-center">
              <button aria-label="Zoom out" className={button} disabled={zoom===1} onClick={() => zoomBy(-.5)}><Minus className="size-4" /></button>
              <button className={button} aria-label="Fit picture" onClick={() => magnify(1)}>{zoom===1?"Fit":zoom + "×"}</button>
              <button aria-label="Zoom in" className={button} disabled={zoom===64} onClick={() => zoomBy(.5)}><Plus className="size-4" /></button>
            </div>
          </div>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4 max-md:flex-1 max-md:border-t sm:p-5 [scrollbar-width:thin]">
          <StudioAlerts s={s} show="others" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {targets.length>1 && <div className="space-y-2">
            <p className="text-sm font-medium">Selected areas · {ready} of {targets.length}</p>
            <div className="flex flex-wrap gap-1">{targets.map(t => <button key={t.id} className={cn(button,"border")} aria-pressed={active===t}
              disabled={!!picker.status} onClick={() => {select(t);hide(false);magnify(1);fail("");setMode("replace");picker.setNotice("");}}>
              Slide {position(t)} {complete(t.id) && <Check className="size-3.5" aria-label="Area selected" />}
            </button>)}</div>
          </div>}
          {!reviewing && <div className="space-y-2">
            {current && count === current.width * current.height && <p role="alert" className="text-sm text-destructive">Leave some of the picture outside the selection.</p>}
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{tool === "object" ? "Select object" : tool === "box" ? "Rectangle" : tool === "pan" ? "Pan" : tool === "brush" ? "Brush size" : "Eraser size"}</span>
              {(tool === "brush" || tool === "erase") && <span className="text-xs tabular-nums">{size} px</span>}
              {picker.status ? <button className={button} onClick={picker.cancel}>Cancel</button> :
                <button className="text-xs font-medium text-[var(--studio-select)] underline disabled:opacity-50" disabled={!count || disabled} onClick={() => restore(0)}>Clear</button>}
            </div>
            {(tool === "brush" || tool === "erase") && <input aria-label="Tool size" type="range" min={1} max={300} value={size} onChange={e=>setSize(e.currentTarget.valueAsNumber)} className="block w-full accent-primary" />}
            {tool === "object" && count > 0 && <div className="flex gap-1 rounded-xl border p-1" role="group" aria-label="Next object">
              {(["replace", "add", "subtract"] as const).map(value =>
                <button key={value} aria-pressed={mode === value} disabled={disabled} className={cn(button,"flex-1")}
                  onClick={() => { setMode(value); picker.setNotice(""); hide(false); }}>{value[0].toUpperCase() + value.slice(1)}</button>)}
            </div>}
            {tool === "object" && picker.notice && <p role="alert" className="text-xs leading-5 text-destructive">{picker.notice}</p>}
            <p className={hint}>{picker.status ? "You can cancel and use Brush instead." : hidden ? "Show the selection to resume drawing." : tool === "object" ?
              !count ? "Click an object to select it. The first click loads about 17 MB. Selection runs on this device."
                : mode === "replace" ? "Click another object to replace this selection. Use Brush or Erase to refine the edges."
                : mode === "add" ? "Click another object to include it in the selection." : "Click an object to remove it from the selection."
              : tool === "box" ? "Drag to mark a rectangular area." : tool === "pan" ? "Zoom in, then drag to move around the image." : tool === "erase" ? "Brush over the pink area to remove it from the selection." : "Paint over the part you want to change. Zoom in for fine details."}</p>
          </div>}
          <div className="space-y-2">
            <label htmlFor={field} className="text-sm font-semibold">What should change?</label>
            <Textarea id={field} rows={4} className="max-h-44 resize-y" maxLength={3000} readOnly={disabled} value={text}
              placeholder="Replace the sun with a full moon. Keep the soft glow." onChange={event=>setText(event.target.value)} />
          </div>
          <div className="flex gap-2 rounded-lg bg-accent p-3 text-xs leading-5 text-accent-foreground">
            <LockKeyhole className="mt-0.5 size-4 shrink-0" /><p>Only the pink area can change. Pixels outside it stay the same. Slide text stays editable.</p>
          </div>
          {!reviewing && <details className={hint}>
            <summary className="cursor-pointer font-medium">Keyboard controls</summary>
            <p>Focus the picture, move with the arrows and press Space to select an object or start and finish a stroke. Hold Shift to move 10 pixels. Use ⌘ or Ctrl + Z to undo.</p>
          </details>}
          {reviewing ? <>
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => { s.clearPicturePlan(targets,anchor); hide(false); }}>Change area or prompt</Button>
            <ImageChoiceFields value={s.imageChoice} disabled={busy} onChange={s.setImageChoice} />
            <p className={hint}>Generation size affects the edit. The saved picture keeps its original dimensions.</p>
          </> : <p className={hint}>{copy && "JPEG and WebP pictures are saved as PNG copies in the draft. "}Review uploads the selection. Confirming sends the picture, selection and prompt to the AI provider.</p>}
        </div>
      </div>
      {reviewing ? <PartConfirm s={s} confirmOtherDrafts={otherDrafts} onClose={() => leave(false)} /> :
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5">
          <p className={cn(hint,"max-sm:hidden")}>{targets.length>1 ? "Mark an area on each slide. One prompt applies to all selections." : "Select on the original picture, without the slide layout."}</p>
          <Button disabled={disabled || ready!==targets.length || !text.trim()} className="max-sm:w-full" onClick={startReview}>
            {busy ? "Preparing…" : targets.length>1 ? "Review " + targets.length + " edits" : "Review edit"}
          </Button>
        </div>}
    </DialogContent>
  </Dialog>;
}
