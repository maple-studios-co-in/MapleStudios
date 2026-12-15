import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const context = vm.createContext({ Uint8Array });
vm.runInContext(readFileSync(new URL("./code.js", import.meta.url), "utf8"), context);
const api = vm.runInContext("MapleDeck", context);
const sample = () => ({ schemaVersion: 1, deckId: "deck-1", revision: 4, title: "Studio story", width: 1080, height: 1350,
  slides: ["first", "second"].map(id => ({ id, type: "image", heading: "Heading", body: "Body", visualPrompt: "Calm studio", background: "#ffffff", textColor: "#112233", locked: false })) });

test("validates mixed slides and retains remote URLs only as inert metadata", () => {
  const deck = sample(); deck.slides[1].type = "video"; deck.slides[1].assetUrl = "https://example.org/private-clip.mp4";
  assert.equal(api.validateDeck(deck).slides[1].assetUrl, deck.slides[1].assetUrl);
});

test("rejects unknown fields, code, wrong versions, dimensions, duplicate IDs and excess slides", () => {
  const mutations = [d => d.schemaVersion = 2, d => d.script = "alert(1)", d => d.slides[0].effects = [], d => d.width = 999,
    d => d.revision = -1, d => d.revision = 0.5, d => d.slides[1].id = "first", d => d.slides = [d.slides[0]],
    d => d.slides = Array.from({length: 11}, (_, i) => ({ ...d.slides[0], id: String(i) })), d => d.slides[0].type = "html",
    d => d.slides[0].background = "javascript:bad", d => d.slides[0].locked = "false", d => d.slides[0].body = "x".repeat(801),
    d => d.slides[0].assetUrl = "javascript:alert(1)", d => d.slides[0].assetUrl = "https://user:password@example.org/image.jpg"];
  for (const mutate of mutations) { const deck = sample(); mutate(deck); assert.throws(() => api.validateDeck(deck)); }
});

test("accepts only bounded embedded PNG/JPEG bytes and never SVG or video data", () => {
  const deck = sample();
  deck.slides[0].embeddedImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5E8AAAAASUVORK5CYII=";
  assert.equal(api.validateDeck(deck).slides[0].embeddedImage, deck.slides[0].embeddedImage);
  for (const data of ["data:image/svg+xml;base64,PHN2Zz4=", "data:video/mp4;base64,AAAA", "data:image/png;base64,YWJj", "data:image/jpeg;base64," + "A".repeat(3 * 1024 * 1024)]) {
    deck.slides[0].embeddedImage = data;
    assert.throws(() => api.validateDeck(deck));
  }
});

test("parses a bounded JSON document and rejects an oversized payload before parsing", () => {
  assert.equal(api.parseDeck(JSON.stringify(sample())).deckId, "deck-1");
  assert.throws(() => api.parseDeck(" ".repeat(12 * 1024 * 1024 + 1)), /12 MiB/);
  assert.throws(() => api.parseDeck('{"schemaVersion":1,"__proto__":{"admin":true}}'), /unsupported fields/);
});

test("accepts only a Figma Design file URL or simple key as unverified provenance", () => {
  assert.equal(api.fileKey("https://www.figma.com/design/Abc123Example/Company-file?node-id=1-2"), "Abc123Example");
  assert.equal(api.fileKey("Abc123Example"), "Abc123Example");
  for (const input of ["https://evil.example/design/Abc123Example", "https://figma.com.evil.example/file/Abc123Example", "https://user@figma.com/file/Abc123Example", "javascript:bad", ""]) assert.throws(() => api.fileKey(input));
});

test("accepts bounded layout metadata and rejects unsupported design instructions", () => {
  const deck = sample();
  Object.assign(deck.slides[0], { layout: "quote", accent: "#B75B77", font: "serif", footer: "Maple Studios" });
  assert.equal(api.validateDeck(deck).slides[0].layout, "quote");
  for (const bad of [{ layout: "html" }, { accent: "red" }, { font: "remote" }, { footer: "x".repeat(61) }]) {
    assert.throws(() => api.validateDeck({ ...deck, slides: [{ ...deck.slides[0], ...bad }, deck.slides[1]] }));
  }
});

test("plugin layout boxes match the production renderer geometry", async () => {
  const { layoutGeometry } = await import("../../shared/carousel-layout.mjs");
  const shared = await import("../../shared/carousel-layout.mjs"), plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(api.LAYOUTS), shared.layoutIds); assert.deepEqual(plain(api.BLEED), shared.layoutIds.filter(shared.isBleedLayout));
  for (const layout of shared.layoutIds) {
    for (const media of [true, false]) assert.deepEqual(plain(api.layoutGeometry(layout, media)), layoutGeometry(layout, media), `${layout} ${media}`);
  }
  // The helpers the new layouts depend on are copies too: panel outlines, list items, comparison columns and accent rules.
  for (const side of ["left", "right"]) for (const shape of [...shared.panelShapes, undefined]) assert.deepEqual(plain(api.sidePanelPath(side, shape)), shared.sidePanelPath(side, shape));
  assert.deepEqual(plain(api.cornerPanelPath()), shared.cornerPanelPath()); assert.deepEqual(plain(api.BUTTON), shared.BUTTON);
  assert.deepEqual(plain(api.COLLAGE), shared.COLLAGE); assert.deepEqual(plain(api.PILL), shared.PILL); assert.deepEqual(plain(api.SHADE), shared.SHADE);
  // The soft panel's tone is the same rule: a little of the accent, or away from the text colour, or none.
  for (const [background, textColor, accent, accentStyle] of [["#F5E8EC", "#321F2B", "#8D425F", "both"], ["#F7F4EF", "#1B1B1F", "#C2410C", "both"], ["#0D0B1E", "#F2F0FF", "#3DF2C4", "both"], ["#FFFFFF", "#14213D", "#1F5FBF", "button"], ["#14110F", "#F3EDE2", "#C9A45C", "benefit"], ["#FFFFFF", "#767676", "#767676", "both"], ["#1B2CC1", "#FFFFFF", undefined, undefined]])
    for (const surface of ["soft", undefined]) { const slide = { background, textColor, accent, accentStyle, surface }; assert.equal(api.panelShade(slide), shared.panelShade(slide), `${background} ${surface}`); }
  for (const body of ["1. One\n2) Two\n- Three\n\n• Four", "", "Plain line"]) assert.deepEqual(plain(api.listItems(body)), shared.listItems(body));
  for (const body of ["Before\nA\nB\n\nAfter\nC", "A\nB\nC", "Only", "", "A\n\nB\n\nC"]) assert.deepEqual(plain(api.compareColumns(body)), shared.compareColumns(body));
  for (const slide of [{ background: "#FFFFFF", textColor: "#111111", accent: "#B75B77" }, { background: "#111111", textColor: "#FFFFFF", accent: "#FFE08A", accentStyle: "benefit" }, { background: "#FAF8F5", textColor: "#231F20", accent: "#D9D0C5", accentStyle: "button" }, { background: "#FFFFFF", textColor: "#111111" }])
    assert.deepEqual(plain(api.slideColors(slide)), shared.slideColors(slide));
});

// A minimal auto-layout pass over the plugin's own blueprint, with every text layer at its
// tallest allowed height. It proves the structure, not Figma's renderer.
function arrange(spec, x, y, width, height, leaves, label) {
  const inner = { x: x + spec.padding[3], y: y + spec.padding[0], width: width - spec.padding[1] - spec.padding[3], height: height - spec.padding[0] - spec.padding[2] };
  const vertical = spec.direction === "VERTICAL";
  const natural = child => {
    if (child.kind === "text") return { width: child.width === "hug" ? child.estimate : child.width, height: child.maxHeight, fillWidth: child.fill, fillHeight: false };
    if (child.kind === "stack") { const size = measure(child); return { width: size.width, height: size.height, fillWidth: child.width === "fill", fillHeight: child.height === "fill" }; }
    return { width: child.width === "fill" ? 0 : child.width, height: child.height === "fill" ? 0 : child.height, fillWidth: child.width === "fill", fillHeight: child.height === "fill" };
  };
  // A hidden layer takes no room in auto layout.
  spec = { ...spec, children: spec.children.filter(child => !child.hidden) };
  const sizes = spec.children.map(natural);
  const main = size => vertical ? size.height : size.width, grows = size => vertical ? size.fillHeight : size.fillWidth;
  const used = sizes.reduce((sum, size) => sum + (grows(size) ? 0 : main(size)), 0) + spec.gap * (spec.children.length - 1);
  const free = (vertical ? inner.height : inner.width) - used, growing = sizes.filter(grows).length;
  assert.ok(free >= 0, `${label}: ${spec.name} overflows by ${-free}px`);
  let cursor = (vertical ? inner.y : inner.x) + (growing ? 0 : spec.justify === "CENTER" ? free / 2 : spec.justify === "MAX" ? free : 0);
  const between = !growing && spec.justify === "SPACE_BETWEEN" && spec.children.length > 1 ? free / (spec.children.length - 1) : 0;
  spec.children.forEach((child, i) => {
    const size = sizes[i], along = grows(size) ? free / growing : main(size);
    const crossFill = vertical ? size.fillWidth : size.fillHeight, crossSpace = vertical ? inner.width : inner.height;
    const across = crossFill ? crossSpace : vertical ? size.width : size.height;
    assert.ok(across <= crossSpace, `${label}: ${child.name} is wider than ${spec.name}`);
    const offset = crossFill || spec.align === "MIN" ? 0 : spec.align === "CENTER" ? (crossSpace - across) / 2 : crossSpace - across;
    const rect = vertical ? { x: inner.x + offset, y: cursor, width: across, height: along } : { x: cursor, y: inner.y + offset, width: along, height: across };
    if (child.kind === "stack") arrange(child, rect.x, rect.y, rect.width, rect.height, leaves, label);
    else leaves.push({ ...rect, spec: child });
    cursor += along + spec.gap + between;
  });
  return leaves;
}
function measure(spec) {
  const vertical = spec.direction === "VERTICAL";
  const sizes = spec.children.filter(child => !child.hidden).map(child => child.kind === "stack" ? measure(child) : { width: typeof child.width === "number" ? child.width : child.width === "hug" ? child.estimate : 0, height: child.kind === "text" ? child.maxHeight : typeof child.height === "number" ? child.height : 0 });
  const sum = key => sizes.reduce((total, size) => total + size[key], 0) + spec.gap * (sizes.length - 1), max = key => Math.max(0, ...sizes.map(size => size[key]));
  return { width: typeof spec.width === "number" ? spec.width : (vertical ? max("width") : sum("width")) + spec.padding[1] + spec.padding[3],
    height: typeof spec.height === "number" ? spec.height : (vertical ? sum("height") : max("height")) + spec.padding[0] + spec.padding[2] };
}
test("every blueprint keeps worst-case copy inside the safe margins and follows Maple's copy boxes", () => {
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) {
    for (const media of [false, true]) {
      const label = `${layout ?? "legacy"} ${media ? "with media" : "typographic"}`, spec = api.blueprint(layout, media);
      assert.equal(spec.width, 1080); assert.equal(spec.height, 1350);
      const leaves = arrange(spec, 0, 0, 1080, 1350, [], label);
      for (const leaf of leaves) {
        assert.ok(leaf.x >= api.SAFE.x && leaf.x + leaf.width <= 1080 - api.SAFE.x, `${label}: ${leaf.spec.name} leaves the side margins`);
        assert.ok(leaf.y >= api.SAFE.top && leaf.y + leaf.height <= 1350 - api.SAFE.bottom, `${label}: ${leaf.spec.name} leaves the top or bottom margin`);
        // A layer that fills its container must be exactly as wide as the box its copy was fitted to.
        if (leaf.spec.kind === "text" && leaf.spec.fill) assert.equal(leaf.width, leaf.spec.width, `${label}: ${leaf.spec.name} fill width`);
      }
      if (!layout) continue;
      const plan = api.layoutGeometry(layout, media);
      for (const role of ["heading", "body"]) {
        const found = leaves.filter(leaf => leaf.spec.role === role);
        assert.equal(found.length, 1, `${label}: one ${role}`);
        assert.deepEqual([found[0].spec.width, found[0].spec.maxHeight, found[0].spec.size], [plan[role].width, plan[role].height, plan[role].size], `${label}: ${role}`);
      }
      const mediaLeaf = leaves.find(leaf => leaf.spec.kind === "media");
      assert.equal(!!mediaLeaf, !!plan.media, label);
      if (mediaLeaf) assert.deepEqual([mediaLeaf.width, mediaLeaf.height], [plan.media.width, plan.media.height], label);
    }
  }
});

test("the new layouts keep worst-case copy inside the slide and follow Maple's copy boxes", () => {
  const slide = { background: "#FBF0F3", textColor: "#48232E", accent: "#8D425F", spec: "Spec", button: "Button" };
  for (const layout of api.LAYOUTS.slice(6, 19)) {
    const bleed = api.BLEED.includes(layout), spec = api.blueprint(layout, bleed, slide, 0), plan = api.layoutGeometry(layout, bleed);
    assert.equal(spec.width, 1080); assert.equal(spec.height, 1350);
    // arrange() fails if any stack overflows with every text layer at its tallest.
    const leaves = arrange(spec, 0, 0, 1080, 1350, [], layout);
    // Every layout newer than the original six has 64px margins and no header or footer.
    const margin = { x: 64, top: 64, bottom: 64 };
    for (const leaf of leaves.filter(leaf => leaf.spec.kind === "text")) {
      assert.ok(leaf.x >= margin.x && leaf.x + leaf.width <= 1080 - margin.x, `${layout}: ${leaf.spec.name} leaves the side margins`);
      assert.ok(leaf.y >= margin.top && leaf.y + leaf.height <= 1350 - margin.bottom, `${layout}: ${leaf.spec.name} leaves the top or bottom margin`);
      if (leaf.spec.fill) assert.equal(leaf.width, leaf.spec.width, `${layout}: ${leaf.spec.name} fill width`);
    }
    const one = role => { const found = leaves.filter(leaf => leaf.spec.role === role); assert.equal(found.length, 1, `${layout}: one ${role}`); return found[0]; };
    assert.deepEqual([one("heading").spec.width, one("heading").spec.maxHeight, one("heading").spec.size], [plan.heading.width, plan.heading.height, plan.heading.size], layout);
    assert.equal(one("body").spec.width, plan.body.width, layout); assert.equal(one("body").spec.size, plan.body.size, layout);
    if (bleed) {
      // Display type steps down to the same smallest size Maple's renderer allows, and no header or footer is built.
      assert.deepEqual([one("heading").spec.type, one("heading").spec.minimum, one("body").spec.minimum], ["Display", plan.heading.min, plan.body.min], layout);
      assert.deepEqual([one("spec").spec.width, one("spec").spec.maxHeight, one("spec").spec.size], [plan.spec.width, plan.spec.height, plan.spec.size], layout);
      assert.equal(one("button").spec.size, api.BUTTON.size, layout); assert.equal(leaves.filter(leaf => leaf.spec.kind === "arrow").length, 1, layout);
      assert.equal(leaves.filter(leaf => ["brand", "index", "footer", "label"].includes(leaf.spec.role)).length, 0, layout);
      // The copy column sits where Maple's renderer puts it: left, right or full width.
      assert.equal(one("heading").x, plan.heading.x, layout);
      const backdrop = JSON.parse(JSON.stringify(spec.backdrop));
      if (plan.panel === "side") assert.deepEqual(backdrop, { panel: "side", path: JSON.parse(JSON.stringify(api.sidePanelPath(plan.side, "curve"))) });
      else if (plan.panel === "corner") assert.deepEqual(backdrop, { panel: "corner", path: JSON.parse(JSON.stringify(api.cornerPanelPath())) });
      else if (plan.panel === "scrim") assert.deepEqual(backdrop, { panel: "scrim", side: plan.side });
      else assert.deepEqual(backdrop, { panel: "none" });
      // Without a spec line or a button the layers are simply absent.
      const bare = arrange(api.blueprint(layout, true, {}), 0, 0, 1080, 1350, [], layout);
      assert.equal(bare.filter(leaf => leaf.spec.role === "spec" || leaf.spec.role === "button" || leaf.spec.kind === "arrow").length, 0);
    } else {
      assert.equal(spec.backdrop, undefined);
      assert.equal(leaves.filter(leaf => ["brand", "index", "label"].includes(leaf.spec.role)).length, 0, layout);
      // One brand line on the headline that opens a deck and on the closing call; none elsewhere, and none on a headline inside a deck.
      assert.equal(leaves.filter(leaf => leaf.spec.role === "footer").length, plan.poster.brand ? 1 : 0, layout);
      if (layout === "headline") assert.equal(arrange(api.blueprint(layout, false, slide, 3), 0, 0, 1080, 1350, [], layout).filter(leaf => leaf.spec.role === "footer").length, 0);
      if (layout === "cta") { assert.equal(one("button").spec.size, api.BUTTON.size); assert.equal(one("heading").spec.align, "CENTER"); assert.equal(arrange(api.blueprint(layout, false, {}, 0), 0, 0, 1080, 1350, [], layout).filter(leaf => leaf.spec.role === "button").length, 0); }
    }
    if (layout === "compare") { assert.equal(one("body").x, plan.columns[0].x); assert.equal(one("body-right").x, plan.columns[1].x); assert.equal(leaves.find(leaf => leaf.spec.name === "Accent bar").x, plan.divider.x); }
    if (layout === "list") assert.equal(one("body").x, plan.body.x);
  }
});

test("the collage cover is the shared arrangement as auto-layout columns, from the same pictures", async () => {
  const shared = await import("../../shared/carousel-layout.mjs"), plain = value => JSON.parse(JSON.stringify(value));
  const picture = (id, extra) => Object.assign({ id, type: "image", assetId: "asset-" + id }, extra), text = { id: "t", type: "image" };
  // The same pictures, in the same order, as Maple's renderer: other slides' still images, each once, four at most.
  for (const slides of [[text, picture("a"), picture("b"), text, picture("c"), picture("d"), picture("e")], [text, picture("a"), picture("b", { assetId: "asset-a" }), picture("v", { type: "video" }), picture("c")], [text, text], [picture("own"), picture("a")]])
    assert.deepEqual(plain(api.collageSources(slides, 0)), shared.collageSources(slides, 0).map(source => source.slide));
  // A picture is a slide's stored image, as in Maple: an embedded image on a slide with no asset ID is not one.
  assert.deepEqual(plain(api.collageSources([text, { type: "image", embeddedImage: "x" }, { type: "image", embeddedImage: "x" }], 0)), []);
  const slide = { background: "#FBF0F3", textColor: "#48232E", accent: "#8D425F", heading: "Small rooms that feel bigger", body: "Five changes that cost less than a weekend." }, deck = count => [slide, ...Array.from({ length: count }, (_, n) => picture("p" + n))];
  // The same slide as Maple's renderer lays it out, with a measure of 0.5em a character, to hold the plugin's arrangement against.
  const measure = { wrap: (value, width, size) => { const room = Math.max(1, Math.floor(width / (size * 0.5))), out = []; let line = ""; for (const word of value.split(/\s+/).filter(Boolean)) { if (line && (line + " " + word).length > room) { out.push(line); line = word; } else line = line ? line + " " + word : word; } out.push(line); return out; }, width: (value, size) => value.length * size * 0.5 };
  const drawnBy = (value, slides) => { const ops = shared.composeSlide(Object.assign({ layout: "collage" }, value), 0, slides.length, false, measure, slides).ops, rows = role => ops.filter(op => op.op === "text" && op.role === role);
    return { tiles: ops.filter(op => op.op === "tile"), heading: rows("heading").length * rows("heading")[0].size * 1.02, body: rows("body").length ? rows("body").length * rows("body")[0].size * 1.25 : 0 }; };
  // The blueprint with each text layer as tall as Maple drew that copy, instead of at its tallest.
  const sized = (node, heights) => node.kind === "text" && heights[node.role] !== undefined ? Object.assign({}, node, { maxHeight: heights[node.role] }) : node.children ? Object.assign({}, node, { children: node.children.map(child => sized(child, heights)) }) : node;
  for (const count of [2, 3, 4]) for (const shape of [undefined, "curve", "straight", "slant", "arch"]) {
    const label = `${count} pictures, ${shape}`, spec = api.blueprint("collage", false, Object.assign({ panelShape: shape }, slide), 0, deck(count)), plan = api.layoutGeometry("collage", false);
    const leaves = arrange(spec, 0, 0, 1080, 1350, [], label), tiles = leaves.filter(leaf => leaf.spec.kind === "tile");
    assert.equal(tiles.length, count, label);
    // Laid out by auto layout, the tiles land exactly where the shared file puts them for a picture area of the same height.
    const top = Math.min(...tiles.map(tile => tile.y)), height = Math.max(...tiles.map(tile => tile.y + tile.height)) - top, expected = shared.collageTiles(count, height, shape);
    assert.equal(top, shared.COLLAGE.top, label);
    const byPicture = [...tiles].sort((a, b) => a.spec.source - b.spec.source);
    assert.deepEqual(byPicture.map(tile => [tile.x, tile.y, tile.width, Math.round(tile.height), plain(tile.spec.radii)]), expected.map(tile => [tile.x, tile.y, tile.width, Math.round(tile.height), tile.radii]), label);
    assert.deepEqual(byPicture.map(tile => tile.spec.source), [1, 2, 3, 4].slice(0, count), label);
    // Even with the copy at its tallest the pictures keep at least 570px, and the copy sits 48px below them.
    const heading = leaves.find(leaf => leaf.spec.role === "heading"), body = leaves.find(leaf => leaf.spec.role === "body");
    assert.ok(height >= 570, `${label}: ${height}`); assert.equal(heading.y, top + height + shared.COLLAGE.after, label);
    // At its tallest the copy leaves exactly the picture area the shared geometry says it does.
    assert.equal(height, shared.layoutGeometry("collage", false).flow.top - shared.COLLAGE.after - shared.COLLAGE.top, label);
    // And for this slide's real copy, auto layout puts every tile where Maple's own draw list puts it.
    const maple = drawnBy(Object.assign({ panelShape: shape }, slide), deck(count)), fitted = arrange(sized(spec, { heading: maple.heading, body: maple.body }), 0, 0, 1080, 1350, [], label).filter(leaf => leaf.spec.kind === "tile").sort((a, b) => a.spec.source - b.spec.source);
    // Two tiles that share a column split it evenly in auto layout, where Maple rounds the split to a whole pixel: under one pixel apart.
    assert.deepEqual(fitted.map(tile => tile.spec.source), maple.tiles.map(tile => tile.slide), label);
    fitted.forEach((tile, n) => { for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(tile[key] - maple.tiles[n][key]) < 1, `${label}: tile ${n + 1} ${key} is ${tile[key]} in the plugin and ${maple.tiles[n][key]} in Maple's draw list`); });
    assert.deepEqual([heading.x, heading.width, heading.spec.maxHeight, heading.spec.size, heading.spec.minimum, heading.spec.type], [64, plan.heading.width, plan.heading.height, plan.heading.size, plan.heading.min, "Display"], label);
    assert.deepEqual([body.x, body.spec.width, body.spec.maxHeight, body.spec.size, body.spec.minimum], [64, plan.body.width, plan.body.height, plan.body.size, plan.body.min], label);
    // One brand line when it opens the deck, inside the slide; none when it sits inside a deck.
    const brand = leaves.filter(leaf => leaf.spec.role === "footer");
    assert.equal(brand.length, 1, label); assert.deepEqual([brand[0].x, brand[0].width], [64, 952], label); assert.ok(brand[0].y + brand[0].height <= 1350 - 64 && brand[0].y >= body.y + body.height, label);
    assert.equal(arrange(api.blueprint("collage", false, slide, 2, [picture("a"), picture("b"), slide]), 0, 0, 1080, 1350, [], label).filter(leaf => leaf.spec.role === "footer").length, 0);
  }
  // A cover with no supporting line keeps its body layer, hidden, so it takes no room: the pictures are as tall as Maple draws them.
  const quiet = Object.assign({}, slide, { body: "" }), bare = api.blueprint("collage", false, quiet, 0, deck(3)), hiddenBody = JSON.stringify(bare).includes('"hidden":true');
  assert.ok(hiddenBody); assert.ok(!JSON.stringify(api.blueprint("collage", false, slide, 0, deck(3))).includes('"hidden"'));
  const noBody = drawnBy(quiet, [quiet, ...deck(3).slice(1)]), tall = arrange(sized(bare, { heading: noBody.heading }), 0, 0, 1080, 1350, [], "no body").filter(leaf => leaf.spec.kind === "tile").sort((a, b) => a.spec.source - b.spec.source);
  tall.forEach((tile, n) => { for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(tile[key] - noBody.tiles[n][key]) < 1, `no body: tile ${n + 1} ${key}`); });
  assert.ok(noBody.tiles[0].height > drawnBy(slide, deck(3)).tiles[0].height + 60, "the pictures gain the room the missing line leaves");
  // Fewer than two other pictures: the slide's own image as one tile, or exactly the opening headline.
  const own = arrange(api.blueprint("collage", true, slide, 0, [Object.assign({ assetId: "own", type: "image" }, slide), picture("a")]), 0, 0, 1080, 1350, [], "own").filter(leaf => leaf.spec.kind === "tile");
  assert.deepEqual(own.map(tile => [tile.spec.source, tile.x, tile.width]), [[0, 48, 984]]);
  for (const slides of [[slide, picture("a")], [slide], undefined]) assert.deepEqual(plain(api.blueprint("collage", false, slide, 0, slides)), plain(api.blueprint("headline", false, slide, 0)));
});

const sharedModule = await import("../../shared/carousel-layout.mjs"), sharedFit = slide => sharedModule.checkCarouselFit(slide).layout;
test("the closing keyword is a pill over a pinned image and a wash, with one line and the brand line on a solid panel", () => {
  const slide = { background: "#FBF0F3", textColor: "#48232E", accent: "#8D425F", heading: "SAVE", body: "Keep this." }, plan = api.layoutGeometry("keyword", true), spec = api.blueprint("keyword", true, slide, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(spec.backdrop)), { panel: "none" }); assert.equal(spec.justify, "MAX");
  const leaves = arrange(spec, 0, 0, 1080, 1350, [], "keyword"), one = role => { const found = leaves.filter(leaf => leaf.spec.role === role); assert.equal(found.length, 1, role); return found[0]; };
  // The keyword hugs its one line, steps down from the display size, and may be at most as wide as Maple's renderer allows.
  const keyword = one("heading");
  assert.deepEqual([keyword.spec.width, keyword.spec.maxWidth, keyword.spec.size, keyword.spec.minimum, keyword.spec.type, keyword.spec.weight, keyword.spec.tone], ["hug", plan.heading.width, api.PILL.size, api.PILL.min, "Display", "Extra Bold", "buttonText"]);
  const find = (node, name) => node.name === name ? node : (node.children || []).map(child => find(child, name)).find(Boolean);
  const pill = find(spec, "Keyword"), zone = find(spec, "Keyword zone"), panel = find(spec, "Panel");
  assert.deepEqual([pill.height, pill.radius, pill.paint, pill.padding[1], pill.width], [240, 120, "accent", 84, "hug"]);
  // The wash is as tall as the fade Maple draws, and the panel under it starts 36px above the line, as on the canvas.
  assert.equal(zone.paint, "wash"); assert.equal(zone.padding[0] + pill.height + zone.padding[2], api.PILL.wash); assert.equal(panel.paint, "background"); assert.equal(panel.padding[0], api.PILL.lift);
  assert.equal(zone.padding[2] + panel.padding[0], api.PILL.gap, "48px between the pill and the line");
  const body = one("body"), brand = one("footer");
  assert.deepEqual([body.spec.width, body.spec.maxHeight, body.spec.size, body.spec.minimum, body.spec.weight, body.spec.align], [plan.body.width, plan.body.height, plan.body.size, plan.body.min, "Bold", "CENTER"]);
  assert.ok(keyword.y + keyword.height <= body.y && body.y + body.height <= brand.y && brand.y + brand.height <= 1350 - 64);
  for (const leaf of [keyword, body, brand]) assert.ok(leaf.x >= 64 && leaf.x + leaf.width <= 1016, leaf.spec.name);
  // The brand line has the same room as in Maple's renderer, which fits it to the keyword's box, and is centred.
  assert.deepEqual([brand.spec.width, brand.width, brand.spec.fill, brand.x + brand.width / 2], [plan.heading.width, 784, false, 540]);
  // With no line beneath it the body layer is kept but hidden, so the pill sits where Maple draws it: just above the brand line's panel.
  const alone = arrange(api.blueprint("keyword", true, Object.assign({}, slide, { body: " " }), 5), 0, 0, 1080, 1350, [], "keyword without a body");
  assert.equal(alone.filter(leaf => leaf.spec.role === "body").length, 0); assert.ok(alone.find(leaf => leaf.spec.role === "heading").y > keyword.y + 60);
  // Whether a keyword fits its pill is the fit check's answer, not the plugin's own: one line, by the conservative count.
  for (const [heading, headingCase] of [["GUIDE"], ["CHECKLIST"], ["NEWSLETTER"], ["Checklist templates", "upper"], ["SEND IT"], ["SEND IT NOW"], ["界".repeat(9)], ["界".repeat(11)], ["界".repeat(18)], ["ß".repeat(5), "upper"], ["TWO\nLINES"]]) {
    const value = Object.assign({ layout: "keyword", body: "x", assetId: "a", heading }, slide, { heading }, headingCase ? { headingCase } : {});
    assert.equal(api.builtLayout(value), sharedFit(value), heading); assert.equal(api.keywordFits(value), sharedFit(value) === "keyword", heading);
  }
  assert.equal(api.builtLayout({ layout: "panel-left", heading: "界".repeat(100) }), "panel-left");
  // Without a picture, or where the accent is kept for text, the pill is the background colour in an accent ring and the word is the text colour.
  for (const quiet of [api.blueprint("keyword", false, slide, 5), api.blueprint("keyword", true, Object.assign({ accentStyle: "benefit" }, slide), 5)]) {
    assert.equal(find(quiet, "Keyword").paint, "ring"); assert.equal(find(quiet, "Keyword").children[0].tone, undefined);
  }
  assert.equal(leaves.filter(leaf => ["brand", "index", "label", "spec", "button"].includes(leaf.spec.role)).length, 0);
});

test("a style's capital headings are set on the original layouts too", () => {
  const headings = spec => spec.role === "heading" ? [spec] : (spec.children || []).flatMap(headings);
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) for (const media of [false, true]) {
    const upper = headings(api.blueprint(layout, media, { headingCase: "upper" }, 0)), plain = headings(api.blueprint(layout, media, {}, 0));
    assert.equal(upper.length, 1, `${layout} ${media}`); assert.equal(upper[0].upper, true, `${layout} ${media}`);
    assert.equal(plain.length, 1); assert.equal(plain[0].upper, undefined, `${layout} ${media}`);
  }
});

test("a soft panel adds its tone to whatever holds the panel, and a flat slide's blueprint is unchanged", () => {
  const slide = { background: "#F5E8EC", textColor: "#321F2B", accent: "#8D425F", spec: "Spec", button: "Button" }, soft = Object.assign({ surface: "soft" }, slide), tone = api.panelShade(soft);
  const find = (node, name) => node.name === name ? node : (node.children || []).map(child => find(child, name)).find(Boolean), plain = value => JSON.parse(JSON.stringify(value));
  const strip = node => { const { shade, ...rest } = node; void shade; if (rest.backdrop) { const { shade: inner, ...backdrop } = rest.backdrop; void inner; rest.backdrop = backdrop; } if (rest.children) rest.children = rest.children.map(strip); return rest; };
  assert.equal(tone, "#E6D1D8");
  for (const layout of api.LAYOUTS.slice(6)) {
    const media = api.BLEED.includes(layout) || layout === "keyword", deck = [soft, { type: "image", assetId: "a" }, { type: "image", assetId: "b" }];
    const flat = api.blueprint(layout, media, slide, 0, deck), shaded = api.blueprint(layout, media, soft, 0, deck);
    // Nothing but the tone is added.
    assert.deepEqual(plain(strip(plain(shaded))), plain(flat), layout);
    const where = layout.startsWith("overlay") ? null : layout === "panel-bottom" || layout === "keyword" ? find(shaded, "Panel") : layout === "band-top" ? find(shaded, "Band") : api.BLEED.includes(layout) ? shaded.backdrop : shaded;
    const count = JSON.stringify(shaded).split('"shade":"' + tone + '"').length - 1;
    assert.equal(count, where ? 1 : 0, `${layout}: one tone`); if (where) assert.equal(where.shade, tone, layout);
  }
  // The original six have no panel to soften.
  for (const layout of api.LAYOUTS.slice(0, 6)) assert.ok(!JSON.stringify(api.blueprint(layout, false, soft, 0)).includes('"shade"'), layout);
  assert.throws(() => api.validateDeck({ schemaVersion: 1, deckId: "d", revision: 0, title: "T", width: 1080, height: 1350, slides: [Object.assign({ id: "a", type: "image", heading: "", body: "", visualPrompt: "", locked: false, surface: "grain" }, slide), Object.assign({ id: "b", type: "image", heading: "", body: "", visualPrompt: "", locked: false }, slide)] }), /Unsupported panel finish\. Update the Maple Content plugin/);
});

test("a rich slide takes the shared file's larger type, and its worst-case copy still stays inside the slide", async () => {
  const shared = await import("../../shared/carousel-layout.mjs"), plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(api.RICH_TYPE), shared.RICH_TYPE); assert.deepEqual(plain(api.easedStops()), shared.easedStops());
  const slide = { background: "#3A0D0A", textColor: "#FFF3D3", accent: "#E77B74", spec: "Spec", button: "Button", surface: "rich" };
  for (const layout of api.LAYOUTS.slice(6, 19)) {
    const bleed = api.BLEED.includes(layout), leaves = arrange(api.blueprint(layout, bleed, slide, 0), 0, 0, 1080, 1350, [], layout), plan = shared.richPlan(shared.layoutGeometry(layout, bleed), layout);
    for (const leaf of leaves.filter(leaf => leaf.spec.kind === "text")) assert.ok(leaf.x >= 64 && leaf.x + leaf.width <= 1016 && leaf.y >= 56 && leaf.y + leaf.height <= 1294, `${layout}: ${leaf.spec.name} at ${leaf.y} to ${leaf.y + leaf.height}`);
    const heading = leaves.find(leaf => leaf.spec.role === "heading"); assert.deepEqual([heading.spec.size, heading.spec.maxHeight], [plan.heading.size, plan.heading.height], layout);
  }
});
