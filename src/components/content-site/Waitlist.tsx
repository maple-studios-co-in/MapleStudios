"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Waitlist({ consent }: { consent: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (joined) confirmation.current?.focus();
  }, [joined]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(fields)),
        credentials: "omit",
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 202) setJoined(true);
      else if (response.status === 429) setError("Too many attempts. Please try again in a few minutes.");
      else if (response.status === 400) setError("Check your email address and optional answer, then try again.");
      else setError("We couldn’t save your details. Please try again.");
    } catch {
      setError("We couldn’t send your request. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="waitlist" className="mc-wait" aria-labelledby="mc-invite" tabIndex={-1}>
      <div>
        <h2 id="mc-invite" ref={confirmation} tabIndex={-1}>{joined ? "Request received." : "By invitation, for now."}</h2>
        <p>{joined ? "We’ll write to you when there’s a place." : "We’re opening Maple Content to a few designers at a time. Tell us where to write."}</p>
      </div>
      {!joined && (
        <form method="post" action="/api/waitlist" onSubmit={submit} aria-describedby="mc-consent">
          <label>Email
            <input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@studio.com" />
          </label>
          <label>What do you make most? <span>(optional)</span>
            <input name="makes" maxLength={160} placeholder="Carousels, posters, brand guides…" />
          </label>
          <div hidden aria-hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <p id="mc-consent">{consent} <a href="/privacy#invite-requests" target="_top">Privacy notice</a></p>
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={pending} className="mc-cta">
            {pending ? "Sending…" : "Request an invite"} <ArrowRight aria-hidden />
          </Button>
        </form>
      )}
    </section>
  );
}
