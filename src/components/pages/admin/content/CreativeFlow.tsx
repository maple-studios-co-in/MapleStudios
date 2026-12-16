"use client";

import { useRef, type KeyboardEvent } from 'react';
import { CheckCheck, FileText, Image, PenLine, Send } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CreativeStage } from './creative-flow';

export const creativeStages = [
  { id: 'brief', label: 'Brief', description: 'Set the direction and references.', action: 'Open brief', icon: FileText },
  { id: 'script', label: 'Copy', description: 'Write the script and caption for this platform.', action: 'Write copy', icon: PenLine },
  { id: 'design', label: 'Design', description: 'Create visuals or attach finished assets.', action: 'Open design', icon: Image },
  { id: 'review', label: 'Review', description: 'Review the saved version before approval.', action: 'Open review', icon: CheckCheck },
  { id: 'publish', label: 'Publish', description: 'Schedule approved content or record a live post.', action: 'Open publishing', icon: Send },
] as const;

/** The steps of a post, from top to bottom, beside the work. The narrow form keeps a label under each icon, so no step has to be guessed. */
export default function CreativeFlow({ value, facts, onChange, disabled = false, narrow = false, className }: {
  value: CreativeStage | null;
  facts: Partial<Record<string, string>>;
  onChange: (stage: CreativeStage) => void;
  disabled?: boolean;
  /** Always narrow, for an editor that needs the width. Otherwise only a small screen is. */
  narrow?: boolean;
  className?: string;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowDown' ? (index + 1) % creativeStages.length
      : event.key === 'ArrowUp' ? (index + creativeStages.length - 1) % creativeStages.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? creativeStages.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
  }
  return <nav aria-label="Steps of this post" className={cn('min-w-0', className)}>
    <ol className="flex flex-col gap-1">
      {creativeStages.map(({ id, label, icon: Icon }, index) => <li key={id} className="relative">
        {/* A thin line joins the steps, so they read as one path. */}
        {index < creativeStages.length - 1 && !narrow && <span aria-hidden="true" className="absolute top-10 bottom-[-0.75rem] left-[1.15rem] w-px bg-border max-sm:hidden" />}
        <button ref={node => { buttons.current[index] = node; }} type="button" disabled={disabled}
          onClick={() => onChange(id)} onKeyDown={event => moveFocus(event, index)} title={facts[id] ? `${label}: ${facts[id]}` : label}
          aria-current={value === id ? 'step' : undefined}
          className={cn('relative flex w-full min-w-0 rounded-lg transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50',
            'flex-col items-center gap-1 px-0.5 py-2', !narrow && 'sm:flex-row sm:items-start sm:gap-2.5 sm:px-2.5 sm:py-2 sm:text-left',
            value === id ? 'bg-accent text-accent-foreground' : 'hover:bg-muted')}>
          <Icon aria-hidden="true" className={cn('size-4 shrink-0', !narrow && 'sm:mt-0.5')} />
          <span className="min-w-0 max-w-full">
            <span className={cn('block text-[11px] leading-4 font-semibold', !narrow && 'sm:text-sm sm:leading-5')}>{label}</span>
            <span className={cn('hidden text-[11px] leading-[1.3]', !narrow && 'sm:block', value === id ? 'text-accent-foreground' : 'text-muted-foreground')}>{facts[id]}</span>
          </span>
        </button>
      </li>)}
    </ol>
  </nav>;
}
