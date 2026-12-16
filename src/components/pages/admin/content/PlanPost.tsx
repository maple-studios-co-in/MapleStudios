"use client";

import { workspaceTheme } from "./workspace-theme";

import { useRef, useState, type FormEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { channels, contentApi, isAccessDenied, itemCollection, toInstant, type Item, type Channel } from "./api";
import { formatOptions, formatsFor } from "./DeliveryControls";
import { applyPlanTimes } from "./post-plan";
import { PlatformLogo } from "./PlatformLogo";

export type PlanSeed = { day: string; format?: string; channel?: Channel };
export function PlanPost({ projectId, ownerId, seed, onSave, onPlanned, onClose, onAccessLost, onRefresh }: {
  projectId: string; ownerId?:string; seed:PlanSeed; onSave:(item:Item)=>void;
  onPlanned:(item:Item,day:string)=>void; onClose:()=>void; onAccessLost:(error:unknown)=>void; onRefresh:()=>void;
}) {
  const [format,setFormat] = useState(seed.format || "image");
  const [title,setTitle] = useState("");
  const [date,setDate] = useState(seed.day);
  const [times,setTimes] = useState<Partial<Record<Channel,string>>>({[seed.channel ?? "instagram"]:"10:00"});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [partial,setPartial] = useState(false);
  const submitting = useRef(false);
  const selected = (Object.keys(times) as Channel[]);
  const compatible = (channel:Channel,value:string)=>formatsFor(channel).some(f=>f.value===value);
  function close() {
    if (busy) return;
    if (partial) onRefresh();
    else if (title.trim() && !window.confirm("Discard this unsaved plan?")) return;
    onClose();
  }
  async function submit(event:FormEvent) {
    event.preventDefault();
    if (submitting.current || !title.trim() || !selected.length || partial) return;
    const plan = selected.map(channel=>({channel,intendedAt:toInstant(date+"T"+times[channel])!}));
    submitting.current = true;
    setBusy(true);
    setError("");
    const collection = itemCollection(projectId);
    let created:Item|undefined;
    try {
      const {item} = await contentApi<{item:Item}>(collection,"POST",{title:title.trim(),format,channels:selected,ownerId});
      created = item;
      onSave(item);
      const result = await applyPlanTimes(item,plan,async (channel,patch) => {
        const result = await contentApi<{item:Item}>(collection+"/"+item.id+"/variants/"+channel,"PUT",patch);
        return result.item;
      },onSave);
      onPlanned(result,date);
      onClose();
    } catch(e) {
      if (isAccessDenied(e)) { onAccessLost(e); return; }
      setPartial(true);
      setError(created ? "The draft was created, but some times could not be confirmed. Refresh and open the draft in Studio to check each platform." :
        "Couldn’t confirm the new draft. Check Studio before trying again.");
    } finally { setBusy(false); submitting.current=false; }
  }
  return <Dialog open onOpenChange={open=>{if(!open)close();}}>
    <DialogContent style={workspaceTheme} className="maple-studio max-h-[92dvh] overflow-auto rounded-2xl">
      <DialogHeader className="text-left">
        <DialogTitle>Plan a post</DialogTitle>
        <DialogDescription>Choose a time for each platform. This saves a draft in Studio. It won’t assign a task or schedule publishing.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset disabled={busy||partial} className="min-w-0 space-y-4">
          <label className="grid gap-2 text-sm font-medium">Post title<Input autoFocus required maxLength={240} value={title} onChange={e=>setTitle(e.target.value)} placeholder="What’s the post about?"/></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid min-w-0 gap-2 text-sm font-medium">Date (IST)<Input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
            <label className="grid min-w-0 gap-2 text-sm font-medium">Format
              <select className="h-9 rounded-md border border-input bg-background px-2" value={format} onChange={e=>setFormat(e.target.value)}>
                {formatOptions.map(f=><option key={f.value} value={f.value} disabled={selected.some(c=>!compatible(c,f.value))}>{f.label}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="divide-y"><legend className="pb-2 text-sm font-medium">Platforms and times (IST)</legend>
            {(Object.keys(channels) as Channel[]).map(channel=><div key={channel} className="flex min-h-13 items-center justify-between gap-2 py-1">
              <label className="flex min-h-10 items-center gap-3 text-sm">
                <input type="checkbox" className="size-4 accent-primary" checked={times[channel]!==undefined} disabled={!compatible(channel,format)}
                  onChange={e=>{const next={...times};if(e.target.checked)next[channel]="10:00";else delete next[channel];setTimes(next);}}/><PlatformLogo channel={channel} className="size-4.5"/></label>
              {times[channel]!==undefined ? <Input className="w-36" type="time" required aria-label={channels[channel]+" time"} value={times[channel]}
                onChange={e=>setTimes({...times,[channel]:e.target.value})}/> : !compatible(channel,format) && <span className="text-xs text-muted-foreground">Choose another format</span>}
            </div>)}
          </fieldset>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" disabled={busy} variant="outline" onClick={close}>{partial?"Refresh planner":"Cancel"}</Button>
          {!partial && <Button type="submit" disabled={busy||!title.trim()||!selected.length}>{busy?"Saving…":"Save plan"}</Button>}
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
