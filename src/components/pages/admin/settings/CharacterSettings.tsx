"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { sessionFetch } from "@/lib/admin/session-client";
import { useAdmin } from "../AdminShell";
import { contentApi } from "../content/api";
import { message } from "../business/api";
import { useCreativeDirty } from "./creative-edit-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

/** The fields of a character's description, in the order they are filled in. */
export const characterFields = [
  ["ageRange", "Age range", "an adult in their thirties", 60],
  ["build", "Build", "tall and slight", 200],
  ["hair", "Hair", "short curly copper hair", 200],
  ["clothing", "Clothing", "a mustard raincoat over a striped jumper", 200],
  ["palette", "Palette", "mustard, teal and warm grey", 200],
  ["personality", "Personality", "curious and unhurried", 200],
  ["drawingStyle", "Drawing style", "flat vector shapes with a soft paper grain", 200],
] as const;
type FieldKey = (typeof characterFields)[number][0];
type Description = Record<FieldKey, string>;
type Status = "draft" | "approved" | "retired";
type Character = {
  id: string;
  name: string;
  description: Description;
  status: Status;
  revision: number;
  references: { assetId: string; sheetId?: string }[];
  invented?: { confirmedBy: string; confirmedAt: string };
};
type Candidate = { state: "pending" | "sent" | "stored" | "unsent" | "failed" | "uncertain"; assetId?: string; error?: string };
type Sheet = {
  id: string;
  revision: number;
  state: "queued" | "running" | "generated" | "failed" | "uncertain";
  imageSize: "square" | "portrait";
  imageQuality: "low" | "medium" | "high";
  candidates: Candidate[];
  reservationMicros?: number;
  costMicros?: number;
  error?: string;
  createdAt: string;
};
type Estimate = {
  count: number;
  image: { size: "square" | "portrait"; quality: "low" | "medium" | "high"; pixels: string; references: number; holdMicros?: number; totalHoldMicros?: number };
  reservationMicros?: number;
  revision: number;
  contextToken: string;
};
type Draft = { id?: string; revision?: number; name: string; description: Description };
const blank: Draft = { name: "", description: { ageRange: "", build: "", hair: "", clothing: "", palette: "", personality: "", drawingStyle: "" } };
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
/** Budget holds are kept in millionths of a dollar. */
export const dollars = (micros: number) => "$" + (micros / 1_000_000).toFixed(2);
const statusLabel: Record<Status, string> = { draft: "Draft", approved: "Approved", retired: "Retired" };
const candidateLabel: Record<Candidate["state"], string> = {
  pending: "Not started",
  sent: "Generating",
  stored: "Ready",
  unsent: "Not sent",
  failed: "Failed",
  uncertain: "Outcome not known",
};

/** One of a character's images. They are private, so each is fetched with the session and shown from memory. */
function CharacterImage({ projectId, characterId, assetId, alt }: { projectId: string; characterId: string; assetId: string; alt: string }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    setSrc("");
    setFailed(false);
    void (async () => {
      const response = await sessionFetch(`/api/v2/content/projects/${projectId}/studio/characters/${characterId}/images/${assetId}`, { signal: controller.signal });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("unavailable");
      url = URL.createObjectURL(await response.blob());
      if (controller.signal.aborted) URL.revokeObjectURL(url);
      else setSrc(url);
    })().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [projectId, characterId, assetId]);
  if (failed) return <div className="flex aspect-square items-center justify-center rounded-md border bg-muted p-2 text-center text-xs text-muted-foreground">This image could not be loaded.</div>;
  if (!src) return <div className="aspect-square animate-pulse rounded-md border bg-muted" aria-label="Loading image" />;
  // eslint-disable-next-line @next/next/no-img-element -- a private image held in memory, not a remote URL
  return <img src={src} alt={alt} className="aspect-square w-full rounded-md border object-cover" />;
}

export default function CharacterSettings({ projectId }: { projectId: string }) {
  const { account } = useAdmin();
  return account?.role === "owner" && projectId ? <OwnerCharacters key={projectId} projectId={projectId} /> : null;
}

function OwnerCharacters({ projectId }: { projectId: string }) {
  const field = useId();
  const base = `/projects/${projectId}/studio/characters`;
  const [characters, setCharacters] = useState<Character[]>([]);
  const [draft, setDraft] = useState<Draft>(blank);
  const [invented, setInvented] = useState(false);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [chosen, setChosen] = useState<{ sheetId: string; assetId: string }[]>([]);
  const [options, setOptions] = useState<{ count: number; imageSize: "square" | "portrait"; imageQuality: "low" | "medium" | "high" }>({ count: 2, imageSize: "square", imageQuality: "low" });
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unavailable, setUnavailable] = useState(0);
  const [charged, setCharged] = useState("");
  const current = characters.find((c) => c.id === draft.id);
  const saved: Draft = current ? { id: current.id, revision: current.revision, name: current.name, description: current.description } : blank;
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  useCreativeDirty("characters", dirty);
  const eventId = useRef("");

  const load = useCallback(async () => {
    const result = await contentApi<{ characters: Character[]; unavailable?: number }>(base);
    setCharacters(result.characters);
    setUnavailable(result.unavailable ?? 0);
    return result.characters;
  }, [base]);
  const loadSheets = useCallback(
    async (characterId: string) => {
      const result = await contentApi<{ sheets: Sheet[] }>(`${base}/${characterId}/sheets`);
      setSheets(result.sheets);
      return result.sheets;
    },
    [base],
  );
  useEffect(() => {
    void load().catch((e) => setError(message(e)));
  }, [load]);
  const active = sheets.some((s) => s.state === "queued" || s.state === "running");
  // While candidates are being generated, look again every few seconds.
  useEffect(() => {
    if (!current || !active) return;
    const timer = window.setInterval(() => void loadSheets(current.id).catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [current, active, loadSheets]);

  /** An estimate is for the saved description, so editing the form discards it: candidates are never generated from text the screen no longer shows. */
  function edit(next: Draft) {
    setDraft(next);
    setEstimate(null);
  }
  function open(character?: Character) {
    setError("");
    setNotice("");
    setEstimate(null);
    setInvented(false);
    setSheets([]);
    if (!character) {
      setDraft(blank);
      setChosen([]);
      return;
    }
    setDraft({ id: character.id, revision: character.revision, name: character.name, description: character.description });
    setChosen(character.references.flatMap((r) => (r.sheetId ? [{ sheetId: r.sheetId, assetId: r.assetId }] : [])));
    void loadSheets(character.id).catch((e) => setError(message(e)));
  }
  /** Runs one change, then shows the character as the server now has it. */
  async function run(work: () => Promise<{ character: Character }>, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { character } = await work();
      await load();
      setDraft({ id: character.id, revision: character.revision, name: character.name, description: character.description });
      setChosen(character.references.flatMap((r) => (r.sheetId ? [{ sheetId: r.sheetId, assetId: r.assetId }] : [])));
      setInvented(false);
      setEstimate(null);
      setNotice(done);
      return character;
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const save = () =>
    run(
      () =>
        current
          ? contentApi(`${base}/${current.id}`, "PUT", { revision: current.revision, name: draft.name, description: draft.description, inventedFigure: invented })
          : contentApi(base, "POST", { name: draft.name, description: draft.description, inventedFigure: invented }),
      current ? "Saved as a new revision. The character is a draft until you approve it again." : "Character created as a draft. Generate reference images next.",
    ).then((character) => {
      if (character && !current) void loadSheets(character.id).catch(() => {});
    });
  const move = (status: Status, done: string) => current && run(() => contentApi(`${base}/${current.id}/status`, "POST", { revision: current.revision, status }), done);
  const saveReferences = () =>
    current && run(() => contentApi(`${base}/${current.id}/references`, "POST", { revision: current.revision, references: chosen }), chosen.length ? "Reference images saved." : "Reference images cleared.");

  async function estimateSheet() {
    if (!current) return;
    setBusy(true);
    setError("");
    setNotice("");
    setEstimate(null);
    try {
      const query = new URLSearchParams({ count: String(options.count), imageSize: options.imageSize, imageQuality: options.imageQuality });
      setEstimate(await contentApi<Estimate>(`${base}/${current.id}/sheets/estimate?${query}`));
      eventId.current = crypto.randomUUID();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    if (!current || !estimate || dirty) return;
    setBusy(true);
    setError("");
    try {
      await contentApi(`${base}/${current.id}/sheets`, "POST", {
        revision: estimate.revision,
        eventId: eventId.current,
        count: estimate.count,
        imageSize: estimate.image.size,
        imageQuality: estimate.image.quality,
        contextToken: estimate.contextToken,
        confirmed: true,
      });
      setEstimate(null);
      setNotice("Generating reference images. This can take a few minutes; the candidates appear below.");
      await loadSheets(current.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  /** Records what the provider's own usage page shows for a request whose outcome Maple does not know. Sends nothing. */
  async function reconcile(sheetId: string, candidate: number, outcome: "not_charged" | "charged") {
    if (!current) return;
    const amount = Number(charged);
    if (outcome === "charged" && (!charged.trim() || !Number.isFinite(amount) || amount < 0)) {
      setError("Enter the amount the provider charged, in dollars.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await contentApi(`${base}/${current.id}/sheets/reconcile`, "POST", { sheetId, candidate, outcome, ...(outcome === "charged" ? { costMicros: Math.round(amount * 1_000_000) } : {}) });
      setCharged("");
      setNotice(outcome === "charged" ? "Recorded as charged. The rest of its hold was released." : "Recorded as not charged. Its hold was released.");
      await loadSheets(current.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const toggle = (sheetId: string, assetId: string) =>
    setChosen((list) => (list.some((c) => c.assetId === assetId) ? list.filter((c) => c.assetId !== assetId) : list.length >= 3 ? list : [...list, { sheetId, assetId }]));
  const referencesChanged = !!current && JSON.stringify(chosen.map((c) => c.assetId)) !== JSON.stringify(current.references.map((r) => r.assetId));
  const complete = draft.name.trim() && characterFields.every(([key]) => draft.description[key].trim());
  const candidates = sheets.flatMap((sheet) => sheet.candidates.flatMap((c) => (c.assetId ? [{ sheetId: sheet.id, assetId: c.assetId }] : [])));

  return (
    <section aria-labelledby={`${field}-title`} className="mt-4 space-y-6">
      <div>
        <h2 id={`${field}-title`} className="text-lg font-semibold">
          Characters
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          A character is an invented figure you can place in a deck&apos;s illustrations so it stays recognisable from slide to slide. It can never be a real person, a public figure or an existing character, and its reference images can only be ones generated here.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {characters.map((character) => (
          <Button key={character.id} type="button" size="sm" variant={character.id === draft.id ? "default" : "outline"} onClick={() => open(character)}>
            {character.name} · {statusLabel[character.status]}
          </Button>
        ))}
        <Button type="button" size="sm" variant={draft.id ? "outline" : "default"} onClick={() => open()}>
          New character
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
          {notice}
        </p>
      )}
      {unavailable > 0 && (
        <p role="status" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          {unavailable === 1 ? "One character is" : `${unavailable} characters are`} not shown because the saved record does not match its revision history. It cannot be used until that is restored from a backup.
        </p>
      )}

      <div className="space-y-4 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">{current ? `${current.name}, revision ${current.revision}` : "New character"}</h3>
          {current && <Badge variant={current.status === "approved" ? "default" : "secondary"}>{statusLabel[current.status]}</Badge>}
        </div>
        <fieldset disabled={busy || current?.status === "retired"} className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor={`${field}-name`}>Name</Label>
            <Input id={`${field}-name`} value={draft.name} maxLength={24} placeholder="Mira" onChange={(e) => edit({ ...draft, name: e.target.value })} />
            <p className="text-xs text-muted-foreground">One invented word of letters only, with no space, hyphen or apostrophe. Full names are refused because they can identify a real person.</p>
            <p className="text-xs text-muted-foreground">Describe the figure directly. Comparisons such as &ldquo;looks like&hellip;&rdquo; are refused; art movements and styles (&ldquo;inspired by Bauhaus posters&rdquo;) belong in the drawing style.</p>
          </div>
          {characterFields.map(([key, label, placeholder, max]) => (
            <div key={key} className="grid gap-2">
              <Label htmlFor={`${field}-${key}`}>{label}</Label>
              <Input id={`${field}-${key}`} value={draft.description[key]} maxLength={max} placeholder={placeholder} onChange={(e) => edit({ ...draft, description: { ...draft.description, [key]: e.target.value } })} />
            </div>
          ))}
          <label className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4 sm:col-span-2">
            <Checkbox className="mt-0.5" checked={invented} onCheckedChange={(value) => setInvented(value === true)} />
            <span className="text-sm">
              <strong>This is an invented figure.</strong>
              <span className="mt-1 block text-muted-foreground">It is not a real person, a public figure or an existing character, and is not drawn in anyone&apos;s likeness. Your name and the time are recorded with this revision.</span>
            </span>
          </label>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy || !complete || !invented || (!!current && !dirty) || current?.status === "retired"} onClick={() => void save()}>
            {current ? "Save as a new revision" : "Create character"}
          </Button>
          {current?.status === "draft" && (
            <Button type="button" variant="outline" disabled={busy || dirty || !current.references.length} onClick={() => void move("approved", "Approved. It can now be chosen when generating a deck.")}>
              Approve for use
            </Button>
          )}
          {current?.status === "approved" && (
            <Button type="button" variant="outline" disabled={busy || dirty} onClick={() => void move("draft", "Returned to draft. It cannot be chosen for a deck until it is approved again.")}>
              Return to draft
            </Button>
          )}
          {current && current.status !== "retired" && (
            <Button type="button" variant="outline" disabled={busy || dirty} onClick={() => void move("retired", "Retired. It is kept for the record and cannot be used.")}>
              Retire
            </Button>
          )}
          {current?.status === "retired" && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void move("draft", "Restored as a draft.")}>
              Restore as a draft
            </Button>
          )}
        </div>
        {current?.status === "draft" && !current.references.length && <p className="text-xs text-muted-foreground">Choose at least one reference image below before approving.</p>}
        {current?.invented && (
          <p className="text-xs text-muted-foreground">
            Confirmed as an invented figure on {new Date(current.invented.confirmedAt).toLocaleString()}.
          </p>
        )}
      </div>

      {current && current.status !== "retired" && (
        <div className="space-y-4 rounded-xl border bg-card p-5">
          <div>
            <h3 className="font-medium">Reference images ({current.references.length}/3 chosen)</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Generate a few candidates from the saved description, then choose up to three. They are sent with every illustration of a deck that uses this character, and each one adds to that run&apos;s budget hold. Images cannot be uploaded.
            </p>
          </div>
          <fieldset disabled={busy || dirty || active} className="grid gap-3 sm:grid-cols-4">
            <label className="grid gap-2 text-sm font-medium">
              Candidates
              <select className={selectClass} value={options.count} onChange={(e) => { setOptions({ ...options, count: Number(e.target.value) }); setEstimate(null); }}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Size
              <select className={selectClass} value={options.imageSize} onChange={(e) => { setOptions({ ...options, imageSize: e.target.value as "square" | "portrait" }); setEstimate(null); }}>
                <option value="square">Square · 1024 × 1024</option>
                <option value="portrait">Portrait · 1024 × 1536</option>
              </select>
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Quality
              <select className={selectClass} value={options.imageQuality} onChange={(e) => { setOptions({ ...options, imageQuality: e.target.value as "low" | "medium" | "high" }); setEstimate(null); }}>
                <option value="low">Low · smallest hold</option>
                <option value="medium">Medium</option>
                <option value="high">High · largest hold</option>
              </select>
            </label>
            <div className="flex items-end">
              <Button type="button" variant="outline" className="w-full" onClick={() => void estimateSheet()}>
                Estimate
              </Button>
            </div>
          </fieldset>
          {dirty && <p className="text-xs text-muted-foreground">Save your changes before generating reference images. An estimate made before your edits no longer applies.</p>}
          {active && <p role="status" className="text-sm">Reference images are being generated. This list updates by itself.</p>}
          {estimate && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">
              <p>
                <strong>
                  {estimate.count} {estimate.count === 1 ? "image" : "images"}, {estimate.image.pixels}, {estimate.image.quality} quality
                </strong>
                {estimate.image.references ? `, each sent with ${estimate.image.references} chosen reference ${estimate.image.references === 1 ? "image" : "images"}` : ""}.
              </p>
              {estimate.reservationMicros !== undefined && estimate.image.holdMicros !== undefined && (
                <p>
                  This holds up to <strong>{dollars(estimate.reservationMicros)}</strong> of the budget ({dollars(estimate.image.holdMicros)} for each image). A hold is a ceiling, not the price: what the provider reports is what is recorded, and the rest is released. Nothing is retried.
                </p>
              )}
              <Button type="button" disabled={busy || dirty} onClick={() => void generate()}>
                Generate {estimate.count} {estimate.count === 1 ? "candidate" : "candidates"}
                {estimate.reservationMicros !== undefined ? ` (holds ${dollars(estimate.reservationMicros)})` : ""}
              </Button>
            </div>
          )}
          {current.references.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">Current reference images</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {current.references.map((reference, index) => {
                  const kept = chosen.some((c) => c.assetId === reference.assetId);
                  return (
                    <div key={reference.assetId} className="space-y-2">
                      <CharacterImage projectId={projectId} characterId={current.id} assetId={reference.assetId} alt={`Reference image ${index + 1} for ${current.name}`} />
                      {reference.sheetId && (
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox checked={kept} disabled={busy || (!kept && chosen.length >= 3)} onCheckedChange={() => toggle(reference.sheetId!, reference.assetId)} />
                          Keep as a reference
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {sheets.map((sheet) => (
            <div key={sheet.id} className="space-y-2 border-t pt-4">
              <p className="text-sm">
                <span className="font-medium">{new Date(sheet.createdAt).toLocaleString()}</span> · {sheet.state === "generated" ? "Finished" : sheet.state === "queued" ? "Waiting to start" : sheet.state === "running" ? "Generating" : sheet.state === "failed" ? "Stopped" : "Needs review"} · for revision {sheet.revision}
                {sheet.costMicros !== undefined ? ` · recorded cost ${dollars(sheet.costMicros)}` : ""}
              </p>
              {sheet.error && <p className="text-sm text-destructive">{sheet.error}</p>}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {sheet.candidates.map((candidate, index) => {
                  const assetId = candidate.assetId;
                  const picked = !!assetId && chosen.some((c) => c.assetId === assetId);
                  return (
                    <div key={index} className="space-y-2">
                      {assetId ? (
                        <CharacterImage projectId={projectId} characterId={current.id} assetId={assetId} alt={`Candidate ${index + 1} for ${current.name}`} />
                      ) : (
                        <div className="flex aspect-square items-center justify-center rounded-md border bg-muted p-2 text-center text-xs text-muted-foreground">{candidateLabel[candidate.state]}</div>
                      )}
                      {candidate.error && <p className="text-xs text-muted-foreground">{candidate.error}</p>}
                      {candidate.state === "uncertain" && (
                        <div className="space-y-2 rounded-md border p-2">
                          <p className="text-xs text-muted-foreground">Check this request on the provider&apos;s usage page, then record what it shows. Its hold stays in place until you do.</p>
                          <Button type="button" size="sm" variant="outline" className="w-full" disabled={busy} onClick={() => void reconcile(sheet.id, index, "not_charged")}>
                            It was not charged
                          </Button>
                          <div className="flex gap-2">
                            <Input aria-label={`Amount charged for candidate ${index + 1}, in dollars`} inputMode="decimal" placeholder="0.04" value={charged} onChange={(e) => setCharged(e.target.value)} />
                            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void reconcile(sheet.id, index, "charged")}>
                              Charged
                            </Button>
                          </div>
                        </div>
                      )}
                      {assetId && (
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox checked={picked} disabled={busy || (!picked && chosen.length >= 3)} onCheckedChange={() => toggle(sheet.id, assetId)} />
                          Use as a reference
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {!sheets.length && <p className="text-sm text-muted-foreground">No reference images yet. Estimate above to see what generating them would hold.</p>}
          {(candidates.length > 0 || current.references.length > 0) && (
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button type="button" disabled={busy || dirty || !referencesChanged} onClick={() => void saveReferences()}>
                {chosen.length ? `Save ${chosen.length} reference ${chosen.length === 1 ? "image" : "images"}` : "Clear reference images"}
              </Button>
              <p className="text-xs text-muted-foreground">Changing the reference images is a new revision. An approved character with none left returns to draft.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
