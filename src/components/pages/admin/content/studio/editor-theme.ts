"use client";

import { useSyncExternalStore, type CSSProperties } from "react";

/**
 * The editor's surface. The item view around it is light; the editor draws on Maple's own warm
 * neutral darks, with Maple's rose for selection, by setting the same CSS variables the rest of the
 * app reads. Nothing outside the editor's own root, and the dialogs and menus it opens, is changed.
 * Light is kept as a choice in the editor's title menu and is remembered in this browser only.
 */
export type EditorTheme = "dark" | "light";

const vars = (values: Record<string, string>) => values as unknown as CSSProperties;
const dark = vars({
  colorScheme: "dark",
  // The app declares the caret once, in its light colour, on the workspace around the editor; a field here would inherit that.
  caretColor: "#f3eef1",
  "--background": "#141214", "--foreground": "#f3eef1",
  "--card": "#1c191c", "--card-foreground": "#f3eef1",
  "--popover": "#211d21", "--popover-foreground": "#f3eef1",
  "--primary": "#b8435f", "--primary-foreground": "#ffffff",
  "--secondary": "#2c272c", "--secondary-foreground": "#f3eef1",
  "--muted": "#242024", "--muted-foreground": "#a79ea5",
  "--accent": "#2e252b", "--accent-foreground": "#f7e3ea",
  "--destructive": "#f07683",
  // A field is told from the surface by its border alone, so that border is 3:1 on the background; plain dividers stay quiet.
  "--border": "#2f2a2f", "--input": "#6a6068", "--ring": "#e07a95",
  "--studio-stage": "#0e0c0e", "--studio-select": "#e07a95", "--studio-hover": "#3d3239",
  "--studio-warn": "#f0b45a", "--studio-ok": "#6fcf97",
  scrollbarColor: "#3b343a #141214",
});
const light = vars({
  colorScheme: "light",
  "--studio-stage": "#f1eef0", "--studio-select": "#9f334d", "--studio-hover": "#f4e4e9",
  "--studio-warn": "#b45309", "--studio-ok": "#047857",
});
export const surface = (theme: EditorTheme): CSSProperties => (theme === "dark" ? dark : light);

/** Tones that read on either surface, and in a dialog opened outside the editor, where the variables are not set. */
export const warnText = "text-[var(--studio-warn,#b45309)]";
export const okText = "text-[var(--studio-ok,#047857)]";
/** A link in running text. The app's primary rose is too dark to read as text on the dark surface, so links take the selection colour there. */
export const linkText = "text-[var(--studio-select,var(--primary))]";
export const warnBox = "border-[color-mix(in_oklab,var(--studio-warn,#d97706)_45%,transparent)] bg-[color-mix(in_oklab,var(--studio-warn,#d97706)_10%,transparent)]";

const key = "maple:carousel-editor-theme";
const listeners = new Set<() => void>();
let current: EditorTheme | null = null;
function read(): EditorTheme {
  if (current) return current;
  try { current = window.localStorage.getItem(key) === "light" ? "light" : "dark"; } catch { current = "dark"; }
  return current;
}
export function setEditorTheme(theme: EditorTheme) {
  current = theme;
  try { window.localStorage.setItem(key, theme); } catch { /* the choice simply lasts for this visit */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** The editor's theme, shared by the item view's frame and the editor inside it. Dark until the person chooses otherwise. */
export function useEditorTheme(): EditorTheme {
  return useSyncExternalStore(subscribe, read, () => "dark" as const);
}

/** True at widths where the panel sits beside the canvas; below that it is a sheet from the bottom. */
export function useWide(query = "(min-width: 768px)"): boolean {
  return useSyncExternalStore(
    (listener) => { const media = window.matchMedia(query); media.addEventListener("change", listener); return () => media.removeEventListener("change", listener); },
    () => window.matchMedia(query).matches,
    () => true,
  );
}
