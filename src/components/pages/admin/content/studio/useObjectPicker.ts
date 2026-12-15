import { useEffect, useRef, useState } from "react";
import type { Point } from "./mask-paint";

type Task = { worker: Worker; timeout?: number };
function stop(task: Task | null) {
  if (!task) return;
  clearTimeout(task.timeout);
  task.worker.onmessage = task.worker.onerror = task.worker.onmessageerror = null;
  task.worker.terminate();
}

export function useObjectPicker() {
  const task = useRef<Task | null>(null);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => () => { stop(task.current); task.current = null; }, []);

  const cancel = () => {
    stop(task.current);
    task.current = null;
    setStatus("");
  };

  async function pick(image: HTMLImageElement, point: Point, apply: (mask: Uint8Array) => void) {
    if (task.current?.timeout !== undefined) return;
    setNotice("");
    const unavailable = () => {
      cancel();
      setNotice("Object selection couldn’t run. Check your connection or use Brush to select by hand.");
    };
    let active: Task;
    try {
      setStatus(task.current ? "Finding object…" : "Loading object selection…");
      task.current ??= { worker: new Worker(new URL("./object-picker.worker.ts", import.meta.url)) };
      active = task.current;
    } catch { unavailable(); return; }
    const { worker } = active;
    active.timeout = window.setTimeout(unavailable, 45000);
    worker.onerror = worker.onmessageerror = unavailable;
    worker.onmessage = ({ data }) => {
      if (task.current !== active) return;
      clearTimeout(active.timeout);
      active.timeout = undefined;
      setStatus("");
      if (data.missed) setNotice("Try clicking closer to the centre of the object, or use Brush.");
      else if (data.mask instanceof Uint8Array && data.mask.length === image.naturalWidth * image.naturalHeight) apply(data.mask);
      else unavailable();
    };
    try {
      const bitmap = await createImageBitmap(image);
      if (task.current !== active) { bitmap.close(); return; }
      worker.postMessage({ image: bitmap, point }, [bitmap]);
    } catch { if (task.current === active) unavailable(); }
  }
  return { pick, status, notice, setNotice, cancel };
}
