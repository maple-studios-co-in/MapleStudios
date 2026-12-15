# Carousel engine contract

Written on 6 December 2026 by the engine and styles stream for the session rebuilding the editor and Content page. It lists every field, option and route the engine added or changed on branch `dev/carousel-engine-bca5d3`. Nothing here is released yet.

Nothing under `src/components/pages/admin/content/` was edited except `carousel-renderer.ts` and its test. What the editor has to change to use this work is under "What the editor needs to do".

**Phase 3 (8 December 2026)** added two layouts (`collage`, `keyword`), one slide field (`surface`), a picker order for layouts and one owner route. They are described in section 10, which also lists what the editor has to change. Where sections 1 to 8 say "nineteen layouts" or "thirteen newer layouts", read twenty-one and fifteen.

## 1. Layouts

### Where the list lives

`shared/carousel-layout.mjs` exports `carouselLayouts` (the name the editor's picker looks for first) and `layoutCatalog`; `carousel-renderer.ts` re-exports both. Read layouts from it; do not keep a list in the editor. Since phase 3 the two differ in order and in one field: `carouselLayouts` is the list for pickers (section 10), `layoutCatalog` the list in the order the layouts were added.

```ts
import { carouselLayouts, layoutIds, isBleedLayout, slideColors, listItems, compareColumns, footerGeometry,
         type CarouselSlide, type CarouselLayout } from "./carousel-renderer";
// carouselLayouts: { id, name, kind: "typographic" | "full-bleed", media: "none" | "optional" | "required",
//                    placement: "boxed" | "side" | "fills" | "none", chrome: "full" | "none", slots, body, description }[]
```

`media` uses the vocabulary in the editor session's data contract, so the picker's "needs an image" mark works for the full-bleed layouts without a change. `footerGeometry(layout, hasMedia?)` returns `{ rule, text, right, baseline, countBaseline }`: the footer rule, the footer text box and where the page count is right-aligned. It returns `null` for every layout newer than the original six, which draw no footer; the exception is a newer typographic slide that carries an image (pass `hasMedia: true`), which is drawn the standard way and has one. `layoutGeometry` still returns `heading` and `body` for every layout.

| `id` | `name` | `kind` | `media` | `placement` | `slots` | `body` |
| --- | --- | --- | --- | --- | --- | --- |
| `cover` | Cover | typographic | optional | boxed | heading, body | plain |
| `split` | Split | typographic | optional | side | heading, body | plain |
| `editorial` | Editorial | typographic | optional | boxed | heading, body | plain |
| `quote` | Quote | typographic | optional | boxed | heading, body | plain |
| `steps` | Steps | typographic | optional | boxed | heading, body | plain |
| `closing` | Closing | typographic | optional | boxed | heading, body | plain |
| `panel-left` | Side panel, left | full-bleed | required | fills | heading, body, spec, button | plain |
| `panel-right` | Side panel, right | full-bleed | required | fills | heading, body, spec, button | plain |
| `panel-corner` | Corner sweep | full-bleed | required | fills | heading, body, spec, button | plain |
| `panel-bottom` | Bottom panel | full-bleed | required | fills | heading, body, spec, button | plain |
| `band-top` | Top band | full-bleed | required | fills | heading, body, spec, button | plain |
| `overlay-left` | Image with copy, left | full-bleed | required | fills | heading, body, spec, button | plain |
| `overlay-right` | Image with copy, right | full-bleed | required | fills | heading, body, spec, button | plain |
| `headline` | Headline | typographic | none | none | heading, body | plain |
| `list` | Numbered list | typographic | none | none | heading, body | lines |
| `stat` | Big number | typographic | none | none | heading, body | plain |
| `compare` | Comparison | typographic | none | none | heading, body | two-blocks |
| `testimonial` | Testimonial | typographic | none | none | heading, body | plain |
| `cta` | Closing call | typographic | none | none | heading, body, button | plain |

`chrome` is `"full"` for the first six and `"none"` for the other thirteen.

The first six are unchanged and draw exactly as before. A slide with no `layout` is still the pre-layout "classic" composition.

`media` and `placement` say what an image does:

- **required / fills**: the image covers the whole slide (scaled to cover, cropped from the centre) and the copy sits on a panel. "Required" means the layout is designed around an image, not that drawing fails without one: with no image the picture area is a flat field of the accent colour, so the layout is usable before an image exists.
- **optional / boxed or side**: the image sits in a box, as today.
- **none**: the layout has no place for an image. A slide that carries one is drawn with the same boxed-image composition every original layout uses (heading, image, body) and loses the list, column or figure treatment. Offer these layouts for slides without an image.

`slots` are the fields a layout draws. `spec` is drawn only by the seven full-bleed layouts, and `button` by those and by `cta`. On any other layout they are stored and ignored.

`body` says how the body text is read:

- **lines**: one list item per line. Markers the writer typed (`1.`, `2)`, `-`, `•`) are removed and Maple draws its own `01`, `02` numerals. `listItems(body)` returns the items.
- **two-blocks**: two columns separated by a blank line. The first line of each block is its label. Without a blank line the lines are split in half. `compareColumns(body)` returns `[{label, text}, {label, text}]`.

### What each new layout draws

**No layout newer than the original six carries a header, footer rule or page count.** After the owner's reference deck was reviewed on 6 December the full-bleed layouts were reworked to its standard (the slide is the image and four pieces of copy, set large), and once the owner approved that look the newer typographic layouts were brought to the same standard. The slide's `footer` is drawn in one place only: as a single brand line at the bottom of a `headline` that is the first slide of the deck, and of a `cta`. Everywhere else on these layouts it is stored and not drawn.

Full-bleed copy:

| Part | How it is set |
| --- | --- |
| Heading (the name) | Display type: weight 800, from 104px in a side column (92px across the slide), never below 48px, line spacing 1.02. It steps down until no word has to break. |
| Body (the benefit) | Bold, from 56px (50px across the slide), never below 30px, in the accent colour where readable. |
| Spec line | Regular, 30px, never below 22px. |
| Button | A block 68px tall with 12px corners, a bold 28px label and an arrow. Filled or outlined by `accentStyle`. |

| Layout | Drawing |
| --- | --- |
| `panel-left`, `panel-right` | Image full-bleed. A panel in the slide's `background` colour on one side with a 448px column of copy, centred vertically. The panel's edge is `panelShape`: `curve` (default), `straight`, `slant`, or `arch` (the panel covers the whole slide except a window with one large rounded corner). |
| `panel-corner` | The panel covers the top left and falls away in one curve from the top right corner to the left edge; copy sits at the top left; the image fills the lower right. Holds a little less copy. |
| `overlay-left`, `overlay-right` | No panel. Copy sits on the picture over a wash of the `background` colour that is solid for 440px and gone by 800px. 470px column. Best with dark or saturated backgrounds. |
| `panel-bottom` | Image full-bleed, fading into a solid panel across the bottom. The panel is only as tall as the copy needs. |
| `band-top` | A solid band across the top, only as tall as the copy needs; the image shows below it. |
| `headline` | A short accent bar, one very large headline (display weight, from 132px, never below 56px) and a supporting line. Use it to open a deck or for a single statement inside one; the body may be empty. |
| `list` | Display heading (from 84px), then numbered items with accent numerals in display weight. |
| `stat` | The heading is the figure, set up to 280px in display weight and the accent colour, with a rule and one sentence below. |
| `compare` | Display heading, then two columns with bold accent labels and a divider as tall as the taller column. |
| `testimonial` | A large quotation mark in the accent colour, the quotation as the heading (bold), a short rule, the speaker as the body. |
| `cta` | Centred: the takeaway in display weight (from 92px), one line, a button with an arrow, and the brand line. Last slide only in generation. |

On the full-bleed layouts the copy is stacked and positioned from its real height. On the six newer typographic layouts the copy is stacked from the top of its area and then moved down as one block so it sits a little above the middle. Do not assume fixed y positions; `layoutGeometry` gives the lowest position of each box and its maximum height, and for full-bleed copy boxes also `leading` (line spacing) and `min` (smallest size). `panelPath(slide)` returns the outline of a side or corner panel, or `null`.

**Typefaces.** The thirteen newer layouts are set in Geist (the open-licence face the site already serves as "Geist Sans") in the browser, Noto Sans in the Canva deck file and Inter in Figma; serif styles use Georgia in the browser and Figma. The renderer waits for Geist before drawing where the browser allows it and falls back to a system sans otherwise. Line breaks can differ by a word between the three. The six original layouts are unchanged (Arial or Georgia).

### Colour rules (same in all three renderers)

`slideColors(slide)` returns `{ accent, benefit, label, display, buttonFilled, buttonText }`.

- The **body of a full-bleed slide** (the benefit line) is drawn in the accent colour when `accentStyle` is `both` or `benefit` and the accent has at least 4.5:1 contrast against `background`; otherwise in `textColor`.
- **Column labels** use the accent at 4.5:1; **list numerals, the big number and the quotation mark** use it at 3:1. Below that they use `textColor`.
- The **button** is a filled accent pill when `accentStyle` is `both` or `button`, and an outlined pill when it is `benefit`. A filled button's label is the first of `background`, `textColor`, white, black that reaches 4.5:1 on the accent.
- The existing rule stays: `background` against `textColor` must reach 4.5:1 or the slide is refused.

### Fit rules

`checkCarouselFit(slide)` now also checks the spec line and the button label. It returns `{ layout, valid, issues }` as before. Changes:

- A slide whose copy does not fit its layout still falls back to `editorial` for free in `checkCarouselFit`, for every new layout too. Since 14 December 2026 a run does not leave a slide that carries a picture there: see section 17.
- **Exception:** a full-bleed slide that has a `spec` or `button` is not moved, because the editorial layout would drop them. It returns `valid: false` with the issues (`Heading exceeds readable space.`, `Body exceeds readable space.`, `Spec line exceeds readable space.`, `Button label is too long.`). The renderer throws `… Shorten the copy before exporting.` Show the message; the user shortens the copy or removes the spec line and button.
- Generation settles the spec line and button before the fit check, for free: see "Generation behaviour the editor will see". The editor's own saves are not changed for it; `PUT …/studio` still rejects an over-length line and `checkCarouselFit` still reports one that does not fit.
- `extrasFit(slide)` (shared module, re-exported by `carousel-renderer.ts`) answers `{ spec, button }`: whether the slide's spec line and button label fit the space its own layout gives them. Use it to tell the user which of the two is too long.
- Because the type is large, a full-bleed slide holds little copy at full size: in a side column about 17 characters of heading, 40 of body, 73 of spec line and a 22-character button label; across the slide (`panel-bottom`, `band-top`) about 30 and 64. Longer copy is set smaller, down to the minimum, before it is refused. Exact figures per layout are in the estimate's request data (`structure.layoutCapacity`), not in a route.

## 2. Slide fields

`slideSchema` (`backend/src/modules/content/studio.ts`) and `CarouselSlide` (`carousel-renderer.ts`) gained these optional fields. Decks without them are valid and unchanged.

| Field | Type | Meaning |
| --- | --- | --- |
| `layout` | one of the nineteen ids | was six |
| `spec` | string, one line, at most 80 | Spec line. Full-bleed layouts only. |
| `button` | string, one line, at most 32 | Button label. Full-bleed layouts and `cta`. It is a drawn label, not a link. |
| `panelShape` | `curve` \| `straight` \| `slant` \| `arch` | Edge of a side panel. Default `curve`. |
| `accentStyle` | `benefit` \| `button` \| `both` | Where the accent is used on a full-bleed slide. Default `both`. |
| `headingCase` | `upper` | Draw the heading in capitals. The stored text keeps its case. |

The last three are style choices. Generation copies them from the style's tokens onto each slide, next to `background`, `textColor`, `accent`, `font` and `footer`. When the editor applies a style to a slide it must copy all eight, and remove the three optional ones when the style does not set them.

`PUT …/studio` rejects a line break or tab in `spec` or `button` (`The spec line must be a single line.`), an unknown layout and unknown fields, as it already did for the rest.

`POST …/studio/figma` now also accepts `spec` and `button` per frame and applies them; an empty string clears the line.

## 3. Image size and quality

### Options

`carouselOptionsSchema` (the `options` of a carousel job and the estimate) gained:

| Option | Values | Default |
| --- | --- | --- |
| `imageSize` | `square` (1024×1024), `portrait` (1024×1536) | project default, else `square` |
| `imageQuality` | `low`, `medium`, `high` | project default, else `low` |
| `imageCount` | 0 to 10 | was 0 to 6 |

A single-image job (`kind: "image"`) takes `options: { imageSize, imageQuality }` too. The project defaults are `profile.defaults.imageSize` and `profile.defaults.imageQuality` in creative settings; `GET /projects/:projectId/creative-defaults` returns them once saved.

### Estimate

`GET /projects/:projectId/items/:itemId/studio/estimate` accepts `imageSize` and `imageQuality` as query parameters for `kind=carousel` and `kind=image`, and `imageCount` up to 10. The response gained `image` for those two kinds:

```jsonc
{
  "image": {
    "size": "portrait", "quality": "high", "pixels": "1024x1536",
    "count": 2,               // images this run will generate
    "references": 1,          // style reference images sent with each one
    "referencesSkipped": 1,   // only present when some were left out: not in this project, or not ones the requester can open
    "holdMicros": 820000,     // per image; only for people with generation.costs
    "totalHoldMicros": 1640000
  },
  "reservationMicros": 1893211,  // unchanged meaning: the whole run, only with generation.costs
  // … existing fields unchanged
}
```

`reservationMicros` already includes the image holds. Show `image.size`, `image.quality` and `image.holdMicros` beside it so the choice and its cost are visible before the user confirms. Changing either option changes `contextToken`; estimate again before queueing, as with every other option.

### Holds (micro-dollars per image)

| | low | medium | high |
| --- | --- | --- | --- |
| square 1024×1024 | 300,000 | 410,000 | 520,000 |
| portrait 1024×1536 | 410,000 | 575,000 | 740,000 |

Each reference image sent with a request adds 80,000: an allowance of 10,000 image input tokens at $8 per million, for an image of 64 to 4,096 pixels a side. `GET /studio/settings` (owners) returns the same table as `imageOptions: { default, choices: [{ size, quality, pixels, holdMicros }], referenceHoldMicros, referenceLimit }`. The derivation and the prices read are in `complete-carousel-generation.md`.

**Worst case per run.** The illustration limit rose from six to ten. The largest image hold one run can ask for is ten portrait, high-quality images with three references each: 10 × (740,000 + 3 × 80,000) = 9,800,000, $9.80, before the writing hold. The default per-run cap is $5, so the estimate refuses such a run unless an owner has raised the cap. The largest before was six images at 300,000: $1.80. Show the total before the user confirms, and expect the 409 below for large choices.

### Provider request

Every field the configured models accept that can change what is generated or what it costs is stated in the request: `model`, `n: 1`, `size`, `quality`, `output_format: "png"`.

- **`complexity` is not sent.** Maple used to pin it to `medium`, on the strength of the API reference (which lists it for both endpoints) and with the warning that it had never been sent. On 8 December 2026 a live request showed that `gpt-image-2.5-flare` refuses the field (HTTP 400, `invalid_value`, parameter `complexity`, "Complexity 'medium' is not supported for this image model", nothing charged), so Maple no longer sends it; the same request without it was accepted. `gpt-image-2.5-sunburst` has not been tried. Before this, every image request with the flare model (carousel images, character sheets and reel stills) would have been refused at no charge. If a model that takes the field is added, send it for that model only and check a live request first.
- **A refusal says what was refused.** When the provider answers 4xx, the message carries its error code and parameter name when they are short identifiers, for example `Image request was rejected (HTTP 400: invalid_value, complexity).` The provider's own sentence is never repeated, because it can quote the prompt.
- Maple waits 180 seconds for one image, and 300 seconds when the quality is high or the request carries reference images (`imageTimeoutMs`). The guide says "complex prompts may take up to 2 minutes to process" and gives no figure by quality or for requests with input images. A timeout leaves the run uncertain with its hold retained, so the longer wait is the cheaper mistake.

### Errors (all before any spend)

| When | Status | Message |
| --- | --- | --- |
| The run's hold is over the per-run cap | 409 | `The conservative reservation exceeds the saved per-run cap.` (estimate and queue) |
| Daily or monthly cap reached | job `failed` | `Daily generation budget reached. …` / `Monthly generation budget reached. …` |
| Options changed after the estimate | 409 | `The carousel estimate changed. Estimate again before generating.` |
| Unknown size or quality | 400 | schema error |
| A style reference changed or became unreadable after the estimate | job `failed` | `The deck, style, sources or permissions changed. Start from a fresh estimate.` |

## 4. Styles

### `GET /studio/styles`

Owners get full profiles as before, now with the pack. People with generation access used to get `{ id, name, revision, active }`; they now get what a visual picker needs to draw a real sample, as the editor session's data contract asked:

```jsonc
{
  "id": "maple-studio-product", "name": "Studio Product", "revision": 1, "active": true,
  "tokens": { "background": "#F7F4EF", "foreground": "#1B1B1F", "accent": "#C2410C", "font": "sans",
              "footer": "maplestudios.ai", "panelShape": "arch", "accentStyle": "both" },
  "examples": [ { "heading": "Aurora desk lamp", "body": "Warm light that follows your day.", "layout": "panel-left",
                  "spec": "Synthetic example · specs come from your sources", "button": "See the range" } /* up to 3 */ ],
  "pack": { "summary": "A product hero on a coloured seamless backdrop …",
            "layouts": ["panel-corner", "panel-left", "panel-right", "overlay-left", "stat", "compare", "closing"],
            "references": 0 }   // a count; reference image IDs are owner-only
}
```

`pack` is absent on styles saved before packs existed. Example slides come without their image prompt. Guidance (`markdown`), image prompts and reference image IDs stay owner-only. To draw a sample, pass an example through `renderSlide` with the style's tokens copied onto the slide (see "Slide fields").

### Style profile shape (owners; `POST /studio/styles/preview`, `POST /studio/styles`, `PUT /studio/styles/:id`)

```ts
{
  id, name, markdown, active,
  tokens: { background, foreground, accent, font: "sans" | "serif", footer,
            panelShape?: "curve" | "straight" | "slant" | "arch", accentStyle?: "benefit" | "button" | "both", headingCase?: "upper" },
  examples: { heading, body, visualPrompt, layout, spec?, button? }[],   // at most 3; layout is any of the nineteen
  pack?: {
    summary: string,                                   // 1 to 160 characters
    art: { framing, lighting, motifs, avoid },         // each 1 to 240 characters
    layouts: Layout[],                                 // 1 to 8, each once, in order of preference
    references: { projectId, assetId }[]               // at most 3 stored images; defaults to []
  }
}
```

Revision, preview-token, owner-only and import rules are unchanged.

A style is shared by the whole company, so its reference images are tied to one project. At preview and at save, every reference must:

- sit in a project generation is allowed for (today only Maple Studios Marketing), and all in the same one: 403 `A reference image must belong to the project the image is generated for.`;
- be one the saving owner can open: 403 `A reference image is missing or is not one you can open.`;
- be a PNG, JPEG or WebP of at most 4 MiB, 64 to 4,096 pixels on each side and no more than three times as long as it is wide, read from the file itself: 400.

The same project rule is applied again when a run is estimated and again just before anything is sent, against the project of the run. So a style stored with a reference to another project's image (an older or altered record) never uploads it: the reference is left out and the estimate and result say so.

**What people with generation access now see of every style.** Before this work they saw a style's name, revision and whether it is active. They now also see its tokens (colours, font, footer text, panel shape, accent treatment, heading case), its one-line summary, its favoured layouts, the copy of its example slides (heading, body, layout, spec line, button) and how many reference images it has. Guidance, image prompts and reference image IDs remain owner-only. An owner who has put anything into a style's summary or examples that should not be read by everyone who can generate should edit it before release.

### Built-in styles

Thirteen, all revision 1: `maple-editorial`, `maple-retro-editorial`, `maple-cinematic-caption`, `maple-minimal-explainer` (these four existed; ids and colours unchanged), `maple-bold-signal`, `maple-soft-pastel`, `maple-night-neon`, `maple-paper-craft`, `maple-clean-corporate`, `maple-field-organic`, `maple-blueprint`, `maple-atelier-serif`, `maple-studio-product`. Each has three example slides on its favoured layouts.

## 5. Reference images (for the characters stream)

`backend/src/modules/content/studio-references.ts`:

```ts
type AssetReference = { projectId: string; assetId: string };          // a stored content asset; never a URL
type CharacterReference = { projectId: string; characterId: string; assetId: string };   // an image generated in Maple for that character
type AnyReference = AssetReference | CharacterReference;

generateReferencedImage(req, { projectId, requestId, prompt, references, size?, quality? }, { generateImage, beforeSend? }?)
  // -> { bytes: Buffer (PNG), costMicros, usage, model, reservationMicros }
referencedImageHoldMicros({ size?, quality? }, referenceCount)           // what the call will hold, to show first
assertReferences(req, references, projectId, { pixels? })  // validate a list for a run in projectId; throws 403 / 400
assertStoredReferences(req, references)   // validate a list saved without a run (a style's, a character's)
readableReferences(req, references, projectId)   // -> { usable, skipped } for lists chosen by someone else
loadReferenceImages(req, references, projectId)  // -> { mime, bytes }[]
```

**A reference is only ever sent for a run in the project it belongs to.** Every function that can lead to an upload takes the project of the run and refuses, or leaves out, a reference whose `projectId` differs: 403 `A reference image must belong to the project the image is generated for.` The rule is applied when a list is saved (`assertStoredReferences`: all in one project, and that project one generation is allowed for), when a run is estimated, when the bytes are loaded and again at the send boundary.

`generateReferencedImage` is complete on its own; a caller cannot use it to step around a check:

- It refuses unless generation is allowed for the project (`assertScope`, today only Maple Studios Marketing), the person holds `generation.run` there, content generation is enabled for the project and the image connector is on. All of these are checked before any hold and again at the send boundary.
- It takes its own budget hold, `referencedImageHoldMicros`, under the project's per-run, daily and monthly caps, before anything is sent, and records the provider's reported usage afterwards. The caller reserves and settles nothing.
- `requestId` is a UUID the caller makes for the request. It names the hold (`studio:<person>:reference:<requestId>`), so a repeat with the same id cannot hold twice. Use a new one for each new image.
- Outcomes: refused before sending, the hold is released and the error is thrown; rejected by the provider or returned unusable, the reported cost is settled and the error is thrown; outcome unknown (a timeout, a dropped connection), the hold stays for reconciliation and the error is thrown. Nothing is retried.
- Errors before any spend: 403 for scope, permission, or a reference that is in another project, missing or not one the person can open; 409 `Enable content generation in Settings first.`, `Enable the OpenAI image connector in Settings.`, `The conservative reservation exceeds the saved per-run cap.` and the daily and monthly messages; 400 for a reference of the wrong type, size or pixel size, more than three, or a prompt over 16,000 bytes.

What a reference may be:

- At most three per request. PNG, JPEG or WebP, at most 4 MiB, 64 to 4,096 pixels on each side, no more than three times as long as it is wide (`referenceImageBounds`). Type, byte size, file signature and pixel size are read from the stored file itself, when a list is saved and again before sending.
- The pixel bounds are Maple's own. OpenAI publishes no pixel limits for an input image on these models and no token count for one. The hold assumes 10,000 image input tokens per reference ($0.08); the last published rule, for an earlier model at high fidelity, gives about 6,700 for an image within these bounds.
- Bytes are read from Maple's asset store only. No function takes a URL and nothing is fetched from the internet.
- For a creative's asset, the requester must hold `content.read` and `content.download` on the creative it belongs to, the same rule as downloading it. A missing asset and a forbidden one give the same answer.
- A character's reference (`CharacterReference`) is stored under the character, not under a creative. It is usable only if a reference sheet of that character recorded it as generated for it, in the project of the run, and the requester has `generation.read` or `generation.run` there. A style pack cannot name one: `assertStoredReferences` takes creative assets only.
- `beforeSend` (optional) is the caller's own check, run with the function's checks before the hold and again at the send boundary. The reference sheet uses it to stop when the character changed.

The request goes to `POST /v1/images/edits` with the images as multipart `image[]` files. `generateImage(prompt, expected?, { size?, quality?, references? })` in `studio-provider.ts` is the lower-level call the carousel job uses inside its own hold; it checks type, size and pixel size again but knows nothing of projects or budgets, so other modules should call `generateReferencedImage`.

## 6. Generation behaviour the editor will see

- An illustrated slot may come back on a full-bleed layout with `spec` and `button`. A slot without an image never does: a full-bleed layout asked for there is replaced and `quality.warnings` says so.
- The first slide comes back as `headline` or `cover`, or a full-bleed layout when it is illustrated; the last as `cta` or `closing`, or full-bleed. `headline` may also appear in the middle. The built-in styles favour only the thirteen newer layouts, so a generated deck no longer mixes slides with and without a header and footer; the original six are still accepted and still drawn.
- A paid draft is never discarded over optional copy. A `spec` or `button` the plan returns as null, missing or the wrong type is treated as absent. A spec line over 80 characters, or one too long for the panel it lands on, is cut at a clause or a word until it fits; one with nothing to cut at is left out. A button label over 32 characters, or too wide for its layout, is left out whole, because a clipped label reads as nonsense. An illustration direction is cleaned of control characters and cut to 1,000 characters. Each change is listed in `quality.warnings`, and none of them costs a repair call.
- `quality.warnings` may now contain: `Slide N asked for a full-bleed layout but has no image, so it uses the … layout.`, `Slide N carries a picture, which fills the slide, so its text is set on the picture with the … layout instead of the … layout.` (before 14 December 2026: `Slide N carries an image, which the … layout cannot show, so it uses the editorial layout.`), `Slide N asked for the closing layout, which belongs to the last slide, so it uses the headline layout.`, `Slide N's spec line was too long for its layout and was shortened.` (or `… was left out.`), `Slide N's button label was too long for its layout and was left out.`, `Slide N lost its spec line and button so that its copy stays readable.`, `N of this style's reference images was left out because it is not available to you in this project.` (or `… were left out because they are not available …`).
- Regenerating one image on a full-bleed slide sends the composition for that slide's panel whether or not the deck has a style. Without a style the prompt carries no style data, and the overlay layouts describe the wash by the slide's own background colour.
- A style's capital headings (`headingCase: "upper"`) are drawn in capitals on all nineteen layouts and on decks saved before layouts existed, in the browser, the deck file and the Figma plugin, which is how the fit check has always measured them. Before, the six original layouts drew the heading as typed. Slides without the field are drawn exactly as before. The plugin download was rebuilt for this.
- **Everything estimated or generated before the release and not yet applied stops working at the release.** The context a run is checked against now includes the image size and quality, the reference images and the larger style data, so it no longer matches: every estimate made before the release is refused when queued (`The carousel estimate changed. Estimate again before generating.`), every generated preview that has not been applied can no longer be applied (`This preview is no longer available …`), and a run that is queued or in progress across the release is stopped by the same check. Estimates cost nothing to repeat. An unapplied generated result has to be generated again, which is a new paid run. Apply what is worth keeping, and release when no run is in progress. Applied decks are not affected.

## 7. Canva and Figma

- **Canva deck file**: all nineteen layouts are drawn, with real text, from the same draw list as the browser. A full-bleed image is embedded when it is PNG or JPEG; a WebP or video is left out with the existing note, and the page shows the accent field. Nothing new is refused.
- **Figma plugin**: all nineteen layouts build as auto-layout frames. The plugin download was rebuilt. A plugin downloaded before 6 December 2026 refuses decks that use the new layouts or fields (`Slide contains unsupported fields.` or `Unsupported slide layout.`); the new one says `Unsupported slide layout. Update the Maple Content plugin from Maple, then download the deck again.` for layouts added after it. Tell users to download the plugin again.

## 8. What the editor needs to do

None of this is done; it is listed so the editor session can do it in its own files.

1. Read layouts from `carouselLayouts` (the editor branch's picker already looks for that export). Group by `kind`, and consider listing `chrome: "none"` layouts first: they are the current standard. Warn on `media: "none"` layouts when the slide has an image.
2. Add `spec` and `button` inputs, shown when the layout's `slots` include them (full-bleed: both; `cta`: the button); limits 80 and 32, single line. Those limits are the most any layout holds; a side panel holds less (use `extrasFit`). Do not show a footer hit-area where `footerGeometry` returns `null`; on `headline` (first slide) and `cta` the footer text is the brand line at the bottom.
3. Add `imageSize` and `imageQuality` to the generation options, the estimate query and the job `options`; raise the illustration count limit to 10; show `estimate.image`.
4. Use `tokens`, `examples` and `pack.summary` from `GET /studio/styles` for the style picker. When applying a style to slides, copy `panelShape`, `accentStyle` and `headingCase` with the colours.
5. For a comparison, give the user two text areas and join them with a blank line; for a list, one item per line.
6. Keep using `renderSlide` for preview, export and attachment; it handles every layout. Its signature is unchanged.
7. Regenerating one image: pass `options: { imageSize, imageQuality }` in the job and the estimate.

## 9. Characters

A character is an invented figure a project can reuse so that it stays recognisable across a deck. It is never a real person. Backend: `backend/src/modules/content/studio-characters.ts` and `studio-character.routes.ts`. All paths are under `/api/v1/content`. Every route is limited to projects generation is allowed for (today only Maple Studios Marketing; any other project answers 403) and every read and write is scoped to the project in the path: an id that belongs to another project answers 404.

### Who may do what

| | Who |
| --- | --- |
| List characters, read one, load a reference image | Anyone with `generation.read` or `generation.run` on the project. They see **approved** characters only. |
| Create, edit, approve, retire, generate reference candidates, choose references, see drafts, retired characters, candidates and history | Owners only, the same rule as style packs, checked again inside the write. |
| Use a character in a run | Whoever may start the run (`generation.run`) and may read the character. |

### Shape

```ts
type Character = {
  id: string;                      // 24 hex characters
  projectId: string;
  name: string;                    // one invented word, 2 to 24 letters
  description: {                   // each a single line
    ageRange: string;              // 1 to 60, e.g. "an adult in their thirties"
    build: string; hair: string; clothing: string; palette: string;
    personality: string; drawingStyle: string;   // each 1 to 200
  };
  status: "draft" | "approved" | "retired";
  revision: number;                // starts at 1; every change is a new immutable revision
  references: { assetId: string }[];   // 0 to 3 approved reference images, in order; owners also get each one's `sheetId`
  // owners only:
  invented?: { confirmedBy: string; confirmedAt: string };   // who confirmed "this is an invented figure", and when
  createdAt?: string; updatedAt?: string; updatedBy?: string;
};
```

### Routes

| Method and path | Who | Body or query | Answer |
| --- | --- | --- | --- |
| `GET /projects/:projectId/studio/characters` | read | | `{ characters: Character[], unavailable? }`, newest first, at most 200; approved only unless owner. `unavailable` (owners, only when above zero) counts characters left out because the saved record does not match its revision history; they cannot be used. |
| `GET /projects/:projectId/studio/characters/:characterId` | read | | `{ character, history? }`; `history` (owners) is `{ revision, status, name, createdAt, createdBy }[]`, one row for each revision that became current |
| `POST /projects/:projectId/studio/characters` | owner | `{ name, description, inventedFigure: true }` | 201 `{ character }`, status `draft`, revision 1 |
| `PUT /projects/:projectId/studio/characters/:characterId` | owner | `{ revision, name, description, inventedFigure: true }` | `{ character }`; returns to `draft`, references kept |
| `POST …/characters/:characterId/status` | owner | `{ revision, status }` | `{ character }` |
| `GET …/characters/:characterId/sheets/estimate` | owner | query `count` (1 to 4, default 2), `imageSize`, `imageQuality` | see "Reference sheet" |
| `POST …/characters/:characterId/sheets` | owner | `{ revision, eventId, count, imageSize, imageQuality, contextToken, confirmed: true }` | 202 `{ sheet: { id, state } }` |
| `GET …/characters/:characterId/sheets` | owner | | `{ sheets: Sheet[] }`: the newest ten, then any older sheet that holds a current reference image |
| `POST …/characters/:characterId/sheets/reconcile` | owner | `{ sheetId, candidate, outcome: "not_charged" \| "charged", costMicros? }` | `{ sheet }`; see "Reference sheet" |
| `POST …/characters/:characterId/references` | owner | `{ revision, references: { sheetId, assetId }[] }` (0 to 3) | `{ character }` |
| `GET …/characters/:characterId/images/:assetId` | read | | the PNG, `Cache-Control: private, no-store`. People who are not owners can load approved references of approved characters only. |

`revision` is the character's current revision; a stale one answers 409 `The character changed. Reload before saving.`

Status changes allowed: `draft` → `approved` (needs at least one reference image: 409 `Choose at least one reference image before approving this character.`; the invented-figure rules and the reference files are checked again), `draft` or `approved` → `retired`, `retired` → `draft`, `approved` → `draft`. Anything else is 409 (`A retired character cannot become approved.`). Every status change, edit and change of references is a new revision. A retired character cannot be edited or given references until it is restored to draft (409). Removing every reference from an approved character returns it to draft.

"From an approved description" in the goal is read as: the saved description of a character that is not retired, which an owner confirmed as an invented figure and which passes the rules below. Candidates are generated while the character is a draft; approving the character is the step that makes it usable in runs.

### Never a real person

Applied on create, on every edit, and again to the stored record when a character is approved and before any image request is estimated, queued or sent:

- The body must carry `inventedFigure: true`. Without it: 400 `Confirm that this is an invented figure. A character may never be a real person.` Who confirmed and when is stored on every revision.
- The name is one invented word of 2 to 24 letters and nothing else: no space, hyphen, apostrophe, digit or invisible character, and no capital inside it (`TomHanks`). 400 `Give the character a single invented name, such as "Mira" or "Pip". Full names are refused because they can identify a real person.`
- The name and every description field are refused when they name a listed real person or existing character, use words that say the figure is or stands for a real person (celebrity, politician, public figure, "a real person", "a famous cricketer", "prime minister"), ask for a likeness ("looks like", "exactly like", "the face of", "resembles", "likeness", "lookalike", "dressed as", "portrait of", "character from", and similar), mention trademark or copyright, or carry a handle or a link. 400 `A character must be an invented figure. Remove the reference to a real person, public figure or existing character (“…”) and describe the figure in your own words.` The quoted part is what was refused.
  - Listed names are matched without regard to case or accents, with invisible characters removed, with look-alike Cyrillic and Greek letters and digits read as the Latin letters they imitate, and when the words are joined (`tomhanks`, `ElonMusk`).
  - A likeness phrase is refused whatever follows it, in any case and any script.
- Any other comparison ("like", "inspired by", "in the style of", "based on", "similar to", "reminiscent of", "such as") is refused in every field except `drawingStyle`: 400 `Describe the figure directly rather than by comparison (“…”). A character must be an invented figure, not a likeness of anyone or anything that exists. Comparisons to art movements and styles belong in the drawing style.` In `drawingStyle` those comparisons are ordinary art direction ("inspired by Bauhaus posters", "in the style of Art Deco") and are accepted; listed names and likeness phrases are still refused there.
- Reference images can only be candidates generated in Maple for this character. There is no upload, and any other asset id is refused: 400 `Reference images must be ones generated in Maple for this character. Uploaded images are refused, because a character may never be a real person.`
- Every image prompt that carries a character says, outside the untrusted data, that the figure is invented and must not depict, resemble or imitate any real person, public figure, celebrity, politician or trademarked character, whatever the description says, and that the same holds for the visual description of the slide.

**What this does not catch** is listed in `complete-carousel-generation.md` under "What the rule does not catch". In short: people who are not on the list, a person described by role or appearance without a name, text in other languages and scripts, private individuals, an artist named as a drawing style, and a style's own reference images, which may be uploads and travel beside a character's.

The word and name lists cannot be complete. The structural rules (one-word name, no likeness phrasing, generated references only, the recorded confirmation) are what carry the rule; an owner remains responsible for what they confirm.

### Reference sheet (candidate images)

Candidates are generated from the saved description, through the guarded reference call (`generateReferencedImage`), one hold per candidate. If the character already has approved references they travel with each request, so a second round stays consistent.

`GET …/sheets/estimate` answers:

```jsonc
{
  "count": 2,
  "image": { "size": "square", "quality": "low", "pixels": "1024x1024", "references": 0,
             "holdMicros": 300000, "totalHoldMicros": 600000 },   // the two hold fields only with generation.costs
  "reservationMicros": 600000,   // only with generation.costs
  "model": "gpt-image-2.5-flare",
  "revision": 3,                 // the character revision estimated against
  "contextToken": "…64 hex…"
}
```

`POST …/sheets` needs `confirmed: true` (400 `Confirm the estimate before generating reference images.`) and the `contextToken` from an estimate of the same choices; `eventId` is a UUID the client makes, and repeating it returns the same sheet. Nothing is reserved or sent by the estimate or by queueing. The whole sheet's hold must be within the per-run cap (409 at the estimate, before anything is queued). Each candidate's hold is taken under the daily and monthly caps just before that candidate is sent, and the character, the owner's access and the settings are checked again then.

The sheet stops at the first candidate that is not stored, and nothing is retried:

| Candidate ends as | What happened | Its hold |
| --- | --- | --- |
| `stored` | generated and saved under the character | settled at the provider's reported usage |
| `unsent` | refused before leaving Maple: a cap, a changed or retired character, lost access, a disabled connector | none taken, or released |
| `failed` | the provider rejected the request or returned an unusable image, or the image could not be stored | settled at the reported usage |
| `uncertain` | no known outcome (a timeout, a dropped connection, a stopped worker) | kept until an owner reconciles it |

The sheet is `generated` when at least one candidate was stored and none is uncertain, `uncertain` when one is, otherwise `failed`. Stored candidates of a sheet that stopped can still be chosen.

**Recording an unknown outcome.** `POST …/sheets/reconcile` lets an owner close a candidate that is `uncertain`, after checking the provider's own usage record. `candidate` is its index in the sheet. `not_charged` releases its hold. `charged` needs `costMicros`, at most the hold of one candidate, and settles the hold at that amount. Nothing is sent. The candidate becomes `failed` with a note of what was recorded and when, the sheet's state is worked out again, and who recorded it is kept on the sheet. 409 `Only a candidate whose outcome is not known can be reconciled.` for anything else; 400 `Enter what the provider charged for this request, up to the amount that was held.`

**Size.** A candidate is stored whatever it weighs up to 8 MiB, and a character's own image may be up to 8 MiB as a reference (an uploaded style reference stays at 4 MiB). An 8-bit PNG at the sizes Maple asks for cannot be larger than about 6 MiB, so every candidate that is stored can be chosen. A larger one is not kept: the candidate is `failed` with `The image was generated and charged, but it is larger than a reference image may be (8 MiB), so it was not kept.`

**The write gate.** The sheet worker runs inside the content write gate, like a studio job. While writes are paused (a backup) or the gate is full, a queued sheet stays queued.

```ts
type Sheet = {
  id: string; characterId: string; revision: number;        // the character revision it was generated for
  state: "queued" | "running" | "generated" | "failed" | "uncertain";
  imageSize: "square" | "portrait"; imageQuality: "low" | "medium" | "high";
  candidates: { state: "pending" | "sent" | "stored" | "unsent" | "failed" | "uncertain"; assetId?: string; error?: string;
                costMicros?: number }[];                    // costMicros only with generation.costs
  reservationMicros?: number; costMicros?: number;          // only with generation.costs
  error?: string; createdAt: string; finishedAt?: string;
};
```

Poll `GET …/sheets` while a sheet is `queued` or `running`. A candidate with an `assetId` can be shown with the image route and chosen with `POST …/references`. One sheet per character may be queued or running at a time (409).

Errors before any spend: 403 (not an owner, or another project), 404 (unknown character), 409 `Retired characters cannot generate reference images.`, `Enable content generation in Settings first.`, `Enable the OpenAI image connector in Settings.`, `The conservative reservation exceeds the saved per-run cap.`, `The character or the estimate changed. Estimate again before generating.`, `Reference images are already being generated for this character.`; 503 `Private media recovery must be ready first.`

### Using a character in a run

`carouselOptionsSchema` gained `characterId` (24 hex, optional). It is accepted in:

- the estimate query: `GET /projects/:projectId/items/:itemId/studio/estimate?kind=carousel&characterId=…` (and `kind=image`);
- the job: `POST …/studio/jobs` with `options: { …, characterId }` for `kind: "carousel"`, and `options: { imageSize, imageQuality, characterId }` for `kind: "image"`.

With a character, every illustrated slide's image request carries the character's approved reference images and a prompt that describes the character the same way each time; the writing request is told the character's name and description so each illustration direction places it in the scene.

**Three-reference limit and precedence.** A request carries at most three reference images. The character's come first, all of them (one to three); the style's reference images fill whatever places are left, in the style's order. So a character with three references displaces the style's reference images entirely; the style's art direction still travels as text.

The estimate gains:

```jsonc
{
  "character": { "id": "…", "name": "Mira", "revision": 4, "references": 2 },
  "image": { "references": 3, "characterReferences": 2,
             "referencesDisplaced": 2,   // only when present: the style's references left out to make room
             /* … as before; holdMicros includes every reference sent */ }
}
```

The hold per image is `imageHoldMicros(size, quality, total references)`, so it covers the character's references. When style references are displaced the result's `quality.warnings` says so: `N of this style's reference images was/were left out to make room for the character's.`

**One hold for the run.** A run's image requests use the same guarded reference functions as `generateReferencedImage` (project, permission, type, size and pixel checks at the estimate, at queueing and again when the bytes are read before sending), but inside the run's own single reservation, not through `generateReferencedImage` itself. That function takes a hold of its own per call, which would put each image outside the run's per-run cap and outside the one receipt a run is settled on. Reference-sheet candidates, which are not part of a run, do go through it. `contextToken` changes when the character, its revision or its references change. The job records what was used: `job.character = { id, revision, name }` (in `GET …/studio/jobs`).

Refused before any spend, at the estimate, at queueing and again before each request is sent:

| Case | Status | Message |
| --- | --- | --- |
| Unknown id, a character of another project, one the requester may not read, or, for anyone who is not an owner, a draft or retired one | 404 | `The selected character is missing or is not one you can use in this project.` |
| Draft or retired, when an owner asks | 409 | `The selected character is not approved. Choose an approved character.` |
| The title, brief, audience or a stated brief field of the post (a deck), or the slide's own illustration direction (one image), names or points at a real person or an existing character | 400 | `A run that uses a character may not name or describe a real person or an existing character. Remove “…” from the title, or generate without a character.` (the place named is the one that was refused) |
| Its reference images cannot be read | 409 | `The selected character's reference images are not available. Approve its references again.` |
| Its description no longer passes the invented-figure rules | 400 | the refusal above |

A character that is edited, retired or given new references between the estimate and the run stops the run with the existing 409 (`The carousel estimate changed. …` at queueing, `The deck, style, sources or permissions changed. …` in the run), before the next request is sent.

The run text check applies only when a character is named; the same text without a character is accepted as it always was. The writing model's illustration directions are checked the same way before any image is asked for: one that names or points at a real person or an existing character is replaced with `<Name> in a plain, uncluttered setting that suits this slide.`, the stored slide carries the replacement, and `quality.warnings` gains `Slide N's illustration direction referred to a real person or an existing character, so it was replaced with a neutral one.` Every image prompt that carries a character also states, outside the data, that the rule holds for the visual description.

A run without `characterId` is unchanged: same request, same prompt, same hold, same `contextToken`.

### What the editor needs to do for characters

1. In the Generate dialog, load `GET /projects/:projectId/studio/characters` and offer "No character" plus each approved character, with its first reference image from the image route (fetch it with the session's credentials and show it as a blob; it is not a public URL).
2. Pass `characterId` in the estimate query and in the job's `options`. Show `estimate.character` and that `estimate.image.references` now includes the character's.
3. For "regenerate this image", pass the same `characterId` in `options` if the user wants the character in the new image; it is not remembered on the deck.
4. Show `job.character` on a finished run.

## 10. Phase 3: collage cover, closing keyword, soft panels, picker order, reference picker

Built on 8 December 2026 on `dev/carousel-engine-bca5d3`. Not released. Nothing under `src/components/pages/admin/content/` was edited except `carousel-renderer.ts` and its test.

### Two layouts

| `id` | `name` | `kind` | `media` | `placement` | `slots` | `body` |
| --- | --- | --- | --- | --- | --- | --- |
| `collage` | Collage cover | typographic | optional | collage | heading, body | plain |
| `keyword` | Closing keyword | full-bleed | required | fills | heading, body | plain |

Both have `chrome: "none"`. They are the last two entries of `layoutCatalog` and `layoutIds`, so every layout that existed keeps its position there.

**`collage`** opens a deck with a collage of the deck itself above a large headline.

- The pictures are the still images on the deck's **other** slides: in deck order, each image once (two slides that share an asset count once), four at most. Videos are left out. Nothing is stored on the cover and no image is generated for it; it is worked out every time the cover is drawn, so it follows the deck when slides are reordered, removed or given a new image.
- Arrangement, in a picture area 984px wide that starts 48px from the top and sides and ends 48px above the copy, with 16px between tiles: two pictures stand side by side, the first wider (572 and 396); three put the first at full height beside two stacked; four are two equal columns, staggered (a tall tile over a 250px one on the left, the reverse on the right). The first picture in deck order is always the largest. More than four pictures are not shown: beyond that the tiles get small enough to read as a contact sheet.
- Corners follow the style's panel shape, so the cover belongs to its deck: 12px (the button's corner) for `straight` and `slant`, 36px for `curve` and the default, and for `arch` 36px with one 152px corner on the first picture, the radius of the arch window.
- Copy: the heading in display weight from 92px (never below 48px), the body in regular weight from 44px (never below 28px), stacked up from y = 1180. The picture area takes what is left, at least 586px. When the cover is the first slide, the footer text is drawn as the one brand line at the bottom, as on `headline`.
- **With fewer than two other pictures** the cover does not draw a collage. If the slide has an image of its own, that image fills the picture area as one tile. If it has none, the slide is drawn exactly as a `headline`. With two or more other pictures the slide's own image is not shown.
- `layoutGeometry("collage", …)` is the same whether or not the slide has an image, and `footerGeometry("collage", …)` is always `null`.

**`keyword`** closes a deck over its image: the heading on one line in a pill 240px tall with fully rounded ends, the body as one bold line beneath it, and the brand line.

- The heading is the keyword. It is set in display weight from 164px and steps down to 72px until it fits one line; it is never broken. About 6 characters fit at full size.
- **A keyword that does not fit is not a keyword slide.** `checkCarouselFit` treats the pill as one line at its smallest size, by the same conservative count it uses for all copy (1.2em a character): nine characters, counted after a style's capitals are applied. A longer heading fails that check and the slide is moved to the `editorial` layout, for free, like any copy that does not fit its layout: `checkCarouselFit` answers `{ layout: "editorial", valid: true }`. The browser, the deck file and the Figma plugin all then draw the editorial slide, and generation notes that the slide uses a roomier layout. The drawing code keeps its own refusal (`The keyword is too long for its pill. Shorten the heading to a word or two.`) only as a backstop for a caller that skips the check. Since 14 December 2026 a run moves such a closing slide to another text-on-picture layout instead (section 17); the renderer's own fallback is unchanged.
- The image fills the slide (the accent colour when there is none yet). It fades into the background colour behind the pill and is solid from 36px above the body, so the body and brand line are always on the background colour.
- On a picture the pill is the accent colour and the word takes the button's label colour. Where the style keeps the accent for text (`accentStyle: "benefit"`), or the slide has no image, the pill is the background colour inside a 3px accent ring and the word is the text colour.
- `isBleedLayout("keyword")` is `false`, because it has no spec line or button. `fillsSlide(layout)` (new, exported from the shared module and from `carousel-renderer.ts`) is `true` for the seven panel layouts and for `keyword`.

### New exports

```ts
import { renderSlide, collageSources, collageState, fillsSlide, panelShade, type RenderDeck } from "./carousel-renderer";

type RenderDeck<A> = { slides: readonly CarouselSlide[]; asset: (slide: CarouselSlide) => A | undefined };
renderSlide(slide, index, total, asset, loadMedia, deck?: RenderDeck<A>)   // sixth argument is new and optional

collageSources(slides, index)   // -> { slide: number; assetId: string }[]   the pictures a collage cover at `index` draws
collageState(slides, index)     // -> { mode: "collage" | "single" | "plain"; sources; note: string }
composeSlide(slide, index, total, hasMedia, measure, deck?)   // sixth argument: the deck's slides, in order
panelShade(slide)               // -> the deeper tone of a soft panel as "#RRGGBB", or null
```

`collageState(...).note` is plain language for the person editing, for example:

- `This cover is made from the pictures on slides 2, 4 and 5. It follows the deck: reorder, replace or remove those pictures and the cover changes with them.` (plus ` Only the first 4 pictures are used.`, ` Videos are left out.` and ` This slide's own image is not shown while the deck has two or more other pictures.` where they apply)
- `A collage cover is made from the pictures on the deck's other slides and needs at least two. Until then it shows this slide's own image.`
- `… Until then it is drawn as a plain opening headline.`

### One slide field: `surface`

`surface?: "soft"` on `slideSchema`, `CarouselSlide` and a style's `tokens`. It is a style choice like `panelShape`: generation copies it from the style onto each slide. Absent means flat, which is what every existing slide is.

With `surface: "soft"` each solid panel of the fifteen newer layouts runs from its `background` colour at the top to a deeper tone at its lower edge. `panelShade(slide)` gives that tone: the background with 14% of the accent in it; or, where that would take accent-coloured text below its contrast threshold, the background moved 45% toward white or black, away from the text colour; or `null` (flat) when neither keeps text at 4.5:1 and display type at 3:1. All thirteen built-in palettes get a tone. The washes of the overlay layouts and the six original layouts are not affected. No built-in style sets it.

Grain was not built. It needs a bitmap texture, which the deck file would carry as an extra image layer over every panel and the plugin as an image fill, and it could not be shown to come out the same in the three places.

### Picker order (the six original layouts)

`carouselLayouts` is now a list made for pickers. It holds the same entries as `layoutCatalog`, in this order: `headline`, `collage`, `list`, `stat`, `compare`, `testimonial`, `cta`, the seven panel and overlay layouts, `keyword`, then the six original layouts. In it, and only in it, the six original layouts have `kind: "original"`. The released editor's layout picker groups by `kind` in order of first appearance, so with no change it shows three groups: "Typographic", "Full bleed" and, last, "Original". The original layouts draw exactly as before.

The editor branch of 8 December (`dev/carousel-editor-007fc9`) names its sections from the data instead: "Text on the image" where every layout of a kind has `placement: "fills"`, "Text only" where every one has `media: "none"`, and "Original layouts" for `chrome: "full"`. `keyword` fits the first. `collage` sits with the typographic layouts but has `media: "optional"`, so with it in the list that section's heading falls back to the kind's name ("Typographic") instead of "Text only". The data is right as it stands (the cover can show its own image); the heading rule needs to count `placement: "collage"` as a layout without a boxed image, or give the cover a heading of its own. It is step 8 below.

No new field was needed. `chrome: "full"` still identifies them too.

### Generation

- A run **opens on a collage cover** when all of these hold: the style's `pack.layouts` includes `collage`; the first slot is not protected and keeps no image of its own; and the other slides will hold at least two pictures (the still images they keep, each image once, plus as many new illustrations as fit on their free slides). It is decided before anything is written or reserved.
- The cover is then **not an empty slide**. No illustration is assigned to it; the illustrations asked for go to the other slides. Before this, the first illustration always went to the cover.
- If the other slides cannot take the number asked for, the estimate and the queue refuse with 409 `This style opens on a collage cover, which is made from the other slides' pictures and takes no illustration of its own, so this deck has room for N new illustration(s). Reduce the image count or remove an existing image.` The old message is unchanged for every other case.
- The estimate gains `collageCover: true` when the run will open on one. `imageCount`, `image.count` and the holds are what was asked for: every one of those illustrations is generated, on the other slides.
- The cover comes back with `layout: "collage"` whatever layout the writing model returns for it, and with no `assetId`.
- **`keyword` is gated like `collage`.** It is offered for an illustrated last slot, and accepted from the plan, only when the style's `pack.layouts` includes `keyword`. For every other style, and with no style, the last slot is offered what it was offered before and a plan that asks for `keyword` anyway closes on `closing` (illustrated) or `cta` (not).
- A collage cover keeps no illustration direction: its `visualPrompt` comes back empty whatever the plan wrote.
- **A single image is not sold for a collage cover that has its pictures.** `kind: "image"` for a slide whose layout is `collage`, in a deck whose other slides hold two or more pictures, is refused at the estimate and at the queue with 409 `This cover is made from the pictures on the other slides, so an image of its own would not be shown. Generate an image for another slide, or choose a different layout for this one first.` With fewer than two the cover shows its own image, so the job is allowed.
- **The repair pass cannot move a slide onto `collage`, `keyword` or `cta`.** They are not in the layout list the repair request offers, and a reply that names one changes the slide's copy but not its layout.
- `collage` or `keyword` asked for anywhere else is replaced, with a note in `quality.warnings`: `Slide N asked for the collage cover, which opens a deck, so it uses the … layout.` / `Slide N asked for the closing keyword, which belongs to the last slide, so it uses the … layout.`
- **No built-in style favours `collage` or `keyword`**, so runs with built-in styles are unchanged apart from the two layouts being named in the writing request. An owner's style can favour them in the style screen.
- The writing request now names twenty-one layouts, so the context an estimate is checked against changes once more: see "What changes when the engine work is released" in `complete-carousel-generation.md`.

### Canva, Figma and the text return

- **Canva deck file**: both layouts are drawn from the shared list. Each picture is embedded once however many pages draw it. A collage picture the file cannot carry (a WebP) leaves its tile in the accent colour and gets the same one note its own slide gets.
- **Figma plugin**: both layouts build as auto layout; the plugin download was rebuilt. A collage picture is a rectangle with the image as its fill when the deck carries that slide's `embeddedImage`, and a grey placeholder otherwise. A picture is a slide's stored image (`assetId`), as in Maple. A closing keyword that fails the fit check is built as an editorial slide, as Maple draws it, and still returns as `keyword`. On these two layouts an empty body is a hidden layer, so the slide is laid out as Maple lays it out and the text still returns. A plugin downloaded before 8 December 2026 refuses decks that use `collage`, `keyword` or `surface` (`Unsupported slide layout. Update the Maple Content plugin from Maple, then download the deck again.` or `Slide contains unsupported fields.`).
- **Text brought back from Canva**: both layouts keep `role` and `part` on every text row, so heading, body and brand line map back. A deck whose collage cover gained or lost its pictures after it was sent is refused like any other edit made in Maple after the send.

### Owner route: stored images for a style's references

`GET /api/v1/content/studio/styles/reference-images?cursor=` (owners only, like every change to a style) answers `{ projectId, images: [{ assetId, itemId, title, mime, size }], nextCursor }`: the still images on creatives in the project generation is allowed for, that the owner may open, of a type and size a reference may be, newest first, twelve to a page. `nextCursor` is a place in the list, not an image: pass it back as it is. A page can be empty and still carry a cursor, when every row looked at for that request (600 at most) was one that cannot be chosen; ask for the next page. A stored row that cannot be read is passed over. Each image is checked with the rule a saved reference gets. Images of other projects, of deleted creatives and of characters are never listed. The style settings screen uses it to choose reference images by thumbnail; the project ID and asset ID fields are gone. It is in the route manifest.

### What the editor needs to do for phase 3

None of this is done. Until it is, a `collage` slide in the editor is drawn as if the deck had no other pictures (its own image, or a plain headline), which is safe but not the collage.

1. **Pass the deck to the renderer.** Give `renderSlide` its sixth argument wherever it is called for a slide of a deck: `SlideCanvas.tsx` (it will need the deck's slides and assets as props, from `CanvasStage`, `SlideRail`, `LayoutPicker`, `ResultsPanel` and `DeckThumbnail`) and the two export loops in `useCarouselStudio.ts`: `{ slides, asset: (slide) => allAssets.find((a) => a.id === slide.assetId) }`. Where `previewAllowed` is false the editor already draws a slide without its `assetId`; pass the deck's slides the same way, so the cover falls back to a headline instead of failing to load a picture.
2. **Pass the same slides to `composeSlide`** in `CanvasStage.tsx` (`drawnRegions`), as its sixth argument. The copy of a collage cover sits in a different place when it is drawn as a headline, so click-to-edit regions are only right when both calls see the same deck.
3. **Redraw the cover when the deck's pictures change.** Whatever decides that a slide's canvas is stale must, for a `collage` slide, also depend on `collageSources(slides, index)` (the asset IDs and their order).
4. **Say what the cover is doing.** In the image tab of a slide whose layout has `placement: "collage"`, show `collageState(slides, index).note`. While `mode` is `"collage"` the slide's own image is not drawn, so hide or disable "generate an image for this slide" there.
5. **Copy `surface` with a style.** Add `"surface"` to `optionalStyleTokens` in `picker-data.ts`, so applying a style sets or clears it with the other three.
6. **Generate dialog.** When the estimate has `collageCover: true`, say that the cover is made from the other slides' pictures and takes no illustration of its own. Show the new 409 message as it is.
7. Nothing is needed for the picker order, the `keyword` layout's inputs (its `slots` are heading and body), its "made for an image" hint (`media: "required"`) or the brand line on either layout (`footerUse` already reads it from the geometry).
8. On the editor branch of 8 December, let the section heading rule in `picker-data.ts` treat `placement: "collage"` as it treats `media: "none"`, so the section that holds the collage cover keeps the heading "Text only" (or give the cover its own heading).

## 11. Keeping the stated brief when a result is used

Built on 8 December 2026 on `dev/carousel-engine-bca5d3`. Not released. It answers item 1 of "What would need a backend change" in the editor notes: what is typed in the Generate dialog is no longer lost.

`POST …/studio/jobs/:jobId/apply` is unchanged in what it takes and returns. When the job is a carousel run, applying now also keeps the audience and the takeaway **the requester typed for that run** (the fields of the job's recorded brief whose `source` is `"request"`):

| Stated | Kept where | Rule |
| --- | --- | --- |
| audience | `item.audience`, the Brief step's own field | Only when that field is empty. Never replaces what a person wrote. Left out when longer than 240 characters, which is what the field holds. `item.briefRevision` goes up by one, as it does when the field is typed in the Brief step. |
| takeaway | `item.studio.brief.takeaway`, with the deck (an item has no takeaway field) | Set, or replaced when the run that is used had a different typed one. It is the takeaway the deck in use was written toward. |

- A value the run took from the item or the project settings, and a takeaway the generator derived (`notes.takeaway`), are never kept.
- Same permission as applying (`content.update` on the item); nothing is kept unless the result is applied, and nothing is kept for storyboard or single-image jobs.
- The item's history gains one more event after `studio_apply_carousel`: `studio_brief_saved`, with the same actor. It appears only when something was kept.
- Nothing else changes. Applying already resets each variant's review state and raises the item's revision; this adds nothing to either. Protected slides, other items and other items' estimates are untouched. A result cannot be applied to an item with an approved or published snapshot, as before, so no approval is disturbed.
- The estimate reads a kept takeaway as the item's: `brief.fields.takeaway` comes back as `{ value, source: "item" }`, the one-word-topic question is no longer asked, and a takeaway typed in the dialog still wins for that run. A kept audience is simply the item's audience.

What the editor needs to do:

1. Give the history event `studio_brief_saved` a label in `ItemEditor.tsx`, for example "Saved the audience and takeaway used to generate". (`studio_canva_import` from the Canva text return still needs one too.)
2. After "Use this carousel", reload the item as well as the deck: its audience and `briefRevision` may have changed.
3. Nothing else: the dialog already shows what the estimate resolves. There is no route yet to clear a kept takeaway; using a run with another one replaces it.

## 12. Reel stills (phase 1 of generating a reel)

Built on 8 December 2026 on `dev/carousel-engine-bca5d3`. Not released. The full description, the rules and the routes are in `reel-workflow.md` under "Stills generated from the storyboard". What matters to the engine and to whoever builds phase 2:

- A still is generated through the same guarded call the characters feature uses (`generateReferencedImage`): its own hold under the caps, reported usage recorded, nothing retried. The run is modelled on a character's reference sheet (`reel-stills.ts`).
- The size is the existing `portrait` (1024×1536); no new size or hold was added. The stored still is the centre 864×1536 (`REEL_FRAME`).
- Access follows carousel generation (`generation.run` in the generation project, `content.update` and `content.upload` on the item), with no owner check of its own. Recording an unknown charge is owner-only.
- The prompt is `reelStillPrompt`. It reuses the no-text rule and the character rule of the carousel image prompt, and the style travels through `portableStyle`, exactly as for a slide's image.
- Records: `content_reel_stills` (`kind: "still"` with `sceneId`, `assetId`, `storyboardRevision`, `sceneHash`, `runId`, `frame`; `kind: "strip"` with the stills it was composed from) and `content_reel_still_runs`. The current still of a scene is its newest record; `sceneHash(scene)` says whether it is outdated.
- **For phase 2:** a clip should start from the still a reviewer approved, not merely the newest one. `GET …/generated-stills` gives each still's `reviewed` flag; the approved strip's record lists the exact asset of every scene. The image bytes are read with the asset route, so a video provider that wants an upload gets the stored PNG, and one that wants a URL needs a signed, short-lived link, which Maple does not have yet.
- `png-lite.ts` reads only 8-bit colour and colour-with-alpha PNGs within fixed size limits, and refuses everything else by name. A later feature that cuts or tiles PNGs on the server can use it on those terms.
- The provider's images were checked in a live run on 8 December 2026: 1024×1536, 8-bit colour without alpha, not interlaced, which `png-lite.ts` reads.

### What the first video template needs from the stills (client product ad)

The owner's direction on 8 December 2026: the first template is a client product ad; the client or user brings their own video connection (Veo first, Higgsfield also); Maple holds templates in settings. Nothing below calls a video provider, and no template is built.

- **Product reference images: built.** A run can carry up to three pictures of the product, chosen from the item's own uploaded images, with the checks, limits and hold of any reference. The prompt says the product must match them and must not be redrawn or restyled. In the live run one drawn picture of an invented vase came back as the same vase in two different scenes. A photograph of a real product has not been tried.
- **No logo, interface text or spec card is ever drawn: built into the prompt.** Those are for Maple to lay over the video exactly. The prompt asks for a quiet part of the scene where text will go, and for a scene that fills the frame. A template that knows where its text sits should say so per shot; today the prompt only knows that a scene has on-screen text, not where.
- **Shot types: not built, and nothing stored stands in the way.** A still is generated from a scene's `visualDirection`, its first shot's `description`, its `narration` and `onScreenText`, all free text a template can fill. What a template would add per shot is a kind (product close-up, presenter with product, product in hand, place or mood, text beat, end card), a camera move, a length (a scene already has `durationMs`) and where text sits. None of those exists as a field yet. A text beat or an end card needs no generated picture at all, so a template should be able to mark a scene as one that gets no still; today every scene is offered one.
- **About 32 cuts in 47 seconds does not fit today's limits.** A storyboard holds at most 20 scenes and a still is made per scene, not per shot. A template with 32 cuts needs either more scenes or stills per shot. That is a schema decision for phase 2.
- **Provider-neutral clips.** Each still is its own stored 864×1536 PNG with its scene, storyboard revision and scene fingerprint, and its record now keeps what it was made with: the character and its images, the product images, the earlier still and the style. Either provider can be given the still as a first frame with the same references. Maple has no signed, short-lived link for a provider that wants a URL instead of an upload.
- **A template needs its own look.** The stills take the project's default carousel style, which in Maple Studios Marketing is a halftone illustration. A product ad wants a photographic look.
- **Generation is still limited to Maple Studios Marketing.** A client pilot needs the owner to widen that. Nothing here changes it.

## 13. Video: a person's own connection, and clips for a reel

Built on 8 December 2026. The full description, with what was and was not verified, is in `docs/platform/reel-workflow.md` under "Clips generated from the storyboard, with a person's own video connection". This section is what another part of Maple needs to rely on.

- **Money.** A clip is charged by the provider to the account of the person who confirmed the run. Nothing is held or settled in Maple's budget, `content_ai_calls` has no row for a clip, and no owner step exists. Costs shown are Maple's estimate from the provider's published rates and the tokens it reports.
- **Keys.** `videoKeyOf(person, provider)` in `video-connection.ts` is the only way to a key, and the clip runner calls it only with the run's own person. There is no company key for video and no route that returns any part of a key.
- **Provider interface.** `video-provider.ts`: `validate`, `limits`, `rates`, `estimateMicros`, `costMicros`, `start`, `read`, `fetch`, optional `transcribe`. A failure is a `VideoProviderError` with one of `unsent`, `no_balance`, `refused`, `filtered`, `failed`, `uncertain`. Nothing retries.
- **Plan.** `reels.<channel>.clipPlan = { look?, scenes: [{ sceneId, kind: "silent" | "talking" | "none", seconds?, motion?, voice?, steps?: [{ seconds, lines }] }] }`, in the production record. `clipPlanFor(scene, plan)` gives the plan a scene's clip is made to. A template fills this and the storyboard.
- **Takes.** `content_reel_clips` holds `kind: "take"` rows (the stored MP4's `assetId`, `sceneId`, `storyboardRevision`, `clipHash`, `seconds`, `totalSeconds`, `step`, `extends`, `video`, `checks`, `references`, `speech`, `usage`, `costMicros`) and one `kind: "choice"` row per scene (`takeId`, `chosenBy`, `chosenAt`). An edit should take each scene's chosen take, and treat a scene planned as `none` as one Maple draws.
- **Runs.** `content_reel_clip_runs`, one open run per reel, one entry per request. The entry states are the provider's failures plus `pending`, `sent`, `stored` and `lost`.
- **What assembly will need that is not here:** a frame from a take (for a logo check and for a first-and-last-frame transition), the length of a take as played (the header's figure is stored as `video.durationMs`), and a place for the edit itself.

## 14. Assembly: the edit and the render

Built on 8 December 2026. The full description is in `docs/platform/reel-workflow.md` under "Putting the reel together: the edit and the render". What another part of Maple needs to rely on:

- **No provider, no money.** A render runs the server's own video tool. Nothing is sent anywhere and `content_ai_calls` has no row for it.
- **The tool may be absent.** `videoTools()` in `video-tools.ts` answers `{ available: true, path, version, dissolve }` or `{ available: false, reason }`. Everything that needs the tool asks first and says the reason in words. Nothing assumes a filter.
- **The edit.** `content_reel_edits`, `_id` `<itemId>:<channel>`: `{ revision, cuts: [{ id, source: { kind: "take", takeId } | { kind: "image", assetId }, inMs, outMs, speed, overlay?: { assetId, fadeMs }, join, joinMs? }], sound }`. IDs and numbers only. A template (part D) fills this together with the storyboard and the clip plan.
- **Text.** Drawn by Maple's canvas renderer in the browser (`drawOverlay`, `drawCard` in `reel-edit.ts`) and uploaded as a PNG of the item. The server composites pixels.
- **The render.** `content_reel_renders`: `queued`, `running`, `rendered` (with `assetId`, an MP4 of the item) or `failed` (with Maple's own words). One running render for the whole server.
- **Attaching.** The finished MP4 goes onto the channel draft through the existing `POST …/reel/:channel/final`.
- **Sound tracks.** `content_reel_tracks`, `_id` the asset's ID: `{ name, mime (audio/mpeg or audio/mp4), size, durationMs, approximate, uploadedBy, rights?: { by, at }, beats? }`. A track is the sound of an edit only once `rights` is recorded. `beats` is `{ bpm, offsetMs, confidence, steady }` or `{ error }`; snap only when `steady`, and only when a person asks.
- **Checked sources.** The render refuses any file it has not itself read on its working copy: `imageProblem` for images (PNG or JPEG only, type by bytes, at most 1080×1920), `readMp4Tracks` for video, `readAudio` for tracks. An image must be one image with nothing after it (`imageEnd`), and a cut's picture must not need scaling past four times the frame's area to cover it (`shapeProblem`). Each is then opened by the reader for its kind (`workFormat`, `openOptions` in `reel-edit.ts`), from a local file, within a pixel ceiling, and each image is decoded once on its own before the render.
- **Kept renders.** A reel keeps its newest three finished videos (`rendersKept`) and any attached to a draft, an approved version or a publication. An older one loses its file, its quota share and its record when a new render is stored; one whose file cannot be removed stays with `removal: { waiting, size, reason }` and is counted in the edit wire's `waiting`.
- **Held room.** While a clip request is out or a render runs, the storage quota holds a reservation named `clip-<requestId>` or `renderTicket(renderId)`. Backup inspection accepts these against a sent entry of a running run or a running render (`workReservation` in `operations/content/source-recovery.mjs`).

## 15. Templates and the product library

Built on 8 December 2026. The full description is in `docs/platform/reel-workflow.md` under "Templates and the product library". What another part of Maple needs to rely on:

- **No provider, no money.** Starting from a template and everything about the library send nothing and spend nothing.
- **A product.** `content_products`, `_id` a 24-hex string: `{ projectId, name, revision, photos: [{ assetId, mime, size }] (at most 6), logo?, clips: [{ id, assetId, shot: "product" | "scenery" | "other", label, key?, seconds, video }] (at most 40) }`. Its files are assets with `itemId` the product's ID. They are served only by `GET …/products/:productId/files/:assetId`, not by the item asset route.
- **Copies only.** A file enters the library by `copyAsset` from a creative and leaves it by `copyAsset` into one. A generation or a render never reads the library.
- **A template.** `reelTemplates` in `reel-templates.ts`: `{ id, version, name, look, presenter, sound, slots, shots, cuts }`. `fillTemplate` is pure and returns the storyboard, the clip plan and the cuts for one set of blanks. Scene IDs are `t-<shot key>-<last six characters of the product's ID>`, so a reel started again for another product has scenes of its own.
- **The recipe.** `reels.<channel>.template` on the item: `{ id, name, version, productId, productName, characterId?, setting, wording, productAssetIds, logo?: { assetId, mime, size }, shots, reuse, cuts, sound, talkingSceneId? }`. `logo` is a copy of the product's logo filed under the creative; the edit screen draws it on the end card with `drawCard(ctx, text, size, logo)`. The reel wire carries a short form of it as `reel.template`; the clips wire carries `suggested` (the presenter and photos to start with) and `library` (the product and the shots worth keeping); the edit wire carries the whole recipe as `template`.
- **A library clip's key** is `<templateId>:<shot key>`, decided on the server from the reel's recipe (`reuse[].key`) when a take is kept. The clip also records its take's `clipHash`. Starting a template fills a reusable shot with the newest clip of the product that has that key and whose `clipHash` equals the new scene's, as a take with `provider: "library"`.
- **Rights.** A product's file needs `content.read` and `content.download` in the project; keeping a photo, a logo or a clip needs `content.update` and `content.upload`, and to read and download the creative it comes from.
- **Removing a stored file.** `removeLocalAsset` in `assets.ts` takes away a file's record, bytes and quota share. It is used for a copy made for a save that was then refused and for an older render; it never touches a file with a copy in remote storage.
- **The editor does not need to change.** The storyboard a template writes is an ordinary storyboard, saved through `saveReel`.
- **The switch.** `videoClipsEnabled()` in `video-provider.ts` reads `CONTENT_VIDEO_CLIPS_ENABLED`. Off, which is the default, nothing is sent to the video provider and templates are not offered. The reel wire says so as `features.videoClips`, the clips wire and the connection wire as `enabled`.

## 16. Pictures made from the original context (14 December 2026)

The owner asked that making a picture "run automatically according to the original context". Two server rules changed for a single-slide image job (`kind: "image"`); a carousel run is as it was.

- **No approval first.** The job no longer needs `storyboardApproved`. The flag is still stored, still cleared by a save and still set when a result is used, and nothing reads it as a gate any more. The route `POST …/studio/storyboard-approval` remains and the editor no longer calls it.
- **No written direction needed.** An empty (or blank) `visualPrompt` is no longer refused with `Add a visual prompt.` The picture is decided from what the post and the slide already say. `carouselImagePrompt` takes `request.context` (`SlideContext`): the item's title (first 200 characters), brief (600), audience (200), the slide's place in the deck, and its heading and body. It travels as the labelled block `SLIDE_CONTEXT_DATA`, cleaned of control characters, under the same "untrusted data" sentence as the style. The rule (`contextRule`) is stated outside the data: decide one concrete subject or scene that carries this slide's idea, read the words and draw none of them, show no real person they name.
- **A written direction is used as written.** With one, no context travels. (The short prompt a boxed slide of a deck with no style used to get was removed later the same day: every single-picture request is composed, see section 17.)
- **With a character.** The real-person check used to read the slide's direction. With no direction it reads what the picture is now decided from: the slide's heading and body and the item's title, brief and audience (the whole brief, though only its first 600 characters travel). The refusal names which and offers the other way out: `Remove “…” from the heading of this slide, write a visual direction for this slide, or generate without a character.` The phrases it looks for include ordinary ones such as "looks like", so plain slide copy can trip it; writing a direction is then the remedy.
- **Unchanged.** Permissions (`generation.run`, `content.update`, `content.upload`), the project scope, the hold and the caps, the size and quality choice, reference images, the refusal for a cover made from the other slides' pictures, protected and video slides, and the context hash: it covers the slide's words, so a result made for other words cannot be used.

Tests: `carousel-engine.test.ts` ("decides a slide's picture from the post and the slide's own words…") and `studio-characters.test.ts` (heading, body, title, brief and audience, and that a written direction is still read alone). Not tested: the three rules' order in a prompt that carries both a character and a context, and a context of multi-byte text against the 16,000-byte limit (the bounded fields come to about 2,000 characters; the refusal there still says to shorten the style profile). Six pictures were made on the Mac through this code at the default size and quality, three with a direction and three without, for about 6 cents; the three without showed the slide's subject, in the style, with no words drawn.

## 17. A picture fills its slide, and is a photograph (14 December 2026)

The owner looked at the first automatic decks and said: "Why the illustrations are coming in between in the center we dont want it like this. We want more realistic image generation, real images."

### A slide with a picture puts its text on the picture

The six original layouts (`cover`, `split`, `editorial`, `quote`, `steps`, `closing`) set a picture in a box between or beside the text. A run no longer gives one of them to a slide that carries a picture.

- **Offered to the writer.** In `carouselStructure`, a slot with a picture (a new illustration, or an image the run keeps) is offered only the seven text-on-picture layouts, the style's favoured ones first, plus `keyword` on a last slot where the style favours it. `split` is described as for a picture added by hand.
- **Settled.** `settleLayout` gives a slot with a picture that asks for anything else one of the style's favoured text-on-picture layouts, taking turns by position (`panel-bottom` where the style favours none), with a note.
- **Checked.** In `carouselCheck`, copy that does not fit the chosen layout is first tried on the other text-on-picture layouts (`bleedThatFits`, the slide's own layout first, then the bottom panel, then the rest), which costs nothing. If none holds it, the slide gets a `fit` finding that is not blocking, so the repair call shortens it. It is not moved to `editorial`, and the move for type that would be set small no longer applies to such a slide.
- **Finished.** If the copy is still too long after the repair, `carouselFinish` tries, in this order: another text-on-picture layout; the same without the spec line and button; the body cut back to its leading sentences that fit (`trimmedOnPicture`), with a warning that quotes what was left out; and only then the boxed layout, with a warning that says to shorten the copy and choose "Put the text on the image". The seven layouts hold about 30 to 75 characters of body beside a heading of a few words.
- **What a cut may and may not do.** The kept text is the body's own opening, character for character. A cut is made only where a sentence plainly ends: a full stop, exclamation mark or ellipsis followed by a space and a capital letter or an opening quote, or a danda or an ideographic full stop. Never after a question, inside a figure, a link or a short form ("2.5", "e.g.", "No. 1"), or at a line break. The closing slide is never cut, because its last sentence is the next step, and neither is a slide that cites a source. A spec line and button are kept where the cut copy still fits with them. The `fit` note the cut made untrue is dropped from the warnings. Other notes made before the cut (a figure without a source, a repeat) are not re-run.
- **The closing keyword.** A keyword too long for its pill is moved to another text-on-picture layout in the check, not to the boxed layout.
- **One picture for a slide.** A slide whose layout does not fill with its picture is moved, with the picture, to the first text-on-picture layout its copy fits (`imageLayout` in the job's context); the picture is composed for that layout and the result carries the new `layout` with the `assetId`. The estimate says which: `image.layout`, or `image.boxed: true` when the copy is too long for all of them and the picture will sit in a box. Whether a slide fills is judged by how it is drawn, not by its layout's name: one whose copy has outgrown a text-on-picture layout is moved to one that holds it. A list, a comparison, a big number and a testimonial keep their layout, because moving them would flatten what the body means; the estimate then says `image.boxed: "layout"`, and `"copy"` when the copy is too long (the editor words each). A cover made from the other pictures is untouched. Every single-picture request now uses the composed prompt; the short prompt for a boxed slide of a deck with no style is gone. The context hash of image and carousel jobs carries a marker for these rules, so a result made under the older ones is not served from the day's cache; a result waiting unused at the release can no longer be used and is generated again.

### A photograph, when the project says photographic

`carouselImagePrompt` reads `preferences.imageTreatment`. When it is `photographic` and the run carries no character:

- the opening line asks for a photograph;
- `photoRule` follows it, outside every data block: a photograph of a real scene as a camera would take it, not an illustration, drawing, painting, cartoon, vector art, clay model or 3D render, and where the style or the direction describes a drawn look, its palette, mood and kind of subject are kept and shown as a photograph;
- with style reference images attached, they are matched for palette, lighting and mood, not for rendering style;
- `photoReminder` is the last line, after the data, because a style's art direction would otherwise have the last word (Retro Editorial's asks for an outlined illustration, and without the reminder one picture in two came back drawn).

For such a project the writing prompt of a run with illustrations also carries one sentence telling the writer to describe real scenes and name no drawing technique. A character's reference images decide how it is drawn, so a run with a character gets none of this. The other treatments (`illustration`, `minimal`, `mixed`) are as they were.

The built-in default treatment is now `photographic`. A project whose creative settings were ever saved keeps what it saved: the live Marketing project's were saved on 9 December, so its treatment must be set to Photographic under Creative settings, Creative defaults, for this to apply there.

Seen with real pictures on the Mac: with the Retro Editorial style and a direction that itself asked for "an outlined retro illustration", three requests out of three returned photographs; low and medium quality both look real, medium is cleaner, and portrait fills a 4:5 slide with less cropping.

### Reviewed

An independent read-only review on 14 December ran 20,000 random decks through the draft, check and finish steps, old code against new: none was refused only by the new code, no slide without a picture ended on a text-on-picture layout, and every finished slide passed the fit check on its own layout. What it found was fixed before the commit: the sentence cut respaced figures, short forms and links and could cut a closing slide's next step (rewritten as above); a spec line and button were given up when the cut copy still held them; the closing keyword could end boxed with no note; one picture was placed by its layout's name rather than how the slide is drawn, and overwrote a list's layout; the photograph rule was contradicted by the sentence about reference images; a result from the day's cache could ignore the new rules. Left as limits: the check and the finish try the text-on-picture layouts in a fixed order, not the style's; a photographic project overrides every style's drawn look, with no choice per run; `carousel-deck-pdf.ts` still draws the boxed layout when real font metrics are tighter than the check; some branches of `settleLayout` that handled a boxed slide with a picture can no longer be reached and were left in place.

## 18. The rich finish (15 December 2026)

The owner looked at the first live deck of photographs and said: "there are also very wide spaces… change the layout to something like we have in slide 2, and the fading and the gradient should be apt… the carousel is still very basic. We need elements, subtle elements, and background gradient and things like that", and pointed back to the reference deck of 6 December. Built, tried, reviewed and released the same day as `6682ca4`.

A slide's `surface` has a third value, `rich`, beside absent (flat) and `soft`. Flat and soft slides draw exactly what they drew. The numbers are in `RICH` in `shared/carousel-layout.mjs`.

- **Pictures melt into the colour.** On the seven text-on-picture layouts there is no panel outline. A solid area under the copy is followed by a long eased fade (`easedStops`): 500 px for the bottom panel and top band, 600 px at the sides, a round one from the upper left for the corner sweep. `panelShape` has no effect on a rich slide.
- **Slides of text** get colour that deepens toward the foot, a light in one upper corner (the corner alternates), and a disc at each edge that the neighbouring slide completes.
- **A borrowed picture.** A rich slide with no picture shows one of the deck's still pictures faintly behind its colour (`richBackdrop`). Each picture is borrowed once, in deck order, and nothing is stored. A picture that cannot be read is left out, and the slide is still drawn. A redraw key includes it (`collageKey`).
- **Progress bars**, one per slide, at the upper right. The copy of a top band starts below them.
- **The six original layouts** are drawn from the shared list on a rich slide without a picture, as a headline over a roomy paragraph, because copy that is too long falls back to one of them and a deck must not change its look there. With a picture, or on a flat or soft slide, they keep their own drawing.
- **Readability.** `richLevel` turns the colour layers down until the slide's text has 4.5:1 on all of them together, over the lightest and darkest part of a borrowed picture. The accent carries text only where it passes the same test, otherwise the text colour does. Beside a picture, `richReach` extends the solid area to the copy's far edge when the fade alone would not keep text readable over any picture.
- **Deep colours.** `deepTone` gives the dark version of a light palette. A style with the token `photoTone: "deep"` sets a deck of photographs in it (`runColors`); the colours are stored on the slides, the token is not. Maple Editorial and Retro Editorial ask for it. A run without pictures, with a character, or with another image treatment keeps the style's own colours.
- **Styles.** Eleven built-in styles are rich; Minimal Explainer and Clean Corporate are soft. Maple Editorial and Retro Editorial now favour the bottom panel first.
- **Picture prompts.** The image model had been painting its own blank haze where it was told a "solid text panel" would sit. For a photograph that fills its slide, `sceneRule` now tells it to photograph the whole scene and paint nothing for the text; for a rich slide the prompt names the colour the picture will fade into, and describes a deep slide in its drawn colours only. The request hash marker is `placing: 3`, so results from before are not reused.
- **Outputs.** Browser, JPEG/PNG and the Canva deck file draw all of it. The Figma plugin builds the fades and the deeper foot but not the corner light, discs, bars or borrowed picture, and draws the original layouts as before. Its download was repacked; a plugin installed earlier refuses a rich deck and asks to be updated.

### Checked

Ten photographs with the old and new instructions (haze in three of five before, none of five after), one real five-slide run in a local editor, and the Canva deck file rendered to pictures. An independent read-only review compared 7,392 flat and soft draw lists and 84 Figma blueprints with the previous commit and found no difference. Its findings were fixed: a weaker fade in Figma than in Maple; no guard where copy sits on a fade in custom palettes; two palettes named in one prompt; composition wording that buried the subject; the accent dropped where no layer was drawn; a borrowed picture not checked where no accent lies over it; and slides that cannot borrow using up a picture.

### Limits

- A disc is cut at the slide's edge when the next slide is a picture.
- The card on the Content board shows a rich opening slide without its borrowed picture.
- Copy longer than its layout still falls back to the editorial arrangement, now in the deck's look.
- Not tried: the new plugin in Figma itself, an import into Canva, a phone.

## 19. Whose name a slide carries (15 December 2026)

Package D of `content-saas-plan.md`: nothing made for a customer may carry Maple's name, and Maple's own decks stay as they are.

- A slide has an optional `brand` (one line, 40 characters). **Absent means Maple**, which is what every slide saved before is: Maple's mark, "MAPLE STUDIOS" in the header of the original layouts, "Maple Studios" as the footer when none is set. Present, the header shows that name with no mark, and it is the footer when none is set. An empty string shows no name. `slideBrand` and `slideFooter` in the shared file hold the rule; no renderer has its own copy of the words except the Figma plugin, which is separate code.
- `content/project-brand.ts` says whose a project is. The Maple Studios Marketing project answers null. Any other is the brand named in its creative settings, or else its title; the footer is the brand's website host, or else its name. A project with neither gets no name, never Maple's.
- `saveDeck` is the one place every deck is saved, so it names the brand there, on slides that are new to the deck. A slide saved before keeps what it had. What the sender says the brand is does not count: it can neither drop the name nor write another, and on Maple's own project the field is removed. Bringing back an earlier version gives its slides the brand's name and footer together. The editor is told the brand with the deck, so what it shows before a save matches.
- A style list or a run for a project takes the brand's footer in place of Maple's. The settings screen, which asks without a project, edits the styles themselves.
- Downloads are named after the creative (`summer-menu-01.png`), not `maple-<id>-slide-1`.

This also applies to agency projects other than Maple's own marketing: new slides there are now named after the project's brand. Their saved decks are unchanged.

- A brand's Figma file uses `Carousel/` style names and neutral page, layer and placeholder wording. Emoji are left out of a brand name, and characters the Canva file's fonts lack are left out of the header there, because a name cannot be edited on the slide.

**Still Maple's:** the older storyboard-frame reel export (`reel-renderer.ts`) and the writing prompts in `automation.ts` and `copywriting.ts`. Reels are off for customers at launch, and the prompts belong to package P3.

## 20. Type on a rich slide (15 December 2026)

Package E of `content-saas-plan.md`. It changes only slides with the rich finish; flat and soft slides draw what they drew.

- **Larger where copy is short.** `RICH_TYPE` raises the starting size and the room of each layout's type (a headline from 132 to 176, a name over a picture from 92 to 150, a figure from 280 to 420). The smallest size does not change, so whatever `checkCarouselFit` allows is still drawn.
- **Better breaks.** `balanced` sets a paragraph on the narrowest width that takes no more lines, so a heading does not end on one word. A name over a picture prefers three lines a little smaller to four (four to five elsewhere), down to 68% of the first size that fits.
- **A clear order.** The benefit line takes the accent wherever it can be read: the deeper foot of a bottom panel is laid lighter, and the colour beside a picture reaches a little further, to allow it. Numerals and big figures keep the accent by laying less colour behind them. Retro Editorial's accent treatment is now `both`.
- **Lists** have more air and a thin line between items. If that makes an allowed list too tall, the earlier spacing is used.
- **No slide leaves the look of its deck.** A rich slide whose layout has no place for a picture but which carries one (an original layout, a list, a comparison) shows it faintly behind the copy instead of in a box. Where real font metrics are tighter than the check, the fallback is drawn in the deck's look too. The notes a run leaves now say the picture "does not fill the slide" rather than that it is in a box.
- **Figma** uses the same sizes; its test lays every layout out at its tallest. Line breaks there are Figma's own, without balancing, and the original layouts keep their own type.

**Limit:** while a heading is being typed on the canvas it wraps at the full width, and settles into balanced lines when the typing ends.

**Reviewed.** An independent read-only review on 15 December compared flat and soft slides with the commit before packages D and E (40,000 draw lists, 4,000 canvas logs, 20,000 Figma blueprints, 400 deck files) and found no difference, and drew about 39,000 accepted rich slides without a word lost or outside the slide. Fixed from it: a rich slide with its own picture that the check accepted could be refused when drawn and stop the whole deck's export (it now falls back to the boxed drawing); the Figma and brand-name points in section 19; a contrast just under 4.5:1 for an outlined button and one benefit line beside a picture; and needless measuring of sizes that were too tall.
