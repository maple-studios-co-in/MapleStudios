"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MailCheck } from "lucide-react";

export default function RecoverAccount({
  email,
  onEmail,
  onBack,
}: {
  email: string;
  onEmail: (email: string) => void;
  onBack: () => void;
}) {
  const [step, setStep] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const sent = step === "sent";
  const sending = step === "sending";
  useEffect(() => {
    if (sent) heading.current?.focus();
  }, [sent]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending || sent) return;
    setStep("sending");
    setError("");
    try {
      const response = await fetch("/api/account/forgot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
        cache: "no-store",
        redirect: "error",
      });
      if (response.status === 202) {
        setStep("sent");
        return;
      }
      setError(
        response.status === 429
          ? "Too many requests. Please try again in 15 minutes."
          : response.status === 400
            ? "Check your work email and try again."
            : "Email recovery is unavailable. Ask another Maple Studios owner for a private reset link.",
      );
    } catch {
      setError(
        "We couldn’t confirm the request. Check your inbox and connection before trying again.",
      );
    }
    setStep("ready");
  }
  return (
    <section
      aria-labelledby="recovery-title"
      className="w-full max-w-[400px] rounded-[14px] border border-[#d8c3a5]/30 bg-[#fff8ed] p-7 font-sans-luxury text-[#211b17] shadow-2xl sm:p-8"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#741a14]">
        Maple Studios
      </p>
      {sent && <MailCheck className="mt-6 size-8 text-[#741a14]" aria-hidden />}
      <h1
        id="recovery-title"
        ref={heading}
        tabIndex={-1}
        className="mt-3 font-serif-luxury text-[32px] leading-tight outline-none"
      >
        {sent ? "Check your inbox" : "Reset your password"}
      </h1>
      {sent ? (
        <div
          role="status"
          className="mt-4 space-y-4 text-sm leading-relaxed text-[#554943]"
        >
          <p>
            If <strong className="break-all">{email.trim()}</strong> belongs to
            an active account, look for a reset email from Maple Studios.
          </p>
          <p>
            The link works once for 15 minutes. If you already requested one,
            use the email you received earlier.
          </p>
          <p>
            Missing the email? Check spam or ask another owner for a private
            reset link.
          </p>
          <button
            className="min-h-11 font-semibold text-[#741a14] underline underline-offset-4"
            type="button"
            onClick={() => setStep("ready")}
          >
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-5">
          <p className="text-sm leading-relaxed text-[#554943]">
            Enter your work email to request a one-time link. It expires in 15
            minutes.
          </p>
          <label className="block text-sm font-medium">
            Work email
            <input
              type="email"
              autoFocus
              value={email}
              disabled={sending}
              onChange={(e) => {
                onEmail(e.target.value);
                setError("");
              }}
              required
              maxLength={254}
              autoComplete="username"
              placeholder="you@maplestudios.ai"
              className="mt-2 w-full rounded-lg border border-[#97887c] bg-white px-4 py-3 text-base focus:outline-[#741a14]"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-[#941d16]">
              {error}
            </p>
          )}
          <button
            disabled={sending}
            type="submit"
            className="min-h-12 w-full rounded-full bg-[#741a14] px-4 text-sm font-semibold text-[#fff8ed] hover:bg-[#601712] disabled:opacity-60"
          >
            {sending ? "Requesting link…" : "Send reset link"}
          </button>
        </form>
      )}
      <button
        type="button"
        onClick={onBack}
        className="mx-auto mt-2 flex min-h-11 items-center gap-2 text-sm font-medium text-[#741a14] hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Back to sign in
      </button>
    </section>
  );
}
