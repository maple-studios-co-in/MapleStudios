"use client";

import { useSyncExternalStore } from "react";

const query = "(max-width: 639px)";
const watch = (changed: () => void) => {
  const list = window.matchMedia(query);
  list.addEventListener("change", changed);
  return () => list.removeEventListener("change", changed);
};
/** True where a side panel fills the screen: the same width as Tailwind's `max-sm`. */
export const usePhone = () => useSyncExternalStore(watch, () => window.matchMedia(query).matches, () => false);
