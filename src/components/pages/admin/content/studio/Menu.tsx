"use client";

import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { cn } from "@/lib/utils";
import { surface, useEditorTheme } from "./editor-theme";

/**
 * The editor's menus: the title menu, the split button, a slide's "more" and the scope chip. Built on
 * the Radix menu the app already ships, drawn on the editor's own surface because a menu opens outside
 * the editor's root. Every item is at least 40px tall at phone width. The item under the pointer or the
 * arrow keys is marked by a bar in the selection colour as well as a tint, because a tint alone is faint on a dark menu.
 */
export function Menu({ trigger, children, align = "start", side, label }: { trigger: ReactNode; children: ReactNode; align?: "start" | "center" | "end"; side?: "top" | "bottom"; label?: string }) {
  const theme = useEditorTheme();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align} side={side} sideOffset={6} collisionPadding={8} aria-label={label} style={surface(theme)}
          className="maple-workspace maple-studio z-50 max-h-[min(70dvh,var(--radix-dropdown-menu-content-available-height))] min-w-52 max-w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border bg-popover p-1 text-sm text-popover-foreground shadow-lg outline-none"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const itemClass = "flex min-h-8 cursor-default select-none items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-[var(--studio-hover,var(--accent))] data-[highlighted]:text-accent-foreground data-[highlighted]:shadow-[inset_2px_0_0_var(--studio-select,var(--primary))] max-sm:min-h-10 [&_svg]:size-4 [&_svg]:shrink-0";

export function MenuItem({ className, children, hint, ...props }: ComponentProps<typeof DropdownMenu.Item> & { hint?: ReactNode }) {
  return (
    <DropdownMenu.Item className={cn(itemClass, className)} {...props}>
      {children}
      {hint && <span className="ml-auto pl-3 text-xs text-muted-foreground">{hint}</span>}
    </DropdownMenu.Item>
  );
}
/** One of a set, with a tick on the chosen one. */
export function MenuChoice({ chosen, children, hint, ...props }: ComponentProps<typeof DropdownMenu.Item> & { chosen: boolean; hint?: ReactNode }) {
  return (
    <DropdownMenu.Item role="menuitemradio" aria-checked={chosen} className={cn(itemClass, chosen && "font-medium")} {...props}>
      <span className="flex size-4 items-center justify-center">{chosen && <Check aria-hidden="true" />}</span>
      {children}
      {hint && <span className="ml-auto max-w-40 truncate pl-3 text-xs font-normal text-muted-foreground">{hint}</span>}
    </DropdownMenu.Item>
  );
}
export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{children}</DropdownMenu.Label>;
}
export function MenuSeparator() {
  return <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />;
}
