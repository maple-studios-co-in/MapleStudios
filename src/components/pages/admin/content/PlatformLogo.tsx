import { cn } from "@/lib/utils";
import { channels, type Channel } from "./api";

const paths: Record<Channel, string> = {
  instagram: "M7.5 0h9A7.5 7.5 0 0 1 24 7.5v9a7.5 7.5 0 0 1-7.5 7.5h-9A7.5 7.5 0 0 1 0 16.5v-9A7.5 7.5 0 0 1 7.5 0Zm0 2.2a5.3 5.3 0 0 0-5.3 5.3v9a5.3 5.3 0 0 0 5.3 5.3h9a5.3 5.3 0 0 0 5.3-5.3v-9a5.3 5.3 0 0 0-5.3-5.3h-9ZM12 5.8a6.2 6.2 0 1 1 0 12.4 6.2 6.2 0 0 1 0-12.4Zm0 2.2a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm6.4-3.9a1.45 1.45 0 1 1 0 2.9 1.45 1.45 0 0 1 0-2.9Z",
  facebook: "M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z",
  linkedin: "M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13Zm1.78 13.02H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z",
  x: "M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.59-6.64 7.59H.47l8.6-9.83L0 1.15h7.59l5.25 6.94 6.06-6.94Zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41Z",
};

/**
 * A platform by its mark instead of its name, in the colour of the words beside it. Its name is read out and shown on hover.
 * `decorative` is for a mark that stands next to the name, so it is not said twice.
 */
export function PlatformLogo({ channel, className, decorative }: { channel: Channel; className?: string; decorative?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" className={cn("inline-block size-[1.15em] shrink-0 align-[-0.2em]", className)}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": channels[channel] })}>
      {!decorative && <title>{channels[channel]}</title>}
      <path d={paths[channel]} />
    </svg>
  );
}
