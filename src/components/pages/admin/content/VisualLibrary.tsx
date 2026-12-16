"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { statuses } from "./api";
import { CreativeThumb, type Row } from "./views";
import { FormatArt } from "./StudioArtwork";
import { formatOptions } from "./DeliveryControls";
import { PlatformLogo } from "./PlatformLogo";

export function VisualLibrary({ rows, onOpen }: { rows: Row[]; onOpen: (row: Row) => void }) {
  const [count, show] = useState(16);
  return (
    <section aria-label="Creative gallery" className="space-y-4">
      <ul className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 lg:grid-cols-4">
        {rows.slice(0, count).map(({ item, variant }) => (
          <li className="min-w-0" key={item.id + variant?.channel}>
            <button
              className="group w-full rounded-xl text-left focus-visible:outline-2"
              onClick={() => onOpen({ item, variant })}
            >
              <span className="relative flex aspect-[6/5] items-center justify-center overflow-hidden rounded-xl border bg-muted/60 group-hover:border-primary">
                {item.format === "carousel" ? (
                  <CreativeThumb
                    row={{ item, variant }}
                    className="h-[89%] shadow-sm motion-safe:transition-transform group-hover:scale-105"
                  />
                ) : (
                  <span className="block w-1/3">
                    <FormatArt format={item.format} />
                  </span>
                )}
                <span className="absolute bottom-2 left-2 rounded-md border bg-white/95 px-2 py-1 text-[11px] font-medium">
                  {formatOptions.find((f) => f.value === item.format)?.label ?? "Brief"}
                </span>
              </span>
              <span className="mt-2 block truncate text-sm font-semibold">{item.title}</span>
              <span className="block text-xs leading-5 text-muted-foreground">
                {variant ? <><PlatformLogo channel={variant.channel} /> · {statuses[variant.status]}</> : "Choose a platform"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > count && (
        <Button variant="outline" onClick={() => show((n) => n + 16)}>
          Show more
        </Button>
      )}
    </section>
  );
}
