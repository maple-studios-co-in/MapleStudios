/* No build step: this file runs directly in the Figma Plugin sandbox. */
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
/** Portable geometry and conservative copy validation used before completion and by canvas. */
const box = (x, y, width, height, size = 0) => ({ x, y, width, height, size });
function layoutGeometry(layout, hasMedia) {
  if (!layout) return {
    heading: box(72, hasMedia ? 80 : 200, 936, hasMedia ? 260 : 400, 72),
    body: box(72, hasMedia ? 990 : 690, 936, hasMedia ? 285 : 500, 38),
    ...(hasMedia ? { media: box(72, 380, 936, 570) } : {}),
  };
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

  return { validateDeck, parseDeck, decodeImage, fileKey, assert, layoutGeometry };
})();

if (typeof figma !== "undefined") {
  figma.showUI(__html__, { width: 420, height: 490, themeColors: true });
  const tag = "maple-content-v1";
  const paint = hex => ({ type: "SOLID", color: { r: parseInt(hex.slice(1,3),16)/255, g: parseInt(hex.slice(3,5),16)/255, b: parseInt(hex.slice(5,7),16)/255 } });
  const hex = fills => {
    MapleDeck.assert(Array.isArray(fills) && fills.length === 1 && fills[0].type === "SOLID" && fills[0].visible !== false && (fills[0].opacity === undefined || fills[0].opacity === 1), "Use one opaque solid fill for supported text and background colors.");
    return "#" + [fills[0].color.r, fills[0].color.g, fills[0].color.b].map(c => Math.round(c*255).toString(16).padStart(2,"0")).join("");
  };
  async function importDeck(json) {
    const deck = MapleDeck.parseDeck(json);
    try { await figma.loadFontAsync({ family: "Inter", style: "Regular" }); await figma.loadFontAsync({ family: "Inter", style: "Bold" }); }
    catch { throw new Error("Inter Regular and Bold could not load. Enable these fonts in Figma and retry."); }
    if (deck.slides.some(slide => slide.font === "serif")) {
      try { await figma.loadFontAsync({ family: "Georgia", style: "Regular" }); await figma.loadFontAsync({ family: "Georgia", style: "Bold" }); }
      catch { throw new Error("Georgia Regular and Bold could not load. Enable these fonts in Figma and retry."); }
    }
    // Validate/decode every embedded image before creating the revision page.
    const images = [];
    for (const slide of deck.slides) {
      const image = slide.embeddedImage ? figma.createImage(MapleDeck.decodeImage(slide.embeddedImage)) : null;
      if (image) { const size = await image.getSizeAsync(); MapleDeck.assert(size.width <= 4096 && size.height <= 4096, "Embedded images must be at most 4096×4096 pixels."); }
      images.push(image);
    }
    const previousPage = figma.currentPage;
    const page = figma.createPage(); page.name = `${deck.title} · Maple r${deck.revision}`;
    try {
      await figma.setCurrentPageAsync(page);
      for (let i = 0; i < deck.slides.length; i++) {
        const slide = deck.slides[i], frame = figma.createFrame(); page.appendChild(frame);
        frame.name = `${String(i+1).padStart(2,"0")} · ${slide.heading || slide.id}${slide.type === "video" ? " · VIDEO POSTER" : ""}`;
        frame.resize(deck.width, deck.height); frame.x = i * 1160; frame.y = 0; frame.fills = [paint(slide.background)]; frame.clipsContent = true;
        const metadata = { ...slide };
        delete metadata.embeddedImage;
        frame.setPluginData(tag, JSON.stringify({ deckId: deck.deckId, revision: deck.revision, slide: metadata }));
        function text(role, value, y, maxHeight, fontSize, style, x = 80, width = 920) {
          const node = figma.createText(); frame.appendChild(node); node.name = role; node.setPluginData("maple-role", role);
          node.fontName = { family: slide.font === "serif" ? "Georgia" : "Inter", style }; node.fontSize = fontSize; node.characters = value;
          node.fills = [paint(slide.textColor)]; node.x = x; node.y = y; node.resize(width, 10); node.textAutoResize = "HEIGHT";
          const minimum = role === "heading" ? 36 : role === "footer" ? 16 : 24;
          while (node.height > maxHeight && node.fontSize > minimum) node.fontSize -= 1;
          MapleDeck.assert(node.height <= maxHeight, `Slide ${i+1} ${role} is too long for this template. Shorten the text in Maple and download again.`);
          return node;
        }
        const plan = slide.layout ? MapleDeck.layoutGeometry(slide.layout, !!slide.assetId || !!slide.embeddedImage) : {
          heading: { x:80, y:80, width:920, height:230, size:64 }, body: { x:80, y:340, width:920, height:310, size:34 }, media: { x:80, y:700, width:920, height:510 }
        };
        text("heading", slide.heading, plan.heading.y, plan.heading.height, plan.heading.size, "Bold", plan.heading.x, plan.heading.width);
        text("body", slide.body, plan.body.y, plan.body.height, plan.body.size, "Regular", plan.body.x, plan.body.width);
        if (plan.media) {
          const area = plan.media;
          const media = figma.createRectangle(); frame.appendChild(media); media.name = slide.type === "video" ? "Video poster — original clip stays in Maple" : "Image";
          media.x = area.x; media.y = area.y; media.resize(area.width, area.height); media.cornerRadius = 0;
          media.fills = images[i] ? [{ type: "IMAGE", imageHash: images[i].hash, scaleMode: "FIT" }] : [paint("#e5e7eb")];
          if (!images[i]) {
            const note = text("placeholder", slide.type === "video" ? "VIDEO POSTER\nOriginal video stays in Maple" : "IMAGE PLACEHOLDER\nPlace your downloaded asset here", area.y + area.height / 2 - 50, 180, 28, "Regular", area.x + 20, area.width - 40);
            note.fills = [paint("#374151")];
          }
        }
        if (slide.layout) {
          const rule = figma.createRectangle(); frame.appendChild(rule); rule.name = "Maple accent";
          rule.x = 72; rule.y = 170; rule.resize(slide.layout === "cover" ? 180 : 72, 8); rule.fills = [paint(slide.accent || "#B75B77")];
          text("brand", "MAPLE STUDIOS", 72, 40, 24, "Bold", 72, 936);
          text("footer", slide.footer === undefined ? "Maple Studios" : slide.footer, 1270, 60, 24, "Regular", 72, 790);
        }
        const footer = text("label", `${i+1} / ${deck.slides.length}${slide.type === "video" && !slide.layout ? " · VIDEO POSTER ONLY" : ""}`, slide.layout ? 1280 : 1250, 50, 24, "Regular", slide.layout ? 900 : 80, slide.layout ? 140 : 920);
        footer.opacity = 0.7;
      }
      page.selection = page.children.filter(node => node.type === "FRAME");
      figma.viewport.scrollAndZoomIntoView(page.selection);
      return `Imported ${deck.slides.length} editable frames on a new revision page. Export only supported text and solid colors; media and effects stay separate.`;
    } catch (error) {
      await figma.setCurrentPageAsync(previousPage); page.remove(); throw error;
    }
  }
  function exportFrames(file) {
    const fileKey = MapleDeck.fileKey(file);
    const selected = figma.currentPage.selection;
    MapleDeck.assert(selected.length >= 2 && selected.length <= 10, "Select all 2–10 Maple slide frames to export.");
    const ids = new Set(); let deckId, revision;
    // Canvas order determines carousel order, independent of selection click order.
    const ordered = [...selected].sort((a,b) => a.x - b.x || a.y - b.y);
    const frames = ordered.map(frame => {
      MapleDeck.assert(frame.type === "FRAME" && frame.getPluginData(tag), "Select only frames imported by Maple Content.");
      MapleDeck.assert(frame.width === 1080 && frame.height === 1350, "Keep slide frames at 1080×1350.");
      const meta = JSON.parse(frame.getPluginData(tag));
      MapleDeck.validateDeck({ schemaVersion:1, deckId:meta.deckId, revision:meta.revision, title:"Metadata validation", width:1080, height:1350, slides:[meta.slide, {...meta.slide,id:meta.slide.id === "__validation_peer__" ? "__other_peer__" : "__validation_peer__"}] });
      if (deckId === undefined) { deckId = meta.deckId; revision = meta.revision; }
      MapleDeck.assert(meta.deckId === deckId && meta.revision === revision, "Select frames from one deck and one baseline revision.");
      MapleDeck.assert(!ids.has(meta.slide.id), "Duplicate slide IDs selected. Select one frame per slide."); ids.add(meta.slide.id);
      const texts = ["heading", "body"].map(role => {
        const matches = frame.children.filter(node => node.type === "TEXT" && node.getPluginData("maple-role") === role);
        MapleDeck.assert(matches.length === 1, `Keep exactly one native ${role} text layer in each frame.`);
        const node = matches[0];
        MapleDeck.assert(typeof node.fontSize === "number" && typeof node.fontName === "object", "Mixed font styles are not supported by this manifest.");
        MapleDeck.assert(node.characters.length <= (role === "heading" ? 160 : 800), `${role} text is too long for Maple.`);
        return { role, nodeId:node.id, text:node.characters, x:node.x, y:node.y, width:node.width, height:node.height, fontSize:node.fontSize, fontFamily:node.fontName.family, fontStyle:node.fontName.style, color:hex(node.fills) };
      });
      MapleDeck.assert(texts[0].color === texts[1].color, "Use the same solid heading and body color; Maple currently supports one text color per slide.");
      const result = { slideId:meta.slide.id, nodeId:frame.id, type:meta.slide.type, heading:texts[0].text, body:texts[1].text, visualPrompt:meta.slide.visualPrompt,
        background:hex(frame.fills), textColor:texts[0].color, locked:meta.slide.locked, texts, posterOnly:meta.slide.type === "video" };
      if (meta.slide.assetId !== undefined) result.assetId = meta.slide.assetId;
      for (const key of ["layout", "accent", "font", "footer"]) if (meta.slide[key] !== undefined) result[key] = meta.slide[key];
      return result;
    });
    return { schemaVersion:1, deckId, revision, fileKey, frames };
  }
  let busy = false;
  figma.ui.onmessage = async message => {
    if (busy) return;
    busy = true;
    try {
      MapleDeck.assert(message && (message.type === "import" || message.type === "export"), "Unsupported plugin action.");
      if (message.type === "import") figma.ui.postMessage({ type:"status", text:await importDeck(message.json) });
      else figma.ui.postMessage({ type:"manifest", manifest:exportFrames(message.fileKey) });
    } catch (error) { figma.ui.postMessage({ type:"error", text:error instanceof Error ? error.message : "The operation failed. Check your deck and selection." }); }
    finally { busy = false; }
  };
}
