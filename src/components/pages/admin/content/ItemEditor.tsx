"use client";

import ReviewFeedback from "./ReviewFeedback";
import Image from "next/image";
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Archive, ChevronDown, ChevronUp, Eye, Link2, Upload, X } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Person, Project } from "../business/api";
import { message } from "../business/api";
import {
  assetFilename, assetTypes, channels, contentApi, formatInstant, isAccessDenied, isConflict, itemCollection,
  localInput, readAsset, statuses, toInstant, uploadAsset,
  type Asset, type Channel, type Item, type ReviewAction, type Snapshot, type Variant,
} from "./api";
import { Choice, option, StatusBadge, type Row } from "./views";

type EditorProps = {
  project: Project;
  people: Person[];
  uploadsEnabled: boolean;
  currentUser: { id: string; role: string };
  initial: Row | null;
  onSave: (item: Item) => void;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
  restoreFocus: () => void;
};

const ItemPermissions = createContext<Record<string,boolean>>({});
const channelKeys = Object.keys(channels) as Channel[];
const actionLabels = { submit: "Submit for review", approve: "Approve", changes: "Request changes", publish: "Record publication" };
const historyLabels: Record<string, string> = {
  create: "Created item", edit: "Edited brief", edit_variant: "Edited channel", submit: "Submitted for review",
  approve: "Approved", changes: "Requested changes", publish: "Recorded publication", archive: "Archived item",
};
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
                  <DialogContent className="sm:max-w-2xl">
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

function BriefForm({ item, people, canEdit, canAssign, onSubmit }: {
  item: Item | null;
  people: Person[];
  canEdit: boolean;
  canAssign: boolean;
  onSubmit: (changes: object) => void;
}) {
  const [owner, setOwner] = useState(item?.ownerId ?? "unassigned");
  const [contributors, setContributors] = useState(item?.contributorIds ?? []);
  const [selectedChannels, setSelectedChannels] = useState<Channel[]>([]);
  const [dirty, setDirty] = useState(false);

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
        <Field id="content-format" label="Format"><Input name="format" id="content-format" maxLength={240} readOnly={!canEdit} defaultValue={item?.format} placeholder="Reel, carousel, or post" /></Field>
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
              {channels[channel]}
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
          className="space-y-3 rounded-md border bg-muted/30 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const reason = text(fields, "reason");
            const publishedUrl = text(fields, "publishedUrl");
            onAction(action, { ...(reason ? { reason } : {}), ...(publishedUrl ? { publishedUrl } : {}) });
          }}
        >
          <p className="text-sm">{action === "submit" ? "Send the saved brief, script, caption and attachments to review." : `Review snapshot version ${version}.`}</p>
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
            <Button type="submit" size="sm">Confirm</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAction(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function VariantPanel({
  item, variant, channel, projectId, canEdit, canReview, currentUser, uploadsEnabled, person, onSave, onAction, onUpload,
}: {
  item: Item; variant?: Variant; channel: Channel; projectId: string; canEdit: boolean; canReview: boolean;
  currentUser: EditorProps["currentUser"]; uploadsEnabled: boolean; person: (id: string | null) => string;
  onSave: (channel: Channel, fields: object) => void;
  onAction: (channel: Channel, action: ReviewAction, fields: object) => void;
  onUpload: (file: File, onProgress: (percent: number) => void) => Promise<Asset | null>;
}) {
  const permissions=useContext(ItemPermissions);
  const field = useId();
  const [assets, setAssets] = useState(variant?.assets ?? []);
  const [assetNames, setAssetNames] = useState<Record<string, string>>({});
  const [workingStatus, setWorkingStatus] = useState<Variant["status"]>();
  const state = workingStatus ?? variant?.status ?? "idea";
  const [dirty, setDirty] = useState(!variant);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const isEditableStatus = editableStatuses.some(({ value }) => value === state);
  const ownSubmission = variant?.snapshot?.submittedBy === currentUser.id;
  const actions: ReviewAction[] = [];
  if (variant && !dirty && permissions.submit && !item.archived && !["in_review", "approved", "published"].includes(variant.status)) actions.push("submit");
  if (variant && !dirty && canReview && variant.status === "in_review") {
    if (!ownSubmission || currentUser.role === "owner") actions.push("approve");
    actions.push("changes");
  }
  if (variant && !dirty && permissions.publish && variant.status === "approved") actions.push("publish");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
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
    if (edits) onSave(channel, { ...fields, ...(isEditableStatus ? { status: state } : {}) });
    else {
      setWorkingStatus(undefined);
      setDirty(false);
    }
  }

  if (!variant && !canEdit) return <p className="text-sm text-muted-foreground">This channel has no draft.</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">{channels[channel]}</h3>
        <StatusBadge row={{ item, variant }} />
      </div>
      <form onSubmit={save} onChange={(event) => {
        if (!(event.target instanceof HTMLInputElement && event.target.type === "file")) setDirty(true);
      }} className="space-y-4">
        <Field id={`${field}-channel-script`} label="Script / slide copy">
          <Textarea id={`${field}-channel-script`} className="min-h-48" name="script" maxLength={20000} readOnly={!canEdit} defaultValue={variant?.script ?? ""} placeholder="Reel: hook, narration and scene directions. Carousel: copy for each slide. Story: copy and directions for each frame." />
          <p className="text-xs text-muted-foreground">Production copy for this channel, separate from the published caption. Included when you submit for review.</p>
        </Field>
        <Field id={`${field}-channel-caption`} label="Caption">
          <Textarea id={`${field}-channel-caption`} className="min-h-28" name="caption" maxLength={6000} readOnly={!canEdit} defaultValue={variant?.caption} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${field}-channel-intended`} label="Planned publishing time (IST)">
            <Input id={`${field}-channel-intended`} name="intendedAt" type="datetime-local" readOnly={!canEdit} defaultValue={localInput(variant?.intendedAt)} />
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
        <ExternalLink href={variant?.sourceUrl ?? ""}>Open saved source reference</ExternalLink>
        <div className="space-y-2">
          <h4 className="text-sm font-medium">Review assets</h4>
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
                  setUploadProgress(0);
                  try {
                    const asset = await onUpload(file, setUploadProgress);
                    if (asset) {
                      setAssets((current) => [...current, asset]);
                      setAssetNames((current) => ({ ...current, [asset.id]: file.name }));
                      setDirty(true);
                    }
                  } finally {
                    setUploadProgress(null);
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">JPEG, PNG, WebP, MP4 or PDF, up to 25 MiB each. Save the channel to attach uploaded files.</p>
            </>
          )}
          {canEdit && !uploadsEnabled && <p className="text-sm text-muted-foreground">Private uploads are currently unavailable. You can save an HTTPS source reference.</p>}
          {uploadProgress !== null && (
            <div className="space-y-2">
              <p role="status" className="text-xs text-muted-foreground">
                {uploadProgress === 100 ? "Checking and storing file…" : `Uploading ${uploadProgress}%`}
              </p>
              <Progress aria-label="Asset upload progress" value={uploadProgress} />
            </div>
          )}
        </div>
        {canEdit && (
          <div className="space-y-2">
            {dirty && variant && ["in_review", "approved", "published"].includes(variant.status) &&
              <p className="text-sm text-muted-foreground">{variant.status === "published" ? "These edits start a new working version and preserve publication history." : "Saving changes returns this channel to production unless you select a different working status."}</p>}
            <Button type="submit" disabled={!dirty}>{variant ? "Save channel" : "Add channel"}</Button>
          </div>
        )}
      </form>
      {variant?.snapshot && (
        <details className="rounded-md border p-3" open={variant.status === "in_review" ? true : undefined}>
          <summary className="cursor-pointer text-sm font-medium">Review snapshot · version {variant.snapshot.version}</summary>
          <ReviewSnapshot snapshot={variant.snapshot} projectId={projectId} person={person} />
          {variant.approvedBy && <p className="mt-2 text-xs text-muted-foreground">Approved by {person(variant.approvedBy)}</p>}
        </details>
      )}
      {ownSubmission && canReview && variant?.status === "in_review" && currentUser.role !== "owner" && (
        <p className="text-sm text-muted-foreground">Ask another reviewer to approve your submission.</p>
      )}
      <ReviewActionForm key={variant?.revision} actions={actions} onAction={(action, fields) => onAction(channel, action, fields)} version={variant?.snapshot?.version} requiresReason={ownSubmission} />
      {canReview && variant && projectId==="6b0edcdd63642319d8242c9b" && <ReviewFeedback item={item} variant={variant}/>}
      {!!variant?.publications.length && (
        <section className="space-y-2" aria-label="Publication history">
          <h4 className="text-sm font-medium">Publication history</h4>
          {[...variant.publications].reverse().map((publication) => (
            <details className="rounded-md border p-3" key={publication.snapshot.version}>
              <summary className="cursor-pointer text-sm font-medium">Version {publication.snapshot.version} · {formatInstant(publication.publishedAt)}</summary>
              <p className="mt-2 text-xs text-muted-foreground">Recorded by {person(publication.publishedBy)} · Approved by {person(publication.approvedBy)}</p>
              <ExternalLink href={publication.publishedUrl}>Open published post</ExternalLink>
              <ReviewSnapshot snapshot={publication.snapshot} projectId={projectId} person={person} />
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

export default function ItemEditor({ project, people, uploadsEnabled, currentUser, initial, onSave, onClose, onAccessLost, restoreFocus }: EditorProps) {
  const [item, setItem] = useState<Item | null>(null);
  const [initialLoading, setInitialLoading] = useState(!!initial);
  const [initialAttempt, setInitialAttempt] = useState(0);
  const [tab, setTab] = useState(initial?.variant?.channel ?? "brief");
  const [working, setWorking] = useState(false);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen,setDeleteOpen]=useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [savedChannels, setSavedChannels] = useState<Partial<Record<Channel, number>>>({});

  const permissions=item?.capabilities||{};
  const lead = project.capabilities.createContent===true;
  const canEdit = !!item && !item.archived && permissions.update===true;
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
      .then(({ item }) => { if (active) setItem(item); })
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

  async function upload(file: File, progress: (percent: number) => void) {
    if (working || stale) return null;
    setWorking(true);
    setFailure("");
    setNotice("");
    try {
      const asset = await uploadAsset(path, file, progress);
      setNotice("File uploaded. Save the channel to attach it.");
      return asset;
    } catch (error) {
      if (isAccessDenied(error)) onAccessLost(error);
      else {
        setFailure(message(error));
        if (isConflict(error)) setStale(true);
      }
      return null;
    } finally {
      setWorking(false);
    }
  }

  const briefKey = item ? JSON.stringify([item.briefRevision, item.deadline, item.ownerId, item.contributorIds]) : "new";
  return (
    <ItemPermissions.Provider value={permissions}><Sheet open onOpenChange={(open) => { if (!open && !working) onClose(); }}>
      <SheetContent
        className="w-full gap-0 overflow-hidden sm:max-w-2xl"
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
        onEscapeKeyDown={(event) => { if (working) event.preventDefault(); }}
        onInteractOutside={(event) => { if (working) event.preventDefault(); }}
      >
        <SheetHeader className="border-b px-5 pr-12 sm:px-6 sm:pr-12">
          <SheetTitle className="wrap-anywhere text-lg">{item?.title ?? initial?.item.title ?? "New content item"}</SheetTitle>
          <SheetDescription>{project.title}{item ? ` · Brief revision ${item.briefRevision}` : initial ? "" : " · Define the brief and channels"}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6" aria-busy={working}>
          {failure && <ErrorMessage>{failure}</ErrorMessage>}
          {stale && <Button variant="outline" disabled={working} onClick={() => void mutate(() => contentApi(path), "Latest item loaded.", { reload: true })}>Reload item and discard local changes</Button>}
          <p role="status" className="text-sm text-muted-foreground" hidden={!notice}>{notice}</p>
          {item?.archived && <><Badge variant="outline">Archived</Badge>{permissions.restore && <Button disabled={working} onClick={()=>void mutate(()=>contentApi(`${path}/restore`,"POST",{revision:item.revision}),"Item restored.")}>Restore item</Button>}</>}
          <fieldset className="min-w-0" disabled={working || stale}>
            {initialLoading ? (
              <div className="space-y-3" role="status">
                <span className="sr-only">Loading item details</span>
                <Skeleton className="h-9" /><Skeleton className="h-32" />
              </div>
            ) : initialId && !item ? (
              <Button variant="outline" onClick={() => { setInitialLoading(true); setFailure(""); setInitialAttempt((current) => current + 1); }}>Retry loading item</Button>
            ) : !item ? (
              <BriefForm key={reloadKey} item={null} people={assignable} canEdit={lead} canAssign={project.capabilities.assignContent===true}
                onSubmit={(fields) => void mutate(() => contentApi(path, "POST", fields), "Content item created.")} />
            ) : (
              <Tabs value={tab} onValueChange={setTab} className="gap-5">
                <div className="max-w-full overflow-x-auto pb-1">
                  <TabsList aria-label="Content item sections">
                    <TabsTrigger value="brief">Brief</TabsTrigger>
                    {channelKeys.map((channel) => (
                      <TabsTrigger key={channel} value={channel} disabled={!canEdit && !item.variants.some((variant) => variant.channel === channel)}>{channels[channel]}</TabsTrigger>
                    ))}
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value="brief" forceMount className="space-y-5 data-[state=inactive]:hidden">
                  <BriefForm
                    key={`${reloadKey}:${briefKey}`}
                    item={item}
                    people={assignable}
                    canEdit={!!canEdit}
                    canAssign={!!permissions.assign && !item.archived}
                    onSubmit={(fields) => void mutate(() => contentApi(path, "PATCH", { revision: item.revision, ...fields }), "Brief saved.")}
                  />
                  {permissions.delete && !item.variants.some(v=>v.publications.length||["approved","published","in_review"].includes(v.status)) && <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}><DialogTrigger asChild><Button variant="destructive">Delete draft</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Delete this draft?</DialogTitle><DialogDescription>The draft will leave the planner. Its history remains retained.</DialogDescription></DialogHeader><Button variant="destructive" disabled={working} onClick={()=>{setDeleteOpen(false);void mutate(async()=>{const result=await contentApi<{item:Item}>(path,"DELETE",{revision:item.revision});onClose();return result;},"Draft deleted.");}}>Delete draft</Button></DialogContent></Dialog>}
                  {permissions.archive && !item.archived && (
                    <>
                      <Separator />
                      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
                        <DialogTrigger asChild><Button type="button" variant="outline"><Archive aria-hidden="true" />Archive item</Button></DialogTrigger>
                        <DialogContent>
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
                        key={`${reloadKey}:${savedChannels[channel] ?? 0}`}
                        item={item}
                        projectId={project.id}
                        variant={variant}
                        channel={channel}
                        canEdit={!!canEdit}
                        canReview={canReview}
                        currentUser={currentUser}
                        uploadsEnabled={uploadsEnabled}
                        person={personName}
                        onSave={(_, fields) => void mutate(() => contentApi(variantPath, "PUT", { ...revisions, ...fields }), "Channel saved.", { savedChannel: channel })}
                        onAction={(_, action, fields) => void mutate(() => contentApi(`${variantPath}/${action}`, "POST", { ...revisions, ...fields }), {
                          submit: "Submitted for review.", approve: "Snapshot approved.", changes: "Changes requested.", publish: "Publication recorded.",
                        }[action])}
                        onUpload={upload}
                      />
                    </TabsContent>
                  );
                })}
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
                          <p className="font-medium">{historyLabels[entry.action] ?? entry.action}{entry.channel && ` · ${channels[entry.channel]}`}</p>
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
            )}
          </fieldset>
        </div>
      </SheetContent>
    </Sheet></ItemPermissions.Provider>
  );
}
