/**
 * Reusable characters in the Generate dialog: what the character list offers, and how a choice is
 * put into words in the estimate and on a finished run. Pure. A server that does not offer characters
 * yet simply yields no list, and the dialog is unchanged.
 */
export type CharacterView = { id: string; name: string; revision: number; summary: string; referenceIds: string[] };
export type EstimateCharacter = { id?: string; name?: string; revision?: number; references?: number };

const idPattern = /^[a-f0-9]{24}$/i;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const line = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : "");

/**
 * The characters a run may use: approved ones only, whatever else the list carries (an owner also
 * receives drafts and retired characters). Null when the response is not a character list at all.
 */
export function characterViews(response: unknown): CharacterView[] | null {
  const list = isRecord(response) ? response.characters : undefined;
  if (!Array.isArray(list)) return null;
  const views: CharacterView[] = [];
  for (const entry of list) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !idPattern.test(entry.id) || entry.status !== "approved" || !line(entry.name)) continue;
    const description = isRecord(entry.description) ? entry.description : {};
    const referenceIds = (Array.isArray(entry.references) ? entry.references : [])
      .map((reference) => (isRecord(reference) && typeof reference.assetId === "string" && idPattern.test(reference.assetId) ? reference.assetId : ""))
      .filter(Boolean);
    views.push({
      id: entry.id, name: line(entry.name), revision: typeof entry.revision === "number" ? entry.revision : 1, referenceIds,
      summary: [line(description.ageRange), line(description.clothing), line(description.drawingStyle)].filter(Boolean).join(" · "),
    });
  }
  return views;
}

/** The choice to keep after the list is loaded again: a character that is no longer offered falls back to none. */
export const keptCharacter = (chosen: string, views: CharacterView[] | null) => (chosen && views?.some((view) => view.id === chosen) ? chosen : "");

/** Where a character's reference image is served. It needs the session, so it is fetched and shown as a blob. */
export const characterImagePath = (projectId: string, characterId: string, assetId: string) =>
  `/projects/${encodeURIComponent(projectId)}/studio/characters/${encodeURIComponent(characterId)}/images/${encodeURIComponent(assetId)}`;

/** What the estimate says about the character the run will use. Nothing when the run uses none. */
export function characterEstimateLine(character: EstimateCharacter | undefined): string {
  if (!character || !line(character.name)) return "";
  const references = character.references ?? 0;
  return `Character: ${line(character.name)}${character.revision ? ` (revision ${character.revision})` : ""}. `
    + (references ? `Its ${references === 1 ? "reference image goes" : `${references} reference images go`} with every illustration so it stays recognisable.` : "It has no reference images to send.");
}

/** The character a finished run used, as its job records it. */
export function jobCharacterLine(character: EstimateCharacter | undefined): string {
  return character && line(character.name) ? `Character: ${line(character.name)}${character.revision ? ` · revision ${character.revision}` : ""}` : "";
}
