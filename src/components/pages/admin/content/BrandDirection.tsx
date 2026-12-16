import type { Direction } from "./carousel-brief";

// Small composition studies, using only a local preview when one exists.
export function BrandDirection({
  name,
  kind,
  paper,
  ink,
  accent,
  font,
  reference,
}: {
  name: string;
  kind: Direction;
  paper: string;
  ink: string;
  accent: string;
  font: "serif" | "sans";
  reference?: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 3);
  const label = name.length < 18 ? name : initials;
  const type = font === "serif" ? "Georgia,serif" : "inherit";
  const photo = (x: number, y: number, width: number, height: number) =>
    reference ? (
      <image href={reference} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMid slice" />
    ) : (
      <svg x={x} y={y} width={width} height={height} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <rect width="100" height="100" fill={accent} />
        <path d="M0 80L45 25L100 68V100H0Z" fill={ink} />
        <circle cx="83" cy="18" r="14" fill={paper} />
      </svg>
    );
  return (
    <svg
      viewBox="0 0 128 146"
      aria-hidden="true"
      className="w-full rounded-lg border"
      style={{ background: paper, color: ink, fontFamily: type }}
      fill="currentColor"
    >
      {kind === "field-guide" ? (
        <>
          <text x="9" y="24" fontSize="19" fontWeight="750">
            01
          </text>
          <path stroke={accent} strokeWidth="2" d="M44 18H117" />
          {photo(9, 32, 110, 75)}
          <text x="9" y="124" fontSize="10" fontWeight="700">
            {label}
          </text>
          <path stroke={ink} strokeWidth="2" d="M9 132H80" />
        </>
      ) : kind === "photo-essay" ? (
        <>
          {photo(0, 0, 128, 112)}
          <rect x="0" y="112" width="128" height="34" fill={ink} />
          <text x="64" y="133" fontSize="10" fontWeight="500" textAnchor="middle" fill={paper}>
            {label}
          </text>
        </>
      ) : (
        <>
          <rect width="128" height="146" fill={ink} />
          <circle cx="103" cy="25" r="15" fill={accent} />
          <text x="8" y="96" fontSize={initials.length > 2 ? 44 : 66} fontWeight="800" letterSpacing="-2" fill={paper}>
            {initials}
          </text>
          <path stroke={accent} strokeWidth="4" d="M9 108H118" />
          <text x="9" y="130" fontSize="11" fontWeight="700" fill={paper}>
            {label}
          </text>
        </>
      )}
    </svg>
  );
}
