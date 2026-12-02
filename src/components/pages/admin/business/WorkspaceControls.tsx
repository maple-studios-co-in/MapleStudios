"use client";
import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import type { Membership, Person } from "./api";

export function Choice({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value || "__empty"}
        disabled={disabled}
        onValueChange={(v) => onChange(v === "__empty" ? "" : v)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value || "__empty"}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function FormField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
export function Roles({
  people,
  value,
  onChange,
}: {
  people: Person[];
  value: Membership[];
  onChange: (v: Membership[]) => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <h3 className="font-semibold">Project team</h3>
        <p className="text-sm text-muted-foreground">
          Team membership works alongside the permissions assigned in Settings.
        </p>
        {people.length === 0 && (
          <p className="text-sm">No active teammates available.</p>
        )}
        {people.map((p) => (
          <Choice
            key={p.id}
            label={p.name}
            value={value.find((m) => m.userId === p.id)?.role || ""}
            options={[
              { value: "", label: "Outside project" },
              ...["lead", "contributor", "viewer"].map((value) => ({
                value,
                label: value[0].toUpperCase() + value.slice(1),
              })),
            ]}
            onChange={(role) =>
              onChange([
                ...value.filter((m) => m.userId !== p.id),
                ...(role
                  ? [{ userId: p.id, role: role as Membership["role"] }]
                  : []),
              ])
            }
          />
        ))}
      </CardContent>
    </Card>
  );
}
