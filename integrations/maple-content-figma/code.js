/* No build step: this file runs directly in the Figma Plugin sandbox.
   Keep the syntax at ES2017 (no object spread, optional chaining, ?? or bare catch): the sandbox
   is not a browser and nothing transpiles this file. syntax.test.mjs enforces it. */
/* eslint-disable @typescript-eslint/no-unused-vars -- ES2017 requires a binding on every catch clause. */
const MapleDeck = (() => {
  const MAX_JSON = 12 * 1024 * 1024;
  const MAX_IMAGE = 2 * 1024 * 1024;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  function fields(value, allowed, label) {
    assert(value && typeof value === "object" && !Array.isArray(value), `${label} must be an object.`);
    assert(Object.keys(value).every(key => allowed.includes(key)), `${label} contains unsupported fields.`);
  }
  function string(value, max, label, required = false) {
    assert(typeof value === "string" && value.length <= max && (!required || value.trim().length > 0), `${label} is missing or too long (maximum ${max}).`);
  }
  function identifier(value, label) {
    assert(typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value), `${label} is invalid.`);
  }
  function color(value) { assert(typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value), "Colors must be six-digit hex values."); }
  function decodeImage(data) {
    assert(typeof data === "string" && data.length <= 2800000, "Embedded image exceeds 2 MiB.");
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
    assert(match && match[2].length % 4 === 0, "Use an embedded PNG or JPEG data URL.");
    const encoded = match[2], alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const length = encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
    assert(length > 8 && length <= MAX_IMAGE, "Embedded image exceeds 2 MiB or is invalid.");
    const bytes = new Uint8Array(length);
    let bits = 0, buffer = 0, index = 0;
    for (const char of encoded) {
      if (char === "=") break;
      buffer = (buffer << 6) | alphabet.indexOf(char); bits += 6;
      if (bits >= 8) { bits -= 8; bytes[index++] = (buffer >> bits) & 255; }
    }
    const png = [137,80,78,71,13,10,26,10].every((byte, i) => bytes[i] === byte);
    assert(match[1] === "png" ? png : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255, "Embedded image bytes do not match their declared type.");
    if (png) {
      const dimension = offset => bytes[offset] * 16777216 + bytes[offset + 1] * 65536 + bytes[offset + 2] * 256 + bytes[offset + 3];
      assert(bytes.length >= 24 && dimension(16) > 0 && dimension(16) <= 4096 && dimension(20) > 0 && dimension(20) <= 4096, "Embedded images must be at most 4096×4096 pixels.");
    }
    return bytes;
  }
  function validateDeck(deck) {
    assert(JSON.stringify(deck).length <= MAX_JSON, "Deck exceeds 12 MiB.");
    fields(deck, ["schemaVersion", "deckId", "revision", "title", "width", "height", "slides"], "Deck");
    assert(deck.schemaVersion === 1, "Unsupported schemaVersion; download a version 1 deck from Maple.");
    identifier(deck.deckId, "Deck ID");
    assert(Number.isSafeInteger(deck.revision) && deck.revision >= 0, "Revision must be a nonnegative safe integer.");
    string(deck.title, 240, "Title", true);
    assert(deck.width === 1080 && deck.height === 1350, "This plugin supports 1080×1350 decks only.");
    assert(Array.isArray(deck.slides) && deck.slides.length >= 2 && deck.slides.length <= 10, "Choose a deck with 2–10 slides.");
    const ids = new Set();
    for (const slide of deck.slides) {
      fields(slide, ["id", "type", "heading", "body", "visualPrompt", "assetId", "assetUrl", "embeddedImage", "background", "textColor", "locked", "layout", "accent", "font", "footer"], "Slide");
      identifier(slide.id, "Slide ID"); assert(!ids.has(slide.id), "Slide IDs must be unique."); ids.add(slide.id);
      assert(slide.type === "image" || slide.type === "video", "Slide type must be image or video.");
      string(slide.heading, 160, "Heading"); string(slide.body, 800, "Body"); string(slide.visualPrompt, 3000, "Visual prompt");
      color(slide.background); color(slide.textColor); assert(typeof slide.locked === "boolean", "Slide locked must be a boolean.");
      if (slide.layout !== undefined) assert(["cover", "split", "editorial", "quote", "steps", "closing"].includes(slide.layout), "Unsupported slide layout.");
      if (slide.accent !== undefined) color(slide.accent);
      if (slide.font !== undefined) assert(slide.font === "sans" || slide.font === "serif", "Unsupported slide font.");
      if (slide.footer !== undefined) string(slide.footer, 60, "Footer");
      if (slide.assetId !== undefined) identifier(slide.assetId, "Asset ID");
      if (slide.assetUrl !== undefined) {
        string(slide.assetUrl, 2048, "Asset URL");
        // Kept as metadata only; there is no URL fetch path in this plugin.
        assert(/^https:\/\/[^\s/@:]+(?::[0-9]+)?(?:[/?#][^\s]*)?$/.test(slide.assetUrl), "Asset URL must use HTTPS without credentials.");
      }
      if (slide.embeddedImage !== undefined) decodeImage(slide.embeddedImage);
    }
    return deck;
  }
  function parseDeck(json) {
    assert(typeof json === "string" && json.length <= MAX_JSON, "Deck exceeds 12 MiB.");
    return validateDeck(JSON.parse(json));
  }
  function fileKey(value) {
    string(value, 2048, "Figma file URL or key", true);
    const match = /^https:\/\/(?:www\.)?figma\.com\/(?:design|file)\/([A-Za-z0-9]+)(?:[/?#].*)?$/.exec(value);
    const key = match ? match[1] : value;
    assert(/^[A-Za-z0-9]{6,128}$/.test(key), "Paste the current company Figma file URL or file key.");
    return key;
  }
  /** Copy bounds shared with Maple's canvas renderer (shared/carousel-layout.mjs); a test keeps them equal. */
  const box = (x, y, width, height, size = 0) => ({ x, y, width, height, size });
  function layoutGeometry(layout, hasMedia) {
    if (!layout) {
      const plan = { heading: box(72, hasMedia ? 80 : 200, 936, hasMedia ? 260 : 400, 72), body: box(72, hasMedia ? 990 : 690, 936, hasMedia ? 285 : 500, 38) };
      if (hasMedia) plan.media = box(72, 380, 936, 570);
      return plan;
    }
    if (hasMedia && layout === "split") return {
      heading: box(72, 230, 440, 350, 66), body: box(72, 630, 440, 570, 36), media: box(560, 230, 448, 880),
    };
    if (hasMedia) return {
      heading: box(72, 185, 936, 230, 76), body: box(72, 900, 936, 300, 36), media: box(72, 445, 936, 410),
    };
    switch (layout) {
      case "cover": return { heading: box(72, 290, 936, 440, 100), body: box(72, 860, 800, 340, 40) };
      case "quote": return { heading: box(120, 300, 840, 460, 84), body: box(120, 850, 840, 350, 38) };
      case "steps": return { heading: box(72, 200, 936, 280, 76), body: box(120, 570, 840, 570, 42) };
      case "closing": return { heading: box(100, 360, 880, 400, 90), body: box(100, 850, 880, 350, 40) };
      default: return { heading: box(72, 230, 936, 330, 82), body: box(72, 670, 880, 480, 42) };
    }
  }

  /**
   * Declarative slide structure. The Figma builder below walks this tree, and the tests lay the same
   * tree out with worst-case copy to prove the safe margins, so the two cannot drift apart.
   * Text widths, maximum heights and starting sizes come from layoutGeometry.
   */
  const SAFE = { x: 72, top: 56, bottom: 40 };
  const LEGACY = { heading: box(80, 72, 920, 230, 64), body: box(80, 332, 920, 310, 34), media: box(80, 672, 920, 510) };
  const stack = (name, direction, options, children) => Object.assign({ kind: "stack", name, direction, gap: 0, padding: [0, 0, 0, 0], justify: "MIN", align: "MIN", width: "fill", height: "hug" }, options, { children });
  const copy = (role, bounds, fill) => ({ kind: "text", role, name: role === "heading" ? "Heading" : "Body", type: role === "heading" ? "Heading" : "Body", weight: role === "heading" ? "Bold" : "Regular",
    width: bounds.width, maxHeight: bounds.height, size: bounds.size, minimum: role === "heading" ? 36 : 24, step: role === "heading" ? 4 : 2, fill });
  // `estimate` is the widest a single-line label is expected to be; only the layout test reads it.
  const meta = (role, name, weight, size, estimate, extra) => Object.assign({ kind: "text", role, name, type: "Meta", weight, width: "hug", estimate, maxHeight: 40, size, minimum: size, step: 2, fill: false }, extra);
  const rule = (name, width, height) => ({ kind: "rule", role: "accent", name, width, height });
  const mediaBox = bounds => ({ kind: "media", role: "media", name: "Media", width: bounds.width, height: bounds.height });
  function blueprint(layout, hasMedia) {
    const label = meta("label", "Page label", "Regular", 24, layout ? 140 : 400, { opacity: 0.7 });
    // Decks saved before layouts existed keep their original stacked composition, media area included.
    if (!layout) return stack("Slide", "VERTICAL", { width: 1080, height: 1350, padding: [72, 80, 48, 80], justify: "SPACE_BETWEEN" }, [
      stack("Content", "VERTICAL", { gap: 30 }, [copy("heading", LEGACY.heading, true), copy("body", LEGACY.body, true), mediaBox(LEGACY.media)]),
      stack("Footer", "HORIZONTAL", {}, [label]),
    ]);
    const plan = layoutGeometry(layout, hasMedia);
    const heading = fill => copy("heading", plan.heading, fill), body = fill => copy("body", plan.body, fill);
    const accent = width => rule("Accent rule", width || 72, 8), bar = () => rule("Accent bar", 8, "fill");
    const content = (direction, options, children) => stack("Content", direction, Object.assign({ height: "fill", padding: [24, 0, 24, 0] }, options), children);
    let middle;
    if (plan.media && layout === "split") middle = content("HORIZONTAL", { gap: 48 }, [
      stack("Text column", "VERTICAL", { width: plan.heading.width, gap: 40 }, [accent(), heading(true), body(true)]), mediaBox(plan.media)]);
    else if (plan.media) middle = content("VERTICAL", { gap: 28 }, [accent(), heading(true), mediaBox(plan.media), body(true)]);
    else if (layout === "cover") middle = content("VERTICAL", { gap: 40, justify: "CENTER" }, [accent(180), heading(true), body(false)]);
    else if (layout === "quote") middle = content("VERTICAL", { justify: "CENTER" }, [
      stack("Quote", "HORIZONTAL", { gap: 40, padding: [0, 48, 0, 0] }, [bar(), stack("Quote text", "VERTICAL", { gap: 48 }, [heading(true), body(true)])])]);
    else if (layout === "steps") middle = content("VERTICAL", { gap: 48 }, [heading(true),
      stack("Steps", "HORIZONTAL", { gap: 40, padding: [0, 48, 0, 0] }, [bar(), body(true)])]);
    else if (layout === "closing") middle = content("VERTICAL", { gap: 48, justify: "CENTER" }, [
      rule("Accent rule", "fill", 6), stack("Closing text", "VERTICAL", { gap: 48, padding: [0, 28, 0, 28] }, [heading(true), body(true)]), rule("Accent rule", "fill", 6)]);
    else middle = content("VERTICAL", { gap: 40 }, [accent(), heading(true), body(false)]);
    return stack("Slide", "VERTICAL", { width: 1080, height: 1350, padding: [SAFE.top, SAFE.x, SAFE.bottom, SAFE.x] }, [
      stack("Header", "HORIZONTAL", { justify: "SPACE_BETWEEN", align: "CENTER" }, [meta("brand", "Brand", "Bold", 24, 300, { tracking: 6 }), meta("index", "Slide number", "Regular", 22, 60)]),
      middle,
      stack("Footer", "VERTICAL", { gap: 16 }, [rule("Footer rule", "fill", 2), stack("Footer row", "HORIZONTAL", { justify: "SPACE_BETWEEN", align: "MAX" }, [
        { kind: "text", role: "footer", name: "Footer text", type: "Meta", weight: "Regular", width: 790, maxHeight: 60, size: 24, minimum: 16, step: 2, fill: false }, label])]),
    ]);
  }

  return { validateDeck, parseDeck, decodeImage, fileKey, assert, layoutGeometry, blueprint, SAFE };
})();

if (typeof figma !== "undefined") {
  figma.showUI(__html__, { width: 420, height: 560, themeColors: true });
  // Shared plugin data is keyed by namespace rather than plugin ID, so frames stay exportable when
  // this development plugin is registered again or run by a colleague. `legacy` reads earlier imports.
  const NS = "maplecontent", legacy = { deck: "maple-content-v1", role: "maple-role" };
  const mark = (node, key, value) => node.setSharedPluginData(NS, key, value);
  const read = (node, key) => node.getSharedPluginData(NS, key) || (legacy[key] ? node.getPluginData(legacy[key]) : "");
  const DEFAULT_ACCENT = "#B75B77", DEFAULT_FOOTER = "Maple Studios";
  const TYPE = { Heading: { leading: 112, tracking: -1.5 }, Body: { leading: 130, tracking: 0 }, Meta: { leading: 130, tracking: 0 } };
  const paint = hex => ({ type: "SOLID", color: { r: parseInt(hex.slice(1,3),16)/255, g: parseInt(hex.slice(3,5),16)/255, b: parseInt(hex.slice(5,7),16)/255 } });
  const hex = fills => {
    MapleDeck.assert(Array.isArray(fills) && fills.length === 1 && fills[0].type === "SOLID" && fills[0].visible !== false && (fills[0].opacity === undefined || fills[0].opacity === 1), "Use one opaque solid fill for supported text and background colors.");
    return "#" + [fills[0].color.r, fills[0].color.g, fills[0].color.b].map(c => Math.round(c*255).toString(16).padStart(2,"0")).join("");
  };
  // An unchanged color returns exactly as Maple sent it, so a round trip without edits is not a change.
  const keep = (original, current) => typeof original === "string" && original.toLowerCase() === current.toLowerCase() ? original : current;

  /**
   * One style per Maple token, created once per file and found again by key on later imports.
   * A designer who edits a style restyles every slide that uses it, on this and future imports;
   * a new token value in Maple gets a new style instead of overwriting their edit.
   */
  async function styleRegistry() {
    const byKey = new Map(), names = new Set(), created = [], reused = new Set();
    for (const style of (await figma.getLocalPaintStylesAsync()).concat(await figma.getLocalTextStylesAsync())) {
      names.add(style.name);
      const key = read(style, "style");
      if (key && !byKey.has(key)) byKey.set(key, style);
    }
    const existing = new Set(byKey.keys());
    function resolve(key, name, make) {
      let style = byKey.get(key);
      if (style) { if (existing.has(key)) reused.add(key); return style; }
      style = make();
      let unique = name, n = 1;
      while (names.has(unique)) unique = `${name} ${++n}`;
      names.add(unique); style.name = unique; mark(style, "style", key); byKey.set(key, style); created.push(style);
      return style;
    }
    return {
      color(role, value) {
        return resolve(`color:${role}:${value.toLowerCase()}`, `Maple/${role}`, () => {
          const style = figma.createPaintStyle(); style.paints = [paint(value)];
          style.description = `Maple ${role.toLowerCase()} color. Edit this style to restyle every slide that uses it.`;
          return style;
        });
      },
      type(spec, font, size) {
        const group = spec.type === "Meta" ? "Meta" : font.family === "Georgia" ? "Serif" : "Sans";
        const name = spec.type === "Meta" ? `${font.style} ${size}` : `${spec.type} ${size}`;
        const tracking = spec.tracking === undefined ? TYPE[spec.type].tracking : spec.tracking;
        return resolve(`type:${spec.type}:${font.family}:${font.style}:${size}:${tracking}`, `Maple/${group}/${name}`, () => {
          const style = figma.createTextStyle(); style.fontName = font; style.fontSize = size;
          style.lineHeight = { unit: "PERCENT", value: TYPE[spec.type].leading }; style.letterSpacing = { unit: "PERCENT", value: tracking };
          style.description = "Maple carousel type. Edit this style to restyle every slide that uses it.";
          return style;
        });
      },
      summary() { return `${created.length} shared ${created.length === 1 ? "style" : "styles"} created${reused.size ? `, ${reused.size} already in this file reused (your edits to them apply)` : ""}.`; },
      rollback() { for (const style of created) style.remove(); },
    };
  }

  function auto(node, spec) {
    node.layoutMode = spec.direction; node.itemSpacing = spec.gap;
    node.paddingTop = spec.padding[0]; node.paddingRight = spec.padding[1]; node.paddingBottom = spec.padding[2]; node.paddingLeft = spec.padding[3];
    node.primaryAxisAlignItems = spec.justify; node.counterAxisAlignItems = spec.align;
  }
  async function text(spec, parent, ctx) {
    const node = figma.createText(); parent.appendChild(node); node.name = spec.name; mark(node, "role", spec.role);
    const font = { family: spec.type === "Meta" ? "Inter" : ctx.family, style: spec.weight }, metrics = TYPE[spec.type];
    node.fontName = font; node.fontSize = spec.size; node.characters = ctx.values[spec.role];
    node.lineHeight = { unit: "PERCENT", value: metrics.leading };
    node.letterSpacing = { unit: "PERCENT", value: spec.tracking === undefined ? metrics.tracking : spec.tracking };
    if (spec.align) node.textAlignHorizontal = spec.align;
    if (spec.width === "hug") node.textAutoResize = "WIDTH_AND_HEIGHT";
    else { node.resize(spec.width, 10); node.textAutoResize = "HEIGHT"; }
    // Step down the type scale until the copy fits its box. A reused style the designer enlarged
    // is measured after it is applied, so it cannot push copy past the safe area unnoticed.
    for (let size = spec.size; ; size = Math.max(spec.minimum, size - spec.step)) {
      node.fontSize = size;
      if (node.height <= spec.maxHeight) {
        const style = ctx.styles.type(spec, font, size);
        try { await figma.loadFontAsync(style.fontName); }
        catch (error) { throw new Error(`The “${style.name}” text style uses a font that could not load. Enable that font in Figma, or restore the style, then retry.`); }
        await node.setTextStyleIdAsync(style.id);
        if (node.height <= spec.maxHeight) break;
      }
      MapleDeck.assert(size > spec.minimum, `Slide ${ctx.index + 1} ${spec.role} is too long for this template. Shorten the text in Maple and download again.`);
    }
    await node.setFillStyleIdAsync(ctx.styles.color(spec.color || "Text", spec.color ? spec.value : ctx.slide.textColor).id);
    if (spec.fill) node.layoutSizingHorizontal = "FILL";
    if (spec.opacity) node.opacity = spec.opacity;
    return node;
  }
  async function build(spec, parent, ctx) {
    if (spec.kind === "text") return text(spec, parent, ctx);
    if (spec.kind === "rule") {
      const node = figma.createRectangle(); parent.appendChild(node); node.name = spec.name; mark(node, "role", spec.role);
      node.resize(typeof spec.width === "number" ? spec.width : 100, typeof spec.height === "number" ? spec.height : 100);
      if (spec.width === "fill") node.layoutSizingHorizontal = "FILL";
      if (spec.height === "fill") node.layoutSizingVertical = "FILL";
      await node.setFillStyleIdAsync(ctx.styles.color("Accent", ctx.slide.accent || DEFAULT_ACCENT).id);
      return node;
    }
    if (spec.kind === "media") {
      const video = ctx.slide.type === "video", name = video ? "Media · video poster, original clip stays in Maple" : "Media";
      if (ctx.image) {
        const node = figma.createRectangle(); parent.appendChild(node); node.name = name; mark(node, "role", "media");
        node.resize(spec.width, spec.height); node.fills = [{ type: "IMAGE", imageHash: ctx.image.hash, scaleMode: "FIT" }];
        return node;
      }
      const node = figma.createFrame(); parent.appendChild(node); node.name = name; mark(node, "role", "media");
      auto(node, { direction: "VERTICAL", gap: 0, padding: [20, 20, 20, 20], justify: "CENTER", align: "CENTER" });
      node.primaryAxisSizingMode = "FIXED"; node.counterAxisSizingMode = "FIXED"; node.resize(spec.width, spec.height);
      await node.setFillStyleIdAsync(ctx.styles.color("Media placeholder", "#E5E7EB").id);
      await text({ kind: "text", role: "placeholder", name: "Media note", type: "Meta", weight: "Regular", width: spec.width - 40, maxHeight: 180, size: 28, minimum: 20, step: 2, fill: true, align: "CENTER", color: "Media note", value: "#374151" }, node, ctx);
      return node;
    }
    const node = figma.createFrame(); parent.appendChild(node); node.name = spec.name; node.fills = []; node.clipsContent = false;
    auto(node, spec);
    if (typeof spec.width === "number") { node.resize(spec.width, node.height); node.layoutSizingHorizontal = "FIXED"; }
    else node.layoutSizingHorizontal = spec.width === "fill" ? "FILL" : "HUG";
    node.layoutSizingVertical = spec.height === "fill" ? "FILL" : "HUG";
    for (const child of spec.children) await build(child, node, ctx);
    return node;
  }

  async function importDeck(json, target) {
    const deck = MapleDeck.parseDeck(json);
    try { await figma.loadFontAsync({ family: "Inter", style: "Regular" }); await figma.loadFontAsync({ family: "Inter", style: "Bold" }); }
    catch (error) { throw new Error("Inter Regular and Bold could not load. Enable these fonts in Figma and retry."); }
    if (deck.slides.some(slide => slide.font === "serif")) {
      try { await figma.loadFontAsync({ family: "Georgia", style: "Regular" }); await figma.loadFontAsync({ family: "Georgia", style: "Bold" }); }
      catch (error) { throw new Error("Georgia Regular and Bold could not load. Enable these fonts in Figma and retry."); }
    }
    // Validate/decode every embedded image before creating anything in the file.
    const images = [];
    for (const slide of deck.slides) {
      const image = slide.embeddedImage ? figma.createImage(MapleDeck.decodeImage(slide.embeddedImage)) : null;
      if (image) { const size = await image.getSizeAsync(); MapleDeck.assert(size.width <= 4096 && size.height <= 4096, "Embedded images must be at most 4096×4096 pixels."); }
      images.push(image);
    }
    const previousPage = figma.currentPage, onCurrent = target === "current";
    let page = previousPage, top = 0;
    if (onCurrent) {
      // Below everything already on the page, so earlier revisions and manual work are untouched.
      for (const node of previousPage.children) top = Math.max(top, node.y + node.height + 400);
    } else {
      try { page = figma.createPage(); }
      catch (error) { throw new Error("Figma could not add a page to this file. Figma Starter team files hold three pages: tick “Add to the current page instead”, or delete an old revision page, then retry."); }
      page.name = `${deck.title} · Maple r${deck.revision}`;
    }
    const styles = await styleRegistry(), frames = [];
    try {
      if (!onCurrent) await figma.setCurrentPageAsync(page);
      for (let i = 0; i < deck.slides.length; i++) {
        const slide = deck.slides[i], video = slide.type === "video";
        const spec = MapleDeck.blueprint(slide.layout, !!slide.assetId || !!slide.embeddedImage);
        const frame = figma.createFrame(); page.appendChild(frame); frames.push(frame);
        const title = (slide.heading || slide.id).replace(/[\/\n]+/g, " ").slice(0, 48);
        frame.name = `${String(i+1).padStart(2,"0")} · ${slide.layout ? slide.layout[0].toUpperCase() + slide.layout.slice(1) + " · " : ""}${title}${video ? " · VIDEO POSTER" : ""}`;
        auto(frame, spec); frame.primaryAxisSizingMode = "FIXED"; frame.counterAxisSizingMode = "FIXED";
        frame.resize(deck.width, deck.height); frame.x = i * 1160; frame.y = top; frame.clipsContent = true;
        await frame.setFillStyleIdAsync(styles.color("Background", slide.background).id);
        const metadata = Object.assign({}, slide);
        delete metadata.embeddedImage;
        mark(frame, "deck", JSON.stringify({ deckId: deck.deckId, revision: deck.revision, slides: deck.slides.length, slide: metadata }));
        const ctx = { slide, index: i, image: images[i], styles, family: slide.font === "serif" ? "Georgia" : "Inter", values: {
          heading: slide.heading, body: slide.body, brand: "MAPLE STUDIOS", index: String(i+1).padStart(2,"0"),
          footer: slide.footer === undefined ? DEFAULT_FOOTER : slide.footer,
          label: `${i+1} / ${deck.slides.length}${video && !slide.layout ? " · VIDEO POSTER ONLY" : ""}`,
          placeholder: video ? "VIDEO POSTER\nOriginal video stays in Maple" : "IMAGE PLACEHOLDER\nPlace your downloaded asset here",
        } };
        for (const child of spec.children) await build(child, frame, ctx);
      }
      page.selection = frames;
      figma.viewport.scrollAndZoomIntoView(frames);
      return `Imported ${deck.slides.length} editable auto-layout frames ${onCurrent ? "below the existing content of this page" : "on a new revision page"}. ${styles.summary()} Export returns text, colors, footer and order; layout, media and effects stay in Figma.`;
    } catch (error) {
      if (onCurrent) for (const frame of frames) frame.remove();
      else { await figma.setCurrentPageAsync(previousPage); page.remove(); }
      styles.rollback();
      throw error;
    }
  }

  function exportFrames(file) {
    const fileKey = MapleDeck.fileKey(file);
    const selected = figma.currentPage.selection;
    MapleDeck.assert(selected.length >= 2 && selected.length <= 10, "Select all 2–10 Maple slide frames to export.");
    const ids = new Set(), notes = []; let deckId, revision, total;
    // Canvas order determines carousel order, independent of selection click order.
    const ordered = [...selected].sort((a,b) => a.x - b.x || a.y - b.y);
    const frames = ordered.map((frame, position) => {
      const stored = frame.type === "FRAME" ? read(frame, "deck") : "";
      MapleDeck.assert(stored, "Select only frames imported by Maple Content.");
      MapleDeck.assert(frame.width === 1080 && frame.height === 1350, "Keep slide frames at 1080×1350.");
      const meta = JSON.parse(stored), slide = meta.slide, peer = Object.assign({}, slide, { id: slide.id === "__validation_peer__" ? "__other_peer__" : "__validation_peer__" });
      MapleDeck.validateDeck({ schemaVersion:1, deckId:meta.deckId, revision:meta.revision, title:"Metadata validation", width:1080, height:1350, slides:[slide, peer] });
      if (deckId === undefined) { deckId = meta.deckId; revision = meta.revision; total = meta.slides; }
      MapleDeck.assert(meta.deckId === deckId && meta.revision === revision, "Select frames from one deck and one baseline revision.");
      MapleDeck.assert(!ids.has(slide.id), "Duplicate slide IDs selected. Select one frame per slide."); ids.add(slide.id);
      // Layers are found by role anywhere inside the frame, so grouping or re-nesting them is safe.
      const layers = role => frame.findAll(node => read(node, "role") === role);
      const origin = node => { let x = 0, y = 0; for (let n = node; n && n !== frame; n = n.parent) { x += n.x; y += n.y; } return { x, y }; };
      const texts = ["heading", "body"].map(role => {
        const matches = layers(role).filter(node => node.type === "TEXT");
        MapleDeck.assert(matches.length === 1, `Keep exactly one native ${role} text layer in each frame.`);
        const node = matches[0], at = origin(node);
        MapleDeck.assert(typeof node.fontSize === "number" && typeof node.fontName === "object", "Mixed font styles are not supported by this manifest.");
        MapleDeck.assert(node.characters.length <= (role === "heading" ? 160 : 800), `${role} text is too long for Maple.`);
        return { role, nodeId:node.id, text:node.characters, x:at.x, y:at.y, width:node.width, height:node.height, fontSize:node.fontSize, fontFamily:node.fontName.family, fontStyle:node.fontName.style, color:hex(node.fills) };
      });
      MapleDeck.assert(texts[0].color === texts[1].color, "Use the same solid heading and body color; Maple currently supports one text color per slide.");
      // visualPrompt is left out: Maple keeps its own copy, and returning it could push a long deck past Maple's 100 KB return limit.
      const result = { slideId:slide.id, nodeId:frame.id, type:slide.type, heading:texts[0].text, body:texts[1].text,
        background:keep(slide.background, hex(frame.fills)), textColor:keep(slide.textColor, texts[0].color), locked:slide.locked, texts, posterOnly:slide.type === "video" };
      if (slide.assetId !== undefined) result.assetId = slide.assetId;
      for (const key of ["layout", "accent", "font", "footer"]) if (slide[key] !== undefined) result[key] = slide[key];
      // Accent and footer follow the layers when they can be read unambiguously; otherwise Maple keeps its own value.
      const accents = layers("accent").map(node => { try { return hex(node.fills); } catch (error) { return ""; } });
      if (accents.length && accents.every(value => value && value === accents[0])) {
        if (slide.accent !== undefined || accents[0] !== DEFAULT_ACCENT.toLowerCase()) result.accent = keep(slide.accent, accents[0]);
      } else if (accents.length) notes.push(`Slide ${position + 1}: accent layers use different or unsupported fills, so Maple keeps its accent color.`);
      const footers = layers("footer").filter(node => node.type === "TEXT");
      if (footers.length === 1) {
        MapleDeck.assert(footers[0].characters.length <= 60, `Slide ${position + 1} footer is too long for Maple (60 characters).`);
        if (slide.footer !== undefined || footers[0].characters !== DEFAULT_FOOTER) result.footer = footers[0].characters;
      }
      return result;
    });
    if (Number.isSafeInteger(total)) MapleDeck.assert(frames.length === total, `This deck has ${total} slides and ${frames.length} are selected. Select every slide frame; Maple needs each slide exactly once.`);
    return { manifest: { schemaVersion:1, deckId, revision, fileKey, frames }, notes };
  }

  let busy = false;
  figma.ui.onmessage = async message => {
    if (busy) return;
    busy = true;
    try {
      MapleDeck.assert(message && (message.type === "import" || message.type === "export"), "Unsupported plugin action.");
      if (message.type === "import") figma.ui.postMessage({ type:"status", text:await importDeck(message.json, message.target === "current" ? "current" : "page") });
      else { const result = exportFrames(message.fileKey); figma.ui.postMessage({ type:"manifest", manifest:result.manifest, notes:result.notes }); }
    } catch (error) { figma.ui.postMessage({ type:"error", text:error instanceof Error ? error.message : "The operation failed. Check your deck and selection." }); }
    finally { busy = false; }
  };
}
