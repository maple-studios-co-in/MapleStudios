# Carousel engine contract

Written on 6 December 2026 by the engine and styles stream for the session rebuilding the editor and Content page. It lists every field, option and route the engine added or changed on branch `dev/carousel-engine-bca5d3`. Nothing here is released yet.

Nothing under `src/components/pages/admin/content/` was edited except `carousel-renderer.ts` and its test. What the editor has to change to use this work is under "What the editor needs to do".

## 1. Layouts

### Where the list lives

`shared/carousel-layout.mjs` exports `carouselLayouts` (the name the editor's picker looks for first) and the same array as `layoutCatalog`; `carousel-renderer.ts` re-exports both. Read layouts from it; do not keep a list in the editor.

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

- A slide whose copy does not fit its layout still falls back to `editorial` for free, for every new layout too.
- **Exception:** a full-bleed slide that has a `spec` or `button` is not moved, because the editorial layout would drop them. It returns `valid: false` with the issues (`Heading exceeds readable space.`, `Body exceeds readable space.`, `Spec line exceeds readable space.`, `Button label is too long.`). The renderer throws `… Shorten the copy before exporting.` Show the message; the user shortens the copy or removes the spec line and button.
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
    "referencesSkipped": 1,   // only present when some were left out because the requester cannot open them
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

Each reference image sent with a request adds 80,000. `GET /studio/settings` (owners) returns the same table as `imageOptions: { default, choices: [{ size, quality, pixels, holdMicros }], referenceHoldMicros, referenceLimit }`. The derivation and the prices read are in `complete-carousel-generation.md`.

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

Revision, preview-token, owner-only and import rules are unchanged. A reference must be a PNG, JPEG or WebP asset of at most 4 MiB that the saving owner can open, or preview and save are refused (403 `A reference image is missing or is not one you can open.`, 400 for type or size).

### Built-in styles

Thirteen, all revision 1: `maple-editorial`, `maple-retro-editorial`, `maple-cinematic-caption`, `maple-minimal-explainer` (these four existed; ids and colours unchanged), `maple-bold-signal`, `maple-soft-pastel`, `maple-night-neon`, `maple-paper-craft`, `maple-clean-corporate`, `maple-field-organic`, `maple-blueprint`, `maple-atelier-serif`, `maple-studio-product`. Each has three example slides on its favoured layouts.

## 5. Reference images (for the characters stream)

`backend/src/modules/content/studio-references.ts`:

```ts
type AssetReference = { projectId: string; assetId: string };          // a stored content asset; never a URL

generateReferencedImage(req, { prompt, references, size?, quality? }, expected?)
  // -> { bytes: Buffer (PNG), costMicros, usage, model }
referencedImageHoldMicros({ size?, quality? }, referenceCount)           // reserve this first
assertReferences(req, references)        // validate a list when saving it; throws 403 / 400
readableReferences(req, references)      // -> { usable, skipped } for lists chosen by someone else
loadReferenceImages(req, references)     // -> { mime, bytes }[]
```

- At most three references per request. PNG, JPEG or WebP, at most 4 MiB each, checked against the stored type, size and file signature.
- Bytes are read from Maple's asset store only. No function takes a URL and nothing is fetched from the internet.
- The requester must hold `content.read` and `content.download` on the creative the asset belongs to, the same rule as downloading it. A missing asset and a forbidden one give the same answer.
- Permission is checked before loading and again at the send boundary.
- The caller owns the budget: reserve `referencedImageHoldMicros`, call, settle with the returned `costMicros`. A refusal before sending throws `ProviderResultError` with `usage.notSent === true`, so the hold can be released.
- `expected` is `{ model, revision, beforeSend? }` from `imageConfig()`, as `generateImage` takes it.

The request goes to `POST /v1/images/edits` with the images as multipart `image[]` files. `generateImage(prompt, expected?, { size?, quality?, references? })` in `studio-provider.ts` is the lower-level call.

## 6. Generation behaviour the editor will see

- An illustrated slot may come back on a full-bleed layout with `spec` and `button`. A slot without an image never does: a full-bleed layout asked for there is replaced and `quality.warnings` says so.
- The first slide comes back as `headline` or `cover`, or a full-bleed layout when it is illustrated; the last as `cta` or `closing`, or full-bleed. `headline` may also appear in the middle. The built-in styles favour only the thirteen newer layouts, so a generated deck no longer mixes slides with and without a header and footer; the original six are still accepted and still drawn.
- `quality.warnings` may now contain: `Slide N asked for a full-bleed layout but has no image, so it uses the … layout.`, `Slide N carries an image, which the … layout cannot show, so it uses the editorial layout.`, `Slide N asked for the closing layout, which belongs to the last slide, so it uses the headline layout.`, `Slide N lost its spec line and button so that its copy stays readable.`, `N of this style's reference images was/were left out because you cannot open it/them.`
- Previews generated before this release cannot be applied after it (their context no longer matches). Apply or regenerate them.

## 7. Canva and Figma

- **Canva deck file**: all nineteen layouts are drawn, with real text, from the same draw list as the browser. A full-bleed image is embedded when it is PNG or JPEG; a WebP or video is left out with the existing note, and the page shows the accent field. Nothing new is refused.
- **Figma plugin**: all nineteen layouts build as auto-layout frames. The plugin download was rebuilt. A plugin downloaded before 6 December 2026 refuses decks that use the new layouts or fields (`Slide contains unsupported fields.` or `Unsupported slide layout.`); the new one says `Unsupported slide layout. Update the Maple Content plugin from Maple, then download the deck again.` for layouts added after it. Tell users to download the plugin again.

## 8. What the editor needs to do

None of this is done; it is listed so the editor session can do it in its own files.

1. Read layouts from `carouselLayouts` (the editor branch's picker already looks for that export). Group by `kind`, and consider listing `chrome: "none"` layouts first: they are the current standard. Warn on `media: "none"` layouts when the slide has an image.
2. Add `spec` and `button` inputs, shown when the layout's `slots` include them (full-bleed: both; `cta`: the button); limits 80 and 32, single line. Do not show a footer hit-area where `footerGeometry` returns `null`; on `headline` (first slide) and `cta` the footer text is the brand line at the bottom.
3. Add `imageSize` and `imageQuality` to the generation options, the estimate query and the job `options`; raise the illustration count limit to 10; show `estimate.image`.
4. Use `tokens`, `examples` and `pack.summary` from `GET /studio/styles` for the style picker. When applying a style to slides, copy `panelShape`, `accentStyle` and `headingCase` with the colours.
5. For a comparison, give the user two text areas and join them with a blank line; for a list, one item per line.
6. Keep using `renderSlide` for preview, export and attachment; it handles every layout. Its signature is unchanged.
7. Regenerating one image: pass `options: { imageSize, imageQuality }` in the job and the estimate.
