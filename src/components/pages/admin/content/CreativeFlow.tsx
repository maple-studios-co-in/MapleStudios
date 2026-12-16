"use client";

import { useRef, type KeyboardEvent } from 'react';
import { ArrowRight, CheckCheck, FileText, Image, PenLine, Send } from 'lucide-react';
import type { CreativeStage } from './creative-flow';

export const creativeStages = [
  { id: 'brief', label: 'Brief', description: 'Set the direction and references.', action: 'Open brief', icon: FileText },
  { id: 'script', label: 'Copy', description: 'Write the script and caption for this platform.', action: 'Write copy', icon: PenLine },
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
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % creativeStages.length
      : event.key === 'ArrowLeft' ? (index + creativeStages.length - 1) % creativeStages.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? creativeStages.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    buttons.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return <nav aria-label="Creative stages" className={`min-w-0  rounded-xl border bg-card ${compact ? 'p-1' : 'p-1.5'}`}>
    <ol className="flex items-stretch gap-1">
      {creativeStages.map(({ id, label, icon: Icon }, index) => <li key={id} className="flex min-w-0 flex-1 items-center">
        <button ref={node => { buttons.current[index] = node; }} type="button" disabled={disabled}
          onClick={() => onChange(id)} onKeyDown={event => moveFocus(event, index)}
          aria-current={value === id ? 'step' : undefined}
          className={`flex h-full w-full min-w-0 flex-col items-start justify-center max-lg:items-center max-lg:px-0 rounded-lg text-left ${compact ? 'px-2.5' : 'px-3'} ${compact ? 'min-h-11 gap-0.5 py-1.5' : 'min-h-20 gap-1.5 py-2.5'} transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px] disabled:opacity-50 ${value === id ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}`}>
          <span className="flex items-center gap-2 text-sm font-semibold max-lg:flex-col max-lg:gap-1 max-lg:text-[11px]"><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</span>
          <span className={`max-lg:hidden ${compact ? 'line-clamp-2 max-w-full text-[11px] leading-[1.25]' : 'text-xs leading-4'} ${value === id ? 'text-accent-foreground' : 'text-muted-foreground'}`}>{facts[id]}</span>
        </button>
        {index < creativeStages.length - 1 && <ArrowRight className="max-lg:hidden mx-1 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </li>)}
    </ol>
  </nav>;
}
