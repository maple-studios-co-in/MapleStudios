import { BrandDirection } from "../BrandDirection";
import type { Identity } from "../brand-identity";
import { useId } from "react";
import type { Direction } from "../carousel-brief";
import type { StyleSample } from "./picker-data";

const directions = [
  ["field-guide", "Field guide", "Alternate pictures with bold instructions.", ["scene", "number", "detail"]],
  ["photo-essay", "Photo essay", "Tell a story with pictures and quiet captions.", ["detail", "scene", "detail"]],
  ["bold-type", "Bold type", "Lead with big statements and colour.", ["title", "number", "title"]],
] as const;

export function DirectionPicker({
  identity,
  value,
  sample,
  disabled,
  pictures,
  onChoose,
}: {
  identity?: Identity;
  value?: Direction;
  sample?: StyleSample;
  disabled: boolean;
  pictures: number;
  onChoose: (value: Direction) => void;
}) {
  const group = useId();
  const paper = sample?.background ?? "#fff4dd";
  const ink = sample?.textColor ?? "#112e41";
  const accent = sample?.accent ?? "#24779b";
  return (
    <fieldset disabled={disabled}>
      <legend className="font-semibold text-sm">Choose a visual direction</legend>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">
        {identity
          ? "Your brand brief suggests a starting point. Choose the direction for this draft."
          : pictures
            ? "These sketches show the rhythm. Your picture count stays the same."
            : "Type only. Add pictures below to include photography."}
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {directions.map(([key, label, description, panels]) => (
          <label
            key={key}
            className="grid cursor-pointer grid-cols-[32%_1fr] items-center gap-3 rounded-xl border p-2 has-[:checked]:border-[var(--studio-select)] has-[:checked]:ring-1 has-[:checked]:ring-[var(--studio-select)] has-[:focus-visible]:outline-2 sm:flex sm:flex-col sm:items-stretch sm:p-3"
          >
            {identity && sample ? (
              <span className="mx-auto block w-full max-w-36">
                <BrandDirection
                  kind={key}
                  name={sample.footer || sample.heading}
                  paper={paper}
                  ink={ink}
                  accent={accent}
                  font={sample.font}
                />
              </span>
            ) : (
              <span aria-hidden className="grid grid-cols-3 gap-1">
                {panels.map((kind, i) => {
                  const photo = pictures && (kind === "scene" || kind === "detail");
                  const reverse = kind === "number" || (key === "photo-essay" && i !== 1);
                  return (
                    <svg
                      key={i}
                      viewBox="0 0 48 60"
                      className="w-full rounded"
                      style={{
                        background: reverse ? ink : paper,
                        color: reverse ? paper : ink,
                        fontFamily: sample?.font === "serif" ? "Georgia,serif" : "inherit",
                      }}
                      fill="currentColor"
                    >
                      {photo ? (
                        <>
                          <circle cx={i ? 16 : 32} cy="17" r={kind === "detail" ? 15 : 7} fill={accent} />
                          <path d={kind === "detail" ? "M0 31Q39 12 48 32V60H0Z" : "M0 32L15 20L48 46V60H0Z"} />
                          <path d="M0 44L31 27L48 33V60H0Z" fill={accent} />
                          <path d="M5 50H36M5 54H25" stroke={paper} strokeWidth={key === "photo-essay" ? 1 : 2} />
                        </>
                      ) : (
                        <>
                          <text x="4" y="29" fontSize={key === "bold-type" ? 28 : 22} fontWeight="800">
                            {kind === "number" ? "02" : "Aa"}
                          </text>
                          <path d="M5 38H42M5 44H32" stroke="currentColor" strokeWidth={key === "bold-type" ? 5 : 2} />
                        </>
                      )}
                    </svg>
                  );
                })}
              </span>
            )}
            <span>
              <span className="flex items-center gap-2 text-sm font-medium">
                <input
                  className="size-4 accent-[var(--studio-select)]"
                  type="radio"
                  required
                  name={group}
                  value={key}
                  checked={value === key}
                  onChange={() => onChoose(key)}
                />
                {label}
              </span>
              <span className="mt-1 block text-xs leading-4 text-muted-foreground">
                {identity?.routes[key] ?? description}
              </span>
              {identity?.preferred === key && (
                <span className="mt-2 block text-xs font-semibold">Brand preference</span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
