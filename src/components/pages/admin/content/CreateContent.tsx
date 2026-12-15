"use client";

import { useRef, useState } from "react";
import { CalendarPlus, ChevronRight, FileText, Film, ImageIcon, Layers, Lightbulb, Plus, RectangleVertical, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { WorkspaceLink } from "./WorkspaceLink";

const formats = [
  ["carousel","Carousel","Start with a topic and design editable slides.",Layers],
  ["reel","Reel","Write the script and plan each scene.",Film],
  ["image","Image post","Pair a single visual with a caption.",ImageIcon],
  ["story","Story","Prepare a full-screen vertical post.",RectangleVertical],
  ["text","Text post","Write a post without artwork.",Type],
  ["","Custom brief","Choose the format and platforms later.",FileText],
] as const;
export type QuickFormat = typeof formats[number][0];

export function CreateContent({ disabled, onCreate, ideas, onPlan }: {
  disabled: boolean; onPlan?:()=>void; onCreate: (format: QuickFormat) => void; ideas: boolean;
}) {
  const [open, setOpen] = useState(false);
  const next = useRef<QuickFormat | "plan" | null>(null);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button disabled={disabled} className="h-10 rounded-lg"><Plus aria-hidden/>Create</Button></DialogTrigger>
    <DialogContent className="maple-studio max-h-[92dvh] gap-3 overflow-auto rounded-2xl p-5 sm:max-w-md"
      onCloseAutoFocus={event => {
        const format = next.current;
        next.current = null;
        if (format === null || disabled) return;
        event.preventDefault();
        if (format==="plan") onPlan?.();
        else onCreate(format);
      }}>
      <DialogHeader className="pr-6 text-left">
        <DialogTitle>What are you making?</DialogTitle>
        <DialogDescription>Choose a format to start a draft.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {formats.map(([value,label,description,Icon]) =>
          <button type="button" key={value} className="flex w-full items-center gap-4 rounded-lg p-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            onClick={()=>{next.current=value;setOpen(false);}}>
            <Icon aria-hidden className="size-5 shrink-0 text-primary"/>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span>
              <span className="block text-xs leading-5 text-muted-foreground">{description}</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden/>
          </button>)}
      </div>
      {onPlan && <Button type="button" variant="outline" className="justify-start" onClick={()=>{next.current="plan";setOpen(false);}}><CalendarPlus/>Plan a post by date</Button>}
      {ideas && <div className="flex items-center gap-3 border-t px-3 pt-2"><Lightbulb aria-hidden className="size-4 text-primary"/><WorkspaceLink view="topics">Start from a saved idea</WorkspaceLink></div>}
    </DialogContent>
  </Dialog>;
}
