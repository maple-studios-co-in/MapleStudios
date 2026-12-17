"use client";

import { useRef, useState } from "react";

import { answerLength, answerProblems, applicationProblems, type ApplicationField, type ApplicationValues, type RoleQuestion } from "@/lib/careers";

const FIELD =
  "w-full rounded-2xl border-2 border-transparent bg-white px-5 text-lg text-[#2a1a1b] shadow-[0_0_0_1px_rgba(42,26,27,0.14)] outline-none transition-[border-color,box-shadow] placeholder:text-[#2a1a1b]/50 hover:shadow-[0_0_0_1px_rgba(42,26,27,0.32)] focus:border-[#741a14] focus:shadow-none aria-[invalid=true]:border-[#b3261e] aria-[invalid=true]:shadow-none";
const ARROW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9' fill='none' stroke='%23741a14' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m1 1.5 6 6 6-6'/%3E%3C/svg%3E")`;
const ORDER: ApplicationField[] = ["name", "email", "phone", "portfolioUrl", "resume", "message", "consent"];
const EMPTY: ApplicationValues = { name: "", email: "", phone: "", portfolioUrl: "", message: "", consent: false };

export default function ApplicationForm({ slug, role, contact, questions = [] }: { slug: string; role: string; contact?: string; questions?: RoleQuestion[] }) {
  const own = questions.length > 0;
  const groups = [...new Set(questions.map((q) => q.group?.trim() ?? ""))];
  const [answers, setAnswers] = useState<Record<string, string>>({}), [missed, setMissed] = useState<Record<string, string>>({});
  const [values, setValues] = useState(EMPTY);
  const [resume, setResume] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<ApplicationField, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [failure, setFailure] = useState("");
  const [over, setOver] = useState(false);
  const trap = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  const clear = (field: ApplicationField) => setErrors((prev) => ({ ...prev, [field]: undefined }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    const found = applicationProblems(values, resume);
    const unanswered = answerProblems(questions, answers);
    setErrors(found);
    setMissed(unanswered);
    // The first one down the page, whichever kind it is: the form's own fields and the role's questions are mixed.
    const wrong = [...ORDER.filter((field) => found[field]).map((field) => `apply-${field}`), ...Object.keys(unanswered).map((id) => `ask-${id}`)]
      .map((id) => document.getElementById(id)).filter((el) => el !== null)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    if (wrong.length) return wrong[0].focus();
    setState("sending");
    setFailure("");
    try {
      const body = new FormData();
      body.set("role", slug);
      for (const key of ["name", "email", "phone", "portfolioUrl", "message"] as const) body.set(key, values[key]);
      for (const q of questions) body.set(`q-${q.id}`, answers[q.id] ?? "");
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
    errors[field] ? <p id={`apply-${field}-error`} role="alert" className="mt-2 text-base font-medium text-[#a3211a]">{errors[field]}</p> : null;
  const label = (field: ApplicationField, text: string, optional = false) => (
    <label htmlFor={`apply-${field}`} className="mb-2 block text-[17px] font-semibold">
      {text}{optional ? <span className="font-normal text-[#2a1a1b]/70"> (optional)</span> : null}
    </label>
  );
  const input = (field: "name" | "email" | "phone" | "portfolioUrl", text: string, props: React.InputHTMLAttributes<HTMLInputElement>, optional = false) => (
    <div>
      {label(field, text, optional)}
      <input id={`apply-${field}`} value={values[field]} aria-required={!optional} aria-invalid={Boolean(errors[field])} aria-describedby={describe(field)}
        onChange={(e) => { setValues((v) => ({ ...v, [field]: e.target.value })); clear(field); }} className={`${FIELD} h-[58px]`} {...props} />
      {error(field)}
    </div>
  );
  const answer = (id: string, value: string) => { setAnswers((a) => ({ ...a, [id]: value })); setMissed(({ [id]: _, ...rest }) => { void _; return rest; }); };
  const ask = (q: RoleQuestion) => {
    const id = `ask-${q.id}`, value = answers[q.id] ?? "", wrong = missed[q.id], described = wrong ? `${id}-error` : undefined;
    const words = <>{q.label}{q.required ? null : <span className="font-normal text-[#2a1a1b]/70"> (optional)</span>}</>;
    const told = wrong ? <p id={`${id}-error`} role="alert" className="mt-2 text-base font-medium text-[#a3211a]">{wrong}</p> : null;
    const shared = { id, value, "aria-required": !!q.required, "aria-invalid": !!wrong, "aria-describedby": described };
    // Few short choices are all shown; a longer list opens.
    if (q.kind === "choice" && (q.options?.length ?? 0) <= 4) return (
      <fieldset key={q.id} role="radiogroup" className="sm:col-span-2" aria-required={!!q.required} aria-invalid={!!wrong} aria-describedby={described}>
        <legend className="mb-2 block text-[17px] font-semibold">{words}</legend>
        <div className="flex flex-wrap gap-2.5">{q.options!.map((option, i) => (
          <label key={option} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-2xl bg-white px-5 text-[17px] transition-shadow has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#741a14]/30 ${value === option ? "shadow-[0_0_0_2px_#741a14]" : wrong ? "shadow-[0_0_0_2px_#b3261e]" : "shadow-[0_0_0_1px_rgba(42,26,27,0.14)] hover:shadow-[0_0_0_1px_rgba(42,26,27,0.32)]"}`}>
            <input id={i ? undefined : id} type="radio" name={id} checked={value === option} onChange={() => answer(q.id, option)} className="size-5 shrink-0 accent-[#741a14] outline-none" />{option}
          </label>
        ))}</div>
        {told}
      </fieldset>
    );
    const wide = q.kind === "long" || q.kind !== "date" && q.kind !== "choice" && q.label.length > 40;
    return (
      <div key={q.id} className={`flex flex-col ${wide ? "sm:col-span-2" : ""}`}>
        <label htmlFor={id} className="mb-2 block text-[17px] font-semibold">{words}</label>
        {q.kind === "long" ? <textarea {...shared} rows={4} maxLength={answerLength(q.kind)} onChange={(e) => answer(q.id, e.target.value)} className={`${FIELD} field-sizing-content min-h-[132px] resize-none py-4 leading-relaxed`} />
          : q.kind === "choice" ? <select {...shared} onChange={(e) => answer(q.id, e.target.value)} className={`${FIELD} h-[58px] cursor-pointer appearance-none bg-no-repeat pr-12`} style={{ backgroundImage: ARROW, backgroundPosition: "right 20px center" }}><option value="">Choose one</option>{q.options!.map((option) => <option key={option}>{option}</option>)}</select>
          : <input {...shared} type={q.kind === "date" ? "date" : q.kind === "link" ? "url" : "text"} inputMode={q.kind === "link" ? "url" : undefined} maxLength={q.kind === "date" ? undefined : answerLength(q.kind)} onChange={(e) => answer(q.id, e.target.value)} className={`${FIELD} h-[58px]`} />}
        {told}
      </div>
    );
  };
  const choose = (file: File | null | undefined) => { if (file) { setResume(file); clear("resume"); } };

  return (
    <section id="apply" aria-labelledby="apply-title" className="scroll-mt-[72px] px-3 pb-16 sm:px-6 lg:px-[2.5vw] lg:pb-24">
      <div className="rounded-[28px] bg-[#fdf4e3] px-5 py-12 sm:px-10 lg:rounded-[40px] lg:px-[2.5vw] lg:py-20">
        {state === "sent" ? (
          <div className="mx-auto max-w-[720px] py-8 text-center lg:py-14">
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="mx-auto"><circle cx="32" cy="32" r="32" fill="#741a14" /><path d="m20 33 8.5 8.5L45 24" fill="none" stroke="#fff3d3" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <h2 id="apply-title" ref={done} tabIndex={-1} className="mt-7 text-[clamp(2rem,4vw,3.5rem)] leading-[1.05] text-[#741a14] outline-none">We have your application</h2>
            <p className="mx-auto mt-5 max-w-[46ch] text-lg leading-relaxed">Thank you. Your details and resume for {role} are saved. If it looks like a good match, we will contact you by email or phone.</p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
            <div>
              <h2 id="apply-title" className="text-[clamp(2.25rem,4.4vw,4rem)] leading-none text-[#741a14]">Apply for this role</h2>
              <p className="mt-5 max-w-[34ch] text-lg leading-relaxed">{own ? "Tell us about yourself and attach your resume. It takes about five minutes." : "Send us your details and a resume. A portfolio link helps us see how you work."}</p>
              {contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? <p className="mt-5 text-lg">Questions? Email <a href={`mailto:${contact}`} className="inline-block max-w-full break-words font-semibold text-[#741a14] underline underline-offset-4">{contact}</a></p> : null}
            </div>
            <div className="grid content-start gap-6 sm:grid-cols-2">
              {input("name", "Full name", { type: "text", autoComplete: "name", maxLength: 120 })}
              {input("email", "Email", { type: "email", autoComplete: "email", maxLength: 200 })}
              {input("phone", own ? "Phone number (WhatsApp preferred)" : "Phone", { type: "tel", autoComplete: "tel", maxLength: 30 })}
              {questions.filter((q) => !q.group?.trim()).map(ask)}
              {own ? null : input("portfolioUrl", "Portfolio link", { type: "url", inputMode: "url", autoComplete: "url", maxLength: 500, placeholder: "behance.net/yourname" }, true)}
              <div className="sm:col-span-2">
                {label("resume", "Resume")}
                {/* The whole area is the file control: click it, or drop a file on it. */}
                <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
                  className={`relative flex min-h-[112px] items-center gap-5 rounded-2xl border-2 border-dashed px-5 py-4 transition-colors focus-within:border-solid focus-within:border-[#741a14] ${errors.resume ? "border-[#b3261e] bg-white" : over ? "border-[#741a14] bg-[#fbe9c8]" : "border-[#2a1a1b]/30 bg-white hover:border-[#741a14]"}`}>
                  <input id="apply-resume" type="file" accept="application/pdf,.pdf" aria-required="true" aria-invalid={Boolean(errors.resume)} aria-describedby={describe("resume", true)} onChange={(e) => choose(e.target.files?.[0])} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                  <svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true" className="shrink-0"><path d="M4 0h18l12 12v26a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z" fill="#741a14" /><path d="M22 0v8a4 4 0 0 0 4 4h8Z" fill="#c4462f" /><text x="17" y="31" textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="700" fontFamily="system-ui">PDF</text></svg>
                  <p className="min-w-0 text-[17px]">
                    {resume ? <><span className="block break-all font-semibold">{resume.name}</span><span className="text-[#2a1a1b]/75">{resume.size < 1048576 ? `${Math.max(1, Math.round(resume.size / 1024))} KB` : `${(resume.size / 1048576).toFixed(1)} MB`}. Choose again to replace it.</span></>
                      : <><span className="block font-semibold">Choose your resume, or drop it here</span><span id="apply-resume-hint" className="text-[#2a1a1b]/75">PDF, up to 5 MB</span></>}
                  </p>
                </div>
                {error("resume")}
              </div>
              {groups.filter(Boolean).map((group) => (
                <div key={group} role="group" aria-label={group} className="mt-4 grid content-start gap-6 border-t border-[#2a1a1b]/15 pt-8 sm:col-span-2 sm:grid-cols-2">
                  <h3 className="text-[clamp(1.4rem,1.9vw,1.75rem)] leading-tight text-[#741a14] sm:col-span-2">{group}</h3>
                  {questions.filter((q) => q.group?.trim() === group).map(ask)}
                </div>
              ))}
              {own ? null : <div className="sm:col-span-2">
                {label("message", "Anything you would like us to know", true)}
                <textarea id="apply-message" rows={4} maxLength={3000} value={values.message} aria-invalid={Boolean(errors.message)} aria-describedby={describe("message")}
                  onChange={(e) => { setValues((v) => ({ ...v, message: e.target.value })); clear("message"); }} className={`${FIELD} field-sizing-content min-h-[132px] resize-none py-4 leading-relaxed`} />
                {error("message")}
              </div>}
              <div className="sm:col-span-2">
                <label className="flex cursor-pointer gap-4 text-[17px] leading-relaxed">
                  <input id="apply-consent" type="checkbox" checked={values.consent} aria-required="true" aria-invalid={Boolean(errors.consent)} aria-describedby={describe("consent")}
                    onChange={(e) => { setValues((v) => ({ ...v, consent: e.target.checked })); clear("consent"); }} className="mt-1 size-[22px] shrink-0 accent-[#741a14]" />
                  <span>I agree that Maple Studios may store my details and resume to consider me for this role. <a href="/privacy#job-applications" target="_blank" className="font-semibold text-[#741a14] underline underline-offset-4">How we handle applications</a></span>
                </label>
                {error("consent")}
              </div>
              <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden"><label>Website<input ref={trap} type="text" tabIndex={-1} autoComplete="off" /></label></div>
              <div className="sm:col-span-2">
                {failure ? <p role="alert" className="mb-5 rounded-2xl bg-white px-5 py-4 text-[17px] font-medium text-[#a3211a]">{failure}</p> : null}
                <button type="submit" disabled={state === "sending"} className="inline-flex min-h-[60px] w-full cursor-pointer items-center justify-center rounded-full bg-[#741a14] px-10 text-lg font-semibold text-white outline-none transition-[background-color,transform] hover:bg-[#5a120d] focus-visible:ring-4 focus-visible:ring-[#c4462f] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 sm:w-auto">
                  {state === "sending" ? "Sending your application…" : "Send application"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
