"use client";

import { useEffect, useState } from "react";
import { UserRound, UserRoundX } from "lucide-react";
import { sessionFetch } from "@/lib/admin/session-client";
import { cn } from "@/lib/utils";
import { requireTeamSuccess } from "../../team/api";
import { characterImagePath, type CharacterView } from "./character-options";

/** A character's first approved reference image. It needs the session, so it is fetched and shown as a blob. */
function CharacterFace({ projectId, character }: { projectId: string; character: CharacterView }) {
  const [url, setUrl] = useState("");
  const assetId = character.referenceIds[0];
  useEffect(() => {
    if (!assetId) return;
    const controller = new AbortController();
    let objectUrl = "";
    void (async () => {
      const response = await sessionFetch(`/api/v2/content${characterImagePath(projectId, character.id, assetId)}`, { signal: controller.signal });
      await requireTeamSuccess(response);
      if (!response.headers.get("content-type")?.startsWith("image/")) throw new Error("Not an image.");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    })().catch(() => { /* the initial stands in for a picture that cannot be loaded */ });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl("");
    };
  }, [projectId, character.id, assetId]);
  return (
    <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private blob, not an optimisable public image */}
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <span aria-hidden="true" className="text-lg font-semibold text-muted-foreground">{character.name[0]?.toUpperCase()}</span>}
    </span>
  );
}

/**
 * The project's approved characters, with "No character" first and chosen by default. A character is
 * an invented figure; choosing one sends its reference images with every illustration of the run.
 */
export function CharacterPicker({ projectId, characters, value, disabled, compact = false, onChoose }: {
  projectId: string;
  characters: CharacterView[];
  value: string;
  disabled?: boolean;
  /** A single row of small tiles, for the inspector. */
  compact?: boolean;
  onChoose: (id: string) => void;
}) {
  const tile = (chosen: boolean) => cn(
    "block w-full rounded-lg border bg-card p-1.5 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 motion-reduce:transition-none",
    chosen ? "border-primary ring-1 ring-primary" : "hover:border-ring",
  );
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Character</legend>
      <ul className={cn("grid gap-2", compact ? "grid-cols-4" : "grid-cols-3 sm:grid-cols-5")}>
        <li className="min-w-0">
          <button type="button" aria-pressed={!value} onClick={() => onChoose("")} className={tile(!value)}>
            <span className="flex aspect-square w-full items-center justify-center rounded-md border bg-muted"><UserRoundX className="size-5 text-muted-foreground" aria-hidden="true" /></span>
            <span className={cn("mt-1 block truncate text-[11px]", !value ? "font-semibold text-foreground" : "text-muted-foreground")}>No character</span>
          </button>
        </li>
        {characters.map((character) => {
          const chosen = character.id === value;
          return (
            <li key={character.id} className="min-w-0">
              <button type="button" aria-pressed={chosen} title={character.summary || undefined} onClick={() => onChoose(character.id)} className={tile(chosen)}>
                <CharacterFace projectId={projectId} character={character} />
                <span className={cn("mt-1 block truncate text-[11px]", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{character.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!characters.length && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound className="size-3.5" aria-hidden="true" />No approved characters in this project yet. An owner creates and approves them.</p>}
    </fieldset>
  );
}
