# Maple Content company Figma plugin

A local-file pilot, with no build dependencies, provider keys, server sign-in or network access. This is not a live Figma connection. Import a downloaded Maple deck into a company Figma file as designer-ready frames; export a controlled manifest for an explicit import back into Maple.

## Install in Figma Desktop

Development plugins run only in the Figma desktop app, not in the browser.

1. Open an authorized company **Figma Design** file. Check its sharing before copying client content into it.
2. Use **Plugins → Development → Import plugin from manifest**, choose this folder’s `manifest.json`, and run **Maple Content — Editable Decks**. No npm install/build is needed.
3. `manifest.json` ships with the placeholder ID `maple-content-local-dev`. If Figma asks for a registered ID, use **Plugins → Development → New plugin** once to obtain one and copy it into `manifest.json`. The plugin keeps its slide and style records in shared plugin data (namespace `maplecontent`), so frames stay exportable after the ID changes and for colleagues who installed the plugin themselves.

## Import a deck

1. Download a deck JSON from Maple (**Download editable Figma deck** in the handoff panel, or **Export to Figma** in Carousel Studio).
2. Choose it in the plugin and click **Import deck revision**. Each import creates a separate page named `<title> · Maple r<revision>`; earlier pages and manual work are never overwritten.
3. Figma Starter team files hold three pages. When the file is full, tick **Add to the current page instead**: the new frames are placed below everything already on the page.

A failed import removes the page or frames it started and the styles it created, and reports why.

### What the frames look like

Every slide is a 1080×1350 auto-layout frame named `01 · Cover · <heading>`. Nothing is positioned by hand, so copy can be edited, lengthened or restyled without overlapping.

```text
01 · Cover · <heading>      vertical auto layout, safe margins 56 top · 72 sides · 40 bottom
├─ Header                   Brand · Slide number
├─ Content                  fills the remaining height; arranged per layout
│  ├─ Accent rule / Accent bar
│  ├─ Heading
│  ├─ Body
│  └─ Media                 only when the slide has media
└─ Footer                   Footer rule, then Footer row: Footer text · Page label
```

| Layout | Content arrangement |
| --- | --- |
| cover | Centred stack: 180px accent rule, large heading, narrower body |
| editorial | Top-aligned stack: accent rule, heading, body |
| quote | Centred row: full-height accent bar beside the `Quote text` stack |
| steps | Heading, then a `Steps` row with an accent bar beside the body |
| closing | Centred `Closing text` stack between two full-width accent rules |
| split | With media: `Text column` beside the media. Without media: the editorial stack |
| any layout with media (except split) | Accent rule, heading, media, body |

Decks saved before layouts existed import as a simple stack of heading, body and a media area with a page label.

Copy boxes use the widths, maximum heights and starting sizes of Maple’s own canvas (`shared/carousel-layout.mjs`), so line breaks land close to Maple’s preview. Long copy steps down a type scale (headings in 4px steps to 36px, body in 2px steps to 24px). If it still does not fit, the import fails and asks for shorter copy in Maple.

### Shared styles: restyle the deck in one place

The plugin creates local styles once per file and reuses them on every later import:

- Color styles `Maple/Background`, `Maple/Text`, `Maple/Accent` (and `Maple/Media placeholder`, `Maple/Media note` when a slide has a media placeholder).
- Text styles by family and size, for example `Maple/Sans/Heading 100`, `Maple/Serif/Body 42`, `Maple/Meta/Bold 24`.

Edit a style and every slide that uses it follows, including slides from earlier imports in the same file. Because each style stands for one Maple value, a later import with the same value picks up your edited style rather than resetting it. A deck that arrives with a different value gets a new style (`Maple/Background 2`) and leaves yours alone. The import message says how many styles were created and how many were reused.

Text uses Inter Regular/Bold, or Georgia Regular/Bold for serif slides. Georgia is a system font, so it must be installed on the computer running Figma. Missing fonts produce an actionable error, including when a reused style was changed to a font that cannot load.

### Editing rules

- Edit the `Heading`, `Body` and `Footer text` layers, the style colors, and the frame order (left to right).
- Keep each slide frame at 1080×1350 and keep exactly one heading and one body text layer per slide. They may be moved, grouped or re-nested; the plugin finds them by role, not by position.
- Heading and body must share one solid, opaque text color; the background must be one solid, opaque fill.
- Place downloaded media inside the `Media` area yourself. Images, effects and any layers you add stay in Figma.
- The Maple `locked` value is preserved as editorial metadata, not a Figma frame lock.

## Export back to Maple

1. Select **every** slide frame of one imported revision. The plugin refuses a partial selection, mixed revisions and duplicated frames, because Maple needs each slide exactly once.
2. Paste the current company Figma file URL or key and click **Export selected slide manifest**, then download it.
3. In Maple, open Carousel Studio for the same draft and use **Return Figma JSON**. Maple accepts the manifest only while the draft is still at the revision the deck was exported from; if the draft changed in Maple meanwhile, export the deck again and re-import it into Figma.

Normal plugins cannot obtain `figma.fileKey`; it is restricted to private plugins with the private API enabled. This pilot therefore records a user-provided key. It is provenance metadata, **not verified Figma ownership or access**. No private API flag is enabled.

## Input contract (schemaVersion 1)

```json
{
  "schemaVersion": 1,
  "deckId": "deck-id",
  "revision": 4,
  "title": "Studio story",
  "width": 1080,
  "height": 1350,
  "slides": [
    {"id":"slide-1","type":"image","heading":"Opening","body":"Editable copy","visualPrompt":"Calm studio","background":"#ffffff","textColor":"#112233","locked":false},
    {"id":"slide-2","type":"video","heading":"A closer look","body":"Original clip stays in Maple","visualPrompt":"","assetId":"media-id","background":"#ffffff","textColor":"#112233","locked":true}
  ]
}
```

Only listed fields and optional slide `assetUrl` / `embeddedImage`, `layout`, `accent`, `font`, and `footer` are accepted. Layout is one of cover, split, editorial, quote, steps or closing; accent is six-digit hex; font is sans or serif; footer is at most 60 characters. Existing decks without these fields remain supported. IDs are 1–128 ASCII letters, numbers, `_` or `-`; revision is a nonnegative safe integer; title is at most 240 characters; heading at most 160; body at most 800; visualPrompt at most 3,000. Colors use six-digit hex. There must be 2–10 unique slides. Unknown fields, versions, dimensions, duplicate IDs and arbitrary node/effect/code structures are rejected. These limits match Maple’s deck schema (`backend/src/modules/content/studio.ts`).

`assetUrl` is optional HTTPS metadata only and is **never fetched**. To include a raster image or video poster, optionally supply `embeddedImage` as a `data:image/png;base64,…` or `data:image/jpeg;base64,…` URL, at most 2 MiB decoded and 4096×4096 pixels. The entire JSON file is limited to 12 MiB. Invalid raster bytes fail import. SVG, external fetches, scripts and embedded video are not supported. Without embedded bytes, slides with an attached media identity have a labelled placeholder. Typography-only layouts have no media area. Maple’s export supplies no embedded images; place separately downloaded media manually in Figma.

## Returned manifest

```text
{ schemaVersion:1, deckId, revision, fileKey, frames:[
  { slideId, nodeId, type, heading, body, assetId?,
    background, textColor, locked, posterOnly, layout?, accent?, font?, footer?,
    texts:[{role:'heading'|'body', nodeId, text, x,y,width,height,
            fontSize,fontFamily,fontStyle,color}] }
] }
```

`revision` is the imported baseline, never a new server revision. Frame order is left to right (then top to bottom for equal x positions). Each returned frame includes the original slide identity and Figma node identity. Text bounds are local to the slide frame, whatever the nesting.

Maple imports **heading, body, background, text color, accent, footer and ordering**, keeps `layout` and `font` as it sent them, and preserves media identities. Imported slides are marked locked in Maple so that AI edits do not overwrite the designer’s copy.

- A color that was not changed returns exactly as Maple sent it, so an untouched deck is not a change.
- `accent` follows the accent layers (rules, bars and the footer rule) when they share one solid fill. If they differ or use an unsupported fill, Maple keeps its accent and the plugin says so after export.
- `footer` follows the `Footer text` layer, up to 60 characters.
- `visualPrompt` is not returned. Maple keeps its own copy, and leaving it out keeps the largest possible deck under Maple’s 100 KB return limit.

Text bounds, fonts and node IDs are provenance, not a promise that arbitrary layouts round-trip. This manifest does not contain image bytes or frame renders. To preserve a finished Figma composition, export the frame as JPEG or PNG with Figma’s Export panel and upload it through Maple’s normal media workflow. Video frames are explicitly `posterOnly:true`; the original MP4 and timing stay in Maple. No playable video timeline, components, arbitrary effects, newly added layers or lossless round-trip is promised.

## Validation

Run `node --test integrations/maple-content-figma/*.test.mjs` from the repository root.

- `schema.test.mjs`: deck limits, hostile input, and a layout pass over every blueprint with worst-case copy proving the safe margins and that copy boxes equal Maple’s canvas geometry.
- `runtime.test.mjs`: the import and export logic against `figma-mock.mjs`, a stand-in for the Plugin API: auto-layout structure and layer names for all six layouts, shared styles, rollback, the page-limit path, nested layers, manifest size, and frames from the earlier plugin version.
- `syntax.test.mjs`: `code.js` parses as ES2017 (nothing transpiles it for the plugin sandbox) and neither file can make a network request.
- `backend/src/__tests__/figma-plugin-roundtrip.test.ts`: Maple’s real export route → this plugin → Maple’s real import route, including stale-revision and incomplete returns.

`fixtures/` holds two synthetic decks: the deck production Maple exported for the synthetic review item, and `layout-gallery-deck.json`, a ten-slide deck covering every layout, media variant and font for looking at the result in Figma.

None of these run Figma. The stand-in does not perform auto layout or font rendering, so the live pilot below is the only proof of how frames actually look and behave. `docs/platform/figma-plugin-live-test.md` is the step-by-step script with the expected result at each step and the record of the runs performed so far.

## Official API references

- [Plugin manifest and network restrictions](https://developers.figma.com/docs/plugins/manifest/)
- [Plugin API, fileKey restriction and native nodes](https://developers.figma.com/docs/plugins/api/figma/)
- [Auto layout sizing (`layoutSizingHorizontal`)](https://developers.figma.com/docs/plugins/api/properties/nodes-layoutsizinghorizontal)
- [Loading fonts before editing text](https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync/)
- [Embedded raster images](https://developers.figma.com/docs/plugins/api/properties/figma-createimage/)
- [Page limit on Starter team files](https://help.figma.com/hc/en-us/articles/360038511293)
- [Plugin UI messaging](https://developers.figma.com/docs/plugins/creating-ui/)
