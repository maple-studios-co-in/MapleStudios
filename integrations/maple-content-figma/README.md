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
| any of the six layouts above with media (except split) | Accent rule, heading, media, body |

#### Newer typographic layouts

`headline`, `list`, `stat`, `compare`, `testimonial` and `cta` follow the same standard as the full-bleed layouts below: no `Header`, no `Footer`, 64px side margins, and one `Content` stack centred in the slide with the heading in the `Display` style.

```text
07 · List · <heading>        vertical auto layout, 96 top · 64 sides
├─ Content                   fills the height, centred
│  ├─ Heading                Display style
│  └─ …                      per layout, below
└─ Brand line                only on the headline that opens a deck and on the closing call
```

| Layout | Content |
| --- | --- |
| headline | A short accent rule, the heading (from 132px), the body. The first slide of a deck also gets a `Brand line` |
| list | Heading, then a `List` row holding the body. The body uses Figma's own numbered list unless the writer typed markers |
| stat | The figure as the heading in the accent colour, a 180px rule, the body |
| compare | Heading, then `Columns`: `Column 1`, an accent bar, `Column 2`. Each column has a `Column label` and its text |
| testimonial | `Quotation mark`, the quotation as the heading (bold, not display), a short rule, the body (the speaker) |
| cta | Centred: heading, body, an optional `Button` with its arrow, and a centred `Brand line` |
| collage | `Content`: a `Collage` row of `Column` frames holding the pictures, then `Copy` (heading in display type, body). The first slide of a deck also gets a `Brand line` |
| keyword | The slide's image pinned behind; `Lower`: a `Keyword zone` (a wash) holding the `Keyword` pill with the heading in it, then a `Panel` with the body and a centred `Brand line` |

**The collage cover** is made from the still images on the deck's other slides, in deck order, each once, four at most. Each picture is a rectangle named `Collage · slide N`, cropped to fill, inside auto-layout columns, so the pictures resize together when the copy grows. A picture the deck carries (`embeddedImage` on its own slide) is the rectangle's fill; one it does not carry is a grey placeholder named `… · place its image here`. Nothing about the pictures is stored on the cover or returned to Maple: Maple draws the cover from the deck again. With fewer than two other pictures the cover shows its own image as one picture, and with none it is built exactly as a `headline`. On a collage cover and a closing keyword, a slide with no body keeps its `Body` layer but hidden, so it takes no room and the pictures or the pill sit where Maple draws them; show the layer to add a line, and it returns to Maple either way. Corners follow the style's panel shape: 12px for straight and slanted panels, 36px for curved ones, and one large corner on the first picture for the arch.

**The closing keyword** sets the heading on one line in a 240px pill with fully rounded ends. It steps down from 164px until it fits. A keyword Maple's fit check does not pass (more than nine characters by its conservative count, after a style's capitals) is drawn by Maple as an editorial slide, so the plugin builds an editorial slide for it too; it still returns to Maple as a keyword slide. The `Brand line` has the keyword's own width to fit in, as in Maple. On a picture the pill is `Maple/Accent` with the word in `Maple/Button text`; without a picture, or where the style keeps the accent for text, it is `Maple/Background` inside a 3px accent stroke with the word in `Maple/Text`. On export the slide's text colour is read from the body, and the keyword may be any one solid colour.

The `Brand line` is the slide's footer text and returns to Maple as `footer`. A slide of one of these layouts that carries an image is built the standard way instead (header, accent rule, heading, media, body, footer).

#### Full-bleed layouts

`panel-left`, `panel-right`, `panel-corner`, `panel-bottom`, `band-top`, `overlay-left` and `overlay-right` put the image behind the copy. They carry no header, accent rule, footer or page label: only a large name, one line of benefit, an optional spec line and an optional button. The image, and the panel shape or colour wash, are the only layers pinned in place (absolute position, stretch constraints); every piece of copy is in an auto-layout column in front of them.

```text
03 · Panel-left · <heading>   horizontal auto layout, 64px side margins
├─ Media                      pinned, 1080×1350, image fill set to Fill (or a placeholder)
├─ Panel                      pinned vector in the background colour
└─ Copy                       448 wide, fills the height, centred; at the left (panel-right: at the right)
   ├─ Heading                 the name, in the Display style (Inter Extra Bold, from 104px)
   ├─ Details                 Body (the benefit, bold) and Spec line?
   └─ Button?                 rounded block: Button label and an Arrow vector
```

| Layout | Structure |
| --- | --- |
| panel-left, panel-right | As drawn above. The `Panel` outline is the slide's panel shape: curve, straight edge, slant, or arch (the whole slide except a window with one large rounded corner) |
| panel-corner | The same, with `Copy` at the top and a `Panel` that sweeps from the top right corner to the left edge |
| overlay-left, overlay-right | No `Panel`. A pinned `Wash` rectangle fades the background colour out before the middle of the slide; `Copy` is 470 wide |
| panel-bottom | `Lower`: a `Fade` rectangle (transparent to the background colour) above a `Panel` frame holding `Copy` |
| band-top | A `Band` frame in the background colour holding `Copy`, as tall as the copy; the image shows below it |

- **Heading** uses a `Maple/Sans/Display <size>` style: Inter Extra Bold with tight line spacing. A serif slide uses Georgia Bold, which has no heavier cut. The big-number layout's figure uses the same style.
- **Body** is the one-line benefit, in bold. It uses the `Maple/Accent` style when the accent is readable on the panel (4.5:1), otherwise `Maple/Text`.
- **Spec line** and **Button** exist only when the slide has them. A filled button is a block with 12px corners in `Maple/Accent`; an outlined one has a 3px accent stroke and no fill. The label colour is chosen for contrast and has its own `Maple/Button text` style when it is neither the text colour nor the accent. The arrow is a vector in the label's colour and is not returned to Maple.
- **Media** shows the embedded image when the deck carries one, a grey placeholder when the slide has an image that was not embedded, and the accent colour when the slide has no image yet. Replace its fill with the downloaded image and keep the fill mode on Fill.
- The `Fade` and `Wash` gradients are their own fills. Editing `Maple/Background` recolours panels but not these; recolour them by hand if you change the background.
- A slide whose style asks for soft panels (`surface: "soft"`) gets one more layer over each panel, named `Panel shade`: the panel's deeper tone, opaque at the bottom and fading out toward the top. Over a side or corner panel it is a second vector with the panel's outline (the corner panel ends above the slide's lower edge, so its tone stops at the strength Maple's full-height fade has reached there); elsewhere it is a rectangle pinned to the frame, band or panel that holds it. Like the fades it is its own fill. The overlay layouts and the six original layouts have none.
- A slide with the rich finish (`surface: "rich"`) is built with Maple's long, eased fade between picture and colour: side and corner panels become a `Wash`, the bottom panel and the top band get a 500 px `Fade`, and the colour deepens toward the foot as `Panel shade`. Maple's corner light, the discs shared by neighbouring slides, the progress bars and the faint picture behind a slide of text are decoration Maple draws; they are not built in Figma, so a rich slide looks plainer there. Type starts at the same larger sizes as in Maple, with Figma's own line breaks. The six original layouts keep their earlier type and header. The value is kept on the way back.
- A slide whose style asks for capital headings gets a `… caps` text style. The text itself keeps its case, so it returns to Maple as written.
- Maple sets these slides in Geist in the browser and Noto Sans in the Canva file; Figma uses Inter. Line breaks can differ by a word.

Decks saved before layouts existed import as a simple stack of heading, body and a media area with a page label.

Copy boxes use the widths, maximum heights and starting sizes of Maple’s own canvas (`shared/carousel-layout.mjs`), so line breaks land close to Maple’s preview. Long copy steps down a type scale (headings in 4px steps to 36px, body in 2px steps to 24px). If it still does not fit, the import fails and asks for shorter copy in Maple.

### Shared styles: restyle the deck in one place

The plugin creates local styles once per file and reuses them on every later import:

- Color styles `Maple/Background`, `Maple/Text`, `Maple/Accent` (and `Maple/Media placeholder`, `Maple/Media note` when a slide has a media placeholder).
- Text styles by family and size, for example `Maple/Sans/Heading 100`, `Maple/Serif/Body 42`, `Maple/Meta/Bold 24`.

A deck whose slides carry a brand other than Maple's gets the same styles under `Carousel/` instead of `Maple/`, and its page, layers and placeholders do not name Maple either.

Edit a style and every slide that uses it follows, including slides from earlier imports in the same file. Because each style stands for one Maple value, a later import with the same value picks up your edited style rather than resetting it. A deck that arrives with a different value gets a new style (`Maple/Background 2`) and leaves yours alone. The import message says how many styles were created and how many were reused.

Text uses Inter Regular/Bold, or Georgia Regular/Bold for serif slides. Georgia is a system font, so it must be installed on the computer running Figma. Missing fonts produce an actionable error, including when a reused style was changed to a font that cannot load.

### Editing rules

- Edit the `Heading`, `Body` and `Footer text` or `Brand line` layers, the `Spec line` and `Button label` of a full-bleed slide, the `Button label` of a closing call, the column labels and texts of a comparison, the style colors, and the frame order (left to right).
- Keep each slide frame at 1080×1350 and keep exactly one heading and one body text layer per slide. They may be moved, grouped or re-nested; the plugin finds them by role, not by position.
- Heading and body must share one solid, opaque text color; the background must be one solid, opaque fill. Two exceptions: the body of a full-bleed slide and the figure of a big-number slide may instead be the accent colour. Any third colour is refused on export with the slide named.
- Deleting or emptying a `Spec line` or `Button` clears it in Maple. Keep at most one of each per slide.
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

Only listed fields and optional slide `assetUrl` / `embeddedImage`, `layout`, `accent`, `font`, `footer`, `brand`, `spec`, `button`, `panelShape`, `accentStyle`, `headingCase` and `surface` are accepted. `brand` is the name shown in the header of the original layouts; without it the slide is Maple's own. Layout is one of cover, split, editorial, quote, steps, closing, panel-left, panel-right, panel-corner, panel-bottom, band-top, overlay-left, overlay-right, headline, list, stat, compare, testimonial, cta, collage or keyword; accent is six-digit hex; font is sans or serif; footer is at most 60 characters; `spec` is one line of at most 80 characters and `button` one line of at most 32; `panelShape` is curve, straight, slant or arch; `accentStyle` is benefit, button or both; `headingCase` is upper; `surface` is soft. A deck that names a layout or panel shape this version does not know is refused before anything is created, with a message to update the plugin: a plugin downloaded before 6 December 2026 must be replaced to open decks that use the newer layouts or fields. Existing decks without these fields remain supported. IDs are 1–128 ASCII letters, numbers, `_` or `-`; revision is a nonnegative safe integer; title is at most 240 characters; heading at most 160; body at most 800; visualPrompt at most 3,000. Colors use six-digit hex. There must be 2–10 unique slides. Unknown fields, versions, dimensions, duplicate IDs and arbitrary node/effect/code structures are rejected. These limits match Maple’s deck schema (`backend/src/modules/content/studio.ts`).

`assetUrl` is optional HTTPS metadata only and is **never fetched**. To include a raster image or video poster, optionally supply `embeddedImage` as a `data:image/png;base64,…` or `data:image/jpeg;base64,…` URL, at most 2 MiB decoded and 4096×4096 pixels. The entire JSON file is limited to 12 MiB. Invalid raster bytes fail import. SVG, external fetches, scripts and embedded video are not supported. Without embedded bytes, slides with an attached media identity have a labelled placeholder. Typography-only layouts have no media area. Maple’s export supplies no embedded images; place separately downloaded media manually in Figma.

## Returned manifest

```text
{ schemaVersion:1, deckId, revision, fileKey, frames:[
  { slideId, nodeId, type, heading, body, assetId?,
    background, textColor, locked, posterOnly, layout?, accent?, font?, footer?,
    spec?, button?, panelShape?, accentStyle?, headingCase?,
    texts:[{role:'heading'|'body', nodeId, text, x,y,width,height,
            fontSize,fontFamily,fontStyle,color}] }
] }
```

`revision` is the imported baseline, never a new server revision. Frame order is left to right (then top to bottom for equal x positions). Each returned frame includes the original slide identity and Figma node identity. Text bounds are local to the slide frame, whatever the nesting.

Maple imports **heading, body, background, text color, accent, footer, spec line, button label and ordering**, keeps `layout`, `font`, `panelShape`, `accentStyle` and `headingCase` as it sent them, and preserves media identities. Imported slides are marked locked in Maple so that AI edits do not overwrite the designer’s copy.

- A color that was not changed returns exactly as Maple sent it, so an untouched deck is not a change.
- `accent` follows the accent layers (rules, bars and the footer rule) when they share one solid fill. If they differ or use an unsupported fill, Maple keeps its accent and the plugin says so after export.
- `footer` follows the `Footer text` layer, up to 60 characters.
- `spec` and `button` follow the `Spec line` and `Button label` layers of a full-bleed slide, and `button` the `Button label` of a closing call. A removed or emptied layer returns an empty string, which clears the line in Maple.
- A comparison returns one `body`: the first column's label and text, a blank line, then the second column's. `texts` still lists the heading and the first column's text layer.
- `textColor` is read from the heading, or from the body on a big-number slide, where the heading may be the accent.
- `visualPrompt` is not returned. Maple keeps its own copy, and leaving it out keeps the largest possible deck under Maple’s 100 KB return limit.

Text bounds, fonts and node IDs are provenance, not a promise that arbitrary layouts round-trip. This manifest does not contain image bytes or frame renders. To preserve a finished Figma composition, export the frame as JPEG or PNG with Figma’s Export panel and upload it through Maple’s normal media workflow. Video frames are explicitly `posterOnly:true`; the original MP4 and timing stay in Maple. No playable video timeline, components, arbitrary effects, newly added layers or lossless round-trip is promised.

## Validation

Run `node --test integrations/maple-content-figma/*.test.mjs` from the repository root.

- `schema.test.mjs`: deck limits, hostile input, and a layout pass over every blueprint with worst-case copy proving the safe margins and that copy boxes equal Maple’s canvas geometry.
- `runtime.test.mjs`: the import and export logic against `figma-mock.mjs`, a stand-in for the Plugin API: auto-layout structure and layer names for all twenty-one layouts, the collage cover's pictures and the closing keyword's pill, the shade layer of soft panels, the pinned image, panel and wash of the full-bleed layouts, display type, spec line and button round trips, shared styles, rollback, the page-limit path, nested layers, manifest size, and frames from the earlier plugin version.
- `syntax.test.mjs`: `code.js` parses as ES2017 (nothing transpiles it for the plugin sandbox) and neither file can make a network request.
- `backend/src/__tests__/figma-plugin-roundtrip.test.ts`: Maple’s real export route → this plugin → Maple’s real import route, including stale-revision and incomplete returns.

`fixtures/` holds three synthetic decks: the deck production Maple exported for the synthetic review item; `layout-gallery-deck.json`, a ten-slide deck covering the six original layouts, media variants and fonts; and `studio-layouts-deck.json`, a ten-slide deck that opens with a headline, runs through five full-bleed layouts, a list, a comparison and a testimonial, and ends with a closing call. The last two exist for looking at the result in Figma; do not return their manifests to Maple.

None of these run Figma. The stand-in does not perform auto layout or font rendering, so the live pilot below is the only proof of how frames actually look and behave. `docs/platform/figma-plugin-live-test.md` is the step-by-step script with the expected result at each step and the record of the runs performed so far.

## Official API references

- [Plugin manifest and network restrictions](https://developers.figma.com/docs/plugins/manifest/)
- [Plugin API, fileKey restriction and native nodes](https://developers.figma.com/docs/plugins/api/figma/)
- [Auto layout sizing (`layoutSizingHorizontal`)](https://developers.figma.com/docs/plugins/api/properties/nodes-layoutsizinghorizontal)
- [Loading fonts before editing text](https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync/)
- [Embedded raster images](https://developers.figma.com/docs/plugins/api/properties/figma-createimage/)
- [Page limit on Starter team files](https://help.figma.com/hc/en-us/articles/360038511293)
- [Plugin UI messaging](https://developers.figma.com/docs/plugins/creating-ui/)
