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

type Example = {
  heading: string;
  body: string;
  visualPrompt: string;
  layout: "cover" | "split" | "editorial" | "quote" | "steps" | "closing";
};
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
  };
  examples: Example[];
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
          Adapt Maple carousels using versioned guidance and up to three
          approved examples. This guides generation; it does not train a custom
          model.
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
                  example(index, {
                    ...item,
                    layout: e.target.value as Example["layout"],
                  })
                }
              >
                {[
                  "cover",
                  "split",
                  "editorial",
                  "quote",
                  "steps",
                  "closing",
                ].map((layout) => (
                  <option key={layout}>{layout}</option>
                ))}
              </select>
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
