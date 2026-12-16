"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { briefFieldValue, briefSourceLabel, editableBrief, guidanceSummary, skillSummary } from "../carousel-brief";
import { channels, type Channel } from "../api";
import { confirmation, costDisplay } from "./cost-display";
import { PictureStudio } from "./PictureStudio";
import { AssistedCreation, PartConfirm } from "./AssistedCreation";
import { CharacterPicker } from "./CharacterPicker";
import { characterEstimateLine } from "./character-options";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { automaticIllustrations, illustrationChoices, illustrationRoomMessage, imageEstimateLines, isIllustrationRoomRefusal } from "./image-options";
import { ArtDirection } from "./ArtDirection";
import {ConceptStudio,ProductPhoto} from "./ConceptStudio";
import { CreativeTeam } from "./CreativeTeam";
import { ResultsPanel, usableResult } from "./ResultsPanel";
import { resultBlock } from "./generate-flow";
import { StudioAlerts } from "./StudioAlerts";
import { StylePicker } from "./StylePicker";
import { linkText, surface, useEditorTheme, warnText } from "./editor-theme";
import type { LayoutOption, StyleView } from "./picker-data";
import { checkboxClass, selectClass, touchTargets } from "./types";
import type { StudioController } from "./useCarouselStudio";

const readOnlyBrief: ["platform" | "proof", string][] = [["platform", "Platform"], ["proof", "Proof"]];

/**
 * Generating a carousel is one screen and one confirmation. Opening it checks the cost with the
 * project's usual choices, so the first thing shown is what will be made, what the generator will work
 * from and what it costs. Every other choice sits under "More options". Nothing is set aside or spent
 * before the person confirms. A first carousel for an empty deck goes onto the slides when it is ready;
 * anything that would replace saved slides waits until they use it.
 */
/** The automatic choice in words: how many illustrations it comes to for this deck, decided from the post and each slide. */
const automaticLabel = (count: number) => count ? `Automatic · ${count} illustration${count === 1 ? "" : "s"}` : "Automatic · none for this run";

export function GeneratePanel({ s, styleList, layouts, onCloseAutoFocus }: { s: StudioController; styleList: StyleView[]; layouts?: LayoutOption[]; onCloseAutoFocus?: (event: Event) => void }) {
  const field = useId();
  const scripts = s.item.variants.filter(v => v.script?.trim());
  const source = scripts.find(v => v.channel === s.generationOptions.agentChannel);
  const theme = useEditorTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const { studio, item, estimate, busy, pending, generationOptions, briefDraft, skillChoice, defaultsLoading, hasRunningJob, generationClean } = s;
  // When the cost now on screen arrived. See `confirm` below.
  const arrived = useRef(0);
  const figure = estimate?.kind === "carousel" && !pending && s.estimateCurrent ? `${estimate.reservationMicros ?? ""}:${estimate.contextToken ?? ""}` : "";
  useEffect(() => { if (figure) arrived.current = Date.now(); }, [figure]);
  if (!studio) return null;
  const screen = !s.canGenerate || s.generateStep === "results" ? "results" : s.generateStep === "part" ? "part" : "generate";
  // The choices stay usable while the cost is being checked: a check that starts by itself must not take
  // the control out of the hand that is using it. Anything else that is running does lock them.
  const locked = s.preparing || defaultsLoading || (!!busy && busy !== "estimate") || !!pending || hasRunningJob;
  const carousel = estimate?.kind === "carousel" && !pending ? estimate : null;
  const imageLines = imageEstimateLines(carousel?.image, (amount) => costDisplay(amount).exact);
  const characterLine = characterEstimateLine(carousel?.character);
  // A refused cost check is shown where it can be acted on: under the illustration count when that is
  // what the server refused, otherwise beside the button that asked.
  const refusal = s.estimateError?.kind === "carousel" ? s.estimateError.text : "";
  const roomRefused = isIllustrationRoomRefusal(refusal);
  const overLimit = /more than the project allows for one AI run/.test(refusal);
  const startFrom = (agentChannel: Channel | undefined) => {
    s.setConcepts(undefined);
    s.setGeneration({ finish: undefined, takes: undefined, pitchId: undefined, productId: undefined, productMode: undefined, direction: undefined, agentChannel });
  };
  const quickDraft = () => startFrom(undefined);
  const roomNote = illustrationRoomMessage(s.illustrationRoom, generationOptions.slideCount, generationOptions.imageCount)
    // Where the editor's own count sees no problem, the server's sentence is shown as it is: it knows things the editor does not, such as a cover that takes no illustration.
    ?? (roomRefused ? refusal : null);
  const styleName = styleList.find((style) => style.id === generationOptions.styleId)?.name;
  const summary = [
    `${generationOptions.slideCount} slides`,
    generationOptions.imageCount ? `${generationOptions.imageCount} illustration${generationOptions.imageCount === 1 ? "" : "s"}` : "no new illustrations",
    styleName ? `${styleName} style` : "",
  ].filter(Boolean).join(" · ");
  const checking = busy === "estimate";
  // The slides have edits of the person's own that only need saving, and they may save them here.
  const saveFirst = !generationClean && s.dirty && !s.otherDirty && !s.conflict && s.canSave;
  const cannotCheck = s.preparing || defaultsLoading || !generationClean || !!busy || !!pending || hasRunningJob || !!s.stylesError || !styleList.length;
  // The options open by themselves when one of them is what stands in the way.
  // When the check is refused before there is a cost to show, the brief lines it may be about are in there too.
  const price = carousel?.reservationMicros !== undefined && s.estimateCurrent ? costDisplay(carousel.reservationMicros) : null;
  const showMore = !!s.requiredQuestion || carousel?.ready === false || moreOpen || !!roomNote || !!s.stylesError || (!!refusal && !carousel);
  // A cost that has just arrived cannot be confirmed for a moment, so a second click meant for
  // "Check the cost again" never lands on a figure nobody has read.
  const confirm = () => { if (Date.now() - arrived.current >= 700) void s.queue(); };
  // The copy-only and one-illustration path has its own cost and its own confirmation, on a screen of its own; the complete carousel's stand aside while it is open.
  const usable = usableResult(s);
  const usableBlock = resultBlock({ canApply: s.canApply, dirty: s.dirty, otherDirty: s.otherDirty, conflict: s.conflict });
  if (screen === "part" && s.partKind === "image" && s.dialog === "generate" && s.slide)
    return <PictureStudio s={s} onCloseAutoFocus={onCloseAutoFocus} />;
  const tabs: { id: "generate" | "results"; label: string }[] = [
    { id: "generate", label: "Carousel" },
    { id: "results", label: `Results${hasRunningJob ? " · Running" : s.hasReadyJob ? " · Ready" : ""}` },
  ];
  return (
    <Dialog open={s.dialog === "generate"} onOpenChange={(open) => { if (!s.preparing) s.setDialog(open ? "generate" : null); }}>
      <DialogContent style={surface(theme)} className={cn("maple-workspace maple-studio flex max-h-[92dvh] flex-col gap-0 overflow-hidden bg-background p-0 text-foreground rounded-2xl sm:max-w-2xl", touchTargets)} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader className="border-b p-4 text-left sm:p-5 sm:pr-12">
          <DialogTitle className="flex items-center gap-2 pr-8"><Sparkles className="size-5 text-[var(--studio-select)]" aria-hidden="true" />{screen === "generate" ? "Review your carousel" : screen === "part" ? (s.partKind === "image" ? `Generate picture for slide ${s.index + 1}` : "Rewrite carousel text") : "Results and versions"}</DialogTitle>
          <DialogDescription>{screen === "results" ? "Generated results and saved versions for this carousel." : "Check what will be made, then generate. You can edit everything afterwards."}</DialogDescription>
          {s.canGenerate && screen !== "part" && (
            <div className="studio-segments mt-2 inline-flex max-w-full flex-wrap gap-1 self-start rounded-lg p-1 max-sm:[&_button]:px-1.5 max-sm:[&_button]:text-xs" role="group" aria-label="Carousel or results">
              {tabs.map((tab) => (
                <Button key={tab.id} type="button" size="sm" variant={screen === tab.id ? "secondary" : "ghost"} aria-pressed={screen === tab.id} onClick={() => s.setGenerateStep(tab.id === "generate" ? "make" : tab.id)}>{tab.label}</Button>
              ))}
            </div>
          )}
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <StudioAlerts s={s} />
          {screen === "generate" && (
            <section className="space-y-4" aria-label="Generate with AI">
              <div className="rounded-xl border bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <h3 className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{item.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{defaultsLoading ? "Loading settings…" : summary}</p>
                  </div>
                  {price && <div role="status" className="sm:text-right">
                    <p className="text-xs text-muted-foreground">Maximum cost</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums">{price.ceiling}</p>
                  </div>}
                </div>
                {price && <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">You pay only for what’s used. The rest returns to the project budget.</p>}
                {confirmation(carousel).note && <p role="status" className="mt-3 text-sm text-muted-foreground">{confirmation(carousel).note}</p>}
              </div>
              {(!!scripts.length || !!generationOptions.agentChannel) && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={field + "-team"}>Starting point</Label>
                    <select id={field + "-team"} className={cn(selectClass,"max-w-full")} disabled={locked} value={generationOptions.agentChannel ?? ""}
                      onChange={event => startFrom((event.target.value || undefined) as Channel | undefined)}>
                      <option value="">{scripts.length ? "Quick draft from your script" : "Quick draft from brief"}</option>
                      {scripts.map(v => <option key={v.channel} value={v.channel}>Creative team · {channels[v.channel]} script</option>)}
                    </select>
                  </div>
                  {source && <>
                    <details className="rounded-xl border p-3 text-sm">
                      <summary className="cursor-pointer font-medium break-words">{source.script?.split("\n")[0]?.slice(0,95)} · View saved script</summary>
                      <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{source.script}</p>
                    </details>
                    <ConceptStudio key={source.channel} path={s.path} channel={source.channel} options={generationOptions}
                        identity={s.identity?.styleId===generationOptions.styleId?s.identity:undefined}
                        sample={styleList.find(style => style.id === generationOptions.styleId)?.sample}
                        disabled={locked||!generationClean} onChange={s.setGeneration} setBusy={s.setPreparing}
                        concepts={s.concepts} onResult={s.setConcepts}/>
                    {s.canAddProduct&&generationOptions.imageCount>0&&<ProductPhoto projectId={s.projectId} itemId={item.id}
                       assets={s.allAssets} options={generationOptions} onChange={s.setGeneration} onUpload={s.addProduct}
                       disabled={locked} setBusy={s.setPreparing}/>}
                    {studio.capabilities.artDirection&&generationOptions.imageCount>0&&<ArtDirection value={{...generationOptions,...s.imageChoice}} onQuality={s.setImageChoice}
                       owner={!!studio.capabilities.modelOverride} disabled={locked} onChange={s.setGeneration}
                       estimate={s.estimateCurrent?carousel??undefined:undefined}/>}
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium">How the team writes and reviews your slides</summary>
                      <CreativeTeam slides={generationOptions.slideCount} pictures={generationOptions.imageCount} />
                    </details>
                  </>}
                </div>
              )}
              {!carousel && (checking || s.costCheckDue) && (
                <div role="status" className="space-y-2 rounded-lg border p-4">
                  <p className="text-sm text-muted-foreground">Checking the cost…</p>
                  <Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" />
                </div>
              )}

              {carousel && s.requiredQuestion && (
                <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  {s.requiredQuestion.question} Answer in the brief below, then recheck the cost.
                </p>
              )}
              <div className="rounded-xl border px-4 py-3">
                <details open={showMore} onToggle={(event) => setMoreOpen(event.currentTarget.open)}>
                  <summary className={cn("cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring underline-offset-4 hover:underline", linkText)}>More options</summary>
                  <div className="mt-3 space-y-4">
                    {carousel && price && (
                      <div className="rounded-lg border bg-background p-4">
                        <p className="text-sm font-medium">Cost breakdown</p>
                        <p className="mt-1 text-sm leading-6">The project reserves <strong>{price.exact}</strong> for this request{carousel.repairReserveMicros ? <>, including up to {costDisplay(carousel.repairReserveMicros).exact} for one correction</> : null}.</p>
                        {imageLines.length > 0 && <ul className="mt-2 space-y-0.5 text-sm leading-6" aria-label="Illustrations in this run">{imageLines.map((line) => <li key={line}>{line}</li>)}</ul>}
                        {characterLine && <p className="mt-1 text-sm leading-6">{characterLine}</p>}
                        {carousel.collageCover && <p className="mt-1 text-sm leading-6">This style&apos;s cover is made from the other slides&apos; pictures, so every illustration here goes to the other slides.</p>}
                        <p className="mt-2 text-xs text-muted-foreground">Text and review · {carousel.model}{carousel.imageCount&&carousel.imageModel?" · Photos · "+carousel.imageModel:""}</p>
                      </div>
                    )}

                    {carousel?.brief && (
                      <div className="space-y-3 rounded-lg border p-4">
                        <div>
                          <p className="text-sm font-medium">Writing brief</p>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">Clear a field to restore its default. Check the cost again after editing.</p>
                        </div>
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
                                <p id={`${field}-resolved-${key}-source`} className="text-xs text-muted-foreground">{edited ? "Changed. Check the cost again to use it." : briefSourceLabel[entry.source]}</p>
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

                    <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`${field}-slide-count`}>Slides</Label>
                        <select id={`${field}-slide-count`} className={selectClass} value={generationOptions.slideCount} onChange={(event) => s.setGeneration({ slideCount: Number(event.target.value) })}>
                          {Array.from({ length: 9 }, (_, n) => n + 2).map((n) => <option key={n} value={n}>{n} slides</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`${field}-image-count`}>Generated illustrations</Label>
                        <select id={`${field}-image-count`} className={selectClass} aria-invalid={roomNote ? true : undefined} aria-describedby={roomNote ? `${field}-image-room` : undefined} value={s.illustrationsAuto ? "auto" : generationOptions.imageCount} onChange={(event) => s.setIllustrations(event.target.value === "auto" ? "auto" : Number(event.target.value))}>
                          <option value="auto">{automaticLabel(s.illustrationsAuto ? generationOptions.imageCount : automaticIllustrations(generationOptions.slideCount, s.illustrationRoom.free))}</option>
                          {illustrationChoices(generationOptions.slideCount).map((n) => <option key={n} value={n}>{n === 0 ? "None · text only, or the images already there" : `${n} illustration${n === 1 ? "" : "s"}`}</option>)}
                        </select>
                        {s.illustrationsNote && <p role="status" className={cn("text-xs leading-5", warnText)}>{s.illustrationsNote} Choose a number here to ask for them anyway.</p>}
                        {roomNote && <p id={`${field}-image-room`} role={roomRefused ? "alert" : "status"} className={cn("text-xs leading-5", roomRefused ? "text-destructive" : warnText)}>{roomNote}</p>}
                      </div>
                    </fieldset>
                    {generationOptions.imageCount > 0 && (
                      <div className="space-y-2">
                        {source && !generationOptions.productId && generationOptions.imageCount>1 && <p className="text-xs leading-5 text-muted-foreground">For a consistent shoot, photo decks reuse the first generated photo when a reference slot is free. Choose high quality for a final review.</p>}
                        <ImageChoiceFields value={s.imageChoice} disabled={locked} onChange={s.setImageChoice} />
                        <p className="text-xs leading-5 text-muted-foreground">Larger and higher-quality illustrations cost more. The cost check shows the amount for each one and in total.</p>
                      </div>
                    )}
                    {generationOptions.imageCount > 0 && s.characters && !generationOptions.productId && (
                      <div className="space-y-2">
                        <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={locked} onChoose={s.setCharacter} />
                        <p className="text-xs leading-5 text-muted-foreground">A character is an invented figure that stays recognisable across the deck. Its reference images are sent with every illustration, which costs more; the cost check shows by how much.</p>
                      </div>
                    )}
                    <StylePicker styles={styleList} value={generationOptions.styleId} legend="Carousel style" columns={4} disabled={locked} onChoose={(style) => s.setGeneration({ styleId: style.id })} />
                    {s.stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {s.stylesError} Reload to try again.</p>}
                    {s.skillLibrary && (
                      <details className="rounded-lg border bg-card p-3">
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
                          {!s.activeSkills.length && <p className="text-xs text-muted-foreground">No approved skills yet. An owner activates them in Creative settings; the style and brand settings still apply.</p>}
                          <p className="text-xs text-muted-foreground">Turn automatic selection off to choose specific skills, or none. Skill text is sent with the request, so it adds to the cost.</p>
                        </fieldset>
                      </details>
                    )}
                    {!carousel?.brief && (
                      <details className="rounded-lg border bg-card p-3" open={!!refusal && !roomRefused ? true : undefined}>
                        <summary className="cursor-pointer text-sm font-medium">Tell the generator more (optional)</summary>
                        <p className="mt-2 text-xs leading-5 text-muted-foreground">Leave a line blank and the cost check shows what is taken from the project or assumed instead. Facts are never assumed.</p>
                        <fieldset disabled={locked} className="mt-3 grid gap-3 sm:grid-cols-2">
                          {editableBrief.map(([key, label, placeholder]) => (
                            <div key={key} className="space-y-2">
                              <Label htmlFor={`${field}-brief-${key}`}>{label}</Label>
                              <Input id={`${field}-brief-${key}`} maxLength={300} placeholder={placeholder} value={briefDraft[key] ?? ""} onChange={(event) => s.setBriefDraft((current) => ({ ...current, [key]: event.target.value }))} />
                            </div>
                          ))}
                        </fieldset>
                      </details>
                    )}
                    <details className="rounded-lg border bg-card p-3">
                      <summary className="cursor-pointer text-sm font-medium">Source brief</summary>
                      <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{item.brief || "This item has no written brief. The generator works from the title and from what you tell it below."}</p>
                    </details>
                  </div>
                </details>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                {studio.deck.slides.length ? "You’ll review the result before replacing saved slides. Protected slides and videos stay unchanged." : source ? "Flagged drafts wait in Results for your review." : "Your first draft opens in the editor when it’s ready."} Nothing is published.
              </p>
            </section>
          )}
          {screen === "part" && <AssistedCreation s={s} />}
          {screen === "results" && <ResultsPanel s={s} layouts={layouts} pinnedId={usable?._id} />}
        </div>
        {screen === "part" && <PartConfirm s={s} />}
        {/* Using the newest result is the way forward from here, so it is pinned too, with the reason when it cannot be used yet. */}
        {screen === "results" && (
          <div className="space-y-2 border-t bg-card p-4 sm:px-5">
            {usable && usableBlock && <p role="status" className="text-sm">{usableBlock.reason}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => s.setDialog(null)}>Close</Button>
              {usable && usableBlock?.action === "discard" && <Button variant="outline" disabled={!!busy} onClick={() => { s.discardEdits(); }}>Discard my edits</Button>}
              {usable && s.canApply && (
                <Button className="ml-auto max-sm:w-full" disabled={!!usableBlock || !!busy || !!pending} onClick={() => s.applyJob(usable)}>
                  <Check className="size-4" aria-hidden="true" />{busy === "apply" ? "Using it…" : usable.kind === "carousel" ? "Use this carousel" : usable.kind === "image" ? "Use this illustration" : "Use this copy"}
                </Button>
              )}
            </div>
          </div>
        )}
        {/* The confirmation is always in view, under whatever is being read above it. */}
        {screen === "generate" && (
          <div className="space-y-2 border-t bg-card p-4 sm:px-5">
            {/* Unsaved edits are not a dead end: the way on is to save, and the cost is then checked by itself. */}
            {!generationClean && <p role="status" className="text-sm">{saveFirst ? "You have unsaved edits on your slides. Save them and the cost is checked straight away." : "This item has changes that are not saved yet (its brief or channel, or a newer version to reload). Close this, save or reload, then come back."}</p>}
            {hasRunningJob && <p className="text-sm text-muted-foreground">A request is already running. Wait for it to finish, or cancel it under Results.</p>}
            {s.confirmRefusal?.kind === "carousel" && <p role="alert" className="text-sm text-destructive">Nothing was started or set aside. {s.confirmRefusal.text} {carousel ? "The cost has been checked again; read it before you confirm." : "The cost is being checked again."}</p>}
            {refusal && !roomRefused && <p role="alert" className="text-sm text-destructive">{overLimit ? refusal : <>This could not be checked. {refusal}</>}</p>}
            {overLimit && generationOptions.agentChannel && <Button size="sm" variant="outline" disabled={locked} onClick={quickDraft}>Make a quick draft instead</Button>}
            {roomRefused && <p role="alert" className="text-sm text-destructive">This could not be checked because of the number of illustrations. See the note under “Generated illustrations”.</p>}
            <div className="flex flex-wrap items-center gap-2">
              {/* Re-check is pinned to the left at a fixed width and the confirmation to the right, whatever either says, so a second click meant for one can never land on the other. */}
              {saveFirst
                ? <Button className="w-48 max-sm:w-full" disabled={!!busy} onClick={s.save}>{busy === "save" ? "Saving…" : "Save and check the cost"}</Button>
                : <Button variant="outline" className="w-36 max-sm:flex-1" disabled={cannotCheck} onClick={() => void s.getEstimate("carousel")}>{checking ? "Checking…" : carousel ? (price ? "Recheck cost" : "Check again") : "Check cost"}</Button>}
              <Button variant="ghost" disabled={s.preparing || busy === "generation"} onClick={() => s.setDialog(null)}>Not now</Button>
              <Button className="ml-auto max-sm:w-full" disabled={s.preparing || !!generationOptions.agentChannel && !generationOptions.direction || !carousel || !s.estimateCurrent || !!busy || !generationClean || hasRunningJob || !carousel.contextToken || carousel.ready === false || !!s.requiredQuestion} onClick={confirm}>
                <Sparkles className="size-4" aria-hidden="true" />{busy === "generation" ? "Starting…" : `Generate${price ? ` · up to ${price.ceiling}` : ""}`}
              </Button>
            </div>
            {carousel && !s.estimateCurrent && <p role="status" className="text-sm text-muted-foreground">Your settings changed. Recheck the cost to continue.</p>}
            {!carousel && !checking && !s.costCheckDue && !refusal && !saveFirst && <p className="text-xs text-muted-foreground">Check the cost to see the maximum charge. Nothing is spent by checking.</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
