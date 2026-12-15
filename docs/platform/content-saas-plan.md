# Maple Content as a product: launch plan

Written 15 December 2026, from four planning reports (product and price, accounts and hosting, designer experience, payments and law) and a test of the reel flow. The owner's goal: a separate application at `content.maplestudios.ai` with its own landing page, for Maple's team and for outside designers, ready to sell as soon as possible, built by Claude and ChatGPT in parallel.

Prices and rules from outside sources were read on 15 December 2026. Points marked **check** were not confirmed.

## The plan in short

1. **Sell carousels first.** Reels and AI video stay off for customers until proven.
2. **First buyer:** a freelance designer who makes carousels for several clients.
3. **Test the output before building accounts.** Ten decks from real briefs, judged by five designers.
4. **Same code, second deployment.** The product runs from this repository in its own mode, with its own server, database, keys and storage. The agency admin stays as it is.
5. **Waitlist page, then a private beta by invitation, then paid sign-up.**

## What is sold first

| In the first paid version | Built but off | Later |
|---|---|---|
| Brief to finished carousel with photographs | Reels and AI video | Team seats, client review links |
| Editor, styles, layouts | Instagram publishing | Scheduling |
| Brand kit: logo, colours, a font pair | Canva and Figma sign-in, until approved | Uploaded fonts |
| About eight openly licensed font pairs | Calendar, review, idea inbox | 1:1 and 9:16 copies |
| One-click download: PNG zip and PDF | Characters | Customer's own AI key |
| Private workspace, plan limits, cancel, delete | | |

**Suggested prices** (to be tested, not settled)

| | Designer | Studio |
|---|---|---|
| A month | $15 / ₹999 + GST | $35 / ₹2,499 + GST |
| Carousels | 30 | 80 |
| Extra pictures | 60 | 200 |
| Client brands | 5 | 20 |

A five-slide carousel with three medium pictures cost $0.12 on the live site on 15 December. At typical use (12 carousels, 20 extra pictures) the Designer plan costs about $1.76 in AI. With Paddle's 5% + $0.50, about $12 of $15 and about $8 of ₹999 (at ₹92 to $1) is left, before hosting, support, tax and refunds. A customer who uses the full limit on ten-slide decks leaves about $6 and $2. Trial: two carousels, no card, watermarked download.

## Gate 1: is the output good enough?

- The "rich" finish is committed and live.
- Ten decks are made from real briefs (about $1.20 of AI cost, on the owner's word).
- Five designers mark which they would send to a client after at most 15 minutes of editing.
- **Pass: six of ten.** If it fails, work goes to output quality, and accounts and payments wait.

The waitlist page and the output work do not wait for this gate. Accounts, separation and payments do.

## Who builds what

One rule keeps two AI tools from colliding: **each folder has one owner.**

| | Claude | ChatGPT |
|---|---|---|
| Owns | `shared/`, `backend/src/modules/content/`, `src/components/pages/admin/content/`, `integrations/maple-content-figma/` | landing page, `backend/src/modules/auth/`, new `organizations/`, `waitlist/` and `billing/` modules, `src/middleware.ts`, new `src/app/studio/`, legal pages, new deployment files |
| Why | It knows the drawing engine and the content module, where the data separation also sits | These are mostly new files with few ties to the engine |
| Reviews | Every ChatGPT branch before merge | Every Claude branch before merge |

Working rules for both:

- Start from the latest `feature/content-creative-agents`, never `main` (323 commits behind on 15 December).
- One package, one branch, named `saas/<package>`. Keep to the files the package owns. A needed change elsewhere is written down for the other owner.
- `backend/src/routes.ts`, `access/route-manifest` and `env.ts` belong to ChatGPT from package B on. Claude asks for a line there.
- Tests and both type-checks pass before review. The result is reported with counts, failures included.
- No keys, customer data or production access in either tool. Neither pushes or releases; the owner does.
- Nobody but the owner spends money or accepts terms.

## Packages

Letters and numbers follow the planning reports.

| Wave | Claude | ChatGPT | Owner |
|---|---|---|---|
| **1. Now** | **A** finish and release the rich look | **B** landing page with waitlist | Make the ten test decks, find five designers, start the slow items below |
| **2.** | **D** take Maple's name, logo and footer out of customer output. **E** larger type, fuller text slides, no old-look slides | **P1** product mode, organisations, route allowlist. **P0** leak-test harness | Decide gate 1 |
| **3. After gate 1** | **P2** all content data scoped to an organisation. **P3** remove the one-project locks | **P5** invites, email checks, reset, limits. **P6** organisation and brand API. **P7** the product's own shell. **P10** second deployment | Server, domain, mail, separate AI keys with hard caps |
| **4.** | **P4** fair queues. **P9** credits. **G** fonts. **H** brand kit. **I** zip and PDF | **P8** first-run screens. **P11** backups and restore proof. Moderation and AI marking | Lawyer and accountant answers |
| **Gate 2: private beta** | Both run the leak tests; nobody outside enters until all pass | | Invite Maple's team, then five to ten designers |
| **5.** | **F** deck rhythm and one art direction. **J** size, alignment, picture crop. **L** saved templates | **P13** payments. **P14** public sign-up. **P15** export, deletion, legal pages | Paddle checks, one live purchase and refund |
| **Gate 3: paid launch** | | | Final go-ahead |

Order inside Claude's column is serial: D, E, G and J all edit the drawing engine, and P2, P3, P4 and P9 all edit the content module. P8 needs the content screens, so Claude hands those files over for that package.

## Keeping customers apart

- Every raw content collection already passes through one function (`db()` in `content/storage.ts`). In product mode it adds the organisation to every read and write, and refuses to run without one, so a forgotten check fails closed.
- An existing project becomes a "brand" inside an organisation, so routes and file paths keep their ids.
- Outside users never reach leads, clients, team, payroll, offers, campaigns, audit or provider keys. The product does not mount those routes at all.
- **Before any outsider enters:** two test organisations, every route called with the other's ids, files, jobs, search, errors, exports, deletion and restore. Removing the protection on purpose must make the suite fail.

## Payments

- **Paddle first, Dodo Payments as fallback.** Both act as the seller and handle foreign sales tax. Stripe India is invite-only. Lemon Squeezy has closed to new sellers. Razorpay is cheaper but leaves foreign tax to the owner; consider it later for India.
- **Ask Paddle in writing first (check):** payout to an Indian sole proprietor's bank, and whether an AI image tool is accepted.
- Indian renewals above ₹15,000 need extra approval each time, so keep them below it.

## AI provider terms

- OpenAI and Anthropic allow a paid product built on them, but not resale of raw access.
- Set 18+, block countries a provider does not serve, and pass their usage rules into our terms.
- A customer storing their own Gemini key in Maple is **unresolved** in Google's terms. Video for customers waits for an answer from Google or a lawyer.
- The backend has no content moderation yet. It is needed before strangers can generate.
- AI-made pictures probably need a machine-readable mark (EU rule since 2 August 2026, and an Indian rule). The canvas export appears to drop the provider's mark. **A lawyer should confirm; the build should assume yes.**

## Only the owner can do, slow ones first

1. Write to Paddle with the two questions; Dodo as backup.
2. Find the licence receipt for the Catilde font. Until then the product does not use it.
3. Engage a lawyer (customer terms, refunds, AI labelling, GDPR, customer keys) and an accountant (tax on sales through Paddle).
4. Start Meta business verification, only if Instagram publishing matters soon.
5. Choose the product name (working name: Maple Content), prices, the deletion period, and whether Maple's team starts fresh on the new site.
6. Provide the second server, DNS for `content.maplestudios.ai`, a mail domain, and separate OpenAI and Anthropic accounts with hard limits.

## Where reels and AI video stand

- The whole chain (template, stills, clips, edit, music, finished video) ran on the Mac with stand-in media: 1080×1920, 22.5 seconds, valid. 293 backend tests passed with 1 skipped; 43 frontend tests passed.
- Maple has not made a template ad with real AI clips, and the records show no clip or render on the live site, where video has been on since 9 December.
- It works only for the Maple Marketing project, with Gemini as the only provider. There is no Veo or Higgsfield code, no separate voiceover, and captions are not burned in.
- A first real product ad needs the owner's paid Gemini key, a product photo and a licensed track: about $2.50, or about $5 if every clip is made twice.

## Decisions the owner has made

- **15 December 2026, waitlist emails:** kept until launch, then deleted. "Launch" is read here as gate 3, when Maple Content opens to the public. At launch, in this order: send the invitations, then delete the list, backups following their own schedule. Anyone who asks to be removed sooner is removed.

## Most likely to go wrong

| Risk | What we do |
|---|---|
| Designers would not send the output to a client | Gate 1, before the expensive work |
| Figma and Canva already do enough | Sell one thing well: brief to finished deck with photographs, then an editable file in Figma |
| One customer sees another's work | Scoping that fails closed, the leak suite, a separate server |
| Free accounts burn AI money | Verified email, low trial, a daily trial budget, hard provider caps |
| Two AI tools overwrite each other | One owner per folder, small branches, cross-review |
| Claims we cannot prove | The landing page shows labelled samples only: no customers, results or quotes we do not have |
