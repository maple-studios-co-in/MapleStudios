"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
// The link carries its secret after the #, which browsers never send to a server. It is taken off the address bar as soon as it is read.
export default function AccountReset() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) setToken(hash);
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords must match.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/account/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok)
        throw Error(
          Array.isArray(d?.details) &&
            d.details.some((x: { field?: string }) => x.field === "password")
            ? "Use a password of 12 to 200 characters."
            : d?.error || "The password could not be changed.",
        );
      setToken("");
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="maple-workspace min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-xl border bg-card p-8 shadow-sm">
        <p className="text-sm font-medium text-muted-foreground">
          MAPLE STUDIOS
        </p>
        <h1 className="mt-3 text-2xl font-semibold">
          {done ? "Your password is changed" : "Choose a new password"}
        </h1>
        {done ? (
          <>
            <p className="my-5 text-sm">
              Sign in with your new password. You have been signed out
              everywhere else.
            </p>
            <Link
              className="inline-block rounded-md bg-primary px-5 py-3 text-primary-foreground"
              href="/admin"
            >
              Sign in
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <p className="text-sm text-muted-foreground">
              Emailed links work once for 15 minutes. A private link made by an
              owner works once for 24 hours.
            </p>
            {!token ? (
              <p role="alert" className="text-sm text-destructive">
                This link is incomplete. Open the full link from your email or
                request another one.
              </p>
            ) : null}
            <label className="block text-sm">
              New password
              <input
                className="mt-1 w-full rounded-md border bg-background p-3"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={200}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Use at least 12 characters.
            </p>
            <label className="block text-sm">
              Confirm new password
              <input
                className="mt-1 w-full rounded-md border bg-background p-3"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <button
              className="w-full rounded-md bg-primary p-3 text-primary-foreground disabled:opacity-50"
              disabled={busy || !token}
            >
              {busy ? "Saving…" : "Change my password"}
            </button>
            <Link
              href="/admin?forgot=1"
              className="block py-3 text-center text-sm underline underline-offset-4"
            >
              Request a new link
            </Link>
          </form>
        )}
      </section>
    </main>
  );
}
