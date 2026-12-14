# An owner can give someone a one-time link to choose a new password

Deployed 14 December 2026, 13:08 UTC at `9d50815f12c79f49ba0e796f8927e33939e1d92d`, from `feature/content-creative-agents`. Previous live revision: `2f4578f61f12b0f92d7848460c1c2a331530acf9`. Full release: both builds swapped, both services restarted. No dependency change and no data migration (five optional fields on a sign-in account, none indexed). Approved by the owner in session ("Owner-issued link", "Yes, release it").

## Why

A person who forgot their password had no way back in. Sign-in needs the password, a change of password needs the current one, and the first-setup link is refused once an account is set up. The owner asked whether a forgot-password option existed and chose an owner-issued link over an emailed one.

## What is in it

- **Making a link.** Under Settings, Sign-in accounts, an owner presses "Reset link" beside another person's account and is shown a private link once (`/account/reset#…`). Nothing is emailed. Only the link's digest is stored. The button is offered for accounts that are active, already set up and not one's own.
- **Using it.** The person opens the link and chooses a password of 12 to 200 characters. A link works once and for 24 hours. Their current password keeps working until the link is used; using it ends every session the account had.
- **Who may make one.** An owner on their own individual account, never the shared key, never for their own account.
- **When a link dies.** When another is made for the same person; when the person is disabled, has their role changed under Sign-in accounts, or changes their own password; when the owner who made it is disabled, stops being an owner, changes their password or has it reset. The maker is checked again at the moment of use.
- **Audit.** Making a link (`account.password-reset`) and using one (`account.password-reset-used`) are in the access audit. Neither record holds the link.
- **Sign-in screen.** It says "Forgotten your password? Ask a Maple Studios owner for a reset link."
- **Code.** `backend/src/modules/auth/password-reset.ts`; routes `POST /auth/admins/:id/password-reset` (owner) and `POST /auth/password-reset` (public, under the sign-in rate limit), both in the route list; the page `src/app/account/reset/page.tsx`; `src/lib/admin/account-link-proxy.ts`, which the setup page's proxy now shares.

## Checks

- **Before commit, on the Mac.** Both type-checks, lint, frontend 258, production build; 7 new reset tests with the setup, sign-in and route-list tests (28 of 28); three safeguards broken on purpose each failed a test; the whole flow tried in a local browser against an in-memory database. An independent review found that a link outlived the owner who made it; the maker rule above was added before commit. The full backend run on the Mac was 1,329 passed, 1 skipped and 4 failed, all four in `r2-primary.test.ts` answering 503 because the Mac had under 2 GiB free.
- **Server candidate.** 1,332 backend tests passed, 2 skipped across 119 files, none failed (the four upload tests included); both builds passed.
- **Release.** No pending jobs or active writes; backups authenticated (`pre-carousel-9d50815f`, `cms-9d50815f.enc`); web and API ready and the live access checks passed. Receipt: `/home/deploy/private/reset-link-9d50815f/`. Scripts: `/home/deploy/private/reset-link-release/`.
- **After the release.** The API shut down on request, started again and its scheduler started; `readyz` answers 200; the home page, `/terms`, `/account/setup` and `/account/reset` answer 200 from outside, and the reset page carries its heading. On the server, the public reset route answers a made-up link with 400 and the standard sentence, and the owner route answers 401 without a sign-in. The log since the restart holds no warning but the expected disconnect at shutdown, and no 5xx answer; both error logs are empty. The live checkout has no changed tracked file.

## Not verified

- The feature on the live site as a signed-in owner: no link has been made or used there.
- The setup page in a browser after its proxy moved to the shared helper (its existing test passed through the real backend, and the page answers 200).
- The fixes made after the review were not read by a second reviewer.

## Limits

- A sole owner who forgets their password still has no way back in: nobody else can make their link. A second owner account is the remedy.
- There is no "cancel link" button. Making another link, disabling the person or changing their role under Sign-in accounts cancels one; assigning access roles in the roles panel does not.
- The public route's rate limit counts by the address the web server forwards, as the setup link's always has.
- `platform-route-manifest.json` and `rbac-route-inventory.md` were not regenerated for the two new routes.
