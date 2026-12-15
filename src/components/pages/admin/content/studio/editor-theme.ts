"use client";

import { useSyncExternalStore, type CSSProperties } from "react";

/** Local to the editor and its portals. An explicit choice wins over the white default. */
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
  "--studio-dot": "#2c282d", "--studio-stage": "#100f11", "--studio-select": "#e07a95", "--studio-hover": "#3d3239",
  "--studio-warn": "#f0b45a", "--studio-ok": "#6fcf97",
  scrollbarColor: "#3b343a #141214",
});
const light = vars({
  colorScheme: "light",
  caretColor: "#1d2027",
  "--background": "#ffffff", "--foreground": "#1d2027",
  "--card": "#ffffff", "--card-foreground": "#1d2027",
  "--popover": "#ffffff", "--popover-foreground": "#1d2027",
  "--primary": "#972f4c", "--primary-foreground": "#ffffff",
  "--secondary": "#f0f1f4", "--secondary-foreground": "#272a33",
  "--muted": "#f5f6f8", "--muted-foreground": "#596170",
  "--accent": "#fbeef2", "--accent-foreground": "#822741",
  "--destructive": "#b4233c",
  "--border": "#e3e5ea", "--input": "#868b98", "--ring": "#a33858",
  "--studio-dot": "#e0e2e8", "--studio-stage": "#f6f7f9",
  "--studio-select": "#972f4c", "--studio-hover": "#f7e7ec",
  "--studio-warn": "#9c460b", "--studio-ok": "#06724f",
  scrollbarColor: "#acb2bf #f6f7f9",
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
  try { current = window.localStorage.getItem(key) === "dark" ? "dark" : "light"; } catch { current = "light"; }
  return current;
}
export function setEditorTheme(theme: EditorTheme) {
  current = theme;
  try { window.localStorage.setItem(key, theme); } catch { /* the choice simply lasts for this visit */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** The editor's theme, shared by the item view's frame and the editor inside it. */
export function useEditorTheme(): EditorTheme {
  return useSyncExternalStore(subscribe, read, () => "light" as const);
}

/** True at widths where the panel sits beside the canvas; below that it is a sheet from the bottom. */
export function useWide(query = "(min-width: 768px)"): boolean {
  return useSyncExternalStore(
    (listener) => { const media = window.matchMedia(query); media.addEventListener("change", listener); return () => media.removeEventListener("change", listener); },
    () => window.matchMedia(query).matches,
    () => true,
  );
}
