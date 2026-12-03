"use client";

import {useCreativeDirty} from './creative-edit-context';
import { useCallback, useEffect, useId, useState } from "react";
import { ImagePlus, KeyRound, RefreshCw, Save } from "lucide-react";
import { useAdmin } from "../AdminShell";
import { contentApi } from "../content/api";
import { message } from "../business/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";

type Settings = {
  revision: number;
  imageEnabled: boolean;
  imageModel: string;
  openaiConfigured: boolean;
  keySource: "settings" | "server" | "none";
  models: string[];
  imageReservationMicros: number;
  quality: string;
  size: string;
};
export default function ContentStudioSettings() {
  const { account } = useAdmin();
  return account?.role === "owner" ? <OwnerStudioSettings /> : null;
}
function OwnerStudioSettings() {
  const field = useId();
  const [saved, setSaved] = useState<Settings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty =
    !!saved &&
    (enabled !== saved.imageEnabled ||
      model !== saved.imageModel ||
      !!key ||
      clearKey);
  useCreativeDirty("image-settings",dirty);
  const accept = useCallback((value: Settings) => {
    setSaved(value);
    setEnabled(value.imageEnabled);
    setModel(value.imageModel);
    setKey("");
    setClearKey(false);
  }, []);
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      accept(await contentApi<Settings>("/studio/settings"));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, [accept]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!saved) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      accept(
        await contentApi<Settings>("/studio/settings", "PUT", {
          revision: saved.revision,
          imageEnabled: enabled,
          imageModel: model,
          ...(key.trim() ? { openaiKey: key.trim() } : {}),
          ...(clearKey ? { clearKey: true } : {}),
        }),
      );
      setNotice(
        "Image settings saved. Generation starts only from an explicit studio request.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="maple-workspace maple-studio studio-canvas mt-6 space-y-5"
      aria-labelledby={`${field}-title`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id={`${field}-title`}
            className="flex items-center gap-2 text-xl font-semibold tracking-tight"
          >
            <ImagePlus className="size-5 text-primary" aria-hidden="true" />
            Carousel image generation
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Owner-managed OpenAI credentials and image models for the content
            studio.
          </p>
        </div>
        <Badge variant={saved?.imageEnabled ? "secondary" : "outline"}>
          {saved?.imageEnabled ? "Enabled" : "Disabled"}
        </Badge>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-accent p-3 text-sm text-accent-foreground"
        >
          {notice}
        </p>
      )}
      {!saved ? (
        error ? (
          <Button variant="outline" disabled={busy} onClick={() => void load()}>
            Retry loading settings
          </Button>
        ) : (
          <div role="status" aria-label="Loading image generation settings">
            <Skeleton className="h-32" />
          </div>
        )
      ) : (
        <form onSubmit={save} className="space-y-5">
          <fieldset disabled={busy} className="space-y-5">
            <Label className="items-start rounded-lg border bg-card p-4">
              <Checkbox
                checked={enabled}
                onCheckedChange={(value) => setEnabled(value === true)}
              />
              <span>
                <span className="block text-sm font-medium">
                  Enable image generation
                </span>
                <span className="mt-1 block text-xs font-normal leading-5 text-muted-foreground">
                  Disabled by default. Enabling does not generate images or
                  start paid requests.
                </span>
              </span>
            </Label>
            <div className="grid items-start gap-5 md:grid-cols-2">
              <div className="space-y-3">
                <Label htmlFor={`${field}-model`}>Image model</Label>
                <select
                  id={`${field}-model`}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {saved.models.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-5 text-muted-foreground">
                  Provider image: {saved.size}, {saved.quality} quality. The
                  studio composes text and media into a 1080 × 1350 slide.
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  Conservative reservation:{" "}
                  {new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: "USD",
                  }).format(saved.imageReservationMicros / 1_000_000)}{" "}
                  per image. Image requests share the existing project per-run,
                  daily and monthly generation caps.
                </p>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor={`${field}-key`}>
                    <KeyRound className="size-4" aria-hidden="true" />
                    OpenAI API key
                  </Label>
                  <Badge variant="outline">
                    {saved.openaiConfigured
                      ? saved.keySource === "settings"
                        ? "Saved in Settings"
                        : "Configured on server"
                      : "Not configured"}
                  </Badge>
                </div>
                <Input
                  id={`${field}-key`}
                  type="password"
                  autoComplete="new-password"
                  value={key}
                  minLength={20}
                  maxLength={512}
                  placeholder={
                    saved.openaiConfigured
                      ? "Enter a replacement key"
                      : "Enter your OpenAI API key"
                  }
                  disabled={clearKey}
                  onChange={(e) => setKey(e.target.value)}
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  Enter your own key. Saved credentials are encrypted and never
                  returned to this form. Leave blank to retain the current key.
                </p>
                {saved.keySource === "settings" && (
                  <Label className="items-start text-xs leading-5">
                    <Checkbox
                      checked={clearKey}
                      onCheckedChange={(value) => {
                        setClearKey(value === true);
                        if (value === true) setKey("");
                      }}
                    />
                    Remove the saved key. A configured server key remains
                    available as a fallback.
                  </Label>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button type="submit" disabled={busy || !dirty}>
                <Save className="size-4" aria-hidden="true" />
                {busy ? "Saving…" : "Save image settings"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm("Discard unsaved image settings and reload?")
                  ) {
                    setNotice("");
                    void load();
                  }
                }}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Reload
              </Button>
              <span className="text-xs text-muted-foreground">
                Storyboard text uses the project’s existing text provider and
                model.
              </span>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
