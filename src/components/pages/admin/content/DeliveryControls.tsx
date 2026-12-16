"use client";

import { useState } from "react";
import { ArrowRightLeft, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { type Channel, type Item } from "./api";
import type { Person } from "../business/api";
import { Choice, channelOptions, option } from "./views";
import { PlatformLogo } from "./PlatformLogo";

export const formatOptions = [option("reel","Reel"),option("carousel","Carousel"),option("story","Story"),option("image","Image post"),option("text","Text post")];
export const formatsFor = (channel:string) => formatOptions.filter(f=>channel==="x"?["image","text"].includes(f.value):channel==="linkedin"?!["reel","story"].includes(f.value):channel==="instagram"?f.value!=="text":true);

export default function DeliveryControls({item,channel,people,disabled,onDelivery,onHandoff}:{item:Item;channel:Channel;people:Person[];disabled:boolean;onDelivery:(channel:Channel,format:string)=>void;onHandoff:(ownerId:string)=>void}){
  const [destination,setDestination]=useState<Channel>(channel);
  const [format,setFormat]=useState(item.format);
  const [maker,setMaker]=useState(item.ownerId??"");
  const choices=formatsFor(destination), chosen=choices.some(f=>f.value===format)?format:choices[0].value;
  const variant=item.variants.find(v=>v.channel===channel);
  const canChange=item.capabilities?.update&&!item.archived&&!item.publishingLock;
  const hasPublished=variant?.status==="published"||!!variant?.publications.length;
  return <div className="rounded-lg border bg-muted/20 p-3">
    <div className="flex flex-wrap items-center gap-2"><Badge variant="outline"><PlatformLogo channel={channel}/></Badge><Badge variant="secondary">{formatOptions.find(f=>f.value===item.format)?.label||item.format||"Format not set"}</Badge><span className="ml-auto text-xs text-muted-foreground">{people.find(p=>p.id===item.ownerId)?.name??"Unassigned"}</span></div>
    {canChange&&<details className="mt-3"><summary className="flex cursor-pointer items-center gap-2 text-xs font-medium"><Settings2 className="size-3.5"/>Change format, platform or owner</summary>
      <fieldset disabled={disabled} className="mt-4 space-y-4">
        {disabled&&<p className="text-xs text-muted-foreground">Save your draft changes before changing delivery or owner.</p>}
        {!hasPublished&&<div className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><Choice label="Platform" value={destination} onChange={v=>setDestination(v as Channel)} options={channelOptions.filter(c=>c.value===channel||!item.variants.some(v=>v.channel===c.value))}/><Choice label="Format" value={chosen} onChange={setFormat} options={choices} disabled={item.variants.length>1}/></div>
          <p className="text-xs text-muted-foreground">Keeps your script and uploads. Changing delivery requires a fresh review.</p>
          <Button size="sm" variant="outline" type="button" disabled={disabled||(destination===channel&&chosen===item.format)} onClick={()=>onDelivery(destination,chosen)}>Save delivery</Button></div>}
        {item.capabilities?.handoff&&<div className="space-y-3 border-t pt-3"><Choice label="Hand off to" value={maker||"none"} onChange={setMaker} options={[...(!maker?[option("none","Choose teammate")]:[]),...people.map(p=>option(p.id,p.name))]}/><p className="text-xs text-muted-foreground">Moves the linked task to this teammate. You may lose editing access after handing it off.</p><Button size="sm" variant="outline" type="button" disabled={disabled||!maker||maker==="none"||maker===item.ownerId} onClick={()=>onHandoff(maker)}><ArrowRightLeft className="size-3.5"/>Hand off work</Button></div>}
      </fieldset>
    </details>}
  </div>;
}
