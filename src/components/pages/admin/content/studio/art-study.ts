import { canLayer, startComposition, type Composition } from "../../../../../../shared/carousel-layers.mjs";
import { checkCarouselFit, contrastRatio } from "../../../../../../shared/carousel-layout.mjs";
import {
  inkStats,
  coverage,
  photoTone,
  averageTone,
  type PhotoTone,
  type InkStats,
} from "../../../../../../shared/carousel-pixels.mjs";
import { routeNames, type Look, type Route } from "../../../../../../shared/carousel-memory.mjs";
import { createProofRenderer } from "../carousel-renderer";
import type { Slide, MediaLoader, DeckContext } from "./types";

export const routes = Object.keys(routeNames) as Route[];
export type Reading = InkStats & { size: number; lines: number; shortLast: boolean };
type Proof = Awaited<ReturnType<typeof createProofRenderer>>;
type Media = Awaited<ReturnType<MediaLoader>>;
export type StudyRow = { tone?: PhotoTone; before: Slide; after: Slide; old?: Reading; next?: Reading; reason: string };
export type Study = { route: Route; rows: StudyRow[]; matched: boolean; avoid: boolean };

function inspect(render: Proof, s: Slide, index: number, total: number, media?: Media): Reading | undefined {
  try {
    const proof = render(s, index, total, media);
    if (!proof) return;
    const stats = inkStats(proof.background, proof.mask, proof.width, s.textColor);
    if (!stats) return;
    const titles = proof.text.filter((op) => op.role === "heading");
    const widths = titles.map((t) => proof.measure.width(t.text, t.size, t.weight, t.family));
    // Keep existing illustrations clear of the fitted type, including a wrapped last line.
    const art = s.layers?.artwork;
    if (
      art &&
      proof.text.some((t) => {
        const w = proof.measure.width(t.text, t.size, t.weight, t.family);
        const x = t.x - (t.align === "left" ? 0 : t.align === "right" ? w : w / 2);
        return (
          x < (art.x + art.width) * 10.8 &&
          x + w > art.x * 10.8 &&
          t.y < (art.y + art.height) * 13.5 &&
          t.y + t.size > art.y * 13.5
        );
      })
    )
      return;
    return {
      ...stats,
      size: titles[0]?.size ?? 0,
      lines: titles.length,
      shortLast: widths.length > 1 && widths.at(-1)! < Math.max(...widths) * 0.33,
    };
  } catch {
    return;
  }
}
function penalty(r: Reading) {
  return (240 * r.weak) / r.samples + 32 * r.texture + (r.shortLast ? 3 : 0) + Math.max(0, r.lines - 3) * 2;
}

export function sampleLook(slides: readonly Slide[], route: Route, tones: PhotoTone[] = []) {
  const s = slides.find((s) => !s.locked && s.type === "image" && canLayer(s)) ?? slides[0];
  if (!s) return;
  return {
    mode: "prefer" as const,
    tone: averageTone(tones),
    route,
    ink: s.textColor,
    paper: s.background,
    accent: s.accent || s.textColor,
    font: s.font ?? ("sans" as const),
  };
}
function candidates(s: Slide, route: Route, index: number, pref?: Extract<Look, { mode: "prefer" }>) {
  const bold = route === "bold-type",
    essay = route === "photo-essay",
    hasPhoto = !!s.assetId;
  const base = s.layers ?? startComposition(s);
  const rev = pref && contrastRatio(s.background, pref.paper) > contrastRatio(s.background, pref.ink);
  const background = pref ? (rev ? pref.ink : pref.paper) : s.background;
  const textColor = pref ? (rev ? pref.paper : pref.ink) : s.textColor;
  const accent = pref?.accent ?? s.accent;
  const seed: Slide = {
    ...s,
    background,
    textColor,
    accent,
    font: pref?.route === route ? pref.font : essay ? "serif" : "sans",
    headingCase: bold ? "upper" : undefined,
  };
  const style: Composition = {
    ...base,
    captionBand: false,
    treatment: bold ? "poster" : essay ? "folio" : "guide",
    masthead: true,
    headingWeight: essay ? 400 : 800,
    leading: essay ? 103 : 98,
  };
  const choices: { slide: Slide; cost: number }[] = [];
  function add(layer: Composition, cost: number) {
    const trial = { ...seed, layers: layer };
    if (checkCarouselFit(trial).valid && contrastRatio(background, textColor) >= 4.5)
      choices.push({ slide: trial, cost });
  }
  const desired = bold ? 158 : essay ? 118 : 108;
  const fixed = !!base.artwork || !!base.strokes.length;
  // Never move handmade illustrations, strokes or their associated text frames.
  const frames: Composition[] = [
    {
      ...style,
      heading: { ...base.heading, size: fixed ? Math.min(desired, base.heading.size + 10) : desired },
      body: { ...base.body, size: Math.max(base.body.size, 44) },
    },
  ];
  if (fixed) {
    // Preserve the drawing. Offer smaller type when a changed face needs another line.
    for (const size of [96, 84, 72]) {
      if (size < frames[0].heading.size) frames.push({ ...frames[0], heading: { ...base.heading, size } });
    }
  }
  if (hasPhoto && !fixed && s.body.trim() && s.body.length <= 118 && s.heading.length <= 54) {
    const band = {
      ...style,
      captionBand: true,
      shade: "none" as const,
      align: "left" as const,
      heading: { x: 6, y: 72, width: 88, size: essay ? 124 : 108 },
      body: { x: 6, y: 84, width: 88, size: 45 },
    };
    add(band, essay ? 0 : bold ? -1 : 2);
  }
  if (!fixed) {
    const low = s.body.trim() ? 65 : 69;
    const settings = hasPhoto
      ? [
          [6, 14, 55],
          [39, 14, 55],
          [6, low, 78],
          [16, low, 78],
        ]
      : [
          [6, 16, 88],
          [6, 25, 88],
        ];
    for (const [x, y, width] of settings) {
      const align = x === 6 ? "left" : "right";
      frames.push({
        ...style,
        align,
        heading: { x, y, width, size: desired },
        body: { x: align === "left" ? 6 : 18, y: y > 50 ? 83 : 46, width: 76, size: essay ? 45 : 48 },
      });
    }
  }
  for (const [i, f] of frames.entries()) {
    const top = f.heading.y < 50;
    const area = top ? "top" : "bottom";
    const move = i === 0 ? 0 : fixed ? i * 1.8 : 1.6;
    const rhythm = top === (index === 0) ? 0 : 0.8;
    if (!hasPhoto) {
      add({ ...f, shade: "none" }, move);
      continue;
    }
    const levels = bold ? [42, 73, 96] : [0, 32, 58, 80, 96];
    for (const opacity of levels) {
      add(
        { ...f, shade: opacity ? area : "none", photo: { ...f.photo, opacity } },
        move + rhythm + opacity * (essay ? 0.065 : 0.042),
      );
    }
  }
  return choices;
}
export function summary(rows: StudyRow[], side: "old" | "next") {
  const paired = rows.filter((r) => r.old && r.next && r.before !== r.after);
  return coverage(paired.map((row) => row[side]!));
}
export async function studyDeck(deck: DeckContext, load: MediaLoader, looks: Look[], signal: AbortSignal) {
  const render = await createProofRenderer();
  const thumbnail = document.createElement("canvas");
  thumbnail.width = thumbnail.height = 48;
  const sample = thumbnail.getContext("2d", { willReadFrequently: true });
  const pref = looks.find((l) => l.mode === "prefer");
  const result: Study[] = routes.map((route) => ({
    route,
    rows: [],
    matched: pref?.route === route,
    avoid: looks.some((l) => l.mode === "avoid" && l.route === route),
  }));
  const total = deck.slides.length;
  for (const [index, s] of deck.slides.entries()) {
    signal.throwIfAborted();
    let media: Media | undefined;
    let reason = s.locked
      ? "Locked"
      : s.type !== "image"
        ? "Video"
        : !canLayer(s) || s.layers?.treatment === "product"
          ? "Special layout"
          : !s.heading.trim()
            ? "No headline"
            : "";
    if (!reason && s.assetId) {
      const asset = deck.assetFor(s);
      if (asset)
        try {
          media = await load(asset);
        } catch {
          /* keep this slide unchanged */
        }
      if (!media) reason = "Image unavailable";
    }
    let tone: PhotoTone | undefined;
    if (media && sample)
      try {
        sample.clearRect(0, 0, 48, 48);
        sample.drawImage(media, 0, 0, 48, 48);
        tone = photoTone(sample.getImageData(0, 0, 48, 48).data);
      } catch {
        reason = "Cannot sample image";
      }
    const old = !reason ? inspect(render, s, index, total, media) : undefined;
    for (const study of result) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      let best = Infinity;
      let row: StudyRow = { before: s, after: s, reason: reason || "No better fit", old, next: old };
      if (!reason)
        for (const { slide, cost } of candidates(s, study.route, index, pref)) {
          const next = inspect(render, slide, index, total, media);
          if (!next || next.weak / next.samples > (old ? old.weak / old.samples : 0.005)) continue;
          const score = penalty(next) + cost + Math.max(0, 90 - next.size) * 0.16;
          if (score >= best) continue;
          best = score;
          row = {
            before: s,
            after: slide,
            old,
            next,
            reason: slide.layers!.captionBand
              ? "Separate caption band"
              : media
                ? slide.layers!.shade === "none"
                  ? "Clear space for type"
                  : "Shaded " + slide.layers!.shade + " edge"
                : "Type hierarchy",
          };
        }
      study.rows.push({ ...row, tone });
    }
  }
  return result;
}
