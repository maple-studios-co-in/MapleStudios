"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { contentApi } from "../api";
import { message } from "../../business/api";
import type { Job, Slide } from "./types";

type Rule = { id: string; text: string; status: "active" | "suspended" | "proposed" };
type Settings = {
  revision: number;
  profile: { learningEnabled: boolean; brand: { name: string } };
  guidance: Rule[];
  capabilities: Record<string, boolean>;
};

export function BrandMemory({
  projectId,
  job,
  slides,
  changed,
}: {
  projectId: string;
  job: Job;
  slides: Slide[];
  changed: () => void;
}) {
  const [settings, setSettings] = useState<Settings>(),
    [pending, setPending] = useState(false),
    [status, setStatus] = useState("");
  const [text, edit] = useState("");
  const base = "/projects/" + projectId + "/creative-settings";
  const sample = slides.find((s) => s.type !== "video" && !s.locked && s.heading.trim());
  const look = sample?.layers?.treatment;
  const angle = job.options?.direction;
  const ideas = [
    sample &&
      "Use opening lines with the rhythm of “" + sample.heading + "”. Adapt the wording and topic to each new brief.",
    look &&
      "Use " +
        look +
        " styling for the " +
        (sample?.font === "serif" ? "serif" : "sans serif") +
        " headline, aligned " +
        sample?.layers?.align +
        ".",
    angle &&
      "Prefer the " +
        angle.replace("-", " ") +
        " direction when the brief fits. Choose a different structure when the story needs it.",
    job.options?.productMode === "place" &&
      "Stage the original product on a quiet surface with uncluttered space for copy.",
  ].filter((v): v is string => !!v);
  async function run(action: "load" | "propose" | "active" | "suspended", rule?: Rule) {
    setPending(true);
    setStatus("");
    try {
      const result =
        action === "load"
          ? await contentApi<Settings>(base)
          : action === "propose"
            ? await contentApi<Settings>(base + "/guidance", "POST", {
                revision: settings!.revision,
                text: text.trim(),
                reason: "Designer feedback on an applied carousel.",
              })
            : await contentApi<Settings>(base + "/guidance/" + rule!.id + "/decision", "POST", {
                revision: settings!.revision,
                status: action,
              });
      setSettings(result);
      if (action !== "load") {
        changed();
        edit("");
        setStatus(
          action === "propose"
            ? "Proposed for review."
            : action === "active"
              ? "Approved for future drafts."
              : "Preference suspended.",
        );
      }
    } catch (e) {
      setStatus(message(e));
      setSettings(undefined);
    } finally {
      setPending(false);
    }
  }
  return (
    <details
      className="rounded-lg border p-3 text-sm"
      onToggle={(e) => {
        if (e.currentTarget.open && !settings && !pending) void run("load");
      }}
    >
      <summary className="cursor-pointer font-medium">Remember feedback for this brand</summary>
      <div className="mt-3 space-y-3">
        {settings && (
          <fieldset disabled={pending} className="min-w-0 space-y-3">
            <p className="text-xs leading-5 text-muted-foreground">
              {settings.profile.brand.name} ·{" "}
              {settings.profile.learningEnabled
                ? "Approved preferences guide future plans and drafts."
                : "Learning is off. Enable it in creative settings to use approved preferences."}{" "}
              Changes require a fresh cost check.
            </p>
            {settings.capabilities["learning.propose"] && (
              <>
                <div className="space-y-1.5">
                  {ideas.map((idea) => (
                    <button
                      type="button"
                      key={idea}
                      onClick={() => edit(idea)}
                      className="block w-full rounded-md bg-muted p-2 text-left text-xs leading-5 hover:underline"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
                <label className="grid gap-1.5">
                  What should the team keep or change?
                  <Textarea
                    maxLength={600}
                    value={text}
                    onChange={(e) => edit(e.target.value)}
                    placeholder="Keep the product on the right and avoid a generic last slide."
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    text.trim().length < 5 ||
                    settings.guidance.some((r) => r.status !== "suspended" && r.text === text.trim())
                  }
                  onClick={() => void run("propose")}
                >
                  Propose preference
                </Button>
              </>
            )}
            {settings.guidance
              .filter((r) => r.status !== "suspended")
              .map((rule) => (
                <div key={rule.id} className="space-y-2 border-t pt-2 text-xs">
                  <p className="font-medium">{rule.status === "active" ? "Approved" : "Awaiting review"}</p>
                  <p className="break-words">{rule.text}</p>
                  {settings.capabilities["learning.activate"] && (
                    <div className="flex flex-wrap gap-2">
                      {rule.status === "proposed" && (
                        <Button size="sm" type="button" onClick={() => void run("active", rule)}>
                          Approve
                        </Button>
                      )}
                      <Button variant="outline" size="sm" type="button" onClick={() => void run("suspended", rule)}>
                        {rule.status === "active" ? "Suspend" : "Dismiss"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
          </fieldset>
        )}
        <p role="status" className="text-xs">
          {pending ? "Working…" : status}
        </p>
        {!pending && !settings && status && (
          <Button type="button" variant="outline" onClick={() => void run("load")}>
            Reload preferences
          </Button>
        )}
      </div>
    </details>
  );
}
