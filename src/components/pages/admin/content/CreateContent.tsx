"use client";

import { workspaceTheme } from "./workspace-theme";

import { useRef, useState } from "react";
import { CalendarPlus, FileText, Lightbulb, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormatArt } from "./StudioArtwork";
import { WorkspaceLink } from "./WorkspaceLink";

const formats = [
  ["carousel", "Carousel"],
  ["reel", "Reel"],
  ["image", "Image post"],
  ["story", "Story"],
  ["text", "Text post"],
] as const;
export type QuickFormat = (typeof formats)[number][0] | "";

export function CreateContent({
  disabled,
  onCreate,
  ideas,
  onPlan,
}: {
  disabled: boolean;
  onPlan?: (format: QuickFormat) => void;
  onCreate: (format: QuickFormat) => void;
  ideas: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dated, setDated] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<QuickFormat | null>(null);
  function choose(format: QuickFormat) {
    next.current = format;
    setOpen(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) setDated(false);
        setOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button ref={trigger} disabled={disabled} className="h-10 rounded-lg">
          <Plus aria-hidden />
          Create post
        </Button>
      </DialogTrigger>
      <DialogContent
        style={workspaceTheme}
        className="maple-studio max-h-[92dvh] gap-4 overflow-auto rounded-2xl p-5 sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          const format = next.current;
          next.current = null;
          if (format === null || disabled) return;
          event.preventDefault();
          trigger.current?.focus();
          if (dated) onPlan?.(format);
          else onCreate(format);
        }}
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Create post</DialogTitle>
          <DialogDescription>
            {dated
              ? "Choose a format, then set a date and time for each platform."
              : "Choose a format to start in Studio. You can add a date later."}
          </DialogDescription>
        </DialogHeader>
        {onPlan && (
          <div
            role="group"
            aria-label="Start with"
            className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
          >
            <Button
              type="button"
              variant={dated ? "ghost" : "outline"}
              aria-pressed={!dated}
              onClick={() => setDated(false)}
            >
              <FileText />
              Draft
            </Button>
            <Button
              type="button"
              variant={dated ? "outline" : "ghost"}
              aria-pressed={dated}
              onClick={() => setDated(true)}
            >
              <CalendarPlus />
              Plan by date
            </Button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {formats.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-sm font-medium hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => choose(value)}
            >
              <span className="w-16">
                <FormatArt format={value} />
              </span>
              {label}
            </button>
          ))}
          {!dated && (
            <button
              type="button"
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-2 text-sm font-medium hover:bg-accent"
              onClick={() => choose("")}
            >
              <FileText aria-hidden className="size-8 text-muted-foreground" />
              Brief only
            </button>
          )}
        </div>
        {ideas && (
          <div className="flex items-center gap-3 border-t pt-2">
            <Lightbulb aria-hidden className="size-4 text-primary" />
            <WorkspaceLink view="saved">Start from a saved idea</WorkspaceLink>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
