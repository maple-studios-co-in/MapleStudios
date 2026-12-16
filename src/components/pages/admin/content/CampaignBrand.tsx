"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { message } from "../business/api";
import { contentApi } from "./api";

import { BrandReferences } from "./BrandReferences";
import { visualProblem, type Visual } from "./brand-identity";

export type Evidence = { title: string; url: string; excerpt: string };
export type Planning = {
  visual?: Visual;
  accent?: string;
  offer: string;
  audience: string;
  goal: string;
  themes: string[];
  example: string;
  avoid: string;
  sources: Evidence[];
  competitors: Evidence[];
};
export type Settings = {
  revision: number;
  generationAvailable: boolean;
  capabilities: Record<string, boolean>;
  profile: { brand: { name: string; voice: string; website: string }; planning?: Planning };
};
const empty: Planning = {
  offer: "",
  audience: "",
  goal: "",
  themes: [],
  example: "",
  avoid: "",
  sources: [],
  competitors: [],
};
const names = ["Audience", "Voice", "Sources", "Look"];
const label = "grid min-w-0 gap-1.5 text-sm font-medium";
export function CampaignBrand({
  settings,
  root,
  onSave,
  onCancel,
  busy,
  setBusy,
}: {
  settings: Settings;
  root: string;
  onSave: (s: Settings) => void;
  onCancel: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [step, go] = useState(0),
    [brand, setBrand] = useState(settings.profile.brand);
  const [plan, setPlan] = useState(settings.profile.planning ?? empty);
  const [topics, setTopics] = useState(plan.themes.join(", "));
  const [reviewing, setReviewing] = useState(false);
  const last = (settings.generationAvailable && settings.capabilities["generation.run"]) || plan.visual ? 3 : 2;
  const [error, setError] = useState("");
  function field(
    key: "offer" | "goal" | "audience" | "example" | "avoid",
    name: string,
    placeholder: string,
    max = 300,
  ) {
    return (
      <label className={label}>
        {name}
        <Input
          required={key !== "example" && key !== "avoid"}
          maxLength={max}
          placeholder={placeholder}
          value={plan[key]}
          onChange={(e) => setPlan({ ...plan, [key]: e.target.value })}
        />
      </label>
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const themes = topics
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (busy || reviewing) return;
    setError("");
    if (
      step === 1 &&
      (!themes.length ||
        themes.length > 6 ||
        themes.some((t) => t.length > 70) ||
        new Set(themes.map((t) => t.toLowerCase())).size !== themes.length)
    ) {
      setError("Choose one to six distinct themes of up to 70 characters each.");
      return;
    }
    if (step === last && visualProblem(plan.visual)) {
      setError(visualProblem(plan.visual));
      return;
    }
    if (step < last) {
      go(step + 1);
      return;
    }
    try {
      setBusy(true);
      const saved = await contentApi<Settings>(root + "/creative-settings", "PUT", {
        revision: settings.revision,
        profile: { ...settings.profile, brand, planning: { ...plan, themes } },
      });
      onSave(saved);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex gap-1.5 pr-9">
        {names.slice(0, last + 1).map((n, i) => (
          <div
            key={n}
            aria-current={step === i ? "step" : undefined}
            className={
              "flex-1 border-t-2 pt-2 text-xs font-medium " +
              (i === step ? "border-primary text-primary" : "text-muted-foreground")
            }
          >
            {i + 1}. {n}
          </div>
        ))}
      </div>
      <div>
        <DialogTitle className="text-2xl tracking-tight">
          {
            [
              "Who are you speaking to?",
              "How should the brand sound?",
              "What can we draw from?",
              "What should it look like?",
            ][step]
          }
        </DialogTitle>
        <DialogDescription className="mt-1.5">
          {
            [
              "One brand per project. These answers guide the plan and future drafts.",
              "Writers use your voice. The strategist chooses from your themes.",
              "Optional. Paste the passages you want analysed. Links give credit and won’t be fetched.",
              "Optional. Turn a few references into an editable style for the planner and new carousels.",
            ][step]
          }
        </DialogDescription>
      </div>
      <fieldset key={step} disabled={busy} className="min-w-0 space-y-4">
        {step === 0 ? (
          <>
            <label className={label}>
              Brand name
              <Input
                required
                maxLength={100}
                value={brand.name}
                onChange={(e) => setBrand({ ...brand, name: e.target.value })}
              />
            </label>
            <label className={label}>
              Website (optional)
              <Input
                type="url"
                pattern="https://.*"
                maxLength={1000}
                placeholder="https://…"
                value={brand.website}
                onChange={(e) => setBrand({ ...brand, website: e.target.value })}
              />
            </label>
            {field("offer", "What do you offer?", "Small-batch coffee and home brewing equipment")}
            {field("audience", "Who is it for?", "First-time brewers with a French press")}
            {field("goal", "What should your posts help them do?", "Make their first cup with confidence", 240)}
          </>
        ) : step === 1 ? (
          <>
            <div>
              <p className="mb-2 text-sm font-medium">Start with a tone, then make it yours</p>
              <div className="flex flex-wrap gap-2">
                {[
                  ["Friendly", "Use everyday words and a warm, conversational tone. Speak to one person."],
                  ["Expert", "Lead with precise advice. Explain unfamiliar terms and show the evidence."],
                  ["Playful", "Use short, lively sentences and light humour. Keep the message clear."],
                ].map(([name, voice]) => (
                  <Button
                    variant="outline"
                    size="sm"
                    key={name}
                    type="button"
                    onClick={() => setBrand({ ...brand, voice })}
                  >
                    {name}
                  </Button>
                ))}
              </div>
            </div>
            <label className={label}>
              Voice
              <Textarea
                required
                maxLength={800}
                value={brand.voice}
                placeholder="A patient barista. Plain words and short steps."
                onChange={(e) => setBrand({ ...brand, voice: e.target.value })}
              />
            </label>
            <label className={label}>
              Content themes · separate with commas
              <Input
                required
                value={topics}
                placeholder="Brewing guides, Coffee origins, Common mistakes"
                onChange={(e) => setTopics(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                aria-label="Accent colour"
                type="color"
                className="h-9 w-14 rounded border p-1"
                value={plan.accent ?? "#9b2c4b"}
                onChange={(e) => setPlan({ ...plan, accent: e.target.value })}
              />
              Accent colour for idea previews
            </label>
            {field("example", "A line that sounds like you (optional)", "One small change for tomorrow’s cup.", 400)}
            {field("avoid", "Words, claims or topics to avoid (optional)", "No health claims or pressure to buy", 400)}
          </>
        ) : step === 2 ? (
          (["sources", "competitors"] as const).map((key) => {
            const edit = (rows: Evidence[]) => setPlan({ ...plan, [key]: rows });
            return (
              <section key={key} className="space-y-3">
                <h3 className="font-semibold">{key === "sources" ? "Brand evidence" : "Competitor examples"}</h3>
                <p className="text-sm text-muted-foreground">
                  {key === "sources"
                    ? "Use guides, specs or other material you trust for factual claims."
                    : "Compare how other brands explain a topic. Their examples stay separate from your facts."}
                </p>
                {plan[key].map((row, i) => {
                  const update = (patch: Partial<Evidence>) =>
                    edit(plan[key].map((r, j) => (i === j ? { ...r, ...patch } : r)));
                  return (
                    <div key={i} className="space-y-2 rounded-xl border bg-muted/30 p-3">
                      <div className="flex items-center gap-1">
                        <Input
                          aria-label={key + " name " + (i + 1)}
                          required
                          maxLength={100}
                          placeholder="Page or brand name"
                          value={row.title}
                          onChange={(e) => update({ title: e.target.value })}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={"Remove " + (row.title || key)}
                          onClick={() => edit(plan[key].filter((_, j) => i !== j))}
                        >
                          <X />
                        </Button>
                      </div>
                      <Input
                        aria-label={key + " URL " + (i + 1)}
                        type="url"
                        pattern="https://.*"
                        required
                        maxLength={500}
                        placeholder="https://…"
                        value={row.url}
                        onChange={(e) => update({ url: e.target.value })}
                      />
                      <Textarea
                        aria-label={key + " excerpt " + (i + 1)}
                        required
                        minLength={5}
                        maxLength={650}
                        placeholder="Paste a short excerpt or your notes"
                        value={row.excerpt}
                        onChange={(e) => update({ excerpt: e.target.value })}
                      />
                    </div>
                  );
                })}
                {plan[key].length < 4 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => edit([...plan[key], { title: "", url: "", excerpt: "" }])}
                  >
                    <Plus />
                    {key === "sources" ? "Add source" : "Add competitor"}
                  </Button>
                )}
              </section>
            );
          })
        ) : (
          <BrandReferences
            root={root}
            revision={settings.revision}
            visual={plan.visual}
            canAnalyse={settings.generationAvailable && settings.capabilities["generation.run"]}
            details={{
              name: brand.name,
              voice: brand.voice,
              offer: plan.offer,
              audience: plan.audience,
              example: plan.example,
              goal: plan.goal,
              avoid: plan.avoid,
            }}
            setBusy={setBusy}
            onReview={setReviewing}
            onChange={(visual, voice) => {
              setError("");
              setPlan({ ...plan, visual, accent: visual?.accent ?? plan.accent });
              if (voice) setBrand({ ...brand, voice });
            }}
          />
        )}
      </fieldset>
      {step === last && (
        <p className="text-xs text-muted-foreground">
          Save only material you have permission to share with the project and its AI providers. Saving updates future
          suggestions and clears the current proposal. Saved drafts stay in your planner.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-between gap-2">
        <Button
          type="button"
          disabled={busy || reviewing}
          variant="outline"
          onClick={() => {
            setError("");
            if (step) go(step - 1);
            else onCancel();
          }}
        >
          {step ? "Back" : "Cancel"}
        </Button>
        <Button disabled={busy || reviewing}>
          {step === last ? (busy ? "Working…" : "Save brand") : "Continue"}
          <ArrowRight />
        </Button>
      </div>
    </form>
  );
}
