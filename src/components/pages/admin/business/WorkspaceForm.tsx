"use client";
import type {
  ButtonHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import { Button } from "@/components/ui/button";
import { Badge as StatusBadge } from "@/components/ui/badge";
import { Card as Panel, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
export { Input } from "@/components/ui/input";
export { Textarea } from "@/components/ui/textarea";
export function PageHead({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {sub && (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{sub}</p>
        )}
      </div>
      {action}
    </header>
  );
}
export function Btn({
  variant,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
}) {
  return (
    <Button
      variant={variant === "primary" ? "default" : "outline"}
      {...props}
    />
  );
}
export function Card({ children }: { children: ReactNode }) {
  return (
    <Panel>
      <CardContent>{children}</CardContent>
    </Panel>
  );
}
export function Badge({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "live" | "neutral";
}) {
  return (
    <StatusBadge variant={tone === "live" ? "default" : "secondary"}>
      {children}
    </StatusBadge>
  );
}
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      {label}
      {children}
      {hint && (
        <span className="text-xs font-normal text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}
export function Select({
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  options: { value: string; label: string; disabled?: boolean }[];
}) {
  return (
    <select
      {...props}
      className={
        "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs " +
        (props.className || "")
      }
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
export function Modal({
  title,
  children,
  onClose,
  className,
}: {
  className?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className={"max-h-[85dvh] overflow-y-auto " + (className || "")}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
