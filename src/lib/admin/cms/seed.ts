import {
  CLIENT_STORIES_DATA,
  HERO_DATA,
  SERVICES_PAGE,
  SITE_CONFIG,
  WORK_DETAIL,
  WORK_PAGE,
} from "@/lib/constants";

import type { Career, Category, Homepage, Portfolio, Service, Settings, SiteCopy, Testimonial } from "./types";

/**
 * First-run content, derived from the live site.
 *
 * The console is not seeded with invented rows: every project, service and
 * client story below is READ OUT of src/lib/constants.ts, which is what the
 * public pages render today. So the first time the console opens it already
 * holds the real site, and editing a row edits the thing a visitor sees.
 *
 * Deriving rather than copying matters — a pasted duplicate would drift the
 * moment someone edited constants.ts, and the console would quietly be
 * showing a stale version of the site.
 */

const now = () => new Date().toISOString();

let counter = 0;
const base = (prefix: string) => ({
  id: `seed-${prefix}-${(counter += 1)}`,
  createdAt: now(),
  updatedAt: now(),
});

/* ————— portfolio ← WORK_PAGE.projects ————— */

/** "Own your table. — Growth engine software for restaurants." splits into a
    tagline and what the project actually is; the grid shows the whole line, so
    the split only has to be good enough for the editor's two fields. */
function splitDescription(description: string) {
  const [head, ...rest] = description.split(" — ");
  return rest.length ? { tagline: head.trim(), detail: rest.join(" — ").trim() } : { tagline: "", detail: description };
}

const DECKS = WORK_DETAIL.decks as Record<string, { dir: string; count: number }>;

const PORTFOLIO: Portfolio[] = WORK_PAGE.projects.map((p, i) => {
  const { tagline, detail } = splitDescription(p.description);
  return {
    ...base("work"),
    title: p.title,
    slug: p.id,
    artKey: p.id,
    client: p.title,
    year: "2026",
    industry: "Other",
    category: "Web App",
    thumbnailUrl: p.image,
    thumbnailAlt: p.title,
    shortDescription: p.description,
    coverUrl: p.image,
    coverImageAlt: p.title,
    problem: "",
    insight: tagline,
    solution: detail,
    features: [],
    techStack: [],
    tags: DECKS[p.id] ? ["case-study"] : [],
    status: "published" as const,
    featured: i < 4,
    kind: "client" as const,
    stage: "shipped" as const,
    liveUrl: "",
    demoUrl: "",
  };
});

/* ————— services ← SERVICES_PAGE.panels ————— */

type Panel = (typeof SERVICES_PAGE.panels)[number];

const SERVICES: Service[] = (SERVICES_PAGE.panels as readonly Panel[]).map((panel, i) => ({
  ...base("svc"),
  slug: panel.id,
  title: panel.title,
  tagline: (panel.statement ?? []).join(" "),
  // Kept verbatim, hard line breaks included: /services renders this with
  // whitespace-pre-line, and the breaks are part of the split-screen layout.
  overview: panel.description ?? "",
  audience: [],
  weBuild: [...(panel.caps ?? [])],
  exampleUseCases: [],
  deliverables: [],
  order: i,
}));

/* ————— testimonials ← CLIENT_STORIES_DATA.stories ————— */

const TESTIMONIALS: Testimonial[] = CLIENT_STORIES_DATA.stories.map((s, i) => ({
  ...base("story"),
  quote: s.quote,
  author: s.name,
  role: s.role,
  company: s.client,
  order: i,
  featured: i === 0,
}));

/* ————— categories ————— */

/** Portfolio filters come from the categories the seeded work actually uses,
    plus the vocabulary the editor offers for new projects. */
const PORTFOLIO_CATEGORIES = [
  "AI Product",
  "AI Ads",
  "Web App",
  "Mobile App",
  "3D Experience",
  "Automation",
  "Branding",
];

const BLOG_CATEGORIES = [
  "AI in Business",
  "Marketing Technology",
  "Product Design",
  "Automation",
  "Web & App Development",
  "Creative AI",
  "Interior & 3D Visualization",
];

const CATEGORIES: Category[] = [
  ...PORTFOLIO_CATEGORIES.map((name, order) => ({ ...base("cat"), group: "portfolio" as const, name, order })),
  ...BLOG_CATEGORIES.map((name, order) => ({ ...base("cat"), group: "blog" as const, name, order })),
];

/** A fixed vocabulary rather than a managed taxonomy, so it lives in code. */
export const INDUSTRIES = [
  "Dairy & Food",
  "Food & Hospitality",
  "Furniture & Interiors",
  "Real Estate",
  "D2C",
  "Retail",
  "Healthcare",
  "Wellness",
  "Education",
  "SaaS",
  "Hospitality",
  "Other",
];

export const VIDEO_CATEGORIES = [
  "Reel",
  "Ad Film",
  "Brand Film",
  "Music Video",
  "BTS",
  "Short Film",
  "Documentary",
  "Other",
];

/* ————— homepage ————— */

/** The hero fields start EMPTY, meaning "use Site Copy": getHeroCopy resolves
    each one Homepage doc → Site Copy → constants, so a value set here
    overrides Site Copy and clearing it hands the field back. (Seeded from
    HERO_DATA they were never empty, and Site Copy's hero could never show.)
    The rest keeps the production console's shape. */
export const HOMEPAGE_DEFAULT: Homepage = {
  hero: {
    eyebrow: "",
    headline: "",
    subhead: "",
    primaryCtaLabel: "",
    primaryCtaHref: "",
    secondaryCtaLabel: WORK_PAGE.cta,
    secondaryCtaHref: "/work",
    chips: (SERVICES_PAGE.panels as readonly Panel[]).map((p) => p.title),
  },
  marquee: { items: [...SERVICES_PAGE.words] },
  whatWeDo: {
    heading: SERVICES_PAGE.hero.title,
    body: SERVICES_PAGE.intro,
  },
  ctaBanner: {
    heading: CLIENT_STORIES_DATA.heading,
    body: CLIENT_STORIES_DATA.subtitle,
    primaryCtaLabel: CLIENT_STORIES_DATA.cta,
    primaryCtaHref: "/contact",
  },
};

/* ————— site copy ————— */

const SITE_COPY_SEED = {
  $comment: "Authoritative source of every public-facing string on the marketing site.",
  site: SITE_CONFIG,
  hero: HERO_DATA,
  work: { hero: WORK_PAGE.hero, cta: WORK_PAGE.cta, exploreCta: WORK_PAGE.exploreCta },
  services: { hero: SERVICES_PAGE.hero, intro: SERVICES_PAGE.intro, words: SERVICES_PAGE.words },
  clientStories: {
    heading: CLIENT_STORIES_DATA.heading,
    subtitle: CLIENT_STORIES_DATA.subtitle,
    cta: CLIENT_STORIES_DATA.cta,
  },
};

export const SITE_COPY_DEFAULT: SiteCopy = {
  live: 1,
  versions: [
    {
      v: 1,
      json: JSON.stringify(SITE_COPY_SEED, null, 2),
      summary: "imported from the live site",
      at: now(),
      who: "system",
      restoredFrom: null,
    },
  ],
};

export const SETTINGS_DEFAULT: Settings = {
  profile: {
    name: "Studio admin",
    email: "contact@maplestudios.ai",
    role: "admin",
    memberSince: new Date().toISOString().slice(0, 10),
  },
  invites: [],
};

/* ————— careers ————— */

/** The vacancies until anyone saves a role in the console. From then on the console's own list is the only one. */
const CAREERS: Career[] = [
  {
    id: "sales-intern-2026",
    createdAt: "2026-12-17T09:00:00.000Z",
    updatedAt: "2026-12-17T09:00:00.000Z",
    role: "Sales Intern",
    slug: "sales-intern",
    department: "Business Development",
    qualification: "Bachelor's degree (BCA/BTech preferred)",
    location: "Kirti Nagar, New Delhi (hybrid)",
    type: "Internship",
    applyEmail: "contact@maplestudios.ai",
    description:
      "You'll be the first voice many businesses hear from Maple Studios. You'll make outbound calls, start conversations with founders and decision-makers, and turn interest into qualified opportunities for our team.\n\nThis is a 3-month internship, Monday to Friday, 10:00 AM to 6:00 PM. It suits people with 0 to 6 months of experience, and freshers are welcome.\n\nMaple Studios builds AI products and delivers AI solutions that help businesses work smarter. We also offer website design and development and other digital services for startups, SMBs and SMEs.",
    responsibilities: [
      "Make 70+ outbound calls a day to startups, SMBs and SMEs.",
      "Introduce our AI products, AI solutions and website services clearly and confidently.",
      "Qualify prospects, understand their needs and book follow-ups or meetings.",
      "Log every call, lead and follow-up accurately in our in-house CRM.",
      "Share market feedback and objections with the team to sharpen our pitch.",
      "Research and build lead lists (a plus).",
    ],
    requirements: [
      "Professional English proficiency, spoken and written (must have).",
      "Confidence on the phone and comfort with rejection.",
      "Curiosity about AI and technology.",
      "Organised, target-driven and quick to learn.",
      "Nice to have: lead generation experience, CRM experience, or a prior calling or sales internship.",
    ],
    benefits: [
      "Hands-on sales experience at a fast-growing AI company.",
      "Exposure to how AI products and services are sold to real businesses.",
      "Mentorship and direct feedback from the founding team.",
      "Internship certificate.",
    ],
    questions: [
      { id: "based", label: "Where are you based?", kind: "short", required: true },
      { id: "linkedin", label: "LinkedIn profile", kind: "link" },
      { id: "status", label: "Current status", kind: "choice", required: true, options: ["Final-year student", "Other student", "Graduate", "Working", "Other"] },
      { id: "college", label: "College or university, and degree", kind: "short" },
      { id: "office", label: "This is a hybrid role. Can you work from our Kirti Nagar office on in-office days?", kind: "choice", required: true, options: ["Yes", "No"], group: "Availability" },
      { id: "hours", label: "Are you available Monday to Friday, 10 AM to 6 PM, for 3 months?", kind: "choice", required: true, options: ["Yes", "No"], group: "Availability" },
      { id: "start", label: "Earliest start date", kind: "date", required: true, group: "Availability" },
      { id: "english", label: "How would you rate your spoken English?", kind: "choice", required: true, options: ["Fluent", "Good", "Basic"], group: "Experience" },
      { id: "before", label: "Have you done cold calling, sales or lead generation before?", kind: "choice", required: true, options: ["Yes", "No, I'm a fresher"], group: "Experience" },
      { id: "crm", label: "Which CRMs have you used, if any?", kind: "short", group: "Experience" },
      { id: "why", label: "Why do you want this role?", kind: "long", required: true, group: "Experience" },
      { id: "pitch", label: "You have 20 seconds on a call with a busy founder. How would you introduce Maple Studios?", kind: "long", required: true, group: "Experience" },
      { id: "heard", label: "How did you hear about us?", kind: "choice", options: ["LinkedIn", "Instagram", "Internshala", "Referral", "Website", "Other"], group: "Experience" },
    ],
    published: true,
  },
  {
    id: "ui-ux-designer-2026",
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
    role: "UI/UX Designer",
    slug: "ui-ux-designer",
    department: "Design",
    location: "Kirti Nagar, New Delhi (on-site)",
    type: "Full-time",
    applyEmail: "contact@maplestudios.ai",
    description:
      "We design and build websites, AI products and brands. You will design screens that real customers use, for our clients and for our own products, and work beside the developers who build them.\n\nWorking hours are Monday to Saturday, 10 AM to 7 PM, with a one-hour break.",
    responsibilities: [
      "Turn a brief into user flows, wireframes and finished screens in Figma.",
      "Design websites, dashboards and mobile layouts that are clear and easy to use.",
      "Keep a shared set of components, type and colours consistent across a project.",
      "Build clickable prototypes, and improve them using feedback from clients and users.",
      "Hand designs over to developers, answer their questions and check the built result.",
    ],
    requirements: [
      "A portfolio of interface work that shows how you reached the design, not only the final screens.",
      "Strong Figma skills, including components, auto layout and prototypes.",
      "A good eye for type, spacing and colour.",
      "An understanding of responsive design and accessibility.",
      "Clear communication, and comfort with giving and receiving feedback.",
    ],
    published: true,
  },
];

/** Collections seeded from the live site; everything else starts empty. */
export function seedFor(name: string): unknown[] {
  if (name === "services") return SERVICES;
  if (name === "categories") return CATEGORIES;
  if (name === "portfolio") return PORTFOLIO;
  if (name === "testimonials") return TESTIMONIALS;
  if (name === "careers") return CAREERS;
  return [];
}
