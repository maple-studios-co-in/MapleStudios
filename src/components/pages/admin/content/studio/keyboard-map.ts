/** Keyboard shortcuts for the carousel workspace. Pure, so the map can be tested without a browser. */
export type EditorCommand =
  | "undo" | "redo" | "save" | "duplicate" | "delete"
  | "previous" | "next" | "move-earlier" | "move-later"
  | "zoom-in" | "zoom-out" | "zoom-fit" | "escape";
export type KeyInput = { key: string; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean };
export type KeyTarget = { tagName?: string; type?: string; isContentEditable?: boolean; role?: string | null } | null | undefined;

const textInputs = ["text", "search", "url", "email", "number", "password", "tel", "date", "datetime-local", "time", "file", "color", "range"];
const ownKeys = ["tab", "radio", "option", "menuitem", "slider", "listbox", "combobox", "textbox", "spinbutton"];

/**
 * True when the focused control needs the plain keys itself: typing, choosing an option, moving between tabs.
 * Slide shortcuts that use plain keys (arrows, J/K, Delete) are ignored there.
 */
export function isTypingTarget(target: KeyTarget): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? "").toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return !target.type || textInputs.includes(target.type.toLowerCase());
  return !!target.role && ownKeys.includes(target.role);
}

/** Cmd on macOS and Ctrl elsewhere are both accepted, so the shortcuts work on a shared machine. */
export function editorCommand(event: KeyInput, context: { typing: boolean }): EditorCommand | null {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const mod = !!(event.metaKey || event.ctrlKey);
  if (mod && !event.altKey) {
    if (key === "z") return event.shiftKey ? "redo" : "undo";
    if (key === "y" && !event.shiftKey) return "redo";
    if (key === "s" && !event.shiftKey) return "save";
    if (key === "d" && !event.shiftKey) return "duplicate";
    return null;
  }
  if (key === "Escape") return "escape";
  if (context.typing || mod) return null;
  if (event.altKey) {
    if (key === "ArrowUp" || key === "ArrowLeft") return "move-earlier";
    if (key === "ArrowDown" || key === "ArrowRight") return "move-later";
    return null;
  }
  if (key === "ArrowUp" || key === "ArrowLeft" || key === "k") return "previous";
  if (key === "ArrowDown" || key === "ArrowRight" || key === "j") return "next";
  if (key === "Delete" || key === "Backspace") return "delete";
  if (key === "+" || key === "=") return "zoom-in";
  if (key === "-") return "zoom-out";
  if (key === "0") return "zoom-fit";
  return null;
}

/** Shown in the workspace's shortcut list, so the list and the map cannot drift apart silently. */
export const shortcuts: { keys: string; action: string }[] = [
  { keys: "Cmd/Ctrl + Z", action: "Undo a slide edit" },
  { keys: "Shift + Cmd/Ctrl + Z", action: "Redo" },
  { keys: "Cmd/Ctrl + S", action: "Save the carousel" },
  { keys: "Cmd/Ctrl + D", action: "Duplicate the selected slide" },
  { keys: "↑ ↓ ← → or J / K", action: "Move between slides" },
  { keys: "Alt + ↑ / ↓", action: "Move the selected slide earlier or later" },
  { keys: "Delete", action: "Remove the selected slide (asks first)" },
  { keys: "+ / − / 0", action: "Zoom in, zoom out, fit the canvas" },
  { keys: "Esc", action: "Stop editing text, then leave full screen" },
];
