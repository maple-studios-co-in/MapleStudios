import { cn } from "@/lib/utils";
import { priorities, statusLabel, type Priority, type TaskStatus } from "./task-logic";

const ink: Record<TaskStatus, string> = { backlog: "#8a8086", ready: "#6f6670", "in-progress": "#2c6cb0", blocked: "#bf3b2f", "in-review": "#b87514", done: "#2d8058" };
/** How far along a task is, readable without colour: a dashed ring fills up towards a tick. */
export function StatusGlyph({ status, size = 16, label }: { status: TaskStatus; size?: number; label?: boolean }) {
  const c = ink[status], slice = status === "in-progress" ? 0.5 : status === "in-review" ? 0.78 : 0, length = 2 * Math.PI * 2.75;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className="shrink-0" role={label ? "img" : undefined} aria-label={label ? statusLabel(status) : undefined} aria-hidden={label ? undefined : true}>
      {status === "done" ? <><circle cx="8" cy="8" r="7" fill={c} /><path d="m4.9 8.2 2.1 2.1 4.1-4.4" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></>
        : status === "blocked" ? <><circle cx="8" cy="8" r="7" fill={c} /><path d="M4.9 8h6.2" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></>
        : <><circle cx="8" cy="8" r="6.2" fill="none" stroke={c} strokeWidth="1.6" strokeDasharray={status === "backlog" ? "2.1 1.8" : undefined} />
            {slice ? <circle cx="8" cy="8" r="2.75" fill="none" stroke={c} strokeWidth="4" strokeDasharray={`${slice * length} ${length}`} transform="rotate(-90 8 8)" /> : null}</>}
    </svg>
  );
}

export function PriorityGlyph({ priority, size = 14 }: { priority: Priority; size?: number }) {
  const label = priorities.find((p) => p.id === priority)?.label + " priority";
  if (priority === "urgent") return <svg width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={label} className="shrink-0"><rect width="14" height="14" rx="3.5" fill="#bf3b2f" /><path d="M7 3.2v4.6M7 10.4v.2" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></svg>;
  const on = priority === "high" ? 3 : priority === "normal" ? 2 : 1;
  return <svg width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={label} className="shrink-0">{[0, 1, 2].map((i) => <rect key={i} x={1.5 + i * 4} y={9 - i * 3} width="3" height={4 + i * 3} rx="1" fill="#6f6670" opacity={i < on ? 1 : 0.25} />)}</svg>;
}

const tints = ["#f3d9d3 #7c2a1e", "#dce6f4 #274f82", "#e0ead9 #3a5a25", "#f3e4c6 #74500d", "#e7dcf0 #593a78", "#d5e9e8 #1f5956", "#f4d8e2 #842b40", "#e4e0db #514840"];
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
/** A person keeps one colour everywhere, taken from who they are and not from their place in a list. */
export function Avatar({ person, size = 24, className }: { person?: { id: string; name: string }; size?: number; className?: string }) {
  if (!person) return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.3 }} className={cn("inline-block shrink-0 border border-dashed border-[#b9afb5]", className)} />;
  const [bg, fg] = tints[[...person.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % tints.length].split(" ");
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.3, background: bg, color: fg, fontSize: Math.max(9, size * 0.4) }} className={cn("inline-flex shrink-0 select-none items-center justify-center font-semibold leading-none", className)}>{initials(person.name)}</span>;
}
