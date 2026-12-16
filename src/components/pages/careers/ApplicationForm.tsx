"use client";

import { useRef, useState } from "react";

import { applicationProblems, type ApplicationField, type ApplicationValues } from "@/lib/careers";

const FIELD =
  "w-full rounded-[8px] border border-[#fff3d3]/45 bg-transparent px-5 font-sans-luxury text-[16px] text-[#fff3d3] outline-none transition-colors focus:border-[#fff3d3] focus-visible:ring-2 focus-visible:ring-[#fff3d3]/50 aria-[invalid=true]:border-[#ffcf9a] [&:-webkit-autofill]:[-webkit-text-fill-color:#fff3d3] [&:-webkit-autofill]:[transition:background-color_9999s_ease-in-out_0s] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#741a14_inset]";
const ORDER: ApplicationField[] = ["name", "email", "phone", "portfolioUrl", "resume", "message", "consent"];
const EMPTY: ApplicationValues = { name: "", email: "", phone: "", portfolioUrl: "", message: "", consent: false };

export default function ApplicationForm({ slug, role, contact }: { slug: string; role: string; contact?: string }) {
  const [values, setValues] = useState(EMPTY);
  const [resume, setResume] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<ApplicationField, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [failure, setFailure] = useState("");
  const trap = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  const clear = (field: ApplicationField) => setErrors((prev) => ({ ...prev, [field]: undefined }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    const found = applicationProblems(values, resume);
    setErrors(found);
    const first = ORDER.find((field) => found[field]);
    if (first) return document.getElementById(`apply-${first}`)?.focus();
    setState("sending");
    setFailure("");
    try {
      const body = new FormData();
      body.set("role", slug);
      for (const key of ["name", "email", "phone", "portfolioUrl", "message"] as const) body.set(key, values[key]);
      body.set("consent", "yes");
      body.set("website", trap.current?.value ?? "");
      body.set("resume", resume!);
      const response = await fetch("/api/careers/apply", { method: "POST", body });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(result?.error);
      setState("sent");
      requestAnimationFrame(() => done.current?.focus());
    } catch (error) {
      // A dropped connection has only the browser's own wording, which helps nobody.
      const told = error instanceof Error && !(error instanceof TypeError) ? error.message : "";
      setFailure(told || "We could not send your application. Please try again; your details are still here.");
      setState("idle");
    }
  }

  const describe = (field: ApplicationField, hint?: boolean) =>
    [errors[field] ? `apply-${field}-error` : "", hint ? `apply-${field}-hint` : ""].filter(Boolean).join(" ") || undefined;
  const error = (field: ApplicationField) =>
    errors[field] ? <p id={`apply-${field}-error`} role="alert" className="mt-2 font-sans-luxury text-[15px] text-[#ffcf9a]">{errors[field]}</p> : null;
  const label = (field: ApplicationField, text: string, optional = false) => (
    <label htmlFor={`apply-${field}`} className="mb-2 block font-sans-luxury text-[16px] font-bold text-[#fff3d3]">
      {text}{optional ? <span className="font-normal text-[#fff3d3]/80"> (optional)</span> : null}
    </label>
  );
  const input = (field: "name" | "email" | "phone" | "portfolioUrl", text: string, props: React.InputHTMLAttributes<HTMLInputElement>, optional = false) => (
    <div>
      {label(field, text, optional)}
      <input id={`apply-${field}`} value={values[field]} aria-required={!optional} aria-invalid={Boolean(errors[field])} aria-describedby={describe(field)}
        onChange={(e) => { setValues((v) => ({ ...v, [field]: e.target.value })); clear(field); }} className={`${FIELD} h-[56px]`} {...props} />
      {error(field)}
    </div>
  );

  return (
    <section id="apply" aria-labelledby="apply-title" className="scroll-mt-[72px] bg-[#741a14] px-[18px] py-[max(64px,7vw)] text-[#fff3d3] lg:px-[8%]">
      {state === "sent" ? (
        <div className="mx-auto max-w-[820px]">
          <h2 id="apply-title" ref={done} tabIndex={-1} className="font-serif-luxury text-[max(32px,3.4vw)] leading-tight outline-none">Thank you, we have your application</h2>
          <p className="mt-5 font-sans-luxury text-[18px] leading-relaxed">Your details and resume for {role} are saved. If it looks like a good match, we will contact you by email or phone.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mx-auto max-w-[820px]">
          <h2 id="apply-title" className="font-serif-luxury text-[max(32px,3.4vw)] leading-tight">Apply for {role}</h2>
          <div className="mt-9 grid gap-7 md:grid-cols-2">
            {input("name", "Full name", { type: "text", autoComplete: "name", maxLength: 120 })}
            {input("email", "Email", { type: "email", autoComplete: "email", maxLength: 200 })}
            {input("phone", "Phone", { type: "tel", autoComplete: "tel", maxLength: 30 })}
            {input("portfolioUrl", "Portfolio link", { type: "url", inputMode: "url", autoComplete: "url", maxLength: 500 }, true)}
            <div className="md:col-span-2">
              {label("resume", "Resume")}
              <input id="apply-resume" type="file" accept="application/pdf,.pdf" aria-required="true" aria-invalid={Boolean(errors.resume)} aria-describedby={describe("resume", true)}
                onChange={(e) => { setResume(e.target.files?.[0] ?? null); clear("resume"); }}
                className={`${FIELD} cursor-pointer py-3 pl-3 file:mr-4 file:h-[36px] file:cursor-pointer file:rounded-[6px] file:border-0 file:bg-[#fff3d3] file:px-4 file:font-bold file:text-[#741a14]`} />
              <p id="apply-resume-hint" className="mt-2 font-sans-luxury text-[15px] text-[#fff3d3]/85">PDF, up to 5 MB.</p>
              {error("resume")}
            </div>
            <div className="md:col-span-2">
              {label("message", "Anything you would like us to know", true)}
              <textarea id="apply-message" rows={5} maxLength={3000} value={values.message} aria-invalid={Boolean(errors.message)} aria-describedby={describe("message")}
                onChange={(e) => { setValues((v) => ({ ...v, message: e.target.value })); clear("message"); }} className={`${FIELD} py-4 leading-relaxed`} />
              {error("message")}
            </div>
            <div className="md:col-span-2">
              <label className="flex cursor-pointer gap-4 font-sans-luxury text-[16px] leading-relaxed">
                <input id="apply-consent" type="checkbox" checked={values.consent} aria-required="true" aria-invalid={Boolean(errors.consent)} aria-describedby={describe("consent")}
                  onChange={(e) => { setValues((v) => ({ ...v, consent: e.target.checked })); clear("consent"); }} className="mt-1 size-5 shrink-0 accent-[#fff3d3]" />
                <span>I agree that Maple Studios may store my details and resume to consider me for this role. <a href="/privacy#job-applications" target="_blank" className="underline underline-offset-4">How we handle applications</a></span>
              </label>
              {error("consent")}
            </div>
          </div>
          <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden"><label>Website<input ref={trap} type="text" tabIndex={-1} autoComplete="off" /></label></div>
          {failure ? <p role="alert" className="mt-7 font-sans-luxury text-[16px] text-[#ffcf9a]">{failure}</p> : null}
          <button type="submit" disabled={state === "sending"} className="mt-8 inline-flex h-[56px] cursor-pointer items-center rounded-[8px] bg-[#fff3d3] px-8 font-sans-luxury text-[16px] font-bold text-[#741a14] transition-colors hover:bg-white disabled:cursor-wait disabled:opacity-75">
            {state === "sending" ? "Sending your application…" : "Send application"}
          </button>
          {contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? <p className="mt-7 font-sans-luxury text-[16px]">Questions about this role? Email <a href={`mailto:${contact}`} className="underline underline-offset-4">{contact}</a>.</p> : null}
        </form>
      )}
    </section>
  );
}
