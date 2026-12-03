import { cn } from "@/lib/utils";

const tones: Record<string, string> = {
  active: "bg-blue-50 text-blue-800",
  "in-progress": "bg-blue-50 text-blue-800",
  "in-review": "bg-amber-50 text-amber-900",
  blocked: "bg-red-50 text-red-800",
  "on-hold": "bg-amber-50 text-amber-900",
  done: "bg-emerald-50 text-emerald-800",
  completed: "bg-emerald-50 text-emerald-800",
  ready: "bg-violet-50 text-violet-800",
};

export function ProjectStatus({ status }: { status: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium capitalize", tones[status] || "bg-muted text-muted-foreground")}>
    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
    {status.replaceAll("-", " ")}
  </span>;
}
