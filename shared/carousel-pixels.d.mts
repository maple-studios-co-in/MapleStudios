export type InkStats = { samples: number; weak: number; texture: number };
export function inkStats(
  background: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  ink: string,
): InkStats | null;
export function coverage(stats: InkStats[]): number | null;
export type PhotoTone = { brightness: number; warmth: number };
export function photoTone(rgba: Uint8ClampedArray): PhotoTone | undefined;
export function averageTone(tones: PhotoTone[]): PhotoTone | undefined;
export function toneDifference(current: PhotoTone, reference: PhotoTone): string;
