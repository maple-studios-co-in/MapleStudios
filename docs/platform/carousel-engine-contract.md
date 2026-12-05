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
//                    placement: "boxed" | "side" | "fills" | "none", slots, body, description }[]
```

`media` uses the vocabulary in the editor session's data contract, so the picker's "needs an image" mark works for the full-bleed layouts without a change. `footerGeometry(layout)` returns `{ rule, text, right, baseline, countBaseline }`: the footer rule, the footer text box and where the page count is right-aligned, for any layout. `layoutGeometry` still returns `heading` and `body` for every layout.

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
| `panel-bottom` | Bottom panel | full-bleed | required | fills | heading, body, spec, button | plain |
| `band-top` | Top band | full-bleed | required | fills | heading, body, spec, button | plain |
| `list` | Numbered list | typographic | none | none | heading, body | lines |
| `stat` | Big number | typographic | none | none | heading, body | plain |
| `compare` | Comparison | typographic | none | none | heading, body | two-blocks |
| `testimonial` | Testimonial | typographic | none | none | heading, body | plain |

The first six are unchanged and draw exactly as before. A slide with no `layout` is still the pre-layout "classic" composition.

`media` and `placement` say what an image does:

- **required / fills**: the image covers the whole slide (scaled to cover, cropped from the centre) and the copy sits on a panel. "Required" means the layout is designed around an image, not that drawing fails without one: with no image the picture area is a flat field of the accent colour, so the layout is usable before an image exists.
- **optional / boxed or side**: the image sits in a box, as today.
- **none**: the layout has no place for an image. A slide that carries one is drawn with the same boxed-image composition every original layout uses (heading, image, body) and loses the list, column or figure treatment. Offer these layouts for slides without an image.

`slots` are the fields a layout draws. `spec` and `button` are drawn only by the four full-bleed layouts. On any other layout they are stored and ignored.

`body` says how the body text is read:

- **lines**: one list item per line. Markers the writer typed (`1.`, `2)`, `-`, `•`) are removed and Maple draws its own `01`, `02` numerals. `listItems(body)` returns the items.
- **two-blocks**: two columns separated by a blank line. The first line of each block is its label. Without a blank line the lines are split in half. `compareColumns(body)` returns `[{label, text}, {label, text}]`.

### What each new layout draws

| Layout | Drawing |
| --- | --- |
| `panel-left`, `panel-right` | Image full-bleed. A panel in the slide's `background` colour on one side, 408px text column. The panel's edge is `panelShape`: `curve` (default), `straight` or `slant`. Brand row, accent rule, heading, body, spec line, button and footer are all on the panel. |
| `panel-bottom` | Image full-bleed, fading into a solid panel across the bottom. The panel is only as tall as the copy needs. Brand name and slide number sit on small plaques at the top. |
| `band-top` | A solid band across the top holding the brand row and the copy, only as tall as the copy needs; the image shows below it; the footer sits on a strip at the bottom. |
| `list` | Heading, then numbered items with accent numerals. |
| `stat` | The heading is the figure, set up to 240px in the accent colour, with a rule and one sentence below. |
| `compare` | Heading, then two columns with bold accent labels and a divider as tall as the taller column. |
| `testimonial` | A large quotation mark in the accent colour, the quotation as the heading, a short rule, the speaker as the body. |

On the full-bleed layouts the copy is stacked and positioned from its real height (centred on a side panel, bottom-aligned on the bottom panel, top-aligned in the band). On the four newer typographic layouts the block is moved down so short copy sits a little above the middle. Do not assume fixed y positions; `layoutGeometry` gives the lowest position of each box and its maximum height.

### Colour rules (same in all three renderers)

`slideColors(slide)` returns `{ accent, benefit, label, display, buttonFilled, buttonText }`.

- The **body of a full-bleed slide** (the benefit line) is drawn in the accent colour when `accentStyle` is `both` or `benefit` and the accent has at least 4.5:1 contrast against `background`; otherwise in `textColor`.
- **Column labels** use the accent at 4.5:1; **list numerals, the big number and the quotation mark** use it at 3:1. Below that they use `textColor`.
- The **button** is a filled accent pill when `accentStyle` is `both` or `button`, and an outlined pill when it is `benefit`. A filled button's label is the first of `background`, `textColor`, white, black that reaches 4.5:1 on the accent.
- The existing rule stays: `background` against `textColor` must reach 4.5:1 or the slide is refused.

### Fit rules

`checkCarouselFit(slide)` now also checks the spec line, the button label and, on a side panel, the footer. It returns `{ layout, valid, issues }` as before. Changes:

- A slide whose copy does not fit its layout still falls back to `editorial` for free, for every new layout too.
- **Exception:** a full-bleed slide that has a `spec` or `button` is not moved, because the editorial layout would drop them. It returns `valid: false` with the issues (`Heading exceeds readable space.`, `Body exceeds readable space.`, `Spec line exceeds readable space.`, `Button label is too long.`, `Footer exceeds readable space.`). The renderer throws `… Shorten the copy before exporting.` Show the message; the user shortens the copy or removes the spec line and button.
- Roughly, a side panel holds a 37-character heading, a 93-character body, a 79-character spec line and a 21-character button label at full size. Exact figures per layout are in the estimate's request data (`structure.layoutCapacity`), not in a route.

## 2. Slide fields

`slideSchema` (`backend/src/modules/content/studio.ts`) and `CarouselSlide` (`carousel-renderer.ts`) gained these optional fields. Decks without them are valid and unchanged.

| Field | Type | Meaning |
| --- | --- | --- |
| `layout` | one of the fourteen ids | was six |
| `spec` | string, one line, at most 80 | Spec line. Full-bleed layouts only. |
| `button` | string, one line, at most 32 | Button label. Full-bleed layouts only. It is a drawn label, not a link. |
| `panelShape` | `curve` \| `straight` \| `slant` | Edge of a side panel. Default `curve`. |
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
              "footer": "maplestudios.ai", "panelShape": "curve", "accentStyle": "both" },
  "examples": [ { "heading": "Aurora desk lamp", "body": "Warm light that follows your day.", "layout": "panel-left",
                  "spec": "Synthetic example · specs come from your sources", "button": "See the range" } /* up to 3 */ ],
  "pack": { "summary": "A product hero on a coloured seamless backdrop …",
            "layouts": ["panel-left", "panel-right", "panel-bottom", "stat", "compare", "closing"],
            "references": 0 }   // a count; reference image IDs are owner-only
}
```

`pack` is absent on styles saved before packs existed. Example slides come without their image prompt. Guidance (`markdown`), image prompts and reference image IDs stay owner-only. To draw a sample, pass an example through `renderSlide` with the style's tokens copied onto the slide (see "Slide fields").

### Style profile shape (owners; `POST /studio/styles/preview`, `POST /studio/styles`, `PUT /studio/styles/:id`)

```ts
{
  id, name, markdown, active,
  tokens: { background, foreground, accent, font: "sans" | "serif", footer,
            panelShape?: "curve" | "straight" | "slant", accentStyle?: "benefit" | "button" | "both", headingCase?: "upper" },
  examples: { heading, body, visualPrompt, layout, spec?, button? }[],   // at most 3; layout is any of the fourteen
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
- First and last slides keep `cover` and `closing` unless they are illustrated and full-bleed.
- `quality.warnings` may now contain: `Slide N asked for a full-bleed layout but has no image, so it uses the … layout.`, `Slide N carries an image, which the … layout cannot show, so it uses the editorial layout.`, `Slide N lost its spec line and button so that its copy stays readable.`, `N of this style's reference images was/were left out because you cannot open it/them.`
- Previews generated before this release cannot be applied after it (their context no longer matches). Apply or regenerate them.

## 7. Canva and Figma

- **Canva deck file**: all fourteen layouts are drawn, with real text, from the same draw list as the browser. A full-bleed image is embedded when it is PNG or JPEG; a WebP or video is left out with the existing note, and the page shows the accent field. Nothing new is refused.
- **Figma plugin**: all fourteen layouts build as auto-layout frames. The plugin download was rebuilt. A plugin downloaded before 6 December 2026 refuses decks that use the new layouts or fields (`Slide contains unsupported fields.` or `Unsupported slide layout.`); the new one says `Unsupported slide layout. Update the Maple Content plugin from Maple, then download the deck again.` for layouts added after it. Tell users to download the plugin again.

## 8. What the editor needs to do

None of this is done; it is listed so the editor session can do it in its own files.

1. Read layouts from `carouselLayouts` (the editor branch's picker already looks for that export). Group by `kind`; warn on `media: "none"` layouts when the slide has an image.
2. Add `spec` and `button` inputs, shown when `isBleedLayout(slide.layout)`; limits 80 and 32, single line.
3. Add `imageSize` and `imageQuality` to the generation options, the estimate query and the job `options`; raise the illustration count limit to 10; show `estimate.image`.
4. Use `tokens`, `examples` and `pack.summary` from `GET /studio/styles` for the style picker. When applying a style to slides, copy `panelShape`, `accentStyle` and `headingCase` with the colours.
5. For a comparison, give the user two text areas and join them with a blank line; for a list, one item per line.
6. Keep using `renderSlide` for preview, export and attachment; it handles every layout. Its signature is unchanged.
7. Regenerating one image: pass `options: { imageSize, imageQuality }` in the job and the estimate.
