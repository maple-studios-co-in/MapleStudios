import type { CSSProperties } from "react";

// Dialogs render outside the workspace, so apply the same palette at each portal.
export const workspaceTheme = {
  "--primary": "#154f40",
  "--ring": "#377a67",
  "--accent": "#edf5ef",
  "--accent-foreground": "#174839",
  "--muted": "#f5f6f5",
  "--border": "#e2e7e4",
  "--input": "#d9deda",
} as CSSProperties;
