"use client";

import { useId, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { briefFieldValue, briefSourceLabel, editableBrief, guidanceSummary, skillSummary } from "../carousel-brief";
import { AssistedCreation } from "./AssistedCreation";
import { CharacterPicker } from "./CharacterPicker";
import { characterEstimateLine } from "./character-options";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { illustrationChoices, illustrationRoomMessage, imageEstimateLines, isIllustrationRoomRefusal } from "./image-options";
import { ResultsPanel } from "./ResultsPanel";
import { StudioAlerts } from "./StudioAlerts";
import { StylePicker } from "./StylePicker";
import type { LayoutOption, StyleView } from "./picker-data";
import { checkboxClass, selectClass, touchTargets, usd } from "./types";
import type { GenerateStep, StudioController } from "./useCarouselStudio";

const readOnlyBrief: ["platform" | "proof", string][] = [["platform", "Platform"], ["proof", "Proof"]];
const steps: { id: GenerateStep; label: string; hint: string }[] = [
  { id: "make", label: "What to make", hint: "Slides, illustrations and style" },
  { id: "cost", label: "Brief and cost", hint: "What it works from, what it reserves" },
  { id: "results", label: "Results", hint: "Progress, gallery and apply" },
];

/**
 * Generation as a guided flow launched from the workspace: what to make, what the generator will
 * work from and what it will cost, then progress and results. Nothing is spent before the
 * reservation is confirmed, and nothing changes the deck before Apply.
 */
export function GeneratePanel({ s, styleList, layouts, onCloseAutoFocus }: { s: StudioController; styleList: StyleView[]; layouts?: LayoutOption[]; onCloseAutoFocus?: (event: Event) => void }) {
  const field = useId();
  const [assistedOpen, setAssistedOpen] = useState(false);
  const { studio, item, estimate, busy, pending, generationOptions, briefDraft, skillChoice, defaultsLoading, hasRunningJob, generationClean } = s;
  if (!studio) return null;
  const step = s.canGenerate ? s.generateStep : "results";
  const locked = defaultsLoading || !!busy || !!pending || hasRunningJob;
  const carousel = estimate?.kind === "carousel" && !pending ? estimate : null;
  const visible = steps.filter((entry) => s.canGenerate || entry.id === "results");
  const imageLines = imageEstimateLines(carousel?.image, usd);
  const characterLine = characterEstimateLine(carousel?.character);
  // A refused estimate is shown where it can be acted on: under the illustration count when that is what
  // the server refused, otherwise beside the estimate button.
  const refusal = s.estimateError?.kind === "carousel" ? s.estimateError.text : "";
  const roomRefused = isIllustrationRoomRefusal(refusal);
  const roomNote = illustrationRoomMessage(s.illustrationRoom, generationOptions.slideCount, generationOptions.imageCount)
    ?? (roomRefused ? "There are not enough slides free for this many new illustrations. Choose fewer, or unprotect a slide or remove a slide's image, save, and estimate again." : null);
  const estimateRefusal = refusal && !roomRefused ? <p role="alert" className="text-sm text-destructive">The estimate was refused. {refusal}</p> : null;
  return (
    <Dialog open={s.dialog === "generate"} onOpenChange={(open) => s.setDialog(open ? "generate" : null)}>
      <DialogContent className={cn("maple-studio flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-4xl", touchTargets)} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader className="border-b p-4 pr-12 text-left sm:p-5 sm:pr-12">
          <DialogTitle className="flex items-center gap-2"><Sparkles className="size-5 text-primary" aria-hidden="true" />{s.canGenerate ? "Generate a carousel" : "Results and versions"}</DialogTitle>
          <DialogDescription>{s.canGenerate ? "Choose what to make, check the brief and the cost, then review the result before applying it. Approval is separate." : "Generated results and saved versions for this carousel."}</DialogDescription>
          {visible.length > 1 && (
            <ol className="mt-2 flex gap-1 overflow-x-auto" aria-label="Generation steps">
              {visible.map((entry, n) => (
                <li key={entry.id} className="min-w-0 flex-1">
                  <button type="button" aria-current={step === entry.id ? "step" : undefined} onClick={() => s.setGenerateStep(entry.id)}
                    className={cn("flex w-full min-w-28 flex-col rounded-lg border px-3 py-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring", step === entry.id ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:border-ring")}>
                    <span className="text-xs font-semibold">{n + 1}. {entry.label}{entry.id === "results" && hasRunningJob ? " · Running" : entry.id === "results" && s.hasReadyJob ? " · Ready" : ""}</span>
                    <span className="hidden text-[11px] text-muted-foreground sm:block">{entry.hint}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <StudioAlerts s={s} />
          {step === "make" && (
            <section className="space-y-4" aria-label="What to make">
              <details className="rounded-lg border bg-background p-3">
                <summary className="cursor-pointer text-sm font-medium">Source brief</summary>
                <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{item.brief || "Add the audience, objective and references in Brief before generating."}</p>
              </details>
              <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${field}-slide-count`}>Slides</Label>
                  <select id={`${field}-slide-count`} className={selectClass} value={generationOptions.slideCount} onChange={(event) => s.setGeneration({ slideCount: Number(event.target.value) })}>
                    {Array.from({ length: 9 }, (_, n) => n + 2).map((n) => <option key={n} value={n}>{n} slides</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${field}-image-count`}>Generated illustrations</Label>
                  <select id={`${field}-image-count`} className={selectClass} aria-invalid={roomNote ? true : undefined} aria-describedby={roomNote ? `${field}-image-room` : undefined} value={generationOptions.imageCount} onChange={(event) => s.setGeneration({ imageCount: Number(event.target.value) })}>
                    {illustrationChoices(generationOptions.slideCount).map((n) => <option key={n} value={n}>{n === 0 ? "None · reuse / typography" : `${n} illustration${n === 1 ? "" : "s"}`}</option>)}
                  </select>
                  {roomNote && <p id={`${field}-image-room`} role={roomRefused ? "alert" : "status"} className={cn("text-xs leading-5", roomRefused ? "text-destructive" : "text-amber-700")}>{roomNote}</p>}
                </div>
              </fieldset>
              {generationOptions.imageCount > 0 && (
                <div className="space-y-2 rounded-lg border bg-background p-3">
                  <ImageChoiceFields value={s.imageChoice} disabled={locked} onChange={s.setImageChoice} />
                  <p className="text-xs leading-5 text-muted-foreground">Larger and higher-quality illustrations hold more of the budget. The estimate shows the hold for each one and in total before anything is reserved.</p>
                </div>
              )}
              {generationOptions.imageCount > 0 && s.characters && (
                <div className="space-y-2 rounded-lg border bg-background p-3">
                  <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={locked} onChoose={s.setCharacter} />
                  <p className="text-xs leading-5 text-muted-foreground">A character is an invented figure that stays recognisable across the deck. Its reference images are sent with every illustration, which raises the hold; the estimate shows by how much.</p>
                </div>
              )}
              <StylePicker styles={styleList} value={generationOptions.styleId} legend="Carousel style" columns={4} disabled={locked} onChoose={(style) => s.setGeneration({ styleId: style.id })} />
              {s.stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {s.stylesError} Reload to try again.</p>}
              <details className="rounded-lg border bg-background p-3">
                <summary className="cursor-pointer text-sm font-medium">Tell the generator more (optional)</summary>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">Leave anything blank and the estimate will show what is taken from the project or assumed instead. Facts are never assumed: without a source, the carousel is written without statistics or quotations.</p>
                <fieldset disabled={locked} className="mt-3 grid gap-3 sm:grid-cols-2">
                  {editableBrief.map(([key, label, placeholder]) => (
                    <div key={key} className="space-y-2">
                      <Label htmlFor={`${field}-brief-${key}`}>{label}</Label>
                      <Input id={`${field}-brief-${key}`} maxLength={300} placeholder={placeholder} value={briefDraft[key] ?? ""} onChange={(event) => s.setBriefDraft((current) => ({ ...current, [key]: event.target.value }))} />
                    </div>
                  ))}
                </fieldset>
              </details>
              {s.skillLibrary && (
                <details className="rounded-lg border bg-background p-3">
                  <summary className="cursor-pointer text-sm font-medium">Writing skills · {skillChoice.automatic ? "Automatic" : `${skillChoice.selected.length} selected`}</summary>
                  <fieldset disabled={locked} className="mt-3 space-y-2">
                    <label className="flex items-center gap-2 text-xs"><input type="checkbox" className={checkboxClass} checked={skillChoice.automatic} onChange={(event) => s.setSkillChoice((current) => ({ ...current, automatic: event.target.checked }))} /><span>Automatically choose relevant approved skills (up to six)</span></label>
                    {s.activeSkills.map((skill) => (
                      <label key={skill.id} className="flex items-center gap-2 text-xs">
                        <input type="checkbox" className={checkboxClass} checked={skillChoice.selected.includes(skill.id)} disabled={skillChoice.automatic || (!skillChoice.selected.includes(skill.id) && skillChoice.selected.length >= 6)}
                          onChange={(event) => s.setSkillChoice((current) => ({ ...current, selected: event.target.checked ? [...current.selected, skill.id] : current.selected.filter((value) => value !== skill.id) }))} />
                        <span>{skill.name} · v{skill.version}</span>
                      </label>
                    ))}
                    {!s.activeSkills.length && <p className="text-xs text-muted-foreground">No approved skills yet. An owner activates them in Content settings; the style profile and brand settings still apply.</p>}
                    <p className="text-xs text-muted-foreground">Turn automatic selection off to choose specific skills, or none. Skill text is part of the request, so it counts toward the reservation.</p>
                  </fieldset>
                </details>
              )}
              <p className="text-xs leading-5 text-muted-foreground">Protected and video slides stay in the deck. Apply a result when you are ready; approval is separate.</p>
              {!generationClean && <p className="text-sm text-muted-foreground">Save your edits before generating a complete carousel.</p>}
              {hasRunningJob && <p className="text-xs text-muted-foreground">A request is already running. Wait for it to finish or cancel it under Results.</p>}
              {estimateRefusal}
              {roomRefused && <p role="alert" className="text-sm text-destructive">The estimate was refused because of the number of illustrations. See the note under “Generated illustrations”.</p>}
              <Button disabled={defaultsLoading || !generationClean || !!busy || !!pending || hasRunningJob || !!s.stylesError || !styleList.length} onClick={() => void s.getEstimate("carousel")}>
                {busy === "estimate" ? "Estimating…" : "Estimate full carousel"}
              </Button>
              <details className="rounded-lg border bg-background p-3" onToggle={(event) => setAssistedOpen(event.currentTarget.open)}>
                <summary className="cursor-pointer text-sm font-medium">Copy only, or one illustration</summary>
                {/* Mounted only while open, so nothing in it is loaded for a section nobody is looking at. */}
                {assistedOpen && <AssistedCreation s={s} className="mt-3" />}
              </details>
            </section>
          )}
          {step === "cost" && !carousel && (
            <div className="space-y-3 rounded-lg border border-dashed p-6 text-center">
              <p className="text-sm text-muted-foreground">{pending ? "A request is being submitted. Its status is shown above." : "No estimate yet. Choose what to make, then estimate to see the brief and the cost. Nothing is reserved before you confirm."}</p>
              {!pending && <Button variant="outline" size="sm" onClick={() => s.setGenerateStep("make")}>Back to what to make</Button>}
            </div>
          )}
          {step === "cost" && carousel && (
            <section className="space-y-4" aria-label="Brief and cost">
              <div className="rounded-lg border bg-background p-4">
                <p className="text-sm font-medium">{carousel.slideCount ?? carousel.options?.slideCount} slides · {carousel.imageCount ?? carousel.options?.imageCount} illustrations · {carousel.model}</p>
                <p className="mt-2 text-sm leading-6">{carousel.reservationMicros === undefined ? "Your role cannot view cost estimates. Ask an owner to review this request." : <>Full-run reservation: <strong>{usd(carousel.reservationMicros)}</strong>. Includes all slide copy, selected illustrations{carousel.repairReserveMicros ? <> and up to {usd(carousel.repairReserveMicros)} for one repair pass, sent only if the self-check finds a problem</> : null}. Actual charges may differ; unused reservation is released.</>}</p>
                {imageLines.length > 0 && <ul className="mt-2 space-y-0.5 text-sm leading-6" aria-label="Illustrations in this run">{imageLines.map((line) => <li key={line}>{line}</li>)}</ul>}
                {characterLine && <p className="mt-1 text-sm leading-6">{characterLine}</p>}
                <p className="mt-2 text-xs text-muted-foreground">Uses the existing project budget. {(carousel.stages ?? ["Plan and write", "Create illustrations", "Compose layouts"]).join(" → ")}</p>
              </div>
              {carousel.brief && (
                <div className="space-y-3 rounded-lg border p-4">
                  <div>
                    <p className="text-sm font-medium">What the generator will work from</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">Check these along with the cost. Change a line and update the estimate, or clear it to go back to the default. Facts are never assumed.</p>
                  </div>
                  {s.requiredQuestion && <p role="alert" className="text-sm text-destructive">{s.requiredQuestion.question}</p>}
                  <fieldset disabled={!!busy || hasRunningJob} className="grid gap-3 sm:grid-cols-2">
                    {editableBrief.map(([key, label]) => {
                      const entry = carousel.brief!.fields[key], asked = carousel.brief!.questions?.find((question) => question.field === key);
                      const edited = key in briefDraft && (briefDraft[key] ?? "").trim() !== (carousel.options?.brief?.[key] ?? "");
                      return (
                        <div key={key} className="space-y-1">
                          <Label htmlFor={`${field}-resolved-${key}`}>{label}</Label>
                          <Input id={`${field}-resolved-${key}`} maxLength={300} aria-invalid={asked?.required && !edited ? true : undefined} aria-describedby={`${field}-resolved-${key}-source`}
                            placeholder={entry.source === "missing" ? (asked?.required ? "Needed before generating" : "Left to the generator, which will say what it chose") : entry.source === "request" ? "" : entry.value}
                            value={briefFieldValue(briefDraft, key, entry)} onChange={(event) => s.setBriefDraft((current) => ({ ...current, [key]: event.target.value }))} />
                          <p id={`${field}-resolved-${key}-source`} className="text-xs text-muted-foreground">{edited ? "Changed. Update the estimate to use it." : briefSourceLabel[entry.source]}</p>
                        </div>
                      );
                    })}
                  </fieldset>
                  <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[8rem_1fr]">
                    {readOnlyBrief.map(([key, label]) => { const entry = carousel.brief!.fields[key]; return (
                      <div key={key} className="contents">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd>{entry.value || "—"} <span className="text-muted-foreground">({briefSourceLabel[entry.source]})</span></dd>
                      </div>
                    ); })}
                  </dl>
                  {!!carousel.brief.gaps.length && <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{carousel.brief.gaps.map((gap, n) => <li key={n}>{gap}</li>)}</ul>}
                  <p className="text-xs leading-5 text-muted-foreground">{skillSummary(carousel.skills, carousel.guidance)} {guidanceSummary(carousel.guidance)}</p>
                </div>
              )}
              {!generationClean && <p className="text-sm text-muted-foreground">Save your edits before generating a complete carousel.</p>}
              {s.estimateCurrent ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={!!busy || !generationClean || hasRunningJob || carousel.reservationMicros === undefined || !carousel.contextToken || carousel.ready === false} onClick={() => void s.queue()}>
                    <Sparkles className="size-4" aria-hidden="true" /> Generate carousel{carousel.reservationMicros !== undefined ? ` · reserve ${usd(carousel.reservationMicros)}` : ""}
                  </Button>
                  <Button variant="ghost" disabled={!!busy} onClick={() => s.setGenerateStep("make")}>Change what to make</Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {estimateRefusal}
                  {roomRefused && roomNote && <p role="alert" className="text-sm text-destructive">{roomNote} Change the number under “What to make”.</p>}
                  <p role="status" className="text-sm">You changed what the generator will work from. Update the estimate to see the new brief and cost before generating.</p>
                  <Button variant="outline" disabled={defaultsLoading || !generationClean || !!busy || hasRunningJob} onClick={() => void s.getEstimate("carousel")}>{busy === "estimate" ? "Estimating…" : "Update estimate"}</Button>
                </div>
              )}
            </section>
          )}
          {step === "results" && <ResultsPanel s={s} layouts={layouts} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
