"use client";

import { createContext, useContext } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { asOffer, choices, toggleOffer, type Offer } from "./offers";

export const Offers = createContext<Offer[]>([]);
export const useOffers = () => useContext(Offers);

export default function OfferPicker({ tags, onChange, className }: { tags: string[]; onChange: (tags: string[]) => void; className?: string }) {
  const list = useOffers();
  return (
    <div className={cn("grid gap-3", className)}>
      {choices(list, tags).map(({ id, label, items }) => (
        <div key={id} role="group" aria-label={label}>
          <p className="mb-1.5 text-sm text-muted-foreground">{label}</p>
          <div className="flex flex-wrap gap-1.5">
            {items.map(({ name }) => {
              const on = tags.some((t) => asOffer(t, list) === name);
              return <button key={name} type="button" aria-pressed={on} onClick={() => onChange(toggleOffer(tags, name))} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-8", on ? "border-ring bg-accent font-medium text-accent-foreground" : "border-input bg-background hover:bg-muted")}>{on ? <Check className="size-3.5" aria-hidden="true" /> : null}{name}</button>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
export function OfferTags({ tags }: { tags: string[] }) {
  const list = useOffers(), on = tags.flatMap((t) => asOffer(t, list) ?? []), shown = on.slice(0, 3);
  if (!on.length) return null;
  return <span className="flex flex-wrap gap-1">{shown.map((t) => <span key={t} className="whitespace-nowrap rounded-md bg-[#f1edef] px-1.5 py-0.5 text-xs text-[#5c5358]">{t}</span>)}{on.length > 3 ? <span className="px-0.5 py-0.5 text-xs text-muted-foreground">+{on.length - 3}<span className="sr-only"> more offers</span></span> : null}</span>;
}
