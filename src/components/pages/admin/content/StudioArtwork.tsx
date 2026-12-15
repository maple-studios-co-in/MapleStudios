"use client";
import { useId } from "react";

// Decorative paper landscapes stay independent of client assets and work offline.
export function Landscape() {
  const id = useId().replaceAll(":", "");
  return (
    <svg
      aria-hidden
      viewBox="0 0 1200 245"
      preserveAspectRatio="xMaxYMid slice"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <linearGradient id={id + "sky"} x1="0" y1="1" x2="0.9" y2="0">
          <stop stopColor="#fbe8ce" />
          <stop offset=".54" stopColor="#ffe3c8" />
          <stop offset="1" stopColor="#ffb491" />
        </linearGradient>
        <linearGradient id={id + "fade"}>
          <stop stopColor="#fff4e6" />
          <stop offset=".46" stopColor="#fff1dd" stopOpacity=".94" />
          <stop offset=".8" stopColor="#fff2d8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={"url(#" + id + "sky)"} d="M0 0H1200V245H0Z" />
      <circle cx="948" cy="107" r="72" fill="#fff3b4" />
      <g fill="#fff5d6" opacity=".75">
        <path d="M665 89q12-9 50-9 48-39 76 0 48 0 48 9M1037 51q16-6 36-6 18-21 38-1 36 1 43 7" />
      </g>
      <path
        fill="#f89b76"
        d="M0 183Q260 152 510 168T747 105L810 122L850 114L924 151L955 150L1064 91L1084 95L1180 52L1200 55V245H0Z"
      />
      <path
        fill="#d66556"
        d="M0 186L500 116L651 138L746 113L780 123L804 117L856 147L912 171Q1000 163 1094 109L1200 79V245H0Z"
      />
      <path fill="#ab4246" d="M0 195L565 129L678 139L712 128Q747 127 810 166L897 181H1045L1200 119V245H0Z" />
      <path fill="#ffd69d" d="M678 183H1200V245H678Z" />
      <path fill="#ffae78" d="M782 192H955L855 198L887 203H1030L937 210L987 217L806 226L921 209L753 204Z" />
      <path
        fill="#fff1ac"
        d="M935 185H980L925 190H959L922 193L895 189ZM893 204L962 199L931 205L961 207L885 210Z"
      />
      <path
        fill="#71334a"
        d="M0 226Q300 98 520 167T855 193L738 197L913 236L932 245H0ZM1200 96Q1123 128 1095 158L989 183L1085 187L1026 195L1200 206Z"
      />
      <path fill="#3f344a" d="M1200 148L1102 182L1043 206L988 217L933 245H1200Z" />
      {Array.from({ length: 34 }, (_, i) => {
        const x = 1020 + i * 6,
          y = 217 - i * 1.9,
          h = 10 + ((i * 13) % 21) + i * 1.3;
        return (
          <path
            key={i}
            fill="#3f344a"
            d={`M${x} ${y - h}l${h * 0.18} ${h * 0.68}h-4l7 ${h * 0.44}h-20l8 -${h * 0.44}h-4Z`}
          />
        );
      })}
      <path fill="#27273b" d="M1200 177Q1113 226 1082 218L980 245H1200Z" />
      <g stroke="#6d3443" strokeWidth="2.3" strokeLinecap="round" fill="none">
        <path d="M805 58q10-2 16 6 3-9 14-9M848 42q9-1 12 5 4-7 12-7M818 81q5-1 8 3 4-5 9-5" />
      </g>
      <path fill={"url(#" + id + "fade)"} d="M0 0H1200V245H0Z" />
    </svg>
  );
}
const colors = {
  carousel: ["#f9e4de", "#fbad8a", "#b83248"],
  reel: ["#ede9ff", "#b8a5ff", "#6240b3"],
  image: ["#dff1ee", "#75c7b9", "#14635f"],
  story: ["#fff1d3", "#ffd267", "#bf581c"],
  text: ["#e2ebff", "#8ab7f9", "#284996"],
};
export function FormatArt({ format }: { format: string }) {
  const [bg, pale, ink] = colors[format as keyof typeof colors] ?? colors.text;
  return (
    <svg viewBox="0 0 88 74" aria-hidden className="h-auto w-full">
      <rect width="88" height="74" rx="15" fill={bg} />
      {format === "carousel" ? (
        <g>
          <rect x="17" y="19" width="35" height="43" rx="5" fill={ink} transform="rotate(-13 17 19)" />
          <rect x="42" y="10" width="34" height="43" rx="5" fill={pale} transform="rotate(11 42 10)" />
          <rect x="28" y="14" width="35" height="46" rx="5" fill="white" />
          <circle cx="46" cy="32" r="12" fill={pale} />
          <path fill={ink} d="M31 42Q40 29 45 37T60 31V46H31ZM34 50H56V53H34Z" />
        </g>
      ) : format === "reel" ? (
        <g transform="rotate(9 44 37)">
          <rect x="23" y="13" rx="7" width="38" height="52" fill={pale} />
          <rect x="29" y="9" rx="7" width="37" height="51" fill={ink} />
          <path d="M42 24L56 34L42 44Z" fill="white" />
          <path stroke={pale} strokeWidth="2" d="M37 52H58" />
        </g>
      ) : format === "image" ? (
        <g transform="rotate(-8 44 36)">
          <rect x="17" y="15" width="54" height="45" rx="5" fill="white" />
          <rect x="21" y="19" width="46" height="33" fill={pale} />
          <circle cx="53" cy="29" r="7" fill="#fff5b3" />
          <path d="M21 45L35 29L52 47L59 40L67 48V52H21Z" fill={ink} />
        </g>
      ) : format === "story" ? (
        <g>
          <rect x="26" y="9" width="36" height="56" rx="7" fill={ink} />
          <rect x="29" y="12" width="30" height="50" rx="5" fill={pale} />
          <path d="M32 17H56" stroke="white" strokeWidth="2" />
          <path fill="#fffcef" d="M44 20Q46 36 63 38Q46 40 44 57Q41 40 25 38Q41 36 44 20" />
        </g>
      ) : (
        <g transform="rotate(7 45 38)">
          <rect x="21" y="12" width="46" height="51" rx="6" fill={pale} />
          <rect x="16" y="9" width="46" height="51" rx="6" fill="white" />
          <path fill={ink} d="M24 17H54V24H51V21H42V39H46V42H32V39H36V21H27V24H24Z" />
          <path stroke={pale} strokeWidth="3" d="M25 49H54M25 54H43" />
        </g>
      )}
    </svg>
  );
}
