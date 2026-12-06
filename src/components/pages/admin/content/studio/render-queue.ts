/**
 * A small scheduler for slide renders and deck lookups. Each render builds a full-size 1080 × 1350
 * bitmap and may wait on a media download, so they are bounded rather than all started at once; the
 * selected slide goes first and can never be starved by thumbnails. Pure apart from the timer it is given.
 */
export type QueueOptions = {
  /** How many jobs run at once. */
  concurrency?: number;
  /** Extra slots that only jobs at or above `expressPriority` may use. */
  express?: number;
  expressPriority?: number;
  /** A job that has not settled after this many milliseconds gives its slot back and rejects. 0 disables. */
  timeout?: number;
  timeoutMessage?: string;
};
export type JobOptions = { priority?: number; signal?: AbortSignal };
type Job = { priority: number; order: number; start: (viaExpress: boolean) => void; cancel: (reason: Error) => void };

export const renderPriority = { selected: 3, rail: 2, picker: 1, board: 0 } as const;
const aborted = () => Object.assign(new Error("Cancelled."), { name: "AbortError" });

export function createQueue({ concurrency = 2, express = 0, expressPriority = Infinity, timeout = 0, timeoutMessage = "This took too long. Reload to try again." }: QueueOptions = {}) {
  const waiting: Job[] = [];
  let running = 0, runningExpress = 0, order = 0;

  function pump() {
    waiting.sort((a, b) => b.priority - a.priority || a.order - b.order);
    for (let index = 0; index < waiting.length;) {
      const job = waiting[index];
      const viaExpress = running >= concurrency && job.priority >= expressPriority && runningExpress < express;
      if (running < concurrency || viaExpress) {
        waiting.splice(index, 1);
        if (viaExpress) runningExpress++; else running++;
        job.start(viaExpress);
      } else if (job.priority >= expressPriority) index++;
      // Nothing below the express priority can start once the ordinary slots are full.
      else break;
    }
  }

  function run<T>(work: () => Promise<T>, { priority = 0, signal }: JobOptions = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) { reject(aborted()); return; }
      let settled = false, started = false, viaExpress = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const release = () => { if (viaExpress) runningExpress--; else running--; pump(); };
      const finish = (action: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        if (started) release();
        action();
      };
      const onAbort = () => {
        const at = waiting.indexOf(job);
        if (at >= 0) waiting.splice(at, 1);
        finish(() => reject(aborted()));
      };
      const job: Job = {
        priority, order: order++,
        start(express) {
          started = true;
          viaExpress = express;
          if (timeout > 0) timer = setTimeout(() => finish(() => reject(new Error(timeoutMessage))), timeout);
          let result: Promise<T>;
          try { result = work(); } catch (error) { finish(() => reject(error)); return; }
          result.then((value) => finish(() => resolve(value)), (error) => finish(() => reject(error)));
        },
        cancel: (reason) => finish(() => reject(reason)),
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      waiting.push(job);
      pump();
    });
  }

  /** Drops every job that has not started. Jobs already running finish or time out on their own. */
  function clearWaiting() {
    for (const job of waiting.splice(0)) job.cancel(aborted());
  }
  return { run, clearWaiting, get size() { return waiting.length; }, get active() { return running + runningExpress; } };
}

/** Slide renders: two at a time, plus one slot kept for the selected slide's canvas. */
const renders = createQueue({ concurrency: 2, express: 1, expressPriority: renderPriority.selected, timeout: 25000, timeoutMessage: "Drawing this slide took too long. Reload to try again." });
export const queueRender = <T,>(work: () => Promise<T>, options?: JobOptions) => renders.run(work, options);
export const isAbort = (error: unknown) => error instanceof Error && error.name === "AbortError";
