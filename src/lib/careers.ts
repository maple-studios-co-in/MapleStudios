/** Rules shared by the application form, the route that receives it and the careers editor. */
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
/** The resume plus the typed fields and the form's own framing. */
export const MAX_APPLICATION_BYTES = MAX_RESUME_BYTES + 256 * 1024;

export type ApplicationValues = {
  name: string;
  email: string;
  phone: string;
  portfolioUrl: string;
  message: string;
  consent: boolean;
};
export type ApplicationField = keyof ApplicationValues | "resume";

/**
 * A question one role asks besides name, email, phone and resume. `group` is the heading it stands under; without one it is asked with
 * the person's details, above the resume.
 */
export type RoleQuestion = { id: string; label: string; kind: "short" | "long" | "choice" | "date" | "link"; options?: string[]; required?: boolean; group?: string };
export const questionKinds: { value: RoleQuestion["kind"]; label: string }[] = [
  { value: "short", label: "Short answer" }, { value: "long", label: "Long answer" }, { value: "choice", label: "Choose one" }, { value: "date", label: "Date" }, { value: "link", label: "Web link" },
];
export const MAX_QUESTIONS = 25;
const ANSWER_LENGTH = { short: 300, long: 2000, choice: 120, date: 10, link: 500 };
export const answerLength = (kind: RoleQuestion["kind"]) => ANSWER_LENGTH[kind];

/** What is wrong with a role's questions as saved, or null. The console checks nothing else, so the form can rely on this. */
export function questionsFault(value: unknown): string | null {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length > MAX_QUESTIONS) return `A role can ask up to ${MAX_QUESTIONS} questions.`;
  const seen = new Set<string>();
  for (const [i, q] of value.entries()) {
    const at = `Question ${i + 1}`;
    if (!q || typeof q !== "object" || typeof q.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(q.id) || seen.has(q.id)) return `${at} could not be read.`;
    seen.add(q.id);
    if (typeof q.label !== "string" || !q.label.trim() || q.label.length > 300) return `${at} needs its wording, in 300 characters or fewer.`;
    if (!questionKinds.some((k) => k.value === q.kind)) return `${at} needs a kind of answer.`;
    if (q.group !== undefined && (typeof q.group !== "string" || q.group.length > 60)) return `${at} has a heading that is too long.`;
    if (q.required !== undefined && typeof q.required !== "boolean") return `${at} could not be read.`;
    if (q.kind === "choice" && (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 20 || new Set(q.options).size !== q.options.length || q.options.some((o: unknown) => typeof o !== "string" || !o.trim() || o.length > ANSWER_LENGTH.choice)))
      return `${at} needs at least two different choices.`;
  }
  return null;
}

/** The answer as it is kept: trimmed, and a typed "linkedin.com/in/me" as a full address. */
export const tidyAnswer = (q: RoleQuestion, answer = "") => (q.kind === "link" ? webLink(answer) : answer.trim());

export function answerProblems(questions: RoleQuestion[], answers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of questions) {
    const answer = tidyAnswer(q, answers[q.id]);
    if (!answer) { if (q.required) out[q.id] = q.kind === "choice" ? "Please choose one." : q.kind === "date" ? "Please choose a date." : "Please answer this question."; continue; }
    if (answer.length > ANSWER_LENGTH[q.kind]) out[q.id] = `Please use ${ANSWER_LENGTH[q.kind].toLocaleString("en-IN")} characters or fewer.`;
    else if (q.kind === "choice" && !q.options?.includes(answer)) out[q.id] = "Please choose one.";
    else if (q.kind === "date" && (!/^20\d\d-\d\d-\d\d$/.test(answer) || new Date(answer + "T00:00:00Z").toISOString().slice(0, 10) !== answer)) out[q.id] = "Please choose a date.";
    else if (q.kind === "link" && !isWebLink(answer)) out[q.id] = "Please enter a full web link, such as linkedin.com/in/yourname.";
  }
  return out;
}

/** People type "behance.net/me"; the link is stored as a full address. */
export function webLink(value: string): string {
  const typed = value.trim();
  return !typed || /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
}

function isWebLink(link: string) {
  try {
    const url = new URL(link);
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") && link.length <= 500;
  } catch { return false; }
}

export function applicationProblems(
  values: ApplicationValues,
  resume: { size: number; name: string } | null,
): Partial<Record<ApplicationField, string>> {
  const out: Partial<Record<ApplicationField, string>> = {};
  if (!values.name.trim()) out.name = "Please enter your name.";
  else if (values.name.trim().length > 120) out.name = "Please use 120 characters or fewer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) || values.email.trim().length > 200)
    out.email = "Please enter a valid email address.";
  if (!/^[+\d][\d\s()-]{6,28}$/.test(values.phone.trim())) out.phone = "Please enter a valid phone number.";
  const link = webLink(values.portfolioUrl);
  if (link && !isWebLink(link)) out.portfolioUrl = "Please enter a full web link, such as behance.net/yourname.";
  if (values.message.trim().length > 3000) out.message = "Please use 3,000 characters or fewer.";
  if (!resume) out.resume = "Please attach your resume.";
  else if (!/\.pdf$/i.test(resume.name)) out.resume = "Please attach your resume as a PDF.";
  else if (resume.size > MAX_RESUME_BYTES) out.resume = "Your resume is larger than 5 MB. Please attach a smaller PDF.";
  else if (!resume.size) out.resume = "That file is empty. Please choose it again.";
  if (!values.consent) out.consent = "Please tick this box so we can keep your application.";
  return out;
}

export const isRoleSlug = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
