# Maple Content company Figma plugin

A local-file pilot, with no build dependencies, provider keys, server sign-in or network access. This is not a live Figma connection. Import a downloaded Maple deck into a company Figma file; export a controlled manifest for an explicit import back into Maple.

## Install in Figma Desktop

1. Open an authorized company **Figma Design** file. Check its sharing before copying client content into it.
2. Use **Plugins → Development → New plugin** to register a local plugin and obtain your Figma-assigned plugin ID. Copy that ID into this folder’s `manifest.json`, replacing `maple-content-local-dev` (a development placeholder, not a registered company plugin).
3. Use **Plugins → Development → Import plugin from manifest**, choose this folder’s `manifest.json`, and run **Maple Content — Editable Decks**. No npm install/build is needed.
4. Download a deck JSON from Maple, choose it in the plugin, and click **Import new revision page**. Each import creates a separate page; previous manual work is never overwritten.
5. Edit the native `heading` and `body` text layers and opaque solid frame/text colors. Use Figma to place downloaded media inside the placeholder area if desired. Keep all slide frames at 1080×1350. Keep the heading and body the same text color. Move frames left to right to reorder them.
6. Select all of the deck’s frames from **one baseline revision**, paste the current company Figma file URL/key, and export/download the manifest. Return to Maple and explicitly import it there. Maple must validate current permission, baseline revision, deck and complete slide identity; a downloaded manifest cannot grant access.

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

Only listed fields and optional slide `assetUrl` / `embeddedImage`, `layout`, `accent`, `font`, and `footer` are accepted. Layout is one of cover, split, editorial, quote, steps or closing; accent is six-digit hex; font is sans or serif; footer is at most 60 characters. Existing decks without these fields remain supported. IDs are 1–128 ASCII letters, numbers, `_` or `-`; revision is a nonnegative safe integer; title is at most 240 characters; heading at most 160; body at most 800; visualPrompt at most 3,000. Colors use six-digit hex. There must be 2–10 unique slides. Unknown fields, versions, dimensions, duplicate IDs and arbitrary node/effect/code structures are rejected.

`assetUrl` is optional HTTPS metadata only and is **never fetched**. To include a raster image or video poster, optionally supply `embeddedImage` as a `data:image/png;base64,…` or `data:image/jpeg;base64,…` URL, at most 2 MiB decoded and 4096×4096 pixels. The entire JSON file is limited to 12 MiB. Invalid raster bytes fail import. SVG, external fetches, scripts and embedded video are not supported. Without embedded bytes, slides with an attached media identity have a labelled placeholder. New typography-only layouts have no media placeholder. Maple’s first export supplies no embedded images; place separately downloaded media manually in Figma.

Text uses native Inter Regular/Bold, or Georgia Regular/Bold for serif slides. Supported layout geometry follows Maple’s canvas; branding is represented by editable text in Figma. Missing fonts produce an actionable error. Long copy is reduced to a minimum of 36px for headings and 24px for body copy; if it still overflows the template, import fails and removes the incomplete revision page. Shorten the copy in Maple and retry. The Maple `locked` value is preserved as editorial metadata, not a Figma frame lock, so the manual editor can still refine the frame.

## Returned manifest

```text
{ schemaVersion:1, deckId, revision, fileKey, frames:[
  { slideId, nodeId, type, heading, body, visualPrompt, assetId?,
    background, textColor, locked, posterOnly, layout?, accent?, font?, footer?,
    texts:[{role:'heading'|'body', nodeId, text, x,y,width,height,
            fontSize,fontFamily,fontStyle,color}] }
] }
```

`revision` is the imported baseline, never a new server revision. Frame order is left to right (then top to bottom for equal x positions). Each returned frame includes the original slide identity and Figma node identity. Mixing decks/revisions or selecting duplicate slide IDs fails. Frame colors must be opaque solid fills; text layers must each use a single font and share a color. Bounds are local to the frame.

Maple currently imports **heading, body, colors and ordering**, and preserves supported layout, accent, font and footer metadata, while preserving media identities and manual locks. Text bounds/fonts/node IDs are provenance for a later renderer, not a promise that arbitrary layouts will round-trip. This manifest does not contain image bytes or frame renders. To preserve a finished Figma composition, separately export the frame as JPEG using Figma’s native Export panel and upload it through Maple’s normal media workflow. Video frames are explicitly `posterOnly:true`; the original MP4 and timing stay in Maple. No playable video timeline, components, arbitrary effects, newly added layers or lossless round-trip is promised.

## Validation

Run `node --test integrations/maple-content-figma/*.test.mjs` from the repository root. The automated schema tests cover boundaries and malicious/unsupported structures; they do not prove live Figma rendering or file access.

Manual company-file pilot: import a two-slide image/video deck, edit text and colors, export the selected frames, verify node IDs/baseline revision/video poster flag, re-import into Maple, then confirm stale baselines and modified identities are rejected. Confirm unsupported fonts/oversized images fail clearly, a second import creates a new page, and a single selected frame or mixed revisions are rejected. Installation and this live pilot require a person with company-file access and remain unverified until performed.

## Official API references

- [Plugin manifest and network restrictions](https://developers.figma.com/docs/plugins/manifest/)
- [Plugin API, fileKey restriction and native nodes](https://developers.figma.com/docs/plugins/api/figma/)
- [Loading fonts before editing text](https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync/)
- [Embedded raster images](https://developers.figma.com/docs/plugins/api/properties/figma-createimage/)
- [Plugin UI messaging](https://developers.figma.com/docs/plugins/creating-ui/)
