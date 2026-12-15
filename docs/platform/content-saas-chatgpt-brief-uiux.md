# Brief for ChatGPT: UI/UX revision of the landing page and the carousel editor

Paste everything below the line into ChatGPT (Codex), opened on this repository. Send it only after the owner says the carousel release of 15 December is live.

---

You are revising two things beside another AI tool (Claude). Read `docs/platform/content-saas-plan.md` first, then `docs/platform/carousel-editor-notes.md`. Do this before package P1.

**Who it is for:** a freelance designer making carousels for several clients, and Maple's own team. They judge it in ten minutes: does the first deck look good, can they find the controls, do the files come out cleanly.

## Part 1: landing page, branch `saas/landing-waitlist`

1. Merge the latest `feature/content-creative-agents` into your branch.
2. Finish the two review fixes first: the waitlist in the privacy notice (kept until Maple Content opens to the public, then deleted; anyone can ask to be removed sooner), and `waitlistRoutes` in `backend/src/scripts/access-inventory.ts` with the workaround in `access-manifest.test.ts` removed.
3. Use the real slides in `public/content-site/samples/sample-01.jpg` to `sample-05.jpg` (1080 × 1350). They came out of the tool; the brand "Harbour Table" is invented, so label them "Sample brand". Add them to the asset allowlist in `src/middleware.ts`. They are pictures: do not pretend their text is editable on the page. Your own drawn slides may stay for the brand-switch and edit demonstration.
4. Revise hierarchy, spacing, type and motion. One action: "Join the waitlist". No invented customers, numbers, quotes or dates, and no claim of a Canva or Figma connection.

## Part 2: carousel editor, new branch `saas/ui-editor` from the latest `feature/content-creative-agents`

**You now own** `src/components/pages/admin/content/**`, except these, which stay with Claude because they decide what a slide looks like: `carousel-renderer.ts` and its test, `studio/layout-module.ts`, `studio/canvas-geometry.ts`, `studio/composed-regions.ts`, `studio/fit-*.ts`, `studio/file-names.ts`. In `studio/Filmstrip.tsx` you may change how things look, not how text areas are worked out. Claude will not edit your files until your branch is merged.

**Do not touch** `shared/`, `backend/`, `integrations/`, package manifests and lockfiles. If you need a change there, write it in your report.

**What to improve, most important first**

1. **Starting.** The box sits inside an agency console. Make topic, look and "next" the whole of it, with nothing else competing.
2. **The cost screen** reads like accounting (a four-decimal sum "set aside", the model's name, several brief fields). Say plainly what will be made and the most it can cost, with the rest behind "More options". Keep the exact amounts reachable.
3. **The editor.** One clear next action at a time. Group the right panel by what a designer thinks in: text, picture, look, layout. "Finish" and "Use deep colours" are new and deserve a visual choice, not a plain list.
4. **Getting the files out.** One obvious download for the deck and one for the slide. Canva and Figma second.
5. **Words.** Plain, short, no internal terms. An error says what happened and what to do.
6. **Small screens and keyboard.** 375, 768, 1000 × 650 and 1440 × 900. Visible focus, 4.5:1 text, reduced motion.

**What must not change**

- Nothing is spent without a screen that shows the cost and a press that confirms it.
- Unsaved edits are never lost or overwritten by an arriving result. Protected slides stay protected.
- What each role may see and do. The server decides; do not only hide a button, and do not offer one that will be refused.
- Saved decks, undo, shortcuts, version restore, review and publishing keep working.
- Take standards from other design tools, never their names, artwork, wording or look.

**Rules**

- No secrets, production access, paid AI calls or real client data. Use made-up content.
- Do not push, deploy or merge. Branch names do not start with `codex/`.
- Node 22. Before reporting: `npx tsc --noEmit -p .`, `npm run lint`, `npm run build`, and `node --test` over every `*.test.mjs` under `src`. Update a test only when the behaviour it checks was meant to change, and say which.

**Report back**, per branch: commit, what changed and why, before and after pictures at the four sizes, test counts with any failure quoted, what you could not check, and anything you need from Claude's files.
