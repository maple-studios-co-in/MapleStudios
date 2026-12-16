"use client";

import { Camera, LayoutTemplate, PenLine, ScanEye, ClipboardCheck, Compass } from "lucide-react";
import type { Job } from "./types";
import { PlatformLogo } from "../PlatformLogo";

const team = [
  { name: "Fact checker", icon: ClipboardCheck },
  { name: "Editorial director", icon: Compass },
  { name: "Copywriter", icon: PenLine },
  { name: "Art director", icon: Camera },
  { name: "Designer", icon: LayoutTemplate },
  { name: "Design critic", icon: ScanEye },
] as const;

/** The same order before confirmation, in progress and after applying the deck. */
export function CreativeTeam({ slides, pictures, job }: { slides: number; pictures: number; job?: Job }) {
  const channel = job?.options?.agentChannel;
  const tasks = [
    "Checks claims against your sources.",
    "Pitches three hooks and selects one for your script.",
    `Writes and checks ${slides} slides.`,
    pictures ? `Plans ${pictures} ${pictures === 1 ? "picture" : "pictures"}.` : "Sets a type-only direction.",
    "Places text, photos and line drawings.",
    "Reviews a rendered preview and adjusts the design.",
  ];
  const active = job?.state === "running";
  return (
    <div className="space-y-2 rounded-xl bg-muted/60 p-3 text-sm">
      {channel && <h5 className="font-semibold"><PlatformLogo channel={channel} /> · Creative team</h5>}
      <ol className={job?.notes ? "space-y-3" : "grid gap-3 sm:grid-cols-3"}>
        {team.map(({ name, icon: Icon }, index) => {
          const current = active && (job?.progress?.stage === name || (name === "Copywriter" && job?.progress?.stage === "Evidence review"));
          const complete = job?.steps?.some(step => step.stage === name && step.state === "complete");
          const note = job?.notes?.decisions.filter(line => line.startsWith(name+" · ") || (name==="Editorial director" && /^(Concept |Alternatives · )/.test(line)) || (name==="Art director" && line.startsWith("Shoot · "))).map(line=>line.startsWith(name+" · ")?line.slice(name.length+3):line).join(" ");
          return (
            <li key={name} aria-current={current ? "step" : undefined} className="flex items-start gap-2">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-[var(--studio-select)]" />
              <div className="min-w-0">
                <strong className="font-semibold">{name}</strong>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  {current ? "Working…" : note || (!job ? tasks[index] : complete ? "Finished" : active || job.state === "queued" ? "Waiting" : "No notes")}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
