"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UserRound, UserRoundX } from "lucide-react";
import { sessionFetch } from "@/lib/admin/session-client";
import { cn } from "@/lib/utils";
import { useAdmin } from "../../AdminShell";
import { requireTeamSuccess } from "../../team/api";
import { characterImagePath, type CharacterView } from "./character-options";
import { createKeyedCache } from "./keyed-cache";
import { createQueue } from "./render-queue";

// Reference images are full-size originals behind the session. Each is fetched once per character
// revision for the session, two at a time, and kept as a small picture; the original is let go.
const faces = createKeyedCache<string>({ limit: 24, onEvict: (url) => URL.revokeObjectURL(url) });
const downloads = createQueue({ concurrency: 2, timeout: 30000, timeoutMessage: "The picture took too long to load." });
const faceSize = 192;

async function loadFace(projectId: string, character: CharacterView, assetId: string): Promise<string> {
  const response = await sessionFetch(`/api/v2/content${characterImagePath(projectId, character.id, assetId)}`);
  await requireTeamSuccess(response);
  if (!response.headers.get("content-type")?.startsWith("image/")) throw new Error("Not an image.");
  const original = URL.createObjectURL(await response.blob());
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("This picture could not be decoded."));
      element.src = original;
    });
    const canvas = document.createElement("canvas");
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    canvas.width = faceSize;
    canvas.height = faceSize;
    // The centre square, as the tile shows it.
    canvas.getContext("2d")?.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, faceSize, faceSize);
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    canvas.width = 0;
    canvas.height = 0;
    if (!small) throw new Error("This picture could not be prepared.");
    return URL.createObjectURL(small);
  } finally {
    URL.revokeObjectURL(original);
  }
}

/** A character's first approved reference image. It needs the session, so it is fetched and shown as a blob. */
function CharacterFace({ projectId, character }: { projectId: string; character: CharacterView }) {
  const [url, setUrl] = useState("");
  const assetId = character.referenceIds[0];
  useEffect(() => {
    if (!assetId) return;
    let live = true;
    void faces.get(`${projectId}:${character.id}:${character.revision}:${assetId}`, () => downloads.run(() => loadFace(projectId, character, assetId)))
      .then((face) => { if (live) setUrl(face); })
      .catch(() => { /* the initial stands in for a picture that cannot be loaded */ });
    return () => { live = false; setUrl(""); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key names everything the picture depends on
  }, [projectId, character.id, character.revision, assetId]);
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
  // Characters are created on the owners' screen in Creative settings. Only an owner is sent there.
  const { account } = useAdmin();
  const owner = account?.role === "owner";
  const tile = (chosen: boolean) => cn(
    "block w-full rounded-lg border bg-card p-1.5 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 motion-reduce:transition-none",
    chosen ? "border-primary ring-1 ring-primary" : "hover:border-ring",
  );
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Character</legend>
      {/* With no character to choose there is nothing to pick between, so only the explanation is shown. */}
      {characters.length > 0 && <ul className={cn("grid gap-2", compact ? "grid-cols-4" : "grid-cols-3 sm:grid-cols-6")}>
        <li className="min-w-0">
          <button type="button" aria-pressed={!value} aria-label="No character" onClick={() => onChoose("")} className={tile(!value)}>
            <span className="flex aspect-square w-full items-center justify-center rounded-md border bg-muted"><UserRoundX className="size-5 text-muted-foreground" aria-hidden="true" /></span>
            <span className={cn("mt-1 block truncate text-[11px]", !value ? "font-semibold text-foreground" : "text-muted-foreground")}>{compact ? "None" : "No character"}</span>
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
      </ul>}
      {!characters.length && (
        <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <UserRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {owner
            ? <span>No approved characters in this project yet. Create one and approve its reference images in <Link href={`/admin/content/settings?project=${encodeURIComponent(projectId)}`} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--studio-select,var(--primary))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Creative settings (new tab)</Link>, under Brand &amp; styles, then reload this carousel.</span>
            : <span>No approved characters in this project yet. An owner creates and approves them in Creative settings.</span>}
        </p>
      )}
    </fieldset>
  );
}
