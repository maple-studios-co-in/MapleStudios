/** Rules shared by the application form, the route that receives it and the careers editor. */
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
/** The resume plus the typed fields and the form's own framing. */
export const MAX_APPLICATION_BYTES = MAX_RESUME_BYTES + 64 * 1024;

export type ApplicationValues = {
  name: string;
  email: string;
  phone: string;
  portfolioUrl: string;
  message: string;
  consent: boolean;
};
export type ApplicationField = keyof ApplicationValues | "resume";

/** People type "behance.net/me"; the link is stored as a full address. */
export function portfolioAddress(value: string): string {
  const typed = value.trim();
  return !typed || /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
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
  const link = portfolioAddress(values.portfolioUrl);
  if (link) {
    let valid = false;
    try {
      const url = new URL(link);
      valid = ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") && link.length <= 500;
    } catch {}
    if (!valid) out.portfolioUrl = "Please enter a full web link, such as behance.net/yourname.";
  }
  if (values.message.trim().length > 3000) out.message = "Please use 3,000 characters or fewer.";
  if (!resume) out.resume = "Please attach your resume.";
  else if (!/\.pdf$/i.test(resume.name)) out.resume = "Please attach your resume as a PDF.";
  else if (resume.size > MAX_RESUME_BYTES) out.resume = "Your resume is larger than 5 MB. Please attach a smaller PDF.";
  else if (!resume.size) out.resume = "That file is empty. Please choose it again.";
  if (!values.consent) out.consent = "Please tick this box so we can keep your application.";
  return out;
}

export const isRoleSlug = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
