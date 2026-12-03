import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function WorkspaceEmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  className?: string;
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-dashed bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <Icon
        className="mx-auto mb-3 size-6 text-muted-foreground"
        aria-hidden="true"
      />
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
