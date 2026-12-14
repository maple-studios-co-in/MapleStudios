"use client";
import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "../AdminShell";
import { teamRequest } from "../team/api";
import { Btn, Card, Field, Input, Select, PageHead, Badge } from "./ui";
import { canAccess } from "@/lib/admin/permissions";
import Integrations from "../settings/Integrations";
import AccessAudit from "../settings/AccessAudit";
import AccessSettings from "../settings/AccessSettings";
import Link from "next/link";
import EmployeeInvitations from "../team/EmployeeInvitations";
type Account = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  active: boolean;
  setupPending?: boolean;
};
type ResetLink = { id: string; name: string; email: string; expiresAt: string; resetUrl: string };
export default function Settings() {
  const { account, signOut } = useAdmin();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // A reset link is shown once, here, to the owner who made it. It is not kept in the page after they leave.
  const [reset, setReset] = useState<ResetLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState({
    name: "",
    email: "",
    role: "member",
    password: "",
  });
  const [password, setPassword] = useState({
    currentPassword: "",
    password: "",
  });
  const load = useCallback(async () => {
    if (account?.role !== "owner") return;
    try {
      setAccounts(
        (await teamRequest<{ items: Account[] }>("/auth/admins")).items,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load accounts.");
    }
  }, [account?.role]);
  useEffect(() => {
    void load();
  }, [load]);
  async function run(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    // Any other change to accounts can withdraw a waiting link, so a link already on screen is not left there.
    setReset(null);
    setCopied(false);
    try {
      await fn();
      setMessage(success);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        title="Settings"
        sub="Your account, people, permissions and company connections."
      />
      {error ? (
        <p role="alert" className="mb-4 text-red-800">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="mb-4 text-green-800">
          {message}
        </p>
      ) : null}
      {canAccess(account,"generation","read") && <p className="mb-6 rounded-xl border bg-white/60 p-4 text-sm">Brand, models and creative preferences now have their own space. <Link href="/admin/content/settings" className="font-medium underline underline-offset-4">Open Creative settings →</Link></p>}
      <Card>
        <h2 className="mb-3 text-xl">Your account</h2>
        <p>
          {account?.name} · {account?.email} · {account?.role}
        </p>
        <form
          className="mt-4 grid gap-4 md:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await teamRequest("/auth/password", "POST", password);
              setPassword({ currentPassword: "", password: "" });
              signOut();
            }, "Password changed. Sign in again.");
          }}
        >
          <Field label="Current password">
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={password.currentPassword}
              onChange={(e) =>
                setPassword({ ...password, currentPassword: e.target.value })
              }
            />
          </Field>
          <Field label="New password (12+ characters)">
            <Input
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={password.password}
              onChange={(e) =>
                setPassword({ ...password, password: e.target.value })
              }
            />
          </Field>
          <div className="flex items-end">
            <Btn disabled={busy} type="submit">
              Change password
            </Btn>
          </div>
        </form>
      </Card>
      {account?.role === "owner" ? (
        <>
          <EmployeeInvitations onIssued={load} />
          <Card className="mt-5">
            <h2 className="mb-3 text-xl">Sign-in accounts</h2>
            <p className="mb-4 text-sm text-[#6b6259]">
              Owners manage access. Reusable roles below control module permissions. Creating an employee record does not grant sign-in access.
              If someone has forgotten their password, make them a reset link here.
            </p>
            {accounts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d8c3a5] py-3"
              >
                <div>
                  <p>
                    {a.name} · {a.email}
                  </p>
                  <Badge>{a.setupPending ? "setup pending" : a.active ? a.role : "disabled"}</Badge>
                </div>
                {a.id !== account.id ? (
                  <div className="flex flex-wrap gap-2">
                    <Select
                      aria-label={`Role for ${a.email}`}
                      disabled={busy || a.setupPending}
                      value={a.role}
                      onChange={(e) =>
                        void run(
                          () =>
                            teamRequest(`/auth/admins/${a.id}`, "PATCH", {
                              role: e.target.value,
                            }),
                          "Role changed; old sessions revoked.",
                        )
                      }
                    >
                      <option value="member">Member</option>

                      <option value="owner">Owner</option>
                    </Select>
                    <Btn
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            teamRequest(`/auth/admins/${a.id}`, "PATCH", {
                              active: a.setupPending ? false : !a.active,
                            }),
                          a.setupPending ? "Invitation cancelled. Create a new setup link to invite again." : a.active
                            ? "Access revoked immediately."
                            : "Account enabled.",
                        )
                      }
                    >
                      {a.setupPending ? "Cancel invitation" : a.active ? "Disable" : "Enable"}
                    </Btn>
                    {a.active && !a.setupPending ? (
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const link = await teamRequest<Omit<ResetLink, "id">>(`/auth/admins/${a.id}/password-reset`, "POST", {});
                            setReset({ ...link, id: a.id });
                          }, "Reset link made. Nothing has been emailed.")
                        }
                      >
                        Reset link
                      </Btn>
                    ) : null}
                  </div>
                ) : null}
                {reset?.id === a.id ? (
                  <div className="w-full rounded-lg border border-[#d8c3a5] p-4">
                    <p className="text-sm">
                      Give this link to {reset.name} privately. It works once and expires{" "}
                      {new Date(reset.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST. Their current
                      password keeps working until they use it. Making another link, disabling them or changing their role here cancels
                      this one. It also stops working if your own access or password changes.
                    </p>
                    <label className="mt-2 block text-sm">
                      Private reset link
                      <input readOnly value={reset.resetUrl} className="my-2 w-full rounded border p-2" onFocus={(e) => e.target.select()} />
                    </label>
                    <Btn
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(reset.resetUrl);
                          setCopied(true);
                        } catch {
                          setError("Select and copy the private link above.");
                        }
                      }}
                    >
                      {copied ? "Copied" : "Copy private link"}
                    </Btn>
                  </div>
                ) : null}
              </div>
            ))}
          </Card>
          <Card className="mt-5">
            <h2 className="mb-3 text-xl">Create an account</h2>
            <p className="mb-4 text-sm">
              Set a unique initial password and share it securely. No invitation
              email is sent from this form.
            </p>
            <form
              className="grid gap-4 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await teamRequest("/auth/admins", "POST", draft);
                  setDraft({
                    name: "",
                    email: "",
                    role: "member",
                    password: "",
                  });
                }, "Account created.");
              }}
            >
              <Field label="Name">
                <Input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </Field>
              <Field label="Work email">
                <Input
                  type="email"
                  required
                  value={draft.email}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.value })
                  }
                />
              </Field>
              <Field label="Role">
                <Select
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </Select>
              </Field>
              <Field label="Initial password (12+ characters)">
                <Input
                  required
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                  value={draft.password}
                  onChange={(e) =>
                    setDraft({ ...draft, password: e.target.value })
                  }
                />
              </Field>
              <Btn type="submit" variant="primary" disabled={busy}>
                Create account
              </Btn>
            </form>
          </Card>
        </>
      ) : null}
      {account?.role === "owner" && <div id="roles"><AccessSettings /></div>}
      {canAccess(account,"audit","read") && <AccessAudit />}
      {canAccess(account,"integrations","read") && <Integrations />}
    </>
  );
}
