# First brief for ChatGPT: package B, landing page with waitlist

Paste everything below the line into ChatGPT (Codex), opened on this repository.

---

You are working beside another AI tool (Claude) on the same repository. Read `docs/platform/content-saas-plan.md` first. You own only the files listed here.

**Start**
- Fetch, then branch from the latest `origin/feature/content-creative-agents`. Do not use `main`; it is hundreds of commits behind.
- Work in your own worktree. Branch name: `saas/landing-waitlist`. Do not use a `codex/` prefix.

**Goal**
A public landing page for Maple Content (working name), served at `/` when the host is `content.maplestudios.ai`, with a waitlist form. `maplestudios.ai` must not change in any way.

**You may create or edit**
- A new page folder under `src/app/` for this page and its thank-you state, and new components under `src/components/content-site/`.
- `src/middleware.ts`: host rule only. On the new host, only this page, its form, its assets, `/privacy` and `/terms` may be reached. Everything else, including `/admin` and `/api/admin`, is refused.
- A new backend module `backend/src/modules/waitlist/`, one line in `backend/src/routes.ts`, and the access route manifest entry it needs.
- Tests for the above.

**Do not touch**
`shared/`, `backend/src/modules/content/`, `src/components/pages/admin/`, `integrations/`, package manifests and lockfiles. If you need a change there, write it in your report.

**Page**
One action everywhere: "Join the waitlist".

| Section | Copy to start from |
|---|---|
| Hero | Carousels that look designed. Type a topic. Get a full set of slides in your brand, with text you can still edit. |
| One deck, any client | Change the brand and every slide follows. |
| Control | Real text, not a flattened picture. Click a line, change it, export again. |
| Form | Be first to try it. We are opening Maple Content to a small group of designers. |

- Visual idea: one continuous strip of slides crossing the page. Choosing one of three invented brands recolours the whole strip. Label them "Sample brand".
- Use placeholder slide images in `public/content-site/`, named so they can be swapped. Claude will supply real samples.
- Use Geist. Do not use the Catilde font: its licence for this site is unconfirmed.
- Reuse `LogoMark`, `ui/button`, `Reveal` and `BlurTextReveal` where they fit. Do not inherit the agency site's metadata, navigation, sound or page transitions. Give the page its own title, description, canonical address and share image.
- It must work at 375, 768 and 1440 pixels wide, by keyboard, and with reduced motion.

**Claims**
Do not invent customers, numbers, results, quotes or logos. Do not say it connects to Canva or Figma. Do not promise dates or prices.

**Waitlist**
- Fields: email (required) and "What do you make most?" (optional). State the purpose beside the form and link `/privacy`.
- Store each email once, case-insensitively, with the date and the consent wording shown. A repeat sign-up gets the same answer as a new one, so the form does not reveal who is on the list.
- Validate on the server, limit the body size and the rate, and add a hidden trap field. Never log the email address.
- Only a signed-in owner may read the list. Send no email.

**Rules**
- No secrets, no production access, no paid API calls, no real personal data in tests.
- Do not push, deploy, merge or change DNS. The owner does that.
- Node 22. Before you report: `npx tsc --noEmit -p .` in the root and in `backend/`, `npm run lint`, `npm run build`, the frontend `node --test` files, and your backend tests.

**Report back**
Branch and commit, files changed, test counts with any failure quoted, screenshots at three widths, what you could not verify, and anything you need from Claude's files.
