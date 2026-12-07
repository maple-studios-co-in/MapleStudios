"use client";

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowRight, CheckCheck, FileText, Image, PenLine, Send } from 'lucide-react';
import type { CreativeStage } from './creative-flow';

export const creativeStages = [
  { id: 'brief', label: 'Brief', description: 'Set the direction and references.', action: 'Open brief', icon: FileText },
  { id: 'script', label: 'Script', description: 'Write the script and caption for this platform.', action: 'Write copy', icon: PenLine },
  { id: 'design', label: 'Design', description: 'Create visuals or attach finished assets.', action: 'Open design', icon: Image },
  { id: 'review', label: 'Review', description: 'Review the saved version before approval.', action: 'Open review', icon: CheckCheck },
  { id: 'publish', label: 'Publish', description: 'Schedule approved content or record a live post.', action: 'Open publishing', icon: Send },
] as const;

export default function CreativeFlow({ value, facts, onChange, disabled = false, compact = false }: {
  value: CreativeStage | null;
  facts: Record<CreativeStage, string>;
  onChange: (stage: CreativeStage) => void;
  disabled?: boolean;
  /** A slimmer strip for the item view, where the work itself should have the room. */
  compact?: boolean;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const strip = useRef<HTMLElement | null>(null);
  // On narrow screens the stages scroll sideways; keep the current stage in view
  // without moving the page itself (scrollIntoView would also scroll vertically).
  useEffect(() => {
    const nav = strip.current;
    const index = creativeStages.findIndex(stage => stage.id === value);
    const button = index < 0 ? null : buttons.current[index];
    if (!nav || !button || nav.scrollWidth <= nav.clientWidth) return;
    const navBox = nav.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    const centred = nav.scrollLeft + box.left - navBox.left - (nav.clientWidth - box.width) / 2;
    nav.scrollLeft = Math.max(0, Math.min(centred, nav.scrollWidth - nav.clientWidth));
  }, [value]);
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % creativeStages.length
      : event.key === 'ArrowLeft' ? (index + creativeStages.length - 1) % creativeStages.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? creativeStages.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    buttons.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return <nav ref={strip} aria-label="Creative stages" className={`min-w-0 overflow-x-auto rounded-xl border bg-card ${compact ? 'p-1' : 'p-1.5'}`}>
    <ol className={`flex items-stretch gap-1 ${compact ? 'min-w-[520px] max-sm:min-w-[640px]' : 'min-w-[590px]'}`}>
      {creativeStages.map(({ id, label, icon: Icon }, index) => <li key={id} className="flex min-w-0 flex-1 items-center">
        <button ref={node => { buttons.current[index] = node; }} type="button" disabled={disabled}
          onClick={() => onChange(id)} onKeyDown={event => moveFocus(event, index)}
          aria-current={value === id ? 'step' : undefined}
          className={`flex h-full w-full min-w-0 flex-col items-start justify-center rounded-lg text-left ${compact ? 'px-2.5' : 'px-3'} ${compact ? 'min-h-11 gap-0.5 py-1.5' : 'min-h-20 gap-1.5 py-2.5'} transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px] disabled:opacity-50 ${value === id ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}`}>
          <span className="flex items-center gap-2 text-sm font-semibold"><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</span>
          <span className={`${compact ? 'line-clamp-2 max-w-full text-[11px] leading-[1.25]' : 'text-xs leading-4'} ${value === id ? 'text-accent-foreground' : 'text-muted-foreground'}`}>{facts[id]}</span>
        </button>
        {index < creativeStages.length - 1 && <ArrowRight className="mx-1 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </li>)}
    </ol>
  </nav>;
}
