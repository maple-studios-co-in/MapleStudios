"use client";

import { ImageIcon, LayoutTemplate, Palette, Type } from "lucide-react";
import type { Selection } from "./editor-shell";

export function SlideTools({ number, video, selection, editable, onSelect, onLayout }: {
  number: number;
  video: boolean;
  selection: Selection;
  editable: boolean;
  onSelect: (selection: Selection) => void;
  onLayout: () => void;
}) {
  return (
    <div role="group" aria-label={`Edit slide ${number}`} className="grid shrink-0 grid-cols-4 gap-1 border-b bg-background px-3 py-2">
      {([
        ["Text", Type, null],
        [video ? "Video" : "Picture", ImageIcon, "image"],
        ["Look", Palette, "look"],
        ["Layout", LayoutTemplate, "layout"],
      ] as const).map(([label, Icon, target]) => (
        <button key={label} type="button" disabled={target === "layout" && !editable}
          aria-pressed={target === "layout" ? undefined : selection.level !== "carousel" && (target === (selection.sub ?? null) || (target === "look" && selection.sub === "style"))}
          onClick={() => {
            if (target === "layout") onLayout();
            else onSelect({ level: "slide", part: null, sub: target });
          }}
          className="flex min-h-12 flex-col items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 aria-pressed:bg-accent aria-pressed:text-accent-foreground">
          <Icon className="size-4" aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  );
}
