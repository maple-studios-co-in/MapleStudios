"use client";

import {useCreativeDirty} from './creative-edit-context';
import { useCallback, useEffect, useId, useState } from "react";
import { useAdmin } from "../AdminShell";
import { contentApi } from "../content/api";
import { message } from "../business/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { renderSlide, layoutCatalog, isBleedLayout, type CarouselLayout, type CarouselSlide } from "../content/carousel-renderer";

type Example = {
  heading: string;
  body: string;
  visualPrompt: string;
  layout: CarouselLayout;
  spec?: string;
  button?: string;
};
type Reference = { projectId: string; assetId: string };
type Pack = {
  summary: string;
  art: { framing: string; lighting: string; motifs: string; avoid: string };
  layouts: CarouselLayout[];
  references: Reference[];
};
const artFields = [
  ["framing", "Subject and framing"],
  ["lighting", "Lighting"],
  ["motifs", "Motifs and materials"],
  ["avoid", "What to avoid"],
] as const;
const emptyPack: Pack = {
  summary: "",
  art: { framing: "", lighting: "", motifs: "", avoid: "" },
  layouts: ["cover", "editorial", "closing"],
  references: [],
};
const selectClass = "w-full rounded-md border bg-background p-2 text-sm";
// Shown when a style has no examples of its own, so every style can be seen on real slides.
const sampleSlides: Example[] = [
  { heading: "A short name", body: "One line of benefit.", spec: "One supporting detail", button: "Next step", visualPrompt: "", layout: "panel-left" },
  { heading: "Three things to remember", body: "Lead with the point\nKeep one idea per slide\nEnd with one next step", visualPrompt: "", layout: "list" },
  { heading: "One clear idea, set large", body: "A short supporting line.", visualPrompt: "", layout: "headline" },
];
/** Draws a style's example slides with the same renderer the studio uses, so the preview is the real thing. */
function StylePreview({ profile }: { profile: Profile }) {
  const [frames, setFrames] = useState<{ src: string; layout: string }[]>([]);
  const [problem, setProblem] = useState("");
  const signature = JSON.stringify([profile.tokens, profile.examples]);
  useEffect(() => {
    let live = true;
    const [tokens, examples] = JSON.parse(signature) as [Profile["tokens"], Example[]];
    const slides = examples.length ? examples : sampleSlides;
    void (async () => {
      const out: { src: string; layout: string }[] = [];
      for (const [index, example] of slides.entries()) {
        const slide: CarouselSlide = {
          id: `preview-${index}`, type: "image", heading: example.heading, body: example.body, visualPrompt: "", sourceIds: [], locked: false,
          background: tokens.background, textColor: tokens.foreground, accent: tokens.accent, font: tokens.font, footer: tokens.footer, layout: example.layout,
          ...(tokens.panelShape ? { panelShape: tokens.panelShape } : {}), ...(tokens.accentStyle ? { accentStyle: tokens.accentStyle } : {}), ...(tokens.headingCase ? { headingCase: tokens.headingCase } : {}), ...(tokens.surface ? { surface: tokens.surface } : {}),
          ...(example.spec ? { spec: example.spec } : {}), ...(example.button ? { button: example.button } : {}),
        };
        const canvas = await renderSlide(slide, index, slides.length, undefined, async () => { throw new Error("No media in a style preview."); });
        out.push({ src: canvas.toDataURL("image/jpeg", 0.85), layout: example.layout });
      }
      return out;
    })().then(
      (out) => { if (live) { setFrames(out); setProblem(""); } },
      (e) => { if (live) { setFrames([]); setProblem(message(e)); } },
    );
    return () => { live = false; };
  }, [signature]);
  return (
    <div className="space-y-2">
      <h3 className="font-medium">Slides in this style</h3>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">{problem}</p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {frames.map((frame, index) => (
            <figure key={index} className="space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL drawn in this browser, not a remote image */}
              <img src={frame.src} alt={`Example slide ${index + 1} in the ${frame.layout} layout`} className="w-full rounded-md border" />
              <figcaption className="text-xs text-muted-foreground">{frame.layout}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Drawn by the studio renderer from the examples below{profile.examples.length ? "" : " (sample copy until you add your own)"}. Full-bleed layouts show the accent colour where the image will be; they carry no header or footer, only the copy and its button.
      </p>
    </div>
  );
}
type Profile = {
  id: string;
  revision?: number;
  name: string;
  markdown: string;
  active: boolean;
  tokens: {
    background: string;
    foreground: string;
    accent: string;
    font: "sans" | "serif";
    footer: string;
    panelShape?: "curve" | "straight" | "slant" | "arch";
    accentStyle?: "benefit" | "button" | "both";
    headingCase?: "upper";
    surface?: "soft";
  };
  examples: Example[];
  pack?: Pack;
};
type Preview = { preview: Profile; warnings: string[]; previewToken: string };
const empty: Profile = {
  id: "",
  name: "",
  markdown: "# Style guidance\n",
  active: true,
  tokens: {
    background: "#F5E8EC",
    foreground: "#321F2B",
    accent: "#8D425F",
    font: "sans",
    footer: "Maple Studios",
  },
  examples: [],
};
export default function CarouselStyleSettings() {
  const { account } = useAdmin();
  return account?.role === "owner" ? <OwnerStyles /> : null;
}
function OwnerStyles() {
  const field = useId();
  const [styles, setStyles] = useState<Profile[]>([]),
    [draft, setDraft] = useState<Profile>(empty),
    [preview, setPreview] = useState<Preview | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const original=styles.find(s=>s.id===draft.id)??empty;
  useCreativeDirty("style-guidance",JSON.stringify(original)!==JSON.stringify(draft));
  const change = (value: Profile) => {
    setDraft(value);
    setPreview(null);
    setConfirmed(false);
    setNotice("");
  };
  const load = useCallback(async () => {
    try {
      const result = await contentApi<{ styles: Profile[] }>("/studio/styles");
      setStyles(result.styles);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function inspect() {
    setBusy(true);
    setError("");
    setPreview(null);
    setConfirmed(false);
    try {
      setPreview(
        await contentApi<Preview>("/studio/styles/preview", "POST", draft),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!preview || !confirmed) return;
    setBusy(true);
    setError("");
    try {
      const result = await contentApi<{ style: Profile }>(
        draft.revision ? `/studio/styles/${draft.id}` : "/studio/styles",
        draft.revision ? "PUT" : "POST",
        { ...draft, confirmed: true, previewToken: preview.previewToken },
      );
      change(result.style);
      setNotice(
        `Saved ${result.style.name}, revision ${result.style.revision}. ${result.style.active ? "Available for generation." : "Inactive."}`,
      );
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    setError("");
    try {
      if (!/\.md$/i.test(file.name))
        throw Error("Choose a .md or SKILL.md file.");
      if (file.size > 16384) throw Error("Markdown must be at most 16 KiB.");
      const markdown = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (markdown.includes("\0")) throw Error("Choose a Markdown text file.");
      change({ ...draft, markdown });
    } catch (e) {
      setError(message(e));
    }
  }
  const pack = (value: Partial<Pack>) => change({ ...draft, pack: { ...(draft.pack ?? emptyPack), ...value } });
  const token = (key: "panelShape" | "accentStyle" | "headingCase" | "surface", value: string) => {
    const tokens = { ...draft.tokens } as Record<string, unknown>;
    if (value) tokens[key] = value; else delete tokens[key];
    change({ ...draft, tokens: tokens as Profile["tokens"] });
  };
  function example(index: number, value: Example) {
    change({
      ...draft,
      examples: draft.examples.map((item, i) => (i === index ? value : item)),
    });
  }
  return (
    <section
      className="maple-workspace maple-studio studio-canvas mt-6 space-y-5"
      aria-labelledby={`${field}-title`}
    >
      <div>
        <h2 id={`${field}-title`} className="text-xl font-semibold">
          Carousel styles
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Each style is a pack: colours and type, panel shape and accent
          treatment, image art direction, the layouts it favours, up to three
          approved examples and up to three approved reference images. Every
          save is a new revision. This guides generation; it does not train a
          custom model.
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-accent p-3 text-sm">
          {notice}
        </p>
      )}
      <fieldset disabled={busy} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${field}-select`}>Style to edit</Label>
          <select
            id={`${field}-select`}
            className="w-full rounded-md border bg-background p-2 text-sm"
            value={draft.revision ? draft.id : ""}
            onChange={(e) =>
              change(
                structuredClone(
                  styles.find((s) => s.id === e.target.value) ?? empty,
                ),
              )
            }
          >
            <option value="">Create a style</option>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · v{s.revision}
                {s.active ? "" : " · inactive"}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${field}-name`}>Name</Label>
            <Input
              id={`${field}-name`}
              maxLength={80}
              value={draft.name}
              onChange={(e) => change({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${field}-id`}>Style ID</Label>
            <Input
              id={`${field}-id`}
              disabled={!!draft.revision}
              maxLength={64}
              placeholder="maple-brand-notes"
              value={draft.id}
              onChange={(e) => change({ ...draft, id: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              Lowercase letters, numbers and hyphens.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${field}-file`}>Import Markdown</Label>
          <Input
            id={`${field}-file`}
            type="file"
            accept=".md,text/markdown"
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <p className="text-xs text-muted-foreground">
            .md or SKILL.md · 16 KiB UTF-8 maximum. Text only: no installation,
            scripts, tools or remote includes.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${field}-markdown`}>Style guidance</Label>
          <Textarea
            id={`${field}-markdown`}
            rows={8}
            value={draft.markdown}
            onChange={(e) => change({ ...draft, markdown: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {new TextEncoder().encode(draft.markdown).length.toLocaleString()} /
            16,384 bytes
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {(["background", "foreground", "accent"] as const).map((key) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`${field}-${key}`} className="capitalize">
                {key}
              </Label>
              <Input
                id={`${field}-${key}`}
                type="color"
                value={draft.tokens[key]}
                onChange={(e) =>
                  change({
                    ...draft,
                    tokens: { ...draft.tokens, [key]: e.target.value },
                  })
                }
              />
            </div>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${field}-font`}>Typography</Label>
            <select
              id={`${field}-font`}
              className="w-full rounded-md border bg-background p-2 text-sm"
              value={draft.tokens.font}
              onChange={(e) =>
                change({
                  ...draft,
                  tokens: {
                    ...draft.tokens,
                    font: e.target.value as "sans" | "serif",
                  },
                })
              }
            >
              <option value="sans">Sans serif</option>
              <option value="serif">Serif</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${field}-footer`}>Footer</Label>
            <Input
              id={`${field}-footer`}
              maxLength={60}
              value={draft.tokens.footer}
              onChange={(e) =>
                change({
                  ...draft,
                  tokens: { ...draft.tokens, footer: e.target.value },
                })
              }
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor={`${field}-panel`}>Panel shape</Label>
            <select id={`${field}-panel`} className={selectClass} value={draft.tokens.panelShape ?? ""} onChange={(e) => token("panelShape", e.target.value)}>
              <option value="">Default (curve)</option>
              <option value="curve">Curve</option>
              <option value="straight">Straight edge</option>
              <option value="slant">Slant</option>
              <option value="arch">Arched window</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${field}-accent-style`}>Accent treatment</Label>
            <select id={`${field}-accent-style`} className={selectClass} value={draft.tokens.accentStyle ?? ""} onChange={(e) => token("accentStyle", e.target.value)}>
              <option value="">Default (both)</option>
              <option value="both">Benefit line and filled button</option>
              <option value="benefit">Benefit line, outlined button</option>
              <option value="button">Filled button only</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${field}-case`}>Headings</Label>
            <select id={`${field}-case`} className={selectClass} value={draft.tokens.headingCase ?? ""} onChange={(e) => token("headingCase", e.target.value)}>
              <option value="">As written</option>
              <option value="upper">Capitals</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${field}-surface`}>Panels</Label>
            <select id={`${field}-surface`} className={selectClass} value={draft.tokens.surface ?? ""} onChange={(e) => token("surface", e.target.value)}>
              <option value="">Flat colour</option>
              <option value="soft">Soft gradient</option>
            </select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          The accent carries text only where it is readable on the background; otherwise the text colour is used. A soft gradient deepens each panel toward its lower edge, with a little of the accent where that keeps the text readable.
        </p>
        {draft.pack ? (
          <fieldset className="space-y-4 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Art direction and layouts</legend>
            <div className="space-y-1">
              <Label htmlFor={`${field}-summary`}>Summary for the style picker</Label>
              <Input id={`${field}-summary`} maxLength={160} value={draft.pack.summary} onChange={(e) => pack({ summary: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {artFields.map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`${field}-art-${key}`}>{label}</Label>
                  <Textarea id={`${field}-art-${key}`} rows={2} maxLength={240} value={draft.pack!.art[key]} onChange={(e) => pack({ art: { ...draft.pack!.art, [key]: e.target.value } })} />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Sent with every image request as style data. Describe pictures, not words: Maple always forbids text in generated images.
            </p>
            <div className="space-y-2">
              <p className="text-sm font-medium">Layouts this style favours ({draft.pack.layouts.length}/8)</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {layoutCatalog.map((entry) => {
                  const chosen = draft.pack!.layouts.includes(entry.id);
                  return (
                    <Label key={entry.id} className="items-start">
                      <Checkbox
                        checked={chosen}
                        disabled={!chosen && draft.pack!.layouts.length >= 8}
                        onCheckedChange={(v) => pack({ layouts: v === true ? [...draft.pack!.layouts, entry.id] : draft.pack!.layouts.filter((id) => id !== entry.id) })}
                      />
                      <span>
                        {entry.name}
                        <span className="block text-xs font-normal text-muted-foreground">{entry.description}</span>
                      </span>
                    </Label>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                The generator prefers these, in the order ticked, and may still use any layout when the copy needs it.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Approved reference images ({draft.pack.references.length}/3)</p>
              <p className="text-xs text-muted-foreground">
                Images already stored in Maple, sent with each image request so a deck looks like one set. Open the image in Content, then copy the project ID and the asset ID from its address (…/projects/<em>project</em>/assets/<em>asset</em>). All of a style&apos;s reference images must be in the one project that generates with it; an image from another project is refused. PNG, JPEG or WebP, 4 MiB at most, 64 to 4,096 pixels on each side and no more than three times as long as it is wide. Each one adds to the budget hold. People who cannot open an image generate without it.
              </p>
              {draft.pack.references.map((reference, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  {(["projectId", "assetId"] as const).map((key) => (
                    <Input
                      key={key}
                      aria-label={`Reference ${index + 1} ${key === "projectId" ? "project ID" : "asset ID"}`}
                      placeholder={key === "projectId" ? "Project ID" : "Asset ID"}
                      maxLength={24}
                      value={reference[key]}
                      onChange={(e) => pack({ references: draft.pack!.references.map((item, i) => (i === index ? { ...item, [key]: e.target.value.trim() } : item)) })}
                    />
                  ))}
                  <Button type="button" variant="outline" onClick={() => pack({ references: draft.pack!.references.filter((_, i) => i !== index) })}>
                    Remove
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" disabled={draft.pack.references.length >= 3} onClick={() => pack({ references: [...draft.pack!.references, { projectId: "", assetId: "" }] })}>
                Add reference image
              </Button>
            </div>
          </fieldset>
        ) : (
          <Button type="button" variant="outline" onClick={() => pack({})}>
            Add art direction, layouts and reference images
          </Button>
        )}
        <div className="space-y-3">
          <h3 className="font-medium">
            Approved examples ({draft.examples.length}/3)
          </h3>
          <p className="text-xs text-muted-foreground">
            Short examples of tone and layout. Example text is guidance, not
            evidence for factual claims.
          </p>
          {draft.examples.map((item, index) => (
            <fieldset key={index} className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 text-sm">Example {index + 1}</legend>
              {(["heading", "body", "visualPrompt"] as const).map((key) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`${field}-example-${index}-${key}`}>
                    {key === "visualPrompt"
                      ? "Visual direction"
                      : key === "heading"
                        ? "Heading"
                        : "Body"}
                  </Label>
                  <Textarea
                    id={`${field}-example-${index}-${key}`}
                    rows={key === "heading" ? 1 : 2}
                    maxLength={
                      key === "heading" ? 100 : key === "body" ? 280 : 1000
                    }
                    value={item[key]}
                    onChange={(e) =>
                      example(index, { ...item, [key]: e.target.value })
                    }
                  />
                </div>
              ))}
              <Label htmlFor={`${field}-layout-${index}`}>Layout</Label>
              <select
                id={`${field}-layout-${index}`}
                className="w-full rounded-md border bg-background p-2 text-sm"
                value={item.layout}
                onChange={(e) =>
                  {
                    // Spec line and button exist only on full-bleed layouts.
                    const { spec, button, ...rest } = item;
                    const layout = e.target.value as Example["layout"];
                    example(index, isBleedLayout(layout) ? { ...rest, ...(spec ? { spec } : {}), ...(button ? { button } : {}), layout } : { ...rest, layout });
                  }
                }
              >
                {layoutCatalog.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
              {isBleedLayout(item.layout) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {([["spec", "Spec line", 80], ["button", "Button label", 32]] as const).map(([key, label, max]) => (
                    <div key={key} className="space-y-1">
                      <Label htmlFor={`${field}-example-${index}-${key}`}>{label}</Label>
                      <Input
                        id={`${field}-example-${index}-${key}`}
                        maxLength={max}
                        value={item[key] ?? ""}
                        onChange={(e) => {
                          const next = { ...item };
                          if (e.target.value) next[key] = e.target.value; else delete next[key];
                          example(index, next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  change({
                    ...draft,
                    examples: draft.examples.filter((_, i) => i !== index),
                  })
                }
              >
                Remove example
              </Button>
            </fieldset>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={draft.examples.length >= 3}
            onClick={() =>
              change({
                ...draft,
                examples: [
                  ...draft.examples,
                  {
                    heading: "",
                    body: "",
                    visualPrompt: "",
                    layout: "editorial",
                  },
                ],
              })
            }
          >
            Add example
          </Button>
        </div>
        <StylePreview profile={draft} />
        <Label>
          <Checkbox
            checked={draft.active}
            onCheckedChange={(v) => change({ ...draft, active: v === true })}
          />
          Available for new generation
        </Label>
        <Button
          type="button"
          variant="outline"
          onClick={() => void inspect()}
          disabled={!draft.id || !draft.name}
        >
          Preview changes
        </Button>
      </fieldset>
      {preview && (
        <div className="space-y-4 rounded-lg border p-4">
          <h3 className="font-medium">
            Review revision {preview.preview.revision}
          </h3>
          <div
            className="rounded-lg border p-6"
            style={{
              background: preview.preview.tokens.background,
              color: preview.preview.tokens.foreground,
              fontFamily:
                preview.preview.tokens.font === "serif"
                  ? "Georgia, serif"
                  : "inherit",
            }}
          >
            <p className="text-xs uppercase tracking-widest">
              Maple Studios · style sample
            </p>
            <p className="mt-5 text-2xl font-semibold">
              {preview.preview.examples[0]?.heading || preview.preview.name}
            </p>
            <p className="mt-3 text-sm">
              {preview.preview.examples[0]?.body ||
                "One clear idea. Generous space. A simple next step."}
            </p>
            <p
              className="mt-8 border-t pt-3 text-xs"
              style={{ borderColor: preview.preview.tokens.accent }}
            >
              {preview.preview.tokens.footer}
            </p>
          </div>
          <details>
            <summary className="cursor-pointer text-sm">
              Review imported guidance
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">
              {preview.preview.markdown}
            </pre>
          </details>
          {preview.warnings.length > 0 && (
            <ul className="list-disc space-y-2 pl-5 text-sm">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Warnings are advisory, not a complete detector of unsafe
            instructions. Imported text never changes budgets, permissions or
            publishing approval. Review the guidance and examples before saving.
          </p>
          <Label>
            <Checkbox
              disabled={busy}
              checked={confirmed}
              onCheckedChange={(v) => setConfirmed(v === true)}
            />
            I reviewed this style and approve this revision.
          </Label>
          <Button disabled={busy || !confirmed} onClick={() => void save()}>
            Save {preview.preview.active ? "and activate" : "inactive style"}
          </Button>
        </div>
      )}
    </section>
  );
}
