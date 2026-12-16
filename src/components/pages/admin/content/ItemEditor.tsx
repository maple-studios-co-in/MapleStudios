"use client";

import {ResultEntry,type Entry} from "./PostResults";
import CreativeFlow, {creativeStages} from "./CreativeFlow";
import { marketingProjectId } from "./studio/types";
import {allowCreativeTransition, creativeStageFacts, initialCreativeStage, losesCreativeDraft, openChangeRequest, reviewGaps, slidesNewerThanPost, type CreativeStage} from "./creative-flow";
import {protectContentNavigation} from "./content-navigation";
import ReviewFeedback from "./ReviewFeedback";
import ScriptAssistant from "./ScriptAssistant";
import {ReelStudio} from "./ReelStudio";
import CreativeHandoff from "./CreativeHandoff";
import CarouselStudio from "./CarouselStudio";
import PublishingPanel from "./PublishingPanel";
import DeliveryControls, { formatOptions } from "./DeliveryControls";
import Image from "next/image";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { HostedNode } from "./studio/ExportPanel";
import { holdDeckThumbnails } from "./studio/DeckThumbnail";
import { selectClass, touchTargets } from "./studio/types";
import { surface, useEditorTheme } from "./studio/editor-theme";
import { Archive, ChevronDown, ChevronUp, Eye, History, Link2, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Person, Project } from "../business/api";
import { message } from "../business/api";
import {
  assetFilename, assetTypes, channels, contentApi, formatInstant, isAccessDenied, isConflict, itemCollection,
  localInput, readAsset, statuses, toInstant, uploadAsset, cancelAssetUpload, validateUploadFile, UploadPendingError,
  type Asset, type Channel, type Item, type ReviewAction, type Snapshot, type Variant, type UploadProgress, type UploadResume,
} from "./api";
import { Choice, option, StatusBadge, type Row, platformOption } from "./views";
import { PlatformLogo } from "./PlatformLogo";

type EditorProps = {
  backLabel?: string;
  project: Project;
  people: Person[];
  uploadsEnabled: boolean;
  currentUser: { id: string; role: string };
  initial: Row | null;
  initialFormat?: string;
  /** Set when the item was just made from the one-box start: open the carousel studio, full screen, with this style, and the cost check where the box offered generating. */
  start?: { styleId?: string; generate?: boolean; agentChannel?: Channel };
  onSave: (item: Item) => void;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
  restoreFocus: () => void;
};

const ItemPermissions = createContext<Record<string,boolean>>({});
const ItemDirty = createContext<{report:(section:string,dirty:boolean)=>void;any:boolean}>({report:()=>{},any:false});
const channelKeys = Object.keys(channels) as Channel[];
const actionLabels = { submit: "Submit for review", approve: "Approve", changes: "Request changes", publish: "Mark as already posted" };
const historyLabels: Record<string, string> = {
  studio_edit: "Edited carousel", studio_figma_import: "Imported Figma edits", studio_storyboard_approved: "Approved slide copy", studio_apply_storyboard: "Applied generated copy", studio_apply_image: "Applied generated image", studio_apply_carousel: "Applied generated carousel",
  studio_canva_import: "Brought text back from Canva", studio_brief_saved: "Kept the audience and takeaway typed for the generated carousel", studio_caption_added: "Added the caption written with the generated carousel", studio_restore: "Restored an earlier carousel version",
  results:"Updated post results", reel_edit: "Edited reel storyboard", reel_record_edit: "Edited reel production record", reel_cues_import: "Imported reel sound cues", reel_stills_request: "Sent reel stills for review", reel_stills_approve: "Approved reel stills", reel_stills_return: "Returned reel stills", reel_final_attach: "Attached final reel MP4", reel_stills_override: "Attached final reel MP4 without approved stills",
  create: "Created item", edit: "Edited brief", edit_variant: "Edited channel", submit: "Submitted for review",
  approve: "Approved", changes: "Requested changes", publish: "Recorded publication", archive: "Archived item",
};
/** An action without a label of its own is shown in words, never as its raw name. */
const historyFallback = (action: string) => { const words = action.replace(/^studio_/, "carousel ").replace(/_+/g, " ").trim(); return words ? words[0].toUpperCase() + words.slice(1) : "Change"; };
const editableStatuses = [option("idea", "Idea"), option("ready", "Ready"), option("in_production", "In production")];
const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function ErrorMessage({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{children}</p>;
}

function AssetPreviewBody({ asset, projectId }: { asset: Asset; projectId: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void readAsset(projectId, asset, controller.signal).then((blob) => {
      if (!controller.signal.aborted) {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    }).catch((error) => {
      if (!controller.signal.aborted) setError(message(error));
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset, projectId]);
  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!url) return <Skeleton className="h-44" aria-label="Loading asset preview" />;
  return asset.mime === "video/mp4" ? (
    <video className="max-h-[60vh] w-full rounded-md bg-black" controls src={url} aria-label="Uploaded review video" />
  ) : (
    <Image className="max-h-[60vh] w-full rounded-md object-contain" width={800} height={600} src={url} alt="Uploaded review asset" unoptimized />
  );
}

function PostPreview({assets,caption,projectId}:{assets: Asset[];caption:string;projectId:string}) {
  const {download}=useContext(ItemPermissions);
  const [index,select]=useState(0);
  const files=download ? assets.filter(file=>file.mime!=="application/pdf") : [];
  const active=files[index]??files[0];
  return <section aria-label="Post preview" className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:grid-cols-[auto_minmax(0,1fr)]">
    {active && <div className="w-full space-y-2 sm:w-52">
      <AssetPreviewBody key={active.id} projectId={projectId} asset={active}/>
      {files.length>1 && <div className="flex items-center justify-between text-xs">
        <Button size="icon-sm" variant="outline" type="button" aria-label="Previous attachment" disabled={index===0} onClick={()=>select(index-1)}>←</Button>
        <span aria-live="polite">{index+1} of {files.length}</span>
        <Button size="icon-sm" variant="outline" type="button" aria-label="Next attachment" disabled={index===files.length-1} onClick={()=>select(index+1)}>→</Button>
      </div>}
    </div>}
    <div className={active?"min-w-0":"sm:col-span-2"}>
      <h4 className="mb-2 text-sm font-semibold">Saved post</h4>
      <p className="wrap-anywhere whitespace-pre-wrap text-sm">{caption||"No caption saved."}</p>
      {assets.length!==files.length && <p className="mt-3 text-xs text-muted-foreground">{assets.length-files.length} attachments without a preview</p>}
    </div>
  </section>;
}

function AssetDownload({ asset, projectId }: { asset: Asset; projectId: string }) {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    try {
      const blob = await readAsset(projectId, asset, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = assetFilename(asset);
      try {
        document.body.append(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(message(error));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void download()}>
        {pending ? "Downloading…" : "Download"}
      </Button>
      {error && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
    </>
  );
}

function AssetList({ assets, projectId, onRemove, onMove, names }: {
  assets: Asset[];
  projectId: string;
  onRemove?: (id: string) => void;
  onMove?: (index: number, offset: -1 | 1) => void;
  names?: Record<string, string>;
}) {
  const permissions=useContext(ItemPermissions);
  if (!assets.length) return <p className="text-sm text-muted-foreground">No assets attached.</p>;
  return (
    <ul className="divide-y rounded-md border">
      {assets.map((asset, index) => {
        const label = names?.[asset.id] || `Asset ${index + 1}`;
        return (
          <li key={asset.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
            <div className="min-w-0">
              <p className="wrap-anywhere text-sm font-medium">{label}</p>
              <p className="text-xs tabular-nums text-muted-foreground">{asset.mime} · {Math.ceil(asset.size / 1024).toLocaleString()} KB</p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {permissions.download && asset.mime !== "application/pdf" && (
                <Dialog>
                  <DialogTrigger asChild>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Preview ${label}`}><Eye aria-hidden="true" /></Button>
                  </DialogTrigger>
                  <DialogContent className="maple-studio sm:max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>{label}</DialogTitle>
                      <DialogDescription>Private review asset</DialogDescription>
                    </DialogHeader>
                    <AssetPreviewBody asset={asset} projectId={projectId} />
                  </DialogContent>
                </Dialog>
              )}
              {permissions.download && <AssetDownload asset={asset} projectId={projectId} />}
              {onMove && assets.length > 1 && (
                <>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${label} earlier`} disabled={index === 0} onClick={() => onMove(index, -1)}><ChevronUp aria-hidden="true" /></Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${label} later`} disabled={index === assets.length - 1} onClick={() => onMove(index, 1)}><ChevronDown aria-hidden="true" /></Button>
                </>
              )}
              {onRemove && (
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${label}`} onClick={() => onRemove(asset.id)}><X aria-hidden="true" /></Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" || url.username || url.password) return null;
  } catch {
    return null;
  }
  return <a className="inline-flex max-w-full items-center gap-1 text-sm underline underline-offset-4" href={href} target="_blank" rel="noreferrer"><Link2 className="size-3.5" aria-hidden="true" />{children}</a>;
}

function ReviewSnapshot({ snapshot, projectId, person }: {
  snapshot: Snapshot; projectId: string; person: (id: string | null) => string;
}) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">Submitted by {person(snapshot.submittedBy)} on {formatInstant(snapshot.submittedAt)} · Brief revision {snapshot.briefRevision}</p>
      <p className="wrap-anywhere font-medium">{snapshot.title}</p>
      {snapshot.brief && <p className="wrap-anywhere whitespace-pre-wrap">{snapshot.brief}</p>}
      <dl className="grid grid-cols-2 gap-2">
        {[["Campaign", snapshot.campaign], ["Audience", snapshot.audience], ["Format", snapshot.format],
          ["Schedule", snapshot.intendedAt ? formatInstant(snapshot.intendedAt) : ""],
        ].filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="wrap-anywhere">{value}</dd></div>
        ))}
      </dl>
      {snapshot.script && <section className="space-y-2"><h4 className="font-medium">Script / slide copy</h4><p className="wrap-anywhere whitespace-pre-wrap rounded-md border p-3">{snapshot.script}</p></section>}
      {snapshot.caption && <section className="space-y-2"><h4 className="font-medium">Caption</h4><p className="wrap-anywhere whitespace-pre-wrap rounded-md border p-3">{snapshot.caption}</p></section>}
      <AssetList assets={snapshot.assets} projectId={projectId} />
      <ExternalLink href={snapshot.sourceUrl}>Open source reference</ExternalLink>
    </div>
  );
}

function BriefForm({ item, projectId, people, canEdit, canAssign, onSubmit, initialFormat }: {
  initialFormat?: string;
  projectId:string;
  item: Item | null;
  people: Person[];
  canEdit: boolean;
  canAssign: boolean;
  onSubmit: (changes: Record<string,unknown>) => void;
}) {
  const [preferredFormat,setPreferredFormat]=useState(item?.format ?? initialFormat ?? '');
  const formatTouched=useRef(false);
  useEffect(()=>{if(item || initialFormat)return;let live=true;void contentApi<{defaults:{format:string}}>(`/projects/${projectId}/creative-defaults`).then(r=>{if(live&&!formatTouched.current)setPreferredFormat(r.defaults.format);}).catch(()=>{});return()=>{live=false;};},[projectId,item,initialFormat]);
  const [owner, setOwner] = useState(item?.ownerId ?? "unassigned");
  const [contributors, setContributors] = useState(item?.contributorIds ?? []);
  const [selectedChannels, setSelectedChannels] = useState<Channel[]>([]);
  const [dirty, setDirty] = useState(false);
  const {report}=useContext(ItemDirty);
  useEffect(()=>{report("brief",dirty);return()=>report("brief",false);},[report,dirty]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const deadline = text(data, "deadline");
    const fields = {
      title: text(data, "title"), brief: text(data, "brief"), campaign: text(data, "campaign"),
      audience: text(data, "audience"), format: text(data, "format"), deadline: deadline === localInput(item?.deadline) ? item?.deadline ?? null : toInstant(deadline),
    };
    const changes = item ? Object.fromEntries(Object.entries(fields).filter(([key, value]) => item[key as keyof Item] !== value)) : fields;
    if (canAssign && (owner !== (item?.ownerId ?? "unassigned") || !item)) {
      Object.assign(changes, { ownerId: owner === "unassigned" ? null : owner });
    }
    if (canAssign && (!item || [...contributors].sort().join(",") !== [...item.contributorIds].sort().join(","))) {
      Object.assign(changes, { contributorIds: contributors });
    }
    if (!item) Object.assign(changes, { channels: selectedChannels });
    if (Object.keys(changes).length > 0) onSubmit(changes);
    else setDirty(false);
  }

  const owners = [option("unassigned", "Unassigned"), ...people.map(({ id, name }) => option(id, name))];
  if (!owners.some(({ value }) => value === owner)) owners.push(option(owner, "Previously assigned teammate"));
  const assigned = [...people, ...contributors.filter((id) => !people.some((person) => person.id === id)).map((id) => ({ id, name: "Previously assigned teammate" }))];

  return (
    <form className="space-y-4" onSubmit={save} onChange={() => setDirty(true)}>
      <Field id="content-title" label="Title">
        <Input name="title" id="content-title" maxLength={240} required readOnly={!canEdit} defaultValue={item?.title} />
      </Field>
      <Field id="content-brief" label="Brief">
        <Textarea name="brief" id="content-brief" className="min-h-28" maxLength={6000} readOnly={!canEdit} defaultValue={item?.brief} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="content-campaign" label="Campaign"><Input name="campaign" id="content-campaign" maxLength={240} readOnly={!canEdit} defaultValue={item?.campaign} /></Field>
        <Field id="content-audience" label="Audience"><Input name="audience" id="content-audience" maxLength={240} readOnly={!canEdit} defaultValue={item?.audience} /></Field>
        <Field id="content-format" label="Format"><select className={selectClass} name="format" id="content-format" disabled={!canEdit} value={preferredFormat} onChange={e=>{formatTouched.current=true;setPreferredFormat(e.target.value);}}><option value="">Choose format</option>{item?.format&&!formatOptions.some(f=>f.value===item.format)&&<option value={item.format}>{item.format}</option>}{formatOptions.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select></Field>
        <Field id="content-deadline" label="Deadline (IST)"><Input type="datetime-local" name="deadline" id="content-deadline" readOnly={!canEdit} defaultValue={localInput(item?.deadline)} /></Field>
      </div>
      <Choice label="Owner" value={owner} options={owners} disabled={!canAssign} onChange={(value) => { setOwner(value); setDirty(true); }} />
      {!!assigned.length && (
        <fieldset className="grid gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Contributors</legend>
          {assigned.map(({ id, name }) => (
            <Label className="cursor-pointer" key={id}>
              <Checkbox disabled={!canAssign} checked={contributors.includes(id)} onCheckedChange={(checked) => {
                setContributors((current) => checked ? [...current, id] : current.filter((entry) => entry !== id));
                setDirty(true);
              }} />
              {name}
            </Label>
          ))}
        </fieldset>
      )}
      {!item && (
        <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">Channels</legend>
          {channelKeys.map((channel) => (
            <Label className="cursor-pointer" key={channel}>
              <Checkbox checked={selectedChannels.includes(channel)} onCheckedChange={(checked) =>
                setSelectedChannels((current) => checked ? [...current, channel] : current.filter((entry) => entry !== channel))} />
              <PlatformLogo channel={channel} className="size-4.5" />
            </Label>
          ))}
        </fieldset>
      )}
      {canEdit && (
        <div className="space-y-2">
          {item && item.variants.some((variant) => ["approved", "in_review"].includes(variant.status)) && (
            <p className="text-sm text-muted-foreground">Changing the creative brief returns unpublished channels to production.</p>
          )}
          <Button type="submit" disabled={!!item && !dirty}>{item ? "Save brief" : "Create item"}</Button>
        </div>
      )}
    </form>
  );
}

const changeLine = (item: Item, channel: string, person: (id: string | null) => string) => {
  const change = openChangeRequest(item.history, channel);
  return change && { by: person(change.actor), reason: change.reason };
};

/** The confirmation opens under the buttons, which are often the last thing on screen. */
const reveal = (node: HTMLElement | null) => node?.scrollIntoView({ block: "nearest" });

function ReviewActionForm({ actions, onAction, version, requiresReason }: {
  actions: ReviewAction[];
  onAction: (action: ReviewAction, data: object) => void;
  version?: number;
  requiresReason: boolean;
}) {
  const [action, setAction] = useState<ReviewAction | null>(null);
  const field = useId();
  if (!actions.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button key={action} type="button" variant={action === "changes" ? "outline" : "default"} onClick={() => setAction(action)}>
            {actionLabels[action]}
          </Button>
        ))}
      </div>
      {action && actions.includes(action) && (
        <form
          key={action}
          ref={reveal}
          className="scroll-mb-6 space-y-3 rounded-md border bg-muted/30 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const reason = text(fields, "reason");
            const publishedUrl = text(fields, "publishedUrl");
            onAction(action, { ...(reason ? { reason } : {}), ...(publishedUrl ? { publishedUrl } : {}) });
          }}
        >
          <p className="text-sm">{action === "submit" ? "This sends the slides or files, the caption and the brief, as they are saved now, to a reviewer. Nothing is posted." : `This is about version ${version}, exactly as shown above.`}</p>
          {(action === "changes" || (action === "approve" && requiresReason)) && (
            <Field id={`${field}-review-reason`} label={action === "changes" ? "Requested changes" : "Reason for approving your own submission"}>
              <Textarea id={`${field}-review-reason`} name="reason" required maxLength={1000} />
            </Field>
          )}
          {action === "publish" && (
            <Field id={`${field}-published-link`} label="Published HTTPS URL">
              <Input id={`${field}-published-link`} name="publishedUrl" type="url" required maxLength={2048} placeholder="https://…" />
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm">{{ submit: "Send for review", approve: "Approve this version", changes: "Send back with changes", publish: "Save publication" }[action]}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAction(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function VariantPanel({
  section, item, variant, channel, projectId, canEdit, canReview, currentUser, uploadsEnabled, remainingBytes, person, onSave, onAction, onUpload, people, onDelivery, onHandoff, onLog, onCopy, onDesign, onPublish,
}: {
  section:CreativeStage; item: Item; variant?: Variant; channel: Channel; projectId: string; canEdit: boolean; canReview: boolean;
  currentUser: EditorProps["currentUser"]; uploadsEnabled: boolean; remainingBytes?:number; person: (id: string | null) => string;
  onSave: (channel: Channel, fields: object, submit?:boolean) => void;
  onAction: (channel: Channel, action: ReviewAction, fields: object) => void;
  onUpload: (file: File) => Promise<Asset | null>;
  people:Person[];
  onDelivery:(channel:Channel,format:string)=>void;
  onLog:(entry:Entry)=>void;
  onHandoff:(ownerId:string)=>void;
  onCopy:()=>void;
  onDesign:()=>void;
  onPublish:()=>void;
}) {
  const permissions=useContext(ItemPermissions);
  const field = useId();
  const [assets, setAssets] = useState(variant?.assets ?? []);
  const [assetNames, setAssetNames] = useState<Record<string, string>>({});
  const [script, setScript] = useState(variant?.script ?? "");
  const [assistantPending,setAssistantPending]=useState(false);
  const [workingStatus, setWorkingStatus] = useState<Variant["status"]>();
  const state = workingStatus ?? variant?.status ?? "idea";
  const [dirty, setDirty] = useState(false);
  const {report,any:hasUnsaved}=useContext(ItemDirty);
  const reportAssistant=useCallback((pending:boolean)=>{setAssistantPending(pending);report(`${channel}-assistant`,pending);},[report,channel]);
  useEffect(()=>{report(channel,dirty);return()=>report(channel,false);},[report,channel,dirty]);
  const isEditableStatus = editableStatuses.some(({ value }) => value === state);
  const ownSubmission = variant?.snapshot?.submittedBy === currentUser.id;
  const actions: ReviewAction[] = [];
  const change=openChangeRequest(item.history,channel);
  const readiness=item.reviewReadiness?.[channel];
  const canSubmit=permissions.submit && !item.archived && !["in_review", "approved", "published"].includes(variant?.status??"");
  const gaps=variant?reviewGaps(item,variant.snapshot??variant,canSubmit&&!!variant.assets.length&&slidesNewerThanPost(item.history,channel)):[];
  if (variant && !dirty && !assistantPending && canSubmit && readiness?.ready!==false) actions.push("submit");
  if (variant && !dirty && !assistantPending && canReview && variant.status === "in_review") {
    // The server refuses a decision on one's own submission, whichever it is. An owner may take both.
    if (!ownSubmission || currentUser.role === "owner") actions.push("approve", "changes");
  }
  if (variant && !dirty && !assistantPending && permissions.publish && variant.status === "approved") actions.push("publish");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(assistantPending)return;
    const data = new FormData(event.currentTarget);
    const submit=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="review";
    const schedule = text(data, "intendedAt");
    const fields = {
      caption: String(data.get("caption") ?? ""),
      script: String(data.get("script") ?? ""),
      intendedAt: schedule === localInput(variant?.intendedAt) ? variant?.intendedAt ?? null : toInstant(schedule),
      sourceUrl: text(data, "sourceUrl"),
      assets: assets.map(({ id }) => id),
    };
    const edits = variant ? (
      fields.caption !== variant.caption || fields.script !== (variant.script ?? "") || fields.intendedAt !== variant.intendedAt || fields.sourceUrl !== variant.sourceUrl ||
      fields.assets.join(",") !== variant.assets.map(({ id }) => id).join(",") || (isEditableStatus && state !== variant.status)
    ) : true;
    if (edits || submit) onSave(channel, { ...fields, ...(isEditableStatus ? { status: state } : {}) },submit);
    else {
      setWorkingStatus(undefined);
      setDirty(false);
    }
  }

  if (!variant && !canEdit) return <p className="text-sm text-muted-foreground">This channel has no draft.</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium"><PlatformLogo channel={channel} className="size-5" /></h3>
        <StatusBadge row={{ item, variant }} />
      </div>
      {change && section!=="publish" && section!=="brief" && <section aria-label="Changes asked for" className="space-y-2 rounded-xl border border-primary/40 bg-accent p-4 text-sm text-accent-foreground">
        <h4 className="font-semibold">{person(change.actor)} asked for changes</h4>
        <p className="wrap-anywhere whitespace-pre-wrap">{change.reason}</p>
        {section==="review" && canEdit && <div className="flex flex-wrap gap-2"><Button type="button" size="sm" onClick={onDesign}>{item.format==="carousel"?"Edit the slides":"Open design"}</Button><Button type="button" size="sm" variant="outline" onClick={onCopy}>Edit the caption</Button></div>}
      </section>}
      {variant && (section==="review"||section==="publish") && <>
        <PostPreview key={variant.revision} assets={variant.snapshot?.assets??variant.assets} caption={variant.snapshot?.caption??variant.caption} projectId={projectId}/>
        {section==="review" && !!gaps.length && <section aria-label="Worth adding first" className="space-y-2 rounded-xl border bg-accent p-4 text-sm text-accent-foreground">
          <h4 className="font-semibold">{canSubmit?"Check before you send it":"Missing from this post"}</h4>
          <ul className="list-disc space-y-1 pl-5">{gaps.map(gap=><li key={gap.id}>{gap.text}</li>)}</ul>
          {canEdit && canSubmit && <div className="flex flex-wrap gap-2">{gaps.some(gap=>gap.id==="slides") && <Button type="button" size="sm" variant="outline" onClick={onDesign}>Go to the slides</Button>}{gaps.some(gap=>gap.id!=="slides") && <Button type="button" size="sm" variant="outline" onClick={onCopy}>Add in Copy</Button>}</div>}
        </section>}
        {section==="publish" && !["approved","published"].includes(variant.status) && <p className="rounded-lg bg-accent p-3 text-sm">Submit this version in Review and get approval before publishing.</p>}
      </>}
      {section==="review" && variant?.status==="approved" && <section aria-label="Approved" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm">
        <p><strong className="font-medium">Approved{variant.approvedBy?` by ${variant.approvedBy===currentUser.id?"you":person(variant.approvedBy)}`:""}.</strong> {permissions.publish?"Next, schedule it or mark it as posted.":"Someone who can publish will take it from here."}</p>
        {permissions.publish && <Button type="button" size="sm" onClick={onPublish}>Go to Publish</Button>}
      </section>}
      {/* The decision sits under the post it is about, before files, the brief and other detail. */}
      {section==="review"&&!dirty&&canSubmit&&readiness?.ready===false&&<div role="status" className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-50/50 p-3 text-sm dark:bg-amber-950/20"><p className="font-medium">Before you submit</p><ul className="list-disc space-y-1 pl-4">{readiness.issues.map(issue=><li key={issue}>{issue}</li>)}</ul></div>}
      {section==="review" && ownSubmission && canReview && variant?.status === "in_review" && currentUser.role !== "owner" && (
        <p className="text-sm text-muted-foreground">Ask another reviewer to approve your submission.</p>
      )}
      <div hidden={section!=="review"}><ReviewActionForm key={`review:${variant?.revision}`} actions={actions.filter(action=>action!=="publish")} onAction={(action, fields) => onAction(channel, action, fields)} version={variant?.snapshot?.version} requiresReason={ownSubmission} /></div>
      {variant&&<div hidden={section!=='script'}><DeliveryControls key={`${channel}:${item.format}:${item.ownerId}`} item={item} channel={channel} people={people} disabled={hasUnsaved} onDelivery={onDelivery} onHandoff={onHandoff}/></div>}
      <form onSubmit={save} onChange={(event) => {
        if (!(event.target instanceof HTMLInputElement && event.target.type === "file")) setDirty(true);
      }} className="space-y-4">
        <div hidden={section!=="script"}><details className="rounded-lg border p-3" open><summary className="cursor-pointer text-sm font-medium">Script & caption <span className="ml-2 text-xs font-normal text-muted-foreground">{variant?.script?"Draft saved":"Add production copy"}</span></summary><div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,.85fr)]"><div className="min-w-0 space-y-4"><Field id={`${field}-channel-script`} label="Script / slide copy">
          <Textarea id={`${field}-channel-script`} className="min-h-48" name="script" maxLength={20000} readOnly={!canEdit} value={script} onChange={event=>setScript(event.target.value)} placeholder="Reel: hook, narration and scene directions. Carousel: copy for each slide. Story: copy and directions for each frame." />
          <p className="text-xs text-muted-foreground">Included with the caption when you submit for review.</p>
        </Field>
        <Field id={`${field}-channel-caption`} label="Caption">
          <Textarea id={`${field}-channel-caption`} className="min-h-28" name="caption" maxLength={6000} readOnly={!canEdit} defaultValue={variant?.caption} />
        </Field>
        </div>{variant&&<ScriptAssistant projectId={projectId} itemId={item.id} title={item.title} revision={item.revision} variantRevision={variant.revision} channel={channel} currentScript={script} canEdit={canEdit&&!item.archived} onApply={value=>{setScript(value);setDirty(true);}} onPending={reportAssistant}/>}</div></details></div>
        <div hidden={section!=="script"}><div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${field}-channel-intended`} label="Planned publishing time (IST)">
            <Input id={`${field}-channel-intended`} name="intendedAt" data-plan-time={channel} type="datetime-local" className="scroll-mt-56" readOnly={!canEdit} defaultValue={localInput(variant?.intendedAt)} />
          </Field>
          <Choice label="Working status" value={state} disabled={!canEdit} options={[
            ...(isEditableStatus ? [] : [{ value: state, label: statuses[state], disabled: true }]),
            ...editableStatuses,
          ]} onChange={(value) => { setWorkingStatus(value as Variant["status"]); setDirty(true); }} />
        </div>
        <Field id={`${field}-channel-source`} label="Source reference (HTTPS)">
          <Input id={`${field}-channel-source`} name="sourceUrl" type="url" maxLength={2048} readOnly={!canEdit} defaultValue={variant?.sourceUrl} />
        </Field>
        <p className="text-xs text-muted-foreground">A planned time does not queue a social post. Automatic publishing requires a connected destination account.</p>
        <ExternalLink href={variant?.sourceUrl ?? ""}>Open saved source reference</ExternalLink></div>
        <div hidden={section!=="design" && section!=="review"}>
          <details className="space-y-2 rounded-lg border p-3" open={section==="design" || !assets.length || dirty}>
          <summary className="cursor-pointer text-sm font-medium">{canEdit?"Manage":"View"} attachments ({assets.length})</summary>
          <AssetList assets={assets} projectId={projectId} names={assetNames} onRemove={canEdit ? (id) => {
            setAssets((current) => current.filter((asset) => asset.id !== id));
            setDirty(true);
          } : undefined} onMove={canEdit ? (index, offset) => {
            setAssets((current) => {
              const ordered = [...current];
              [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
              return ordered;
            });
            setDirty(true);
          } : undefined} />
          {canEdit && permissions.upload && uploadsEnabled && assets.length < 10 && (
            <>
              <Label htmlFor={`${field}-channel-upload`}><Upload className="size-4" aria-hidden="true" />Upload an asset</Label>
              <Input
                id={`${field}-channel-upload`}
                type="file"
                accept={assetTypes.join(",")}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  const asset = await onUpload(file);
                  if (asset) {
                    setAssets((current) => [...current, asset]);
                    setAssetNames((current) => ({ ...current, [asset.id]: file.name }));
                    setDirty(true);
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">MP4 videos up to 250 MiB; JPEG, PNG, WebP and PDF up to 25 MiB. Save the channel to attach completed uploads.</p>
              {remainingBytes!==undefined&&<p className="text-xs text-muted-foreground">Storage allowance remaining at last check: {uploadSize(remainingBytes)}.</p>}
            </>
          )}
          {canEdit && !uploadsEnabled && <p className="text-sm text-muted-foreground">Private uploads are currently unavailable. You can save an HTTPS source reference.</p>}
          </details>
        </div>
        {canEdit && (dirty || !variant || assistantPending || section==="script") && (
          <div className="space-y-2">
            {dirty && variant && ["in_review", "approved", "published"].includes(variant.status) &&
              <p className="text-sm text-muted-foreground">{variant.status === "published" ? "These edits start a new working version and preserve publication history." : "Saving changes returns this channel to production unless you select a different working status."}</p>}
            <div className="flex flex-wrap items-center gap-2"><Button type="submit" variant="secondary" className="border disabled:opacity-70" disabled={!dirty||assistantPending}>{variant ? "Save draft" : "Add channel"}</Button>{variant&&!dirty&&<span className="text-xs text-muted-foreground">Nothing to save yet.</span>}{section==="review"&&dirty&&canSubmit&&<Button type="submit" name="intent" value="review" disabled={assistantPending}>Save & submit for review</Button>}</div>
            {assistantPending&&<p role="status" className="text-xs text-muted-foreground">Finish the assistant request, apply or discard its proposal, and clear any unsent prompt before saving this channel.</p>}
            {dirty&&<p className="text-xs text-muted-foreground">Unsaved changes — completed uploads will be attached when you save.</p>}
          </div>
        )}
      </form>
      {section==="review"&&variant&&!variant.snapshot&&<details className="space-y-3 rounded-lg border p-3" aria-label="Saved copy for review"><summary className="cursor-pointer text-sm font-medium">Script and slide copy</summary><p className="whitespace-pre-wrap text-sm">{variant.script||'No script saved.'}</p></details>}
      {section==="review" && variant?.snapshot && (
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">The brief and everything sent for review · version {variant.snapshot.version}</summary>
          <ReviewSnapshot snapshot={variant.snapshot} projectId={projectId} person={person} />
          {variant.approvedBy && <p className="mt-2 text-xs text-muted-foreground">Approved by {person(variant.approvedBy)}</p>}
        </details>
      )}
      <div hidden={section!=="publish"}><ReviewActionForm key={`publish:${variant?.revision}`} actions={actions.filter(action=>action==="publish")} onAction={(action, fields) => onAction(channel, action, fields)} version={variant?.snapshot?.version} requiresReason={ownSubmission} /></div>
      {canReview && variant && ["changes_requested","approved","published"].includes(variant.status) && projectId==="6b0edcdd63642319d8242c9b" && <div hidden={section!=="review"}><ReviewFeedback item={item} variant={variant}/></div>}
      {section==="publish" && !!variant?.publications.length && (
        <section className="space-y-2" aria-label="Publication history">
          <h4 className="text-sm font-medium">Publication history</h4>
          {[...variant.publications].reverse().map((publication) => (
            <details className="rounded-md border p-3" key={publication.snapshot.version}>
              <summary className="cursor-pointer text-sm font-medium">Version {publication.snapshot.version} · {formatInstant(publication.publishedAt)}</summary>
              <p className="mt-2 text-xs text-muted-foreground">Recorded by {person(publication.publishedBy)} · Approved by {person(publication.approvedBy)}</p>
              <ExternalLink href={publication.publishedUrl}>Open published post</ExternalLink>
              <ResultEntry item={item} publishedAt={publication.publishedAt} channel={channel} allowed={!!permissions.publish&&!item.publishingLock&&!item.archived&&!hasUnsaved} onLog={onLog}/>
              <ReviewSnapshot snapshot={publication.snapshot} projectId={projectId} person={person} />
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

type ActiveUpload={path:string;file:File;resume:UploadResume;resolve:(asset:Asset|null)=>void;controller?:AbortController;running:boolean;cancelRequested:boolean;cancelling:boolean};
type UploadView=UploadProgress & {name:string;state:'running'|'paused'|'failed'|'checking'|'cancelling'|'cancel_failed';error?:string};
const uploadSize=(bytes:number)=>bytes>=1024**3?(bytes/1024**3).toFixed(1)+' GiB':(bytes/1024**2).toFixed(1)+' MiB';

export default function ItemEditor({ backLabel, project, people, uploadsEnabled, currentUser, initial, initialFormat, start, onSave, onClose, onAccessLost, restoreFocus }: EditorProps) {
  const opening = useRef(start);
  // Handed to the studio once. After the studio has acted on it, a studio that is mounted again starts as usual.
  const [studioStart, setStudioStart] = useState(start);
  const startUsed = useCallback(() => setStudioStart(undefined), []);
  const openingChannel = useRef(initial?.variant?.channel ?? initial?.item.variants[0]?.channel ?? "instagram");
  const [item, setItem] = useState<Item | null>(null);
  const [initialLoading, setInitialLoading] = useState(!!initial);
  const [initialAttempt, setInitialAttempt] = useState(0);
  const [tab, setTab] = useState<string>(initial?.variant?.channel ?? "brief");
  const [stage,setStage]=useState<CreativeStage>(initialCreativeStage(initial?.variant?.status));
  const [selectedChannel,setSelectedChannel]=useState<Channel>(initial?.variant?.channel??initial?.item.variants[0]?.channel??'instagram');
  // Work started by this editor itself (saving a section, an upload).
  const [ownWorking, setWorking] = useState(false);
  // Work reported by the carousel studio and the design-tool handoff, kept per source so that one
  // finishing never clears the lock while the other is still running.
  const [busySources, setBusySources] = useState<Record<string, boolean>>({});
  const reportBusy = useCallback((source: string, busy: boolean) => setBusySources(previous => !!previous[source] === busy ? previous : { ...previous, [source]: busy }), []);
  const studioBusy = useCallback((busy: boolean) => reportBusy("studio", busy), [reportBusy]);
  const handoffBusy = useCallback((busy: boolean) => reportBusy("handoff", busy), [reportBusy]);
  const working = ownWorking || Object.values(busySources).some(Boolean);
  const [studioOpened, setStudioOpened] = useState(false);
  const studioEscape = useRef<(() => boolean) | null>(null);
  // One design-tool handoff panel for the whole item. It is shown inline or inside the studio's Export dialog without remounting, so a typed link survives.
  const [handoffNode] = useState<HTMLElement | null>(() => typeof document === "undefined" ? null : document.createElement("div"));
  const [uploadView,setUploadView]=useState<UploadView|null>(null);
  const [remainingUploadBytes,setRemainingUploadBytes]=useState<number>();
  const activeUpload=useRef<ActiveUpload|null>(null);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen,setDeleteOpen]=useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dirtySections,setDirtySections]=useState<Record<string,boolean>>({});
  const reportDirty=useCallback((section:string,dirty:boolean)=>setDirtySections(previous=>previous[section]===dirty?previous:{...previous,[section]:dirty}),[]);
  const hasUnsaved=Object.values(dirtySections).some(Boolean);
  const canLeaveUpload=!!uploadView&&['paused','failed','checking','cancel_failed'].includes(uploadView.state);
  const navigationGuard=useRef<ReturnType<typeof protectContentNavigation>|null>(null);
  const [savedChannels, setSavedChannels] = useState<Partial<Record<Channel, number>>>({});

  useEffect(()=>()=>{const task=activeUpload.current;activeUpload.current=null;task?.controller?.abort();task?.resolve(null);},[]);
  // Board thumbnails behind this sheet stand down while it is open, so they never compete with the editor.
  useEffect(()=>holdDeckThumbnails(),[]);
  useEffect(()=>{const guard=protectContentNavigation(window,document);navigationGuard.current=guard;return()=>{guard.dispose();navigationGuard.current=null;};},[]);
  useEffect(()=>{navigationGuard.current?.update({dirty:hasUnsaved||!!uploadView,busy:working&&!canLeaveUpload});},[hasUnsaved,uploadView,working,canLeaveUpload]);

  const permissions=item?.capabilities||{};
  const lead = project.capabilities.createContent===true;
  const canEdit = !!item && !item.archived && !item.publishingLock && permissions.update===true;
  const canReview = !!item && !item.archived && permissions.review===true;
  const assignable = people.filter((person) => project.memberships.some((membership) => membership.userId === person.id && membership.role !== "viewer"));
  const personName = (id: string | null) => id === currentUser.id ? "You" : people.find((person) => person.id === id)?.name ?? (id ? "Studio teammate" : "Unassigned");
  const collection = itemCollection(project.id);
  const initialId = initial?.item.id;
  const path = item ? `${collection}/${item.id}` : collection;

  useEffect(() => {
    if (!initialId) return;
    let active = true;
    void contentApi<{ item: Item }>(`${collection}/${initialId}`)
      .then(({ item }) => {
        if (!active) return;
        setItem(item);
        const variant = item.variants.find(entry => entry.channel === openingChannel.current);
        const suggested = initialCreativeStage(variant?.status, variant, item.format);
        // A carousel's copy is written on its slides, so a carousel still in production opens in the designer.
        const hasOutline = variant?.status === 'idea' && variant.revision === 0 && variant.script?.trim();
        const next = hasOutline ? 'script' : item.format === 'carousel' && suggested === 'script' ? 'design' : suggested;
        const nextTab = next === 'brief' ? 'brief' : next === 'design' && item.format === 'carousel' ? 'studio' : openingChannel.current;
        // Straight from the one-box start: the studio, full screen, whatever stage the new item is at.
        if (opening.current && item.format === 'carousel') { setStage('design'); setTab('studio'); setStudioOpened(true); return; }
        setStage(next);
        setTab(nextTab);
        if (nextTab === 'studio') setStudioOpened(true);
      })
      .catch((error) => {
        if (!active) return;
        if (isAccessDenied(error)) onAccessLost(error);
        else setFailure(message(error));
      })
      .finally(() => { if (active) setInitialLoading(false); });
    return () => { active = false; };
  }, [collection, initialId, initialAttempt, onAccessLost]);

  function accept(result: { item: Item }) {
    setItem(result.item);
    onSave(result.item);
  }

  async function mutate(
    action: () => Promise<{ item: Item }>,
    success: string,
    options: { reload?: boolean; savedChannel?: Channel } = {},
  ) {
    const { reload, savedChannel } = options;
    if (working || (stale && !reload)) return;
    setWorking(true);
    setFailure("");
    setNotice("");
    try {
      accept(await action());
      if (reload) setReloadKey((current) => current + 1);
      if (savedChannel) setSavedChannels((current) => ({ ...current, [savedChannel]: (current[savedChannel] ?? 0) + 1 }));
      setStale(false);
      setNotice(success);
    } catch (error) {
      if (isAccessDenied(error)) onAccessLost(error);
      else {
        setFailure(message(error));
        if (isConflict(error)) setStale(true);
      }
    } finally {
      setWorking(false);
    }
  }

  function finishUpload(task:ActiveUpload,asset:Asset|null,notice:string){
    if(activeUpload.current!==task)return;
    activeUpload.current=null;setUploadView(null);setWorking(false);setNotice(notice);task.resolve(asset);
  }
  async function runUpload(task:ActiveUpload){
    if(activeUpload.current!==task||task.running||task.cancelRequested)return;
    task.running=true;task.controller=new AbortController();setUploadView(current=>current?{...current,state:'running',error:undefined}:current);
    try{
      const asset=await uploadAsset(task.path,task.file,()=>{},{resume:task.resume,signal:task.controller.signal,scope:currentUser.id,onState:state=>{if(activeUpload.current===task&&!task.cancelRequested){if(state.remainingBytes!==undefined)setRemainingUploadBytes(state.remainingBytes);setUploadView({...state,name:task.file.name,state:'running'});}}});
      if(!task.cancelRequested)finishUpload(task,asset,'File uploaded. Save your edits to attach it.');
    }catch(error){
      if(activeUpload.current!==task||task.cancelRequested)return;
      if(isAccessDenied(error)){finishUpload(task,null,'');onAccessLost(error);}
      else setUploadView(current=>current?{...current,state:error instanceof UploadPendingError?'checking':error instanceof DOMException&&error.name==='AbortError'?'paused':'failed',error:error instanceof UploadPendingError||error instanceof DOMException&&error.name==='AbortError'?undefined:message(error)}:current);
    }finally{task.running=false;}
  }
  async function cancelUpload(){
    const task=activeUpload.current;if(!task||task.cancelling)return;
    task.cancelRequested=true;task.cancelling=true;task.controller?.abort();setUploadView(current=>current?{...current,state:'cancelling',error:undefined}:current);
    try{const asset=await cancelAssetUpload(task.path,task.file,task.resume,setRemainingUploadBytes);finishUpload(task,asset,asset?'The file finished before cancellation. Save your edits to attach it.':'Upload cancelled.');}
    catch(error){if(activeUpload.current!==task)return;if(isAccessDenied(error)){finishUpload(task,null,'');onAccessLost(error);}else setUploadView(current=>current?{...current,state:'cancel_failed',error:message(error)}:current);}
    finally{task.cancelling=false;}
  }
  function upload(file:File):Promise<Asset|null>{
    if(working||stale||!canEdit||!permissions.upload||activeUpload.current)return Promise.resolve(null);
    try{validateUploadFile(file);}catch(error){setFailure(message(error));return Promise.resolve(null);}
    setWorking(true);setFailure('');setNotice('');setUploadView({name:file.name,state:'running',phase:file.type==='video/mp4'?'hashing':'uploading',loaded:0,total:file.size});
    return new Promise(resolve=>{const task:ActiveUpload={path,file,resume:{eventId:crypto.randomUUID()},resolve,running:false,cancelRequested:false,cancelling:false};activeUpload.current=task;void runUpload(task);});
  }

  const stageScroller = useRef<HTMLDivElement>(null);
  function navigateStage(next:CreativeStage, channel=selectedChannel){
    if(!allowCreativeTransition(working,losesCreativeDraft({kind:'platform',from:selectedChannel,to:channel},dirtySections),message=>window.confirm(message),'Switch platforms and discard your unsaved carousel edits or design link? Saved drafts are kept.'))return;
    if(stageScroller.current) stageScroller.current.scrollTop=0;
    setStage(next);setSelectedChannel(channel);
    const nextTab=next==='brief'?'brief':next==='design'&&item?.format==='carousel'?'studio':channel;
    setTab(nextTab);if(nextTab==='studio')setStudioOpened(true);
  }
  const planned = item?.variants.find(v=>v.channel===selectedChannel)?.intendedAt;
  const planLabel = (planned ? formatInstant(planned)+" IST" : "No planned time")+" · "+personName(item?.ownerId??null);
  function openPlan() {
    if(working||stale)return;
    navigateStage("script");
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-state="active"] input[data-plan-time="'+selectedChannel+'"]')?.focus());
  }
  const currentStage = creativeStages.find(entry => entry.id === stage)!;
  const allowedToPublish = item?.variants.some(v=>v.channel===selectedChannel && ["approved","published"].includes(v.status));
  const nextStage = stage==="review" && !allowedToPublish ? undefined : creativeStages[creativeStages.findIndex(entry => entry.id === stage) + 1];
  const briefKey = item ? JSON.stringify([item.briefRevision, item.deadline, item.ownerId, item.contributorIds]) : "new";
  // The carousel designer is the editor, and the editor takes the whole window: the sheet covers it and
  // everything else of the item steps aside. Its top bar leads back to every other step.
  const immersive = tab === "studio" && !!item;
  const editorTheme = useEditorTheme();
  // Leaving the editor for another step hides the control that was just used. Focus goes to the step now shown in the item view, not to nowhere.
  const leaveEditor = (go: () => void) => { go(); window.requestAnimationFrame(() => document.querySelector<HTMLElement>('nav[aria-label="Steps of this post"] [aria-current="step"], nav[aria-label="Steps of this post"] button')?.focus({ preventScroll: true })); };
  const closeItem = () => { if (allowCreativeTransition(working&&!canLeaveUpload,hasUnsaved,message=>window.confirm(message))) onClose(); };
  // Carousel designer or finished uploads, in the row under the stages. From inside the editor the same
  // choice is in its title menu.
  const designMethod = item && stage==='design' && item.format==='carousel' ? <div className="studio-segments flex gap-1 rounded-lg p-1" role="group" aria-label="Design method"><Button type="button" size="sm" variant={tab==='studio'?'secondary':'ghost'} aria-pressed={tab==='studio'} onClick={()=>{setTab('studio');setStudioOpened(true);}}>Carousel designer</Button><Button type="button" size="sm" variant={tab===selectedChannel?'secondary':'ghost'} aria-pressed={tab===selectedChannel} onClick={()=>setTab(selectedChannel)}>Upload finished assets</Button></div> : null;
  return (
    <ItemDirty.Provider value={{report:reportDirty,any:hasUnsaved}}><ItemPermissions.Provider value={permissions}><Sheet open onOpenChange={(open) => { if (!open) closeItem(); }}>
      <SheetContent
        overlayClassName="bg-black/20"
        className={`maple-workspace maple-studio w-full gap-0 overflow-hidden ${touchTargets} max-sm:[&>button]:top-2 max-sm:[&>button]:right-2 max-sm:[&>button]:flex max-sm:[&>button]:items-center max-sm:[&>button]:justify-center ${immersive ? "border-0 sm:max-w-none [&>button]:hidden!" : "sm:max-w-[960px]"}`}
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
        // In the editor Escape is the routine key for stepping back out of a selection, so it never closes the item there: the back arrow does.
        onEscapeKeyDown={(event) => { if (working && !canLeaveUpload) event.preventDefault(); else if (immersive) { studioEscape.current?.(); event.preventDefault(); } }}
        onInteractOutside={(event) => { if (working && !canLeaveUpload) event.preventDefault(); }}
      >
        <SheetHeader className={immersive ? "sr-only" : "border-b bg-accent/35 px-5 py-3 pr-12 sm:px-6 sm:pr-12"}>
          <SheetTitle className="wrap-anywhere text-lg">{item?.title ?? initial?.item.title ?? "New content item"}</SheetTitle>
          <SheetDescription>{project.title}{item ? ` · Brief revision ${item.briefRevision}` : initial ? "" : " · Define the brief and channels"}</SheetDescription>
        </SheetHeader>
        {/* In the editor this frame carries the editor's own surface, so anything the item says above it (a failed upload, a stale item) reads as part of it. */}
        <div ref={stageScroller} style={immersive ? surface(editorTheme) : undefined} className={immersive ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground [&>:not(fieldset)]:mx-3 [&>:not(fieldset)]:mt-2" : "min-h-0 flex-1 space-y-4 overflow-y-auto scroll-pt-48 p-4 sm:p-6"} aria-busy={working}>
          {failure && <ErrorMessage>{failure}</ErrorMessage>}
          {hasUnsaved&&tab!=='studio'&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">Unsaved changes · Save each edited section before handing off.</p>}
          {stale && <Button variant="outline" disabled={working} onClick={() => void mutate(() => contentApi(path), "Latest item loaded.", { reload: true })}>Reload item and discard local changes</Button>}
          <p role="status" className="text-sm text-muted-foreground" hidden={!notice||immersive}>{notice}</p>
          {item?.archived && <><Badge variant="outline">Archived</Badge>{permissions.restore && <Button disabled={working} onClick={()=>void mutate(()=>contentApi(`${path}/restore`,"POST",{revision:item.revision}),"Item restored.")}>Restore item</Button>}</>}
          {uploadView&&<section className="space-y-3 rounded-lg border p-4" aria-label="Current upload">
            <p className="wrap-anywhere text-sm font-medium">{uploadView.name}</p>
            <p role="status" className="text-sm text-muted-foreground">{uploadView.state==='cancelling'?'Cancelling upload…':uploadView.state==='cancel_failed'?'Cancellation needs another attempt.':uploadView.state==='paused'?(uploadView.phase==='completing'?'Status checks paused. The server may finish the file.':'Upload paused.'):uploadView.state==='checking'?'The server is still checking this video.':uploadView.state==='failed'?'Upload interrupted.':uploadView.phase==='hashing'?'Preparing video…':uploadView.phase==='completing'?'Checking and storing file…':'Uploading…'} {uploadSize(uploadView.loaded)} / {uploadSize(uploadView.total)}</p>
            <Progress aria-label={uploadView.phase==='hashing'?'File preparation progress':'Asset upload progress'} value={Math.min(100,Math.floor(uploadView.loaded/uploadView.total*100))}/>
            {remainingUploadBytes!==undefined&&<p className="text-xs text-muted-foreground">Storage allowance remaining at last check: {uploadSize(remainingUploadBytes)}.</p>}
            {uploadView.error&&<ErrorMessage>{uploadView.error}</ErrorMessage>}
            <div className="flex flex-wrap gap-2">
              {uploadView.state==='running'&&<Button type="button" size="sm" variant="outline" onClick={()=>activeUpload.current?.controller?.abort()}>{uploadView.phase==='completing'?'Pause status checks':'Pause'}</Button>}
              {['paused','failed','checking'].includes(uploadView.state)&&<Button type="button" size="sm" onClick={()=>{const task=activeUpload.current;if(task)void runUpload(task);}}>{uploadView.phase==='completing'?'Check upload status':'Resume upload'}</Button>}
              <Button type="button" size="sm" variant="outline" disabled={uploadView.state==='cancelling'} onClick={()=>void cancelUpload()}>{uploadView.state==='cancel_failed'?'Retry cancellation':'Cancel upload'}</Button>
            </div>
            <p className="text-xs text-muted-foreground">Only a completed upload can be attached for review. Videos can resume here, or by selecting the same file again within 24 hours.</p>
          </section>}
          {/* The carousel studio applies the same lock itself (see `locked` below), to its shortcuts and dialogs as well, and keeps a field focused while it saves; every other section relies on this fieldset. */}
          <fieldset className={immersive ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"} disabled={(working || stale) && tab !== "studio"}>
            {initialLoading ? (
              <div className="space-y-3" role="status">
                <span className="sr-only">Loading item details</span>
                <Skeleton className="h-9" /><Skeleton className="h-32" />
              </div>
            ) : initialId && !item ? (
              <Button variant="outline" onClick={() => { setInitialLoading(true); setFailure(""); setInitialAttempt((current) => current + 1); }}>Retry loading item</Button>
            ) : !item ? (
              <BriefForm projectId={project.id} key={reloadKey} item={null} initialFormat={initialFormat} people={assignable} canEdit={lead} canAssign={project.capabilities.assignContent===true}
                onSubmit={(fields) => void mutate(() => contentApi(path, "POST", fields), "Content item created.")} />
            ) : (
              <div className={immersive ? "flex min-h-0 flex-1 flex-col" : "grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-x-6"}>
              {!immersive && <fieldset className="sticky top-0 min-w-0 self-start" disabled={working || stale}>
                <CreativeFlow value={tab==='activity'?null:stage} facts={creativeStageFacts(item,item.variants.find(v=>v.channel===selectedChannel))} onChange={next=>navigateStage(next)}/>
              </fieldset>}
              <Tabs value={tab} className={immersive ? "min-h-0 flex-1 gap-0" : "min-w-0 gap-4"}>
                <fieldset className="sticky -top-4 z-10 min-w-0 space-y-1 sm:-top-6 border-b bg-background py-1" hidden={immersive} disabled={working || stale}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Choice label="Platform" labelHidden className="w-18" value={selectedChannel} onChange={channel=>navigateStage(stage,channel as Channel)} options={channelKeys.filter(channel=>canEdit||item.variants.some(v=>v.channel===channel)).map(platformOption)}/>
                    <span className="min-w-0 text-xs font-medium">{planLabel}</span>
                    <Button type="button" size="sm" variant="outline" onClick={openPlan}>{canEdit?"Edit plan":"View plan"}</Button>
                    <Button type="button" className="ml-auto" aria-label="Activity and history" variant={tab==='activity'?'secondary':'ghost'} size="sm" aria-pressed={tab==='activity'} onClick={()=>setTab(tab==='activity'?(stage==='brief'?'brief':stage==='design'&&item.format==='carousel'?'studio':selectedChannel):'activity')}><History className="size-4" aria-hidden="true"/><span className="max-lg:hidden">Activity & history</span></Button>
                  </div>
                </fieldset>
                <fieldset className="min-w-0 empty:hidden" hidden={immersive} disabled={working || stale}>
                  {tab !== 'activity' && tab !== 'studio' && <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                    {tab !== 'studio' && <div className="min-w-0"><h3 className="text-lg font-semibold">{currentStage.label}</h3><p className="mt-1 text-sm text-muted-foreground">{currentStage.description}</p></div>}
                    {designMethod}
                    {stage === "script" && canEdit && item?.projectId === marketingProjectId && item.format === "carousel" && item.variants.some(v => v.channel === selectedChannel && v.script?.trim()) ? (
                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        {hasUnsaved && <span className="text-xs text-muted-foreground">Save changes to use this script.</span>}
                        <Button type="button" size="sm" disabled={hasUnsaved || working || stale} onClick={() => {
                          setStudioStart({generate: true, agentChannel: selectedChannel});
                          navigateStage("design");
                        }}>Design from script →</Button>
                      </div>
                    ) : nextStage && <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => navigateStage(nextStage.id)}>{nextStage.action} →</Button>}
                  </div>}
                </fieldset>
                <TabsContent value="brief" forceMount className="space-y-5 data-[state=inactive]:hidden">
                  {item.artDirection&&<section className="rounded-xl bg-accent p-4 text-sm"><h4 className="mb-1 font-semibold">Campaign visual direction</h4>{item.artDirection}</section>}
                  <BriefForm projectId={project.id}
                    key={`${reloadKey}:${briefKey}`}
                    item={item}
                    people={assignable}
                    canEdit={!!canEdit}
                    canAssign={!!permissions.assign && !item.archived}
                    onSubmit={(fields) => {
                      const losesStoryboard=losesCreativeDraft({kind:'format',from:item.format,to:typeof fields.format==='string'?fields.format:undefined},dirtySections);
                      if(!allowCreativeTransition(working,losesStoryboard,message=>window.confirm(message),'Change format and discard your unsaved carousel edits? The saved carousel is kept.'))return;
                      void mutate(() => contentApi(path, "PATCH", { revision: item.revision, ...fields }), "Brief saved.");
                    }}
                  />
                  {permissions.delete && !item.variants.some(v=>v.publications.length||["approved","published","in_review"].includes(v.status)) && <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}><DialogTrigger asChild><Button variant="destructive">Delete draft</Button></DialogTrigger><DialogContent className="maple-studio"><DialogHeader><DialogTitle>Delete this draft?</DialogTitle><DialogDescription>The draft will leave the planner. Its history remains retained.</DialogDescription></DialogHeader><Button variant="destructive" disabled={working} onClick={()=>{setDeleteOpen(false);void mutate(async()=>{const result=await contentApi<{item:Item}>(path,"DELETE",{revision:item.revision});onClose();return result;},"Draft deleted.");}}>Delete draft</Button></DialogContent></Dialog>}
                  {permissions.archive && !item.archived && (
                    <>
                      <Separator />
                      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
                        <DialogTrigger asChild><Button type="button" variant="outline"><Archive aria-hidden="true" />Archive item</Button></DialogTrigger>
                        <DialogContent className="maple-studio">
                          <DialogHeader>
                            <DialogTitle>Archive this item?</DialogTitle>
                            <DialogDescription>It will leave active views and remain available in the archived filter.</DialogDescription>
                          </DialogHeader>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button variant="outline" onClick={() => setArchiveOpen(false)}>Cancel</Button>
                            <Button variant="destructive" onClick={() => {
                              setArchiveOpen(false);
                              void mutate(() => contentApi(`${path}/archive`, "POST", { revision: item.revision }), "Item archived.");
                            }}>Archive item</Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </>
                  )}
                </TabsContent>
                {channelKeys.map((channel) => {
                  const variant = item.variants.find((entry) => entry.channel === channel);
                  const variantPath = `${path}/variants/${channel}`;
                  const revisions = { revision: item.revision, variantRevision: variant?.revision ?? 0 };
                  return (
                    <TabsContent key={channel} value={channel} forceMount className="data-[state=inactive]:hidden">
                      <VariantPanel
                        section={tab===channel?stage:"brief"}
                        key={`${reloadKey}:${savedChannels[channel] ?? 0}`}
                        item={item}
                        projectId={project.id}
                        variant={variant}
                        channel={channel}
                        canEdit={!!canEdit}
                        canReview={canReview}
                        currentUser={currentUser}
                        uploadsEnabled={uploadsEnabled}
                        remainingBytes={remainingUploadBytes}
                        person={personName}
                        people={assignable}
                        onDelivery={(destination,format)=>void mutate(async()=>{const result=await contentApi<{item:Item}>(`${path}/delivery`,"POST",{revision:item.revision,fromChannel:channel,channel:destination,format});setSelectedChannel(destination);setStage('script');setTab(destination);return result;},"Delivery updated. Script and uploads retained.",{reload:true})}
                        onHandoff={ownerId=>void mutate(()=>contentApi(`${path}/handoff`,"POST",{revision:item.revision,ownerId}),"Work handed off.",{reload:true})}
                        onSave={(_, fields,submit) => void mutate(async()=>{
                          const saved=await contentApi<{item:Item}>(variantPath,"PUT",{...revisions,...fields});
                          if(!submit)return saved;
                          accept(saved);
                          setSavedChannels(current=>({...current,[channel]:(current[channel]??0)+1}));
                          const fresh=saved.item.variants.find(v=>v.channel===channel)!;
                          return contentApi(`${variantPath}/submit`,"POST",{revision:saved.item.revision,variantRevision:fresh.revision});
                        },submit?"Submitted for review.":"Draft saved.",{savedChannel:channel})}
                        onLog={entry=>void mutate(()=>contentApi(path+"/results/"+channel,"PUT",{revision:item.revision,...entry}),"Post results saved.")}
                        onAction={(_, action, fields) => void mutate(() => contentApi(`${variantPath}/${action}`, "POST", { ...revisions, ...fields }), {
                          submit: "Submitted for review.", approve: "Approved. It can be scheduled in Publish.", changes: "Changes requested.", publish: "Publication recorded.",
                        }[action])}
                        onUpload={upload}
                        onCopy={()=>setStage('script')}
                        onDesign={()=>navigateStage('design')}
                        onPublish={()=>navigateStage('publish')}
                      />
                      {channel === "instagram" && <div hidden={stage!=="publish"}><PublishingPanel item={item} onRefresh={() => void mutate(() => contentApi(path), "Publishing status refreshed.")} /></div>}
                    </TabsContent>
                  );
                })}
                {item.format==='reel'&&<div hidden={stage!=='design'||tab==='activity'}><ReelStudio onReview={()=>navigateStage("review")} key={`${item.id}:${selectedChannel}:${reloadKey}`} item={item} projectId={project.id} channel={selectedChannel} active={stage==='design'&&tab!=='activity'} canEdit={canEdit} otherDirty={Object.entries(dirtySections).some(([section,dirty])=>section!=='reel'&&dirty)} reportDirty={reportDirty} onBusy={setWorking} onSaved={async channel=>{accept(await contentApi<{item:Item}>(path));if(channel)setSavedChannels(current=>({...current,[channel]:(current[channel]??0)+1}));}}/></div>}
                {handoffNode&&createPortal(<CreativeHandoff projectId={project.id} itemId={item.id} revision={item.revision} resetKey={reloadKey} channel={selectedChannel} disabled={working||stale||Object.entries(dirtySections).some(([section,dirty])=>section!=='handoff'&&dirty)} reportDirty={reportDirty} onBusy={handoffBusy} onSaved={async(message)=>{accept(await contentApi<{item:Item}>(path));if(message)setNotice(message);}}/>,handoffNode)}
                {/* In the carousel designer the handoff panel lives in the studio's Export dialog; everywhere else it sits here as before. */}
                <div hidden={stage!=='design'||tab==='activity'||tab==='studio'}>{tab!=='studio'&&<HostedNode node={handoffNode}/>}</div>
                <TabsContent value="studio" forceMount className={`data-[state=inactive]:hidden ${immersive ? "min-h-0 flex-1" : ""}`}>
                  {studioOpened && <CarouselStudio key={`${item.id}:${reloadKey}`} escapeRef={studioEscape} handoffNode={handoffNode} start={studioStart} onStartUsed={startUsed}
                    frame={{ title: item.title, change: changeLine(item, selectedChannel, personName), planLabel, onPlan: openPlan, disabled: working || stale,
                      stages: creativeStages.map(entry => ({ id: entry.id, label: entry.label, fact: creativeStageFacts(item, item.variants.find(v => v.channel === selectedChannel))[entry.id] })),
                      onStage: (next) => leaveEditor(() => navigateStage(next as CreativeStage)), onActivity: () => leaveEditor(() => setTab('activity')), onUploads: () => leaveEditor(() => setTab(selectedChannel)), backLabel, onBack: closeItem, onReview: () => leaveEditor(() => navigateStage("review")),
                      platform: { value: selectedChannel, options: channelKeys.filter(channel => canEdit || item.variants.some(v => v.channel === channel)).map(channel => ({ value: channel, label: channels[channel] })), onChange: (channel) => navigateStage(stage, channel as Channel) } }}
                    item={item} projectId={project.id} active={tab === "studio"} canEdit={canEdit} canUpload={!!permissions.upload} uploadsEnabled={uploadsEnabled} otherDirty={Object.entries(dirtySections).some(([section, dirty]) => section !== "studio" && dirty)} reportDirty={reportDirty} onBusy={studioBusy} locked={stale || ownWorking || Object.entries(busySources).some(([source, busy]) => source !== "studio" && busy)} onUpload={upload} onSaved={async channel => { accept(await contentApi<{item:Item}>(path)); if (channel) setSavedChannels(current => ({...current, [channel]: (current[channel] ?? 0) + 1})); }} />}
                </TabsContent>
                <TabsContent value="activity" forceMount className="space-y-6 data-[state=inactive]:hidden">
                  <section className="space-y-3">
                    <h3 className="text-base font-medium">Comments</h3>
                    {item.comments.length ? (
                      <ol className="divide-y rounded-md border">
                        {item.comments.map((comment, index) => (
                          <li key={index} className="space-y-1 p-3 text-sm">
                            <p className="text-xs text-muted-foreground">{personName(comment.actor)} · {formatInstant(comment.at)}</p>
                            <p className="wrap-anywhere whitespace-pre-wrap">{comment.text}</p>
                          </li>
                        ))}
                      </ol>
                    ) : <p className="text-sm text-muted-foreground">No comments yet.</p>}
                    {canEdit && (
                      <form key={item.comments.length} className="space-y-3" onSubmit={(event) => {
                        event.preventDefault();
                        const content = text(new FormData(event.currentTarget), "comment");
                        void mutate(() => contentApi(`${path}/comments`, "POST", { revision: item.revision, text: content }), "Comment posted.");
                      }}>
                        <Field id="content-comment" label="Add a comment"><Textarea name="comment" id="content-comment" required maxLength={2000} /></Field>
                        <Button type="submit">Post comment</Button>
                      </form>
                    )}
                  </section>
                  <Separator />
                  <section className="space-y-3">
                    <h3 className="text-base font-medium">Version history</h3>
                    <ol className="divide-y rounded-md border">
                      {[...item.history].reverse().map((entry, index) => (
                        <li key={index} className="space-y-1 p-3 text-sm">
                          <p className="font-medium">{historyLabels[entry.action] ?? historyFallback(entry.action)}{entry.channel && <> · <PlatformLogo channel={entry.channel} /></>}</p>
                          <p className="text-xs text-muted-foreground">{personName(entry.actor)} · {formatInstant(entry.at)}</p>
                          {entry.reason && <p className="wrap-anywhere whitespace-pre-wrap">{entry.reason}</p>}
                          {entry.snapshot && (
                            <details className="rounded-md border p-2">
                              <summary className="cursor-pointer font-medium">Version {entry.snapshot.version}</summary>
                              <ReviewSnapshot snapshot={entry.snapshot} projectId={project.id} person={personName} />
                            </details>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>
                </TabsContent>
              </Tabs>
              </div>
            )}
          </fieldset>
        </div>
      </SheetContent>
    </Sheet></ItemPermissions.Provider></ItemDirty.Provider>
  );
}
