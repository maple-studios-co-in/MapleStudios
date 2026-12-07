"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ImageChoice, ImageQuality, ImageSize } from "../carousel-brief";
import { imageQualities, imageSizes } from "./image-options";
import { selectClass } from "./types";

/** Size and quality of generated illustrations. Both change what is held, so changing either needs a fresh estimate. */
export function ImageChoiceFields({ value, disabled, onChange, className }: {
  value: ImageChoice;
  disabled?: boolean;
  onChange: (patch: Partial<ImageChoice>) => void;
  className?: string;
}) {
  const field = useId();
  return (
    <fieldset disabled={disabled} className={cn("@container min-w-0", className)}>
      <legend className="sr-only">Illustration size and quality</legend>
      {/* Side by side in a dialog, stacked in the narrow inspector, so neither choice is cut off. */}
      <div className="grid gap-3 @sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={`${field}-size`}>Illustration size</Label>
        <select id={`${field}-size`} className={selectClass} value={value.imageSize} onChange={(event) => onChange({ imageSize: event.target.value as ImageSize })}>
          {imageSizes.map((size) => <option key={size.id} value={size.id}>{size.label} · {size.pixels}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${field}-quality`}>Illustration quality</Label>
        <select id={`${field}-quality`} className={selectClass} value={value.imageQuality} onChange={(event) => onChange({ imageQuality: event.target.value as ImageQuality })}>
          {imageQualities.map((quality) => <option key={quality.id} value={quality.id}>{quality.label}</option>)}
        </select>
      </div>
      </div>
    </fieldset>
  );
}
