# Creative agents and connector activation

The Content Settings copywriting tab stores up to 24 Markdown skills per project, 16 KB each, with ten previous versions. Imports and edits become proposals; an owner activates a reviewed version. Approved files are selected automatically by relevance or explicitly (up to six). The model receives only scoped writing guidance, not executable skills or tools. Imports do not train the model.

The Script step contains a Claude assistant. It uses the current unsaved script, topic/brief, scoped factual references, brand settings and approved skills. Prepare shows the selected skills and cost reservation; Generate calls the existing configured provider. Apply changes only the local draft; Save remains a separate revision-checked action. Conversation context is bounded and transient. Requests are idempotent, share existing budgets and admission limits, and preserve uncertain billing holds. Startup recovery refunds provably unsent requests and marks interrupted sent requests uncertain without replaying them.

## Creative tools

Owners configure company developer applications under Content Settings → Models & budget → Creative tools. No real provider app credentials are bundled.

### Canva

Configure a user-authorized Canva developer app with these scopes:

- `design:content:read`
- `design:content:write`
- `design:meta:read`

Register `https://maplestudios.ai/admin/content/connectors/canva` as the OAuth redirect. Save client ID and secret in the owner-only settings form, then each editor connects their own Canva account. Secrets and tokens are encrypted server-side, PKCE state is one-time/actor-bound/ten-minute, and cancelling or replacing authorization cannot resurrect a disconnected account. Configuration changes require reconnecting. Disconnect removes local credentials; revoke the app in Canva as well when access should end at the provider.

From a content item's Design stage, create a **blank** 1080×1350 (or 1080×1920 for reel/story) design, or save an existing design link. This does not auto-populate a native Canva template. Ask Canva for a PNG, PDF or vertical 1080p MP4 export and check its status. Download the resulting file and upload it to the channel draft for normal review. No automatic remote-file ingestion, template autofill or lossless conversion is claimed. If creation is uncertain, check Canva before starting a new request; retrying the same request never creates another design.

### Personal connections

`/admin/connections` is available to every active individual account, including staff without generation permissions. Each person can authorize, reconnect or disconnect only their own Canva and Figma account. Company OAuth app configuration stays owner-only. Connections grant no Maple project, approval or publishing permissions. Private provider files are not indexed or automatically shared; explicit attached exports follow the Maple project's permissions.

### Figma

The personal OAuth connection requests only `file_metadata:read`. An item with a linked Figma file can check its name and update details using the caller's own Figma access. Results are transient and not persisted for other members. Editing remains in the Figma editor/plugin. Configure the company app and exact callback `https://maplestudios.ai/admin/content/connectors/figma` first. A private Figma app is restricted to its associated team/organization; serving arbitrary outside accounts requires the appropriate public-app vendor approval.

The existing Maple Figma plugin is downloadable from settings and the Design panel. Carousel JSON export/import remains the editable handoff. See `integrations/maple-content-figma/README.md` for supported fields and restrictions. Arbitrary composition round trips and live synchronization are not supported. A company-file pilot remains necessary.

### Adobe Express

Configure an Adobe Express Embed SDK client ID, exact public app name, allowed Maple domain and required vendor production approval. Only then enable the embedded editor. The editor is loaded on demand from Adobe's official SDK and supports interactive design creation/download. Upload the finished export to Maple. Creative Cloud subscription alone does not configure the developer app; this integration is not a Photoshop/Premiere or Firefly server automation connector.

## Reel workflow

See `reel-workflow.md`. The first release includes per-channel storyboards, JSON/SRT exports and a bounded browser-rendered silent text-template MP4. Narration, generated footage, external editor workflow automation and server rendering are not included. The editor supplied a Claude artifact URL on 3 December 2026, but its contents could not be retrieved; workflow text or an accessible export is still needed before automating its steps.

## Verification and activation boundaries

Automated tests mock Canva token/design/export responses and Claude calls. No real provider authorization, paid model call, public publishing or company content mutation is part of these tests. Production activation must separately verify account entitlement, authorization, exact export and returned media. Publishing remains behind the existing approval and channel connection controls.

References checked 3 December 2026:

- https://www.canva.dev/docs/apps/rest-apis/authentication/
- https://www.canva.dev/docs/apps/rest-apis/reference/designs/create-design/
- https://www.canva.dev/docs/apps/rest-apis/reference/exports/create-design-export-job/
- https://developer.adobe.com/express/embed-sdk/docs/guides/tutorials/full-editor

Personal Figma references checked 3 December 2026:

- https://developers.figma.com/docs/rest-api/oauth-apps/
- https://developers.figma.com/docs/rest-api/changelog/#may-16-2025
- https://developers.figma.com/docs/rest-api/file-endpoints/#get-file-metadata

## What a creative team run sets aside

Added 17 December 2026 (`carousel-team.ts`, `studio-jobs.ts`; tests in `carousel-reservation.test.ts`).

Before, every role was held twice at the project's full answer length, so a six-slide deck held about $4 and used about $0.30, and one high-quality picture took it over a $5 run.

- **Each role has an answer length that fits its work** and grows with the number of slides (`answerLimit`). They are at least twice the longest answers measured on real decks of 6 and 10 slides. An answer that still runs out is asked for once more at the project's full length, if that can be paid.
- **Every role is held once, with one shared allowance for repeats**: the writer with its review, and one more step of the dearest other role.
- **A repeat is sent only if it is covered** by the allowance and what earlier steps left unused. The writer starts again only if the review after it is covered too. If not, the run stops with a plain reason and only what was spent is charged. The critic's second look is skipped instead, and the result says so.

A run still cannot pass the amount set aside for it. The per-run, daily and monthly limits are unchanged.

Measured with real answers and stand-in pictures, at the standard settings and a $5 limit:

| Deck | Set aside | Text used |
|---|---|---|
| 10 slides, no pictures | $1.91 (was $3.94) | $0.26 |
| 6 slides, 4 high-quality portrait pictures | $4.86 | $0.21 |
| 6 slides, 3 such pictures, designed around the photos | $4.62 | $0.31 |

A project with long writing guides holds somewhat more.

## Which numbers need a source

Added 17 December 2026 (`withoutScenery` and `unsupportedNumber` in `carousel-review.ts`).

Before, the team's writer had to prove every number, so "9:40 pm" and "10 checks" were sent back as statistics. Three of seven measured runs stopped on it.

- **No source needed, if the saved script says it:** a time of day, a count of the same thing ("three shops"), and how many of its own points a post shows ("6 checks" of a script's ten). The label of a step ("Step 2") is never a claim.
- **Still needs a fact, even when the script states it:** a percentage, money, "3 in 4", a duration, any measurement, and large or decimal numbers. A script may have been written by a model too, so it is never proof.
- A time, a count or any other number that neither the script nor a fact gives is sent back, and the writer is told which one.

The reviewer is given the same rule.

## How a finished slide looks, and what opens the deck

Five rules of the creative team, each kept by the application and not only asked of a model:

- **The script opens the deck.** The script's first line, when it is short enough to be a headline (`openingLine` in `carousel-review.ts`), is the heading of the first slide word for word. The writer opens instead when the person chose a concept with its own hook, when the line has a statistic no fact gives or breaks an editorial rule, or when the evidence review finds it unsupported. The last case is reported with the result.
- **Type sits on the calm part of a photo and reads there.** After the pictures are made, `calmType` moves heading and body together off a busy part, such as a face or hands, and `balancePhoto` picks whichever of the slide's two colours needs the lightest wash. Both measure the picture; neither costs anything. They run for every deck, before each look by the critic and after its last change.
- **Headlines are bold.** The photo essay was drawn in weight 400. New decks carry 700. Saved decks do not change.
- **The accent is for details.** Only the bold type direction fills a slide with it, and then with the colour saved in the style. On dark slides a lightened version of it is used for thin lines only.
- **Slides are signed.** Maple's own new slides carry `layers.mark`, which draws the mark and the name. A slide made for a brand carries that brand's name and never Maple's mark, whatever is saved on it. A brand's own logo picture is not drawn yet.

The writer also returns the caption when the post has none. It is checked with the slides. One that claims something no fact gives, or that was not checked, is left out with the reason, and never costs the run its slides. A reviewer's remark that is too long is shortened; it used to end the run.

