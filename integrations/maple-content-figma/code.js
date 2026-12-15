/* No build step: this file runs directly in the Figma Plugin sandbox.
   Keep the syntax at ES2017 (no object spread, optional chaining, ?? or bare catch): the sandbox
   is not a browser and nothing transpiles this file. syntax.test.mjs enforces it. */
/* eslint-disable @typescript-eslint/no-unused-vars -- ES2017 requires a binding on every catch clause. */
const MapleDeck = (() => {
  const MAX_JSON = 12 * 1024 * 1024;
  const MAX_IMAGE = 2 * 1024 * 1024;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const LAYOUTS = ["cover", "split", "editorial", "quote", "steps", "closing", "panel-left", "panel-right", "panel-corner", "panel-bottom", "band-top", "overlay-left", "overlay-right", "headline", "list", "stat", "compare", "testimonial", "cta", "collage", "keyword"];
  const BLEED = ["panel-left", "panel-right", "panel-corner", "panel-bottom", "band-top", "overlay-left", "overlay-right"];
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
      fields(slide, ["id", "type", "heading", "body", "visualPrompt", "assetId", "assetUrl", "embeddedImage", "background", "textColor", "locked", "layout", "accent", "font", "footer", "brand", "spec", "button", "panelShape", "accentStyle", "headingCase", "surface"], "Slide");
      identifier(slide.id, "Slide ID"); assert(!ids.has(slide.id), "Slide IDs must be unique."); ids.add(slide.id);
      assert(slide.type === "image" || slide.type === "video", "Slide type must be image or video.");
      string(slide.heading, 160, "Heading"); string(slide.body, 800, "Body"); string(slide.visualPrompt, 3000, "Visual prompt");
      color(slide.background); color(slide.textColor); assert(typeof slide.locked === "boolean", "Slide locked must be a boolean.");
      if (slide.layout !== undefined) assert(LAYOUTS.includes(slide.layout), "Unsupported slide layout. Update the Maple Content plugin from Maple, then download the deck again.");
      if (slide.spec !== undefined) { string(slide.spec, 80, "Spec line"); assert(!/[\r\n\t]/.test(slide.spec), "Spec line must be a single line."); }
      if (slide.button !== undefined) { string(slide.button, 32, "Button label"); assert(!/[\r\n\t]/.test(slide.button), "Button label must be a single line."); }
      if (slide.brand !== undefined) { string(slide.brand, 40, "Brand name"); assert(!/[\r\n\t]/.test(slide.brand), "Brand name must be a single line."); }
      if (slide.panelShape !== undefined) assert(["curve", "straight", "slant", "arch"].includes(slide.panelShape), "Unsupported panel shape. Update the Maple Content plugin from Maple, then download the deck again.");
      if (slide.accentStyle !== undefined) assert(["benefit", "button", "both"].includes(slide.accentStyle), "Unsupported accent treatment.");
      if (slide.headingCase !== undefined) assert(slide.headingCase === "upper", "Unsupported heading case.");
      if (slide.surface !== undefined) assert(slide.surface === "soft" || slide.surface === "rich", "Unsupported panel finish. Update the Maple Content plugin from Maple, then download the deck again.");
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
    if (BLEED.includes(layout)) return bleedGeometry(layout);
    if (layout === "collage") {
      const plan = { heading: copyAt(64, 0, 952, 300, 92, 1.02, 48), body: copyAt(64, 0, 900, 170, 44, 1.25, 28), collage: true, flow: { top: 0, bottom: 1180, align: "bottom", gaps: { body: 28, spec: 0, button: 0 } }, poster: { top: 96, bottom: 1180, brand: "first" } };
      const at = arrangeFlow(plan, { heading: plan.heading.height, body: plan.body.height, spec: 0, button: 0 });
      plan.flow.top = at.top; plan.heading.y = at.heading; plan.body.y = at.body;
      return plan;
    }
    if (layout === "keyword") {
      const plan = { heading: copyAt(64 + PILL.padX, 0, 952 - PILL.padX * 2, PILL.size, PILL.size, 1, PILL.min), body: copyAt(140, 0, 800, 180, 48, 1.12, 28), media: box(0, 0, 1080, 1350), pill: true, centre: true,
        flow: { top: 0, bottom: 1180, align: "bottom", gaps: { body: PILL.gap, spec: 0, button: 0 } }, poster: { top: 96, bottom: 1180, brand: "always" } };
      const at = arrangeFlow(plan, { heading: PILL.height, body: plan.body.height, spec: 0, button: 0 });
      plan.flow.top = at.top; plan.heading.y = at.heading + (PILL.height - PILL.size) / 2; plan.body.y = at.body;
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
      case "headline": return { heading: copyAt(64, 142, 952, 560, 132, 1.02, 56), body: copyAt(64, 738, 900, 200, 48, 1.25, 28), lead: { rule: box(64, 96, 96, 10), gap: 36 }, bodyGap: 36, poster: { top: 96, bottom: 1180, brand: "first" } };
      case "list": return { heading: copyAt(64, 96, 952, 270, 84, 1.04, 44), body: box(192, 422, 824, 640, 46), list: { numberX: 64, gap: 0.7, after: 56 }, poster: { top: 96, bottom: 1254 } };
      case "stat": return { heading: copyAt(64, 96, 952, 330, 280, 1, 48), body: copyAt(64, 502, 900, 420, 48, 1.25, 24), follow: { ruleGap: 28, rule: box(64, 454, 180, 8) }, bodyGap: 40, poster: { top: 96, bottom: 1254 } };
      case "compare": return { heading: copyAt(64, 96, 952, 190, 76, 1.04, 40), body: box(64, 350, 440, 640, 40), columns: [box(64, 350, 440, 640, 40), box(576, 350, 440, 640, 40)], divider: box(536, 350, 8, 640), columnGap: 0.4, columnsAfter: 64, poster: { top: 96, bottom: 1254 } };
      case "testimonial": return { heading: copyAt(64, 246, 952, 520, 68, 1.15, 36), body: copyAt(64, 846, 952, 160, 36, 1.25, 24), follow: { ruleGap: 44, rule: box(64, 810, 96, 6) }, bodyGap: 30, mark: box(56, 96, 200, 150, 360), poster: { top: 96, bottom: 1254 } };
      case "cta": return { heading: copyAt(64, 96, 952, 330, 92, 1.04, 48), body: copyAt(140, 454, 800, 180, 44, 1.25, 28), button: box(140, 678, 800, BUTTON.height, BUTTON.size), centre: true, bodyGap: 28, buttonGap: 44, poster: { top: 96, bottom: 1180, brand: "always" } };
      default: return { heading: box(72, 230, 936, 330, 82), body: box(72, 670, 880, 480, 42) };
    }
  }
  /** The full-bleed layouts: an image fills the slide and nothing sits on it but large copy and a button. Mirrors the shared file. */
  function arrangeFlow(plan, heights) {
    const flow = plan.flow, present = ["heading", "body", "spec", "button"].filter(key => heights[key] > 0);
    const total = present.reduce((sum, key, i) => sum + heights[key] + (i ? flow.gaps[key] : 0), 0);
    const top = Math.round(flow.align === "top" ? flow.top : flow.align === "bottom" ? flow.bottom - total : flow.top + (flow.bottom - flow.top - total) / 2);
    const out = { top, bottom: top + total };
    let y = top;
    present.forEach((key, i) => { if (i) y += flow.gaps[key]; out[key] = y; y += heights[key]; });
    return out;
  }
  const copyBox = (x, width, height, size, leading, min) => ({ x, y: 0, width, height, size, leading, min });
  const copyAt = (x, y, width, height, size, leading, min) => ({ x, y, width, height, size, leading, min });
  const BUTTON = { height: 68, size: 28, min: 22, padX: 26, radius: 12, arrow: 26, arrowGap: 14 };
  /** The collage cover's picture area and the closing keyword's pill. Mirror the shared file; a test keeps them equal. */
  const COLLAGE = { x: 48, top: 48, width: 984, gap: 16, after: 48, short: 250, lead: 572, max: 4 };
  const PILL = { height: 240, padX: 84, size: 164, min: 72, gap: 48, wash: 300, lift: 36 };
  /** The pictures a collage cover is made of: the still images on the deck's other slides, in deck order, each once, four at most. */
  function collageSources(slides, index) {
    const seen = new Set(), sources = [];
    (slides || []).forEach((slide, at) => {
      if (at === index || !slide || slide.type === "video" || !slide.assetId || seen.has(slide.assetId)) return;
      seen.add(slide.assetId);
      if (sources.length < COLLAGE.max) sources.push(at);
    });
    return sources;
  }
  /**
   * Whether a closing keyword fits its pill on one line, by the same conservative count Maple's fit check uses (1.2em a character
   * at the smallest size). A keyword that does not is drawn by Maple as an editorial slide, so the plugin builds that too.
   */
  function keywordFits(slide) {
    const text = slide.headingCase === "upper" ? slide.heading.toUpperCase() : slide.heading, room = Math.max(1, Math.floor((952 - PILL.padX * 2) / (PILL.min * 1.2)));
    return !text.includes("\n") && Array.from(text.split(/\s+/).filter(Boolean).join(" ")).length <= room;
  }
  /** The layout a slide is built with: its own, except a closing keyword too long for its pill, which Maple draws as editorial. */
  const builtLayout = slide => slide.layout === "keyword" && !keywordFits(slide) ? "editorial" : slide.layout;
  /**
   * The collage as auto-layout columns: each column's width and, for each tile, the picture it shows, its height ("fill" or the
   * short tile's fixed height) and its corner radii. The same arrangement the shared file computes as coordinates.
   */
  function collageColumns(count, shape) {
    const corner = shape === "straight" || shape === "slant" ? 12 : 36, tile = (picture, height) => ({ picture, height, radii: [picture === 0 && shape === "arch" ? 152 : corner, corner, corner, corner] });
    if (count <= 1) return [{ width: "fill", tiles: [tile(0, "fill")] }];
    if (count === 2) return [{ width: COLLAGE.lead, tiles: [tile(0, "fill")] }, { width: "fill", tiles: [tile(1, "fill")] }];
    if (count === 3) return [{ width: COLLAGE.lead, tiles: [tile(0, "fill")] }, { width: "fill", tiles: [tile(1, "fill"), tile(2, "fill")] }];
    return [{ width: (COLLAGE.width - COLLAGE.gap) / 2, tiles: [tile(0, "fill"), tile(2, COLLAGE.short)] }, { width: "fill", tiles: [tile(1, COLLAGE.short), tile(3, "fill")] }];
  }
  function bleedGeometry(layout) {
    const right = layout.endsWith("-right"), wide = layout === "panel-bottom" || layout === "band-top", corner = layout === "panel-corner", overlay = layout.startsWith("overlay");
    const width = wide ? 952 : overlay ? 470 : 448, x = right ? 1080 - 64 - width : 64, gaps = { body: 28, spec: 16, button: 30 };
    const plan = wide
      ? { heading: copyBox(x, width, 200, 92, 1.02, 48), body: copyBox(x, width, 120, 50, 1.12, 30), spec: copyBox(x, width, 80, 30, 1.25, 22), button: box(x, 0, width, BUTTON.height, BUTTON.size),
          flow: layout === "panel-bottom" ? { top: 700, bottom: 1270, align: "bottom", gaps } : { top: 72, bottom: 640, align: "top", gaps } }
      : { heading: copyBox(x, width, corner ? 320 : 420, 104, 1.02, 48), body: copyBox(x, width, corner ? 130 : 200, 56, 1.12, 30), spec: copyBox(x, width, corner ? 90 : 120, 30, 1.25, 22), button: box(x, 0, corner ? 400 : width, BUTTON.height, BUTTON.size),
          flow: { top: 96, bottom: 1254, align: corner ? "top" : "center", gaps } };
    const at = arrangeFlow(plan, { heading: plan.heading.height, body: plan.body.height, spec: plan.spec.height, button: plan.button.height });
    for (const key of ["heading", "body", "spec", "button"]) plan[key].y = at[key];
    return Object.assign(plan, { media: box(0, 0, 1080, 1350), bleed: true, panel: overlay ? "scrim" : corner ? "corner" : wide ? (layout === "panel-bottom" ? "bottom" : "band") : "side", side: right ? "right" : "left" });
  }
  const sidePath = {
    curve: [["M", 0, 0], ["L", 556, 0], ["Q", 724, 675, 556, 1350], ["L", 0, 1350], ["Z"]],
    straight: [["M", 0, 0], ["L", 564, 0], ["L", 564, 1350], ["L", 0, 1350], ["Z"]],
    slant: [["M", 0, 0], ["L", 620, 0], ["L", 532, 1350], ["L", 0, 1350], ["Z"]],
    arch: [["M", 0, 0], ["L", 1080, 0], ["L", 1080, 44], ["L", 724, 44], ["Q", 572, 44, 572, 196], ["L", 572, 1350], ["L", 0, 1350], ["Z"]],
  };
  function sidePanelPath(side, shape) {
    const path = sidePath[shape] || sidePath.curve;
    return side === "right" ? path.map(command => command.map((value, i) => typeof value === "number" && i % 2 === 1 ? 1080 - value : value)) : path;
  }
  const cornerPanelPath = () => [["M", 0, 0], ["L", 1080, 0], ["L", 1080, 30], ["C", 840, 110, 720, 330, 620, 580], ["C", 540, 790, 300, 1010, 0, 1100], ["Z"]];
  function listItems(body) { return body.split("\n").map(line => line.trim().replace(/^(?:\d{1,2}[.)]|[-–•*])\s+/, "")).filter(Boolean); }
  function compareColumns(body) {
    let parts = body.split(/\n[ \t]*\n/).map(part => part.trim()).filter(Boolean);
    if (parts.length < 2) {
      const lines = body.split("\n").map(line => line.trim()).filter(Boolean), half = Math.ceil(lines.length / 2);
      parts = [lines.slice(0, half).join("\n"), lines.slice(half).join("\n")];
    } else if (parts.length > 2) parts = [parts[0], parts.slice(1).join("\n")];
    return parts.map(part => { const lines = part.split("\n").map(line => line.trim()).filter(Boolean); return { label: lines[0] || "", text: lines.slice(1).join("\n") }; });
  }
  function contrastRatio(a, b) {
    const luminance = hex => {
      const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
    };
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  /** Where the accent colour may carry text; the same rule Maple's renderer applies (slideColors in the shared file). */
  function slideColors(slide) {
    const accent = slide.accent || "#B75B77", background = slide.background, text = slide.textColor, treatment = slide.accentStyle || "both";
    const ratio = contrastRatio(accent, background), filled = treatment !== "benefit";
    return { accent, benefit: treatment !== "button" && ratio >= 4.5 ? accent : text, label: ratio >= 4.5 ? accent : text, display: ratio >= 3 ? accent : text,
      buttonFilled: filled, buttonText: filled ? [background, text, "#FFFFFF", "#000000"].find(color => contrastRatio(color, accent) >= 4.5) || "#000000" : text };
  }
  /** The deeper tone at the bottom of a soft panel, or null; the same rule and numbers as panelShade in the shared file. */
  const SHADE = { tint: 0.14, lift: 0.45, stops: [[0, 1], [1, 0]] };
  const mix = (from, to, share) => "#" + [1, 3, 5].map(i => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - share) + parseInt(to.slice(i, i + 2), 16) * share).toString(16).padStart(2, "0")).join("").toUpperCase();
  function panelShade(slide) {
    if (slide.surface !== "soft") return null;
    const colors = slideColors(slide), text = slide.textColor;
    const readable = tone => contrastRatio(text, tone) >= 4.5 && ((colors.benefit !== colors.accent && colors.label !== colors.accent) || colors.accent === text || contrastRatio(colors.accent, tone) >= 4.5)
      && (colors.display !== colors.accent || colors.accent === text || contrastRatio(colors.accent, tone) >= 3);
    const away = contrastRatio(text, "#FFFFFF") > contrastRatio(text, "#000000") ? "#FFFFFF" : "#000000";
    return [mix(slide.background, colors.accent, SHADE.tint), mix(slide.background, away, SHADE.lift)].find(tone => tone !== slide.background.toUpperCase() && readable(tone)) || null;
  }

  /**
   * The rich finish in Figma: pictures fade into the slide's colour with the same eased fade as Maple, and the colour deepens toward the
   * foot. Maple's corner light, discs, progress bars and faint borrowed picture are decoration and are not built here (see the README).
   */
  const RICH = { shade: 0.2, fade: 500, lead: 40 };
  const easedStops = () => Array.from({ length: 9 }, (_, i) => { const at = i / 8; return [at, Math.round((1 - at * at * (3 - 2 * at)) * 1000) / 1000]; });
  /** Larger type for a rich slide: the same table as the shared file. The six original layouts keep their own type here. */
  const RICH_TYPE = {
    wide: { heading: { size: 150, height: 330 }, body: { size: 54, height: 130 } }, side: { heading: { size: 132, height: 520 }, body: { size: 58, height: 240 } }, corner: { heading: { size: 124, height: 380 } },
    headline: { heading: { size: 176, height: 620 }, body: { size: 56, height: 220 } }, list: { heading: { size: 108, height: 300 }, body: { size: 58, height: 680 } }, stat: { heading: { size: 420, height: 430 }, body: { size: 60 } },
    compare: { heading: { size: 104, height: 230 }, columns: { size: 46 } }, testimonial: { heading: { size: 88, height: 600 }, body: { size: 42 } }, cta: { heading: { size: 136, height: 430 }, body: { size: 52, height: 220 } },
    collage: { heading: { size: 120, height: 330 } }, original: { heading: { size: 124 }, body: { size: 50 } },
  };
  function richPlan(plan, layout) {
    const key = !BLEED.includes(layout) ? layout : plan.panel === "bottom" || plan.panel === "band" ? "wide" : plan.panel === "corner" ? "corner" : "side", type = RICH_TYPE[key];
    if (!type) return plan;
    return Object.assign({}, plan, { heading: Object.assign({}, plan.heading, type.heading), body: Object.assign({}, plan.body, type.body) }, plan.columns && type.columns ? { columns: plan.columns.map(column => Object.assign({}, column, type.columns)) } : {});
  }
  const easedAt = at => { const t = Math.min(1, Math.max(0, at)); return 1 - t * t * (3 - 2 * t); };
  const readsOverPicture = (color, background, opacity) => ["#FFFFFF", "#000000"].every(tone => contrastRatio(color, mix(background, tone, 1 - opacity)) >= 4.6);
  /** The wash of a rich side slide: solid, then 600 px of fade, starting further out where the copy needs it. The same rule as richReach. */
  function richWash(slide, edge) {
    const solid = readsOverPicture(slide.textColor, slide.background, easedAt((edge - 340) / 600)) ? 340 : Math.max(340, edge), width = solid + 600;
    return { width, stops: [[0, 1]].concat(easedStops().map(stop => [(solid + stop[0] * 600) / width, stop[1]])), benefit: readsOverPicture(slideColors(slide).benefit, slide.background, easedAt((edge - solid) / 600)) };
  }
  function richShade(slide) {
    if (slide.surface !== "rich") return null;
    const colors = slideColors(slide), used = [colors.benefit, colors.label].includes(colors.accent) && colors.accent !== slide.textColor;
    return [RICH.shade, 0.14, 0.08].map(share => mix(slide.background, colors.accent, share)).find(tone => contrastRatio(slide.textColor, tone) >= 4.5 && (!used || contrastRatio(colors.accent, tone) >= 4.5)) || null;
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
  function blueprint(layout, hasMedia, source, index, slides) {
    const slide = source || {};
    const label = meta("label", "Page label", "Regular", 24, layout ? 140 : 400, { opacity: 0.7 });
    // Decks saved before layouts existed keep their original stacked composition, media area included.
    if (!layout) return stack("Slide", "VERTICAL", { width: 1080, height: 1350, padding: [72, 80, 48, 80], justify: "SPACE_BETWEEN" }, [
      stack("Content", "VERTICAL", { gap: 30 }, [Object.assign(copy("heading", LEGACY.heading, true), slide.headingCase === "upper" ? { upper: true } : {}), copy("body", LEGACY.body, true), mediaBox(LEGACY.media)]),
      stack("Footer", "HORIZONTAL", {}, [label]),
    ]);
    const base = layoutGeometry(layout, hasMedia), plan = slide.surface === "rich" ? richPlan(base, layout) : base, upper = slide.headingCase === "upper";
    // A soft panel carries one more layer: its deeper tone, fading up from the bottom of the panel. `soft` is added to whatever holds the panel.
    const rich = slide.surface === "rich", shade = slide.background && slide.textColor ? (rich ? richShade(slide) : panelShade(slide)) : null, soft = shade ? { shade } : {};
    const heading = (fill, tone) => Object.assign(copy("heading", plan.heading, fill), upper ? { upper: true } : {}, tone ? { tone } : {}), body = (fill, tone) => Object.assign(copy("body", plan.body, fill), tone ? { tone } : {});
    const accent = width => rule("Accent rule", width || 72, 8), bar = () => rule("Accent bar", 8, "fill");
    const content = (direction, options, children) => stack("Content", direction, Object.assign({ height: "fill", padding: [24, 0, 24, 0] }, options), children);
    const header = () => stack("Header", "HORIZONTAL", { justify: "SPACE_BETWEEN", align: "CENTER" }, [meta("brand", "Brand", "Bold", 24, 300, { tracking: 6 }), meta("index", "Slide number", "Regular", 22, 60)]);
    const footer = width => stack("Footer", "VERTICAL", { gap: 16 }, [rule("Footer rule", "fill", 2), stack("Footer row", "HORIZONTAL", { justify: "SPACE_BETWEEN", align: "MAX" }, [
      { kind: "text", role: "footer", name: "Footer text", type: "Meta", weight: "Regular", width, maxHeight: 60, size: 24, minimum: 16, step: 2, fill: false }, label])]);
    const button = room => {
      const colors = slideColors(Object.assign({ background: "#FFFFFF", textColor: "#000000" }, slide)), vertical = (BUTTON.height - Math.round(BUTTON.size * 1.3)) / 2;
      return stack("Button", "HORIZONTAL", { width: "hug", align: "CENTER", gap: BUTTON.arrowGap, padding: [vertical, BUTTON.padX, vertical, BUTTON.padX], radius: BUTTON.radius, paint: colors.buttonFilled ? "accent" : "outline" }, [
        { kind: "text", role: "button", name: "Button label", type: "Label", weight: "Bold", width: "hug", estimate: room - BUTTON.padX * 2 - BUTTON.arrowGap - BUTTON.arrow, maxHeight: BUTTON.height, size: BUTTON.size, minimum: BUTTON.size, step: 2, fill: false, tone: "buttonText" },
        { kind: "arrow", role: "arrow", name: "Arrow", width: BUTTON.arrow, height: 18, tone: "buttonText" }]);
    };
    // On the two newest layouts a slide with no body keeps its body layer, so the text still returns to Maple, but hidden: a hidden layer
    // takes no room in auto layout, which is how Maple's renderer lays the slide out when there is nothing to draw.
    const bare = slide.body && slide.body.trim() ? {} : { hidden: true };
    if (plan.collage) {
      // A cover made from the deck's other pictures. With fewer than two it shows its own image, and with none it is an opening headline.
      const pictures = collageSources(slides, index), shown = pictures.length >= 2 ? pictures : [index];
      if (pictures.length < 2 && !hasMedia) return blueprint("headline", false, source, index);
      const tiles = stack("Collage", "HORIZONTAL", { height: "fill", gap: COLLAGE.gap }, collageColumns(shown.length, slide.panelShape).map((column, n) =>
        stack("Column " + (n + 1), "VERTICAL", { width: column.width, height: "fill", gap: COLLAGE.gap }, column.tiles.map(tile => ({ kind: "tile", role: "tile", name: "Collage picture", source: shown[tile.picture], width: "fill", height: tile.height, radii: tile.radii })))));
      const inset = 64 - COLLAGE.x, words = stack("Copy", "VERTICAL", { gap: plan.flow.gaps.body, padding: [0, inset, 0, inset] }, [
        Object.assign(copy("heading", plan.heading, true), { type: "Display", weight: "Extra Bold", minimum: plan.heading.min }, upper ? { upper: true } : {}), Object.assign(copy("body", plan.body, false), { minimum: plan.body.min }, bare)]);
      const children = [stack("Content", "VERTICAL", { height: "fill", gap: COLLAGE.after }, [tiles, words])];
      if (!index) children.push(stack("Brand", "HORIZONTAL", { padding: [0, inset, 0, inset] }, [{ kind: "text", role: "footer", name: "Brand line", type: "Meta", weight: "Bold", width: plan.heading.width, maxHeight: 44, size: 30, minimum: 16, step: 2, fill: true }]));
      return stack("Slide", "VERTICAL", Object.assign({ width: 1080, height: 1350, padding: [COLLAGE.top, COLLAGE.x, index ? 1350 - plan.flow.bottom : 80, COLLAGE.x], gap: 46 }, soft), children);
    }
    if (plan.pill) {
      // The closing keyword: the image pinned behind, then a wash that holds the pill and a solid panel with one line and the brand line.
      // On a picture the pill is the accent colour; where the accent is kept for text, or there is no picture, it is the background colour in an accent ring.
      const filled = slideColors(Object.assign({ background: "#FFFFFF", textColor: "#000000" }, slide)).buttonFilled && hasMedia, edge = 64;
      const pill = stack("Keyword", "HORIZONTAL", { width: "hug", height: PILL.height, align: "CENTER", justify: "CENTER", padding: [0, PILL.padX, 0, PILL.padX], radius: PILL.height / 2, paint: filled ? "accent" : "ring" }, [
        Object.assign({ kind: "text", role: "heading", name: "Heading", type: "Display", weight: "Extra Bold", width: "hug", estimate: plan.heading.width, maxWidth: plan.heading.width, maxHeight: PILL.height, size: PILL.size, minimum: PILL.min, step: 4, fill: false }, filled ? { tone: "buttonText" } : {}, upper ? { upper: true } : {})]);
      return stack("Slide", "VERTICAL", { width: 1080, height: 1350, justify: "MAX", backdrop: { panel: "none" } }, [stack("Lower", "VERTICAL", {}, [
        stack("Keyword zone", "VERTICAL", { align: "CENTER", paint: "wash", padding: [PILL.wash + PILL.lift - PILL.gap - PILL.height, edge, PILL.gap - PILL.lift, edge] }, [pill]),
        stack("Panel", "VERTICAL", Object.assign({ align: "CENTER", paint: "background", gap: 46, padding: [PILL.lift, edge, 80, edge] }, soft), [
          Object.assign(copy("body", plan.body, false), { type: "Lead", weight: "Bold", minimum: plan.body.min, align: "CENTER" }, bare),
          // The brand line has the room Maple's renderer gives it on this layout: the width of the keyword's own box.
          { kind: "text", role: "footer", name: "Brand line", type: "Meta", weight: "Bold", width: plan.heading.width, maxHeight: 44, size: 30, minimum: 16, step: 2, fill: false, align: "CENTER" }])])]);
    }
    if (plan.bleed) {
      // The image, and the panel or wash, are pinned behind an auto-layout column of real text; nothing in the copy is placed by hand.
      // Full-bleed slides carry no header, rule or footer: only a large name, the benefit, a spec line and a button.
      const name = Object.assign(copy("heading", plan.heading, true), { type: "Display", weight: "Extra Bold", minimum: plan.heading.min }, upper ? { upper: true } : {});
      // On a rich slide the benefit line keeps the accent only where it reads: on the foot of a bottom panel, or through the fade beside the copy.
      const benefitReads = !rich || (plan.panel === "bottom" ? contrastRatio(slideColors(slide).benefit, shade || slide.background) >= 4.5 : plan.panel === "band" || richWash(slide, plan.side === "right" ? 1080 - plan.heading.x : plan.heading.x + plan.heading.width).benefit);
      const details = [Object.assign(copy("body", plan.body, true), { type: "Lead", weight: "Bold", minimum: plan.body.min, tone: rich && !benefitReads ? undefined : "benefit" })];
      if (slide.spec) details.push({ kind: "text", role: "spec", name: "Spec line", type: "Body", weight: "Regular", width: plan.spec.width, maxHeight: plan.spec.height, size: plan.spec.size, minimum: plan.spec.min, step: 2, fill: true });
      const parts = [name, stack("Details", "VERTICAL", { gap: plan.flow.gaps.spec }, details)];
      if (slide.button) parts.push(button(plan.button.width));
      const column = options => stack("Copy", "VERTICAL", Object.assign({ gap: plan.flow.gaps.body }, options), parts);
      const edge = 64, top = plan.flow.top, bottom = 1350 - plan.flow.bottom;
      if (plan.panel === "side" || plan.panel === "scrim" || plan.panel === "corner") return stack("Slide", "HORIZONTAL", { width: 1080, height: 1350, padding: [top, edge, bottom, edge], justify: plan.side === "right" ? "MAX" : "MIN",
        backdrop: plan.panel === "scrim" || rich ? Object.assign({ panel: "scrim", side: plan.side }, rich ? { wash: richWash(slide, plan.side === "right" ? 1080 - plan.heading.x : plan.heading.x + plan.heading.width) } : {}) : Object.assign({ panel: plan.panel, path: plan.panel === "corner" ? cornerPanelPath() : sidePanelPath(plan.side, slide.panelShape) }, soft) }, [
        column({ width: plan.heading.width, height: "fill", justify: plan.panel === "corner" ? "MIN" : "CENTER" })]);
      if (plan.panel === "bottom") return stack("Slide", "VERTICAL", { width: 1080, height: 1350, justify: "MAX", backdrop: { panel: "none" } }, [
        stack("Lower", "VERTICAL", {}, [Object.assign({ kind: "fade", role: "fade", name: "Fade", width: "fill", height: 240, solid: "bottom", stops: [[0, 1], [0.35, 0.82], [1, 0]] }, rich ? { height: RICH.fade, stops: easedStops() } : {}),
          stack("Panel", "VERTICAL", Object.assign({ paint: "background", padding: [rich ? RICH.lead : 56, edge, bottom, edge] }, soft), [column({})])])]);
      return stack("Slide", "VERTICAL", { width: 1080, height: 1350, justify: "MIN", backdrop: { panel: "none" } }, [
        stack("Band", "VERTICAL", Object.assign({ paint: "background", padding: [top, edge, rich ? RICH.lead : 64, edge] }, rich ? {} : soft), [column({})])].concat(
        rich ? [{ kind: "fade", role: "fade", name: "Fade", width: "fill", height: RICH.fade, solid: "top", stops: easedStops() }] : []));
    }
    if (plan.poster) {
      // The newer typographic layouts follow the full-bleed standard: no header, rule or footer, large display type, the
      // block centred in the slide. Only the headline that opens a deck and the closing call carry one brand line.
      const edge = 64, centre = !!plan.centre, placed = extra => Object.assign({}, centre ? { align: "CENTER" } : {}, extra);
      const name = extra => Object.assign(copy("heading", plan.heading, true), { type: "Display", weight: "Extra Bold", minimum: plan.heading.min }, upper ? { upper: true } : {}, placed(extra));
      const words = extra => Object.assign(copy("body", plan.body, plan.body.width === plan.heading.width), { minimum: plan.body.min || 24 }, placed(extra));
      let parts, gap;
      if (plan.list) { gap = plan.list.after; parts = [name(), stack("List", "HORIZONTAL", { padding: [0, 0, 0, plan.body.x - edge] }, [Object.assign(copy("body", plan.body, true), { type: "List", list: true })])]; }
      else if (plan.columns) {
        const column = i => stack("Column " + (i + 1), "VERTICAL", { width: plan.columns[i].width, gap: 16 }, [
          { kind: "text", role: "compare-label-" + i, name: "Column label", type: "Label", weight: "Bold", width: plan.columns[i].width, maxHeight: 150, size: plan.columns[i].size, minimum: 24, step: 2, fill: true, tone: "label" },
          { kind: "text", role: i ? "body-right" : "body", name: i ? "Body, right column" : "Body", type: "Body", weight: "Regular", width: plan.columns[i].width, maxHeight: 474, size: plan.columns[i].size, minimum: 24, step: 2, fill: true }]);
        gap = plan.columnsAfter; parts = [name(), stack("Columns", "HORIZONTAL", { gap: 32 }, [column(0), bar(), column(1)])];
      } else if (plan.mark) { gap = 36; parts = [
        { kind: "text", role: "mark", name: "Quotation mark", type: "Mark", weight: "Bold", width: "hug", estimate: 200, maxHeight: 160, size: 200, minimum: 200, step: 2, fill: false, tone: "display" },
        Object.assign(copy("heading", plan.heading, true), { minimum: plan.heading.min }), rule("Accent rule", plan.follow.rule.width, plan.follow.rule.height), words()]; }
      else if (centre) { gap = 32; parts = [name(), words()]; if (slide.button) parts.push(button(plan.button.width)); }
      else if (plan.follow) { gap = 32; parts = [name({ tone: "display" }), rule("Accent rule", plan.follow.rule.width, plan.follow.rule.height), words()]; }
      else { gap = plan.bodyGap; parts = [rule("Accent rule", plan.lead.rule.width, plan.lead.rule.height), name(), words()]; }
      const children = [stack("Content", "VERTICAL", { height: "fill", justify: "CENTER", align: centre ? "CENTER" : "MIN", gap }, parts)];
      if (plan.poster.brand === "always" || (plan.poster.brand === "first" && !index)) children.push(Object.assign(
        { kind: "text", role: "footer", name: "Brand line", type: "Meta", weight: "Bold", width: plan.heading.width, maxHeight: 44, size: 30, minimum: 16, step: 2, fill: true }, centre ? { align: "CENTER" } : {}));
      return stack("Slide", "VERTICAL", Object.assign({ width: 1080, height: 1350, padding: [plan.poster.top, edge, 1350 - plan.poster.bottom - (plan.poster.brand ? 90 : 0), edge], gap: plan.poster.brand ? 46 : 0 }, soft), children);
    }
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
    return stack("Slide", "VERTICAL", { width: 1080, height: 1350, padding: [SAFE.top, SAFE.x, SAFE.bottom, SAFE.x] }, [header(), middle, footer(790)]);
  }

  return { validateDeck, parseDeck, decodeImage, fileKey, assert, layoutGeometry, blueprint, SAFE, LAYOUTS, BLEED, BUTTON, COLLAGE, PILL, SHADE, panelShade, richShade, richWash, richPlan, RICH_TYPE, easedStops, collageSources, collageColumns, keywordFits, builtLayout, sidePanelPath, cornerPanelPath, listItems, compareColumns, slideColors };
})();

if (typeof figma !== "undefined") {
  figma.showUI(__html__, { width: 420, height: 560, themeColors: true });
  // Shared plugin data is keyed by namespace rather than plugin ID, so frames stay exportable when
  // this development plugin is registered again or run by a colleague. `legacy` reads earlier imports.
  const NS = "maplecontent", legacy = { deck: "maple-content-v1", role: "maple-role" };
  const mark = (node, key, value) => node.setSharedPluginData(NS, key, value);
  const read = (node, key) => node.getSharedPluginData(NS, key) || (legacy[key] ? node.getPluginData(legacy[key]) : "");
  const DEFAULT_ACCENT = "#B75B77", DEFAULT_FOOTER = "Maple Studios";
  // `paragraph` is the space between paragraphs as a share of the type size; it lives in the text style so applying the style keeps it.
  const TYPE = { Heading: { leading: 112, tracking: -1.5 }, Body: { leading: 130, tracking: 0 }, Meta: { leading: 130, tracking: 0 },
    Label: { leading: 130, tracking: 0 }, List: { leading: 125, tracking: 0, paragraph: 0.7 }, Mark: { leading: 80, tracking: 0 },
    // Display is the large name of a full-bleed slide and the figure of a big-number slide; Lead is the benefit line under it.
    Display: { leading: 102, tracking: -1.5 }, Lead: { leading: 112, tracking: -0.5 } };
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
  /** Layer name of a video slide's still. A brand's file does not name Maple. */
  const posterName = slide => slide.brand === undefined ? "Media · video poster, original clip stays in Maple" : "Media · video poster, place the original clip here";
  async function styleRegistry(prefix) {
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
        return resolve(`color:${role}:${value.toLowerCase()}`, `${prefix}/${role}`, () => {
          const style = figma.createPaintStyle(); style.paints = [paint(value)];
          style.description = `${prefix} ${role.toLowerCase()} color. Edit this style to restyle every slide that uses it.`;
          return style;
        });
      },
      type(spec, font, size) {
        const group = spec.type === "Meta" ? "Meta" : font.family === "Georgia" ? "Serif" : "Sans";
        const name = (spec.type === "Meta" ? `${font.style} ${size}` : `${spec.type} ${size}`) + (spec.upper ? " caps" : "");
        const tracking = spec.tracking === undefined ? TYPE[spec.type].tracking : spec.tracking;
        return resolve(`type:${spec.type}:${font.family}:${font.style}:${size}:${tracking}${spec.upper ? ":upper" : ""}`, `${prefix}/${group}/${name}`, () => {
          const style = figma.createTextStyle(); style.fontName = font; style.fontSize = size;
          style.lineHeight = { unit: "PERCENT", value: TYPE[spec.type].leading }; style.letterSpacing = { unit: "PERCENT", value: tracking };
          if (TYPE[spec.type].paragraph) style.paragraphSpacing = Math.round(size * TYPE[spec.type].paragraph);
          if (spec.upper) style.textCase = "UPPER";
          style.description = prefix + " carousel type. Edit this style to restyle every slide that uses it.";
          return style;
        });
      },
      summary() { return `${created.length} shared ${created.length === 1 ? "style" : "styles"} created${reused.size ? `, ${reused.size} already in this file reused (your edits to them apply)` : ""}.`; },
      rollback() { for (const style of created) style.remove(); },
    };
  }

  /** A gradient of one colour, opaque at the `solid` edge; each stop is [distance from that edge, opacity]. */
  function wash(hexColor, solid, stops) {
    const tone = paint(hexColor).color, ordered = solid === "bottom" ? stops.map(stop => [1 - stop[0], stop[1]]).reverse() : stops;
    return { type: "GRADIENT_LINEAR", gradientTransform: solid === "bottom" || solid === "top" ? [[0, 1, 0], [-1, 0, 1]] : solid === "right" ? [[-1, 0, 1], [0, 1, 0]] : [[1, 0, 0], [0, 1, 0]],
      gradientStops: ordered.map(stop => ({ position: stop[0], color: { r: tone.r, g: tone.g, b: tone.b, a: stop[1] } })) };
  }
  /** The deeper tone of a soft panel, pinned over the whole of whatever holds the panel and stretching with it. Its own fill, like a fade. */
  function pinShade(parent, tone) {
    const node = figma.createRectangle(); parent.appendChild(node); node.name = "Panel shade"; mark(node, "role", "shade");
    node.layoutPositioning = "ABSOLUTE"; node.constraints = { horizontal: "STRETCH", vertical: "STRETCH" };
    node.resize(parent.width, parent.height); node.x = 0; node.y = 0;
    node.fills = [wash(tone, "bottom", MapleDeck.SHADE.stops)];
  }
  function auto(node, spec) {
    node.layoutMode = spec.direction; node.itemSpacing = spec.gap;
    node.paddingTop = spec.padding[0]; node.paddingRight = spec.padding[1]; node.paddingBottom = spec.padding[2]; node.paddingLeft = spec.padding[3];
    node.primaryAxisAlignItems = spec.justify; node.counterAxisAlignItems = spec.align;
  }
  async function text(spec, parent, ctx) {
    const node = figma.createText(); parent.appendChild(node); node.name = spec.name; mark(node, "role", spec.role);
    // Georgia has no cut heavier than Bold, so a serif slide's display type is Bold.
    const family = spec.type === "Meta" ? "Inter" : ctx.family, font = { family, style: spec.weight === "Extra Bold" && family !== "Inter" ? "Bold" : spec.weight }, metrics = TYPE[spec.type];
    node.fontName = font; node.fontSize = spec.size; node.characters = ctx.values[spec.role];
    if (spec.upper) node.textCase = "UPPER";
    // A numbered list uses Figma's own numbering unless the writer already typed markers, so the text returns to Maple unchanged.
    if (spec.list && typeof node.setRangeListOptions === "function" && node.characters.length && !/^\s*(?:\d{1,2}[.)]|[-–•*])\s+/m.test(node.characters)) node.setRangeListOptions(0, node.characters.length, { type: "ORDERED" });
    node.lineHeight = { unit: "PERCENT", value: metrics.leading };
    node.letterSpacing = { unit: "PERCENT", value: spec.tracking === undefined ? metrics.tracking : spec.tracking };
    if (spec.align) node.textAlignHorizontal = spec.align;
    if (spec.width === "hug") node.textAutoResize = "WIDTH_AND_HEIGHT";
    else { node.resize(spec.width, 10); node.textAutoResize = "HEIGHT"; }
    // Step down the type scale until the copy fits its box. A reused style the designer enlarged
    // is measured after it is applied, so it cannot push copy past the safe area unnoticed.
    // A single-line layer with a `maxWidth` (the keyword in its pill) steps down until it is narrow enough, as wrapped copy does until it is short enough.
    const fits = () => node.height <= spec.maxHeight && (!spec.maxWidth || node.width <= spec.maxWidth);
    for (let size = spec.size; ; size = Math.max(spec.minimum, size - spec.step)) {
      node.fontSize = size;
      if (fits()) {
        const style = ctx.styles.type(spec, font, size);
        try { await figma.loadFontAsync(style.fontName); }
        catch (error) { throw new Error(`The “${style.name}” text style uses a font that could not load. Enable that font in Figma, or restore the style, then retry.`); }
        await node.setTextStyleIdAsync(style.id);
        if (fits()) break;
      }
      MapleDeck.assert(size > spec.minimum, `Slide ${ctx.index + 1} ${spec.role} is too long for this template. Shorten the text in Maple and download again.`);
    }
    // Accent-coloured copy shares the accent style, so restyling the accent restyles it too.
    const value = spec.tone ? MapleDeck.slideColors(ctx.slide)[spec.tone] : ctx.slide.textColor, accentTone = spec.tone && value.toLowerCase() === (ctx.slide.accent || DEFAULT_ACCENT).toLowerCase();
    const named = spec.color ? [spec.color, spec.value] : accentTone ? ["Accent", ctx.slide.accent || DEFAULT_ACCENT] : !spec.tone || value.toLowerCase() === ctx.slide.textColor.toLowerCase() ? ["Text", ctx.slide.textColor] : ["Button text", value];
    await node.setFillStyleIdAsync(ctx.styles.color(named[0], named[1]).id);
    if (spec.fill) node.layoutSizingHorizontal = "FILL";
    if (spec.opacity) node.opacity = spec.opacity;
    if (spec.hidden) node.visible = false;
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
    if (spec.kind === "fade") {
      // The image fades into the panel colour. This gradient is its own fill: restyling Maple/Background does not recolour it.
      const node = figma.createRectangle(); parent.appendChild(node); node.name = spec.name; mark(node, "role", spec.role);
      node.resize(1080, spec.height); node.layoutSizingHorizontal = "FILL";
      node.fills = [wash(ctx.slide.background, spec.solid, spec.stops)];
      return node;
    }
    if (spec.kind === "tile") {
      // One picture of a collage cover: another slide's image (or this slide's own), cropped to fill a rounded tile that resizes with the frame.
      const image = ctx.images[spec.source], node = figma.createRectangle(); parent.appendChild(node); mark(node, "role", spec.role);
      node.name = `Collage · slide ${spec.source + 1}${image ? "" : " · place its image here"}`;
      node.resize(100, typeof spec.height === "number" ? spec.height : 100); node.layoutSizingHorizontal = "FILL";
      if (spec.height === "fill") node.layoutSizingVertical = "FILL";
      node.topLeftRadius = spec.radii[0]; node.topRightRadius = spec.radii[1]; node.bottomRightRadius = spec.radii[2]; node.bottomLeftRadius = spec.radii[3];
      if (image) node.fills = [{ type: "IMAGE", imageHash: image.hash, scaleMode: "FILL" }];
      else await node.setFillStyleIdAsync(ctx.styles.color("Media placeholder", "#E5E7EB").id);
      return node;
    }
    if (spec.kind === "arrow") {
      const node = figma.createVector(); parent.appendChild(node); node.name = spec.name; mark(node, "role", spec.role);
      const head = Math.round(spec.width * 0.36), middle = spec.height / 2;
      node.vectorPaths = [{ windingRule: "NONE", data: `M 0 ${middle} L ${spec.width} ${middle} M ${spec.width - head} ${middle - head} L ${spec.width} ${middle} L ${spec.width - head} ${middle + head}` }];
      node.fills = []; node.strokes = [paint(MapleDeck.slideColors(ctx.slide)[spec.tone])]; node.strokeWeight = 3; node.strokeCap = "ROUND"; node.strokeJoin = "ROUND";
      return node;
    }
    if (spec.kind === "media") {
      const video = ctx.slide.type === "video", name = video ? posterName(ctx.slide) : "Media";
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
    if (spec.radius) node.cornerRadius = spec.radius;
    if (spec.paint === "background") await node.setFillStyleIdAsync(ctx.styles.color("Background", ctx.slide.background).id);
    else if (spec.paint === "accent") { await node.setFillStyleIdAsync(ctx.styles.color("Accent", ctx.slide.accent || DEFAULT_ACCENT).id); mark(node, "role", "accent"); }
    else if (spec.paint === "outline") { node.strokes = [paint(ctx.slide.accent || DEFAULT_ACCENT)]; node.strokeWeight = 3; node.strokeAlign = "INSIDE"; }
    else if (spec.paint === "ring") { await node.setFillStyleIdAsync(ctx.styles.color("Background", ctx.slide.background).id); node.strokes = [paint(ctx.slide.accent || DEFAULT_ACCENT)]; node.strokeWeight = 3; node.strokeAlign = "INSIDE"; }
    // The picture fades into the panel colour behind the keyword pill. Like the fade of a bottom panel, this gradient is its own fill.
    else if (spec.paint === "wash") node.fills = [wash(ctx.slide.background, "bottom", [[0, 1], [0.35, 0.82], [1, 0]])];
    if (typeof spec.width === "number") { node.resize(spec.width, node.height); node.layoutSizingHorizontal = "FIXED"; }
    else node.layoutSizingHorizontal = spec.width === "fill" ? "FILL" : "HUG";
    if (typeof spec.height === "number") { node.resize(node.width, spec.height); node.layoutSizingVertical = "FIXED"; }
    else node.layoutSizingVertical = spec.height === "fill" ? "FILL" : "HUG";
    if (spec.shade) pinShade(node, spec.shade);
    for (const child of spec.children) await build(child, node, ctx);
    return node;
  }

  /** Layers pinned behind the copy of a full-bleed slide: the image over the whole frame, then the side panel's shape. */
  async function backdrop(spec, frame, ctx) {
    const pin = node => { frame.appendChild(node); node.layoutPositioning = "ABSOLUTE"; node.constraints = { horizontal: "STRETCH", vertical: "STRETCH" }; };
    const video = ctx.slide.type === "video", media = figma.createRectangle(); pin(media); mark(media, "role", "media");
    media.name = video ? posterName(ctx.slide) : ctx.image ? "Media" : "Media · place the image here";
    media.resize(1080, 1350); media.x = 0; media.y = 0;
    if (ctx.image) media.fills = [{ type: "IMAGE", imageHash: ctx.image.hash, scaleMode: "FILL" }];
    else if (ctx.hasMedia) await media.setFillStyleIdAsync(ctx.styles.color("Media placeholder", "#E5E7EB").id);
    else await media.setFillStyleIdAsync(ctx.styles.color("Accent", ctx.slide.accent || DEFAULT_ACCENT).id);
    if (spec.panel === "scrim") {
      // No panel: a wash of the background colour, solid under most of the copy and gone before the middle of the slide.
      const node = figma.createRectangle(); pin(node); node.name = "Wash"; mark(node, "role", "wash");
      const width = spec.wash ? spec.wash.width : 800; node.resize(width, 1350); node.x = spec.side === "right" ? 1080 - width : 0; node.y = 0;
      node.fills = [wash(ctx.slide.background, spec.side, spec.wash ? spec.wash.stops : [[0, 1], [0.55, 1], [0.685, 0.8], [1, 0]])];
      return;
    }
    if (!spec.path) return;
    // Vector paths are local to the node, so the outline is moved to start at x = 0 and the node is placed at its left edge.
    let left = 1080, at = 0;
    for (const command of spec.path) {
      if (command[0] === "Q") { left = Math.min(left, command[3], 0.25 * at + 0.5 * command[1] + 0.25 * command[3]); at = command[3]; }
      else if (command[0] === "C") { for (let n = 1; n <= 12; n++) { const t = n / 12, u = 1 - t; left = Math.min(left, u * u * u * at + 3 * u * u * t * command[1] + 3 * u * t * t * command[3] + t * t * t * command[5]); } at = command[5]; }
      else if (command.length === 3) { left = Math.min(left, command[1]); at = command[1]; }
    }
    left = Math.floor(left);
    const panel = figma.createVector(); pin(panel); panel.name = "Panel"; mark(panel, "role", "panel");
    panel.vectorPaths = [{ windingRule: "NONZERO", data: spec.path.map(command => command.map((value, i) => typeof value === "number" && i % 2 === 1 ? value - left : value).join(" ")).join(" ") }];
    panel.x = left; panel.y = 0; panel.strokes = [];
    await panel.setFillStyleIdAsync(ctx.styles.color("Background", ctx.slide.background).id);
    if (spec.shade) {
      // The same outline again with the soft tone fading up it, so the gradient follows the panel's curve.
      const tone = figma.createVector(); pin(tone); tone.name = "Panel shade"; mark(tone, "role", "shade");
      // Maple fades the tone over the slide's whole height. A panel that ends above the bottom edge (the corner sweep) is a shorter
      // layer, so its gradient ends at the strength the tone has reached at that height, not at full strength.
      const reach = spec.path.reduce((low, command) => Math.max(low, command.length > 1 ? command[command.length - 1] : 0), 0) / 1350, from = 1 - reach, all = MapleDeck.SHADE.stops;
      const at = distance => { for (let n = 1; n < all.length; n++) if (distance <= all[n][0]) return all[n - 1][1] + (all[n][1] - all[n - 1][1]) * (distance - all[n - 1][0]) / (all[n][0] - all[n - 1][0]); return all[all.length - 1][1]; };
      tone.vectorPaths = panel.vectorPaths; tone.x = left; tone.y = 0; tone.strokes = [];
      tone.fills = [wash(spec.shade, "bottom", [[0, at(from)]].concat(all.filter(stop => stop[0] > from).map(stop => [(stop[0] - from) / reach, stop[1]])))];
    }
  }

  async function importDeck(json, target) {
    const deck = MapleDeck.parseDeck(json), branded = deck.slides.every(slide => slide.brand !== undefined);
    try { await figma.loadFontAsync({ family: "Inter", style: "Regular" }); await figma.loadFontAsync({ family: "Inter", style: "Bold" }); }
    catch (error) { throw new Error("Inter Regular and Bold could not load. Enable these fonts in Figma and retry."); }
    // Every layout newer than the original six sets its name, headline or figure in the heaviest cut.
    if (deck.slides.some(slide => slide.font !== "serif" && MapleDeck.LAYOUTS.indexOf(slide.layout) > 5)) {
      try { await figma.loadFontAsync({ family: "Inter", style: "Extra Bold" }); }
      catch (error) { throw new Error("Inter Extra Bold could not load. Enable this font in Figma and retry."); }
    }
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
      page.name = `${deck.title} · ${branded ? "" : "Maple "}r${deck.revision}`;
    }
    const styles = await styleRegistry(branded ? "Carousel" : "Maple"), frames = [];
    try {
      if (!onCurrent) await figma.setCurrentPageAsync(page);
      for (let i = 0; i < deck.slides.length; i++) {
        const slide = deck.slides[i], video = slide.type === "video";
        const hasMedia = !!slide.assetId || !!slide.embeddedImage, layout = MapleDeck.builtLayout(slide), spec = MapleDeck.blueprint(layout, hasMedia, slide, i, deck.slides);
        const plan = layout ? MapleDeck.layoutGeometry(layout, hasMedia) : {}, columns = plan.columns ? MapleDeck.compareColumns(slide.body) : null;
        const frame = figma.createFrame(); page.appendChild(frame); frames.push(frame);
        const title = (slide.heading || slide.id).replace(/[\/\n]+/g, " ").slice(0, 48);
        frame.name = `${String(i+1).padStart(2,"0")} · ${slide.layout ? slide.layout[0].toUpperCase() + slide.layout.slice(1) + " · " : ""}${title}${video ? " · VIDEO POSTER" : ""}`;
        auto(frame, spec); frame.primaryAxisSizingMode = "FIXED"; frame.counterAxisSizingMode = "FIXED";
        frame.resize(deck.width, deck.height); frame.x = i * 1160; frame.y = top; frame.clipsContent = true;
        await frame.setFillStyleIdAsync(styles.color("Background", slide.background).id);
        const metadata = Object.assign({}, slide);
        delete metadata.embeddedImage;
        mark(frame, "deck", JSON.stringify({ deckId: deck.deckId, revision: deck.revision, slides: deck.slides.length, slide: metadata }));
        const ctx = { slide, index: i, image: images[i], images, hasMedia, styles, family: slide.font === "serif" ? "Georgia" : "Inter", values: {
          heading: slide.heading, body: columns ? columns[0].text : slide.body, brand: slide.brand === undefined ? "MAPLE STUDIOS" : slide.brand, index: String(i+1).padStart(2,"0"),
          "body-right": columns ? columns[1].text : "", "compare-label-0": columns ? columns[0].label : "", "compare-label-1": columns ? columns[1].label : "",
          spec: slide.spec || "", button: slide.button || "", mark: "\u201C",
          footer: slide.footer !== undefined ? slide.footer : slide.brand !== undefined ? slide.brand : DEFAULT_FOOTER,
          label: `${i+1} / ${deck.slides.length}${video && !slide.layout ? " · VIDEO POSTER ONLY" : ""}`,
          placeholder: video ? (slide.brand === undefined ? "VIDEO POSTER\nOriginal video stays in Maple" : "VIDEO POSTER\nPlace the original video here") : "IMAGE PLACEHOLDER\nPlace your downloaded asset here",
        } };
        if (spec.backdrop) await backdrop(spec.backdrop, frame, ctx);
        if (spec.shade) pinShade(frame, spec.shade);
        for (const child of spec.children) await build(child, frame, ctx);
      }
      page.selection = frames;
      figma.viewport.scrollAndZoomIntoView(frames);
      return `Imported ${deck.slides.length} editable auto-layout frames ${onCurrent ? "below the existing content of this page" : "on a new revision page"}. ${styles.summary()} Export returns text, colors, footer, spec line, button label and order; layout, media and effects stay in Figma.`;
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
      const accents = layers("accent").map(node => { try { return hex(node.fills); } catch (error) { return ""; } });
      // Maple keeps one text colour per slide. Two layouts set one line in the accent colour: the benefit line of a
      // full-bleed slide and the figure of a big-number slide. That line may be the text colour or the accent, nothing else.
      // On the closing keyword the heading sits in a pill and takes its colour from it, so the slide's text colour is read from the body.
      const bleed = MapleDeck.BLEED.includes(slide.layout), figure = slide.layout === "stat", pill = slide.layout === "keyword", base = figure || pill ? texts[1] : texts[0], other = figure || pill ? texts[0] : texts[1];
      const accentNow = [(slide.accent || DEFAULT_ACCENT).toLowerCase()].concat(accents.filter(Boolean));
      if (pill) MapleDeck.assert(typeof other.color === "string", "Use one solid fill for the keyword.");
      else if (bleed || figure) MapleDeck.assert(other.color === base.color || accentNow.includes(other.color), `Slide ${position + 1}: set the ${other.role} in the text colour or the accent colour; Maple supports one text colour and one accent per slide.`);
      else MapleDeck.assert(texts[0].color === texts[1].color, "Use the same solid heading and body color; Maple currently supports one text color per slide.");
      // A layer of the slide's own optional copy (spec line, button label, comparison column). Missing means the designer removed it.
      const single = (role, max, label) => {
        const matches = layers(role).filter(node => node.type === "TEXT");
        MapleDeck.assert(matches.length <= 1, `Slide ${position + 1}: keep one ${label} layer.`);
        if (!matches.length) return null;
        MapleDeck.assert(matches[0].characters.length <= max && !/[\r\n\t]/.test(max > 100 ? "" : matches[0].characters), `Slide ${position + 1} ${label} is too long for Maple or spans several lines.`);
        MapleDeck.assert(hex(matches[0].fills) === base.color || accentNow.includes(hex(matches[0].fills)) || role === "button", `Slide ${position + 1}: set the ${label} in the text colour or the accent colour.`);
        return matches[0].characters;
      };
      let body = texts[1].text;
      if (slide.layout === "compare" && layers("body-right").length) {
        // The two columns return as one body: label, text, a blank line, then the second column.
        const column = (label, text) => [single(label, 160, "column label") || "", text || ""].filter(Boolean).join("\n");
        body = [column("compare-label-0", texts[1].text), column("compare-label-1", single("body-right", 800, "right column"))].filter(Boolean).join("\n\n");
        MapleDeck.assert(body.length <= 800, `Slide ${position + 1} comparison is too long for Maple (800 characters).`);
      }
      // visualPrompt is left out: Maple keeps its own copy, and returning it could push a long deck past Maple's 100 KB return limit.
      const result = { slideId:slide.id, nodeId:frame.id, type:slide.type, heading:texts[0].text, body,
        background:keep(slide.background, hex(frame.fills)), textColor:keep(slide.textColor, base.color), locked:slide.locked, texts, posterOnly:slide.type === "video" };
      if (slide.assetId !== undefined) result.assetId = slide.assetId;
      for (const key of ["layout", "accent", "font", "footer", "panelShape", "accentStyle", "headingCase", "surface"]) if (slide[key] !== undefined) result[key] = slide[key];
      for (const entry of bleed ? [["spec", 80, "spec line"], ["button", 32, "button label"]] : slide.layout === "cta" ? [["button", 32, "button label"]] : []) {
        const value = single(entry[0], entry[1], entry[2]);
        // An emptied or deleted layer clears the line in Maple; an untouched slide returns what it was sent.
        if (value !== null ? value !== "" || slide[entry[0]] !== undefined : slide[entry[0]] !== undefined) result[entry[0]] = value === null ? "" : value;
      }
      // Accent and footer follow the layers when they can be read unambiguously; otherwise Maple keeps its own value.
      if (accents.length && accents.every(value => value && value === accents[0])) {
        if (slide.accent !== undefined || accents[0] !== DEFAULT_ACCENT.toLowerCase()) result.accent = keep(slide.accent, accents[0]);
      } else if (accents.length) notes.push(`Slide ${position + 1}: accent layers use different or unsupported fills, so Maple keeps its accent color.`);
      const footers = layers("footer").filter(node => node.type === "TEXT");
      if (footers.length === 1) {
        MapleDeck.assert(footers[0].characters.length <= 60, `Slide ${position + 1} footer is too long for Maple (60 characters).`);
        if (slide.footer !== undefined || footers[0].characters !== (slide.brand !== undefined ? slide.brand : DEFAULT_FOOTER)) result.footer = footers[0].characters;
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
