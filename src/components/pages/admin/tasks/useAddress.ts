"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { readPlace, tasksPath, type Place } from "./task-address";

/** Keeps the Tasks page and its address the same. Filters replace the address, so Back leaves Tasks rather than undoing each one. */
export function useAddress() {
  const params = useSearchParams(), text = params.toString();
  const [place, setPlace] = useState<Place>(() => readPlace(params));
  const shown = useRef(text), words = useRef(place.filters.q);
  // Someone went Back, or followed a link to this same page. Our own writes arrive here late, after the address has moved on.
  useEffect(() => {
    if (text === shown.current || text !== new URLSearchParams(window.location.search).toString()) return;
    shown.current = text;
    setPlace(readPlace(new URLSearchParams(text)));
  }, [text]);
  useEffect(() => {
    const write = () => {
      const path = tasksPath(place), next = path.split("?")[1] ?? "";
      words.current = place.filters.q;
      if (next === shown.current) return;
      shown.current = next;
      window.history.replaceState(null, "", path);
    };
    // Browsers refuse an address that changes on every key press.
    if (words.current === place.filters.q) return write();
    const timer = setTimeout(write, 300);
    return () => clearTimeout(timer);
  }, [place]);
  const go = useCallback((patch: Partial<Place>) => setPlace((p) => ({ ...p, ...patch })), []);
  return { place, go };
}
