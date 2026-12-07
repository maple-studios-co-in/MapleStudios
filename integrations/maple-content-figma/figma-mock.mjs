// A small stand-in for the Figma Plugin API, used by the plugin tests and by Maple's backend
// round-trip test. It records document mutations and models just enough behaviour to exercise
// the plugin's own logic: styles bound to nodes, text that grows with its copy, and plugin data.
// It does not lay out auto layout and is no substitute for the live Figma pilot in the README.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export function runtime(options = {}) {
  let id = 0;
  const messages = [], pages = [], styles = new Map();
  const data = () => { const own = new Map(), shared = new Map(); return {
    setPluginData(key, value) { own.set(key, value); }, getPluginData(key) { return own.get(key) || ""; },
    setSharedPluginData(namespace, key, value) { shared.set(namespace + "/" + key, value); }, getSharedPluginData(namespace, key) { return shared.get(namespace + "/" + key) || ""; },
  }; };
  function style(kind) {
    const value = Object.assign({ id: `S:${++id}`, type: kind, name: "", description: "", remove() { styles.delete(value.id); } }, data());
    styles.set(value.id, value);
    return value;
  }
  function node(type) {
    let fills = [], fillStyleId = "", fontSize = 12, textStyleId = "", height = 100;
    const value = Object.assign({ type, id: `1:${++id}`, name: "", children: [], parent: null, width: 100, x: 0, y: 0,
      appendChild(child) { if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1); child.parent = value; value.children.push(child); },
      resize(width, next) { value.width = width; height = next; },
      remove() { if (type === "PAGE") pages.splice(pages.indexOf(value), 1); else if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.removed = true; },
      findAll(match) { const found = []; (function walk(parent) { for (const child of parent.children) { if (!match || match(child)) found.push(child); walk(child); } })(value); return found; },
      async setFillStyleIdAsync(next) { if (!styles.has(next)) throw new Error("Unknown style"); fillStyleId = next; },
      async setTextStyleIdAsync(next) { if (!styles.has(next)) throw new Error("Unknown style"); textStyleId = next; },
    }, data());
    // A bound style always wins, exactly as editing a style restyles every layer that uses it.
    Object.defineProperty(value, "fills", { enumerable: true, get() { return fillStyleId ? styles.get(fillStyleId).paints : fills; }, set(next) { fills = next; fillStyleId = ""; } });
    Object.defineProperty(value, "fillStyleId", { enumerable: true, get() { return fillStyleId; } });
    if (type !== "TEXT") { Object.defineProperty(value, "height", { enumerable: true, get() { return height; }, set(next) { height = next; } }); return value; }
    value.characters = ""; value.fontName = { family: "Inter", style: "Regular" }; value.lineHeight = { unit: "AUTO" };
    value.setRangeListOptions = (start, end, options) => { value.listOptions = { start, end, type: options.type }; };
    const bound = () => textStyleId ? styles.get(textStyleId) : null;
    Object.defineProperty(value, "textStyleId", { enumerable: true, get() { return textStyleId; } });
    Object.defineProperty(value, "fontSize", { enumerable: true, get() { return bound() ? bound().fontSize : fontSize; }, set(next) { fontSize = next; textStyleId = ""; } });
    // A layer that hugs its text is as wide as its one line: the same 0.55em per character.
    let fixedWidth = value.width;
    Object.defineProperty(value, "width", { enumerable: true, get() { return value.textAutoResize === "WIDTH_AND_HEIGHT" ? Array.from(value.characters).length * value.fontSize * 0.55 : fixedWidth; }, set(next) { fixedWidth = next; } });
    // Deterministic text metrics: 0.55em per character, wrapped to the layer width.
    Object.defineProperty(value, "height", { enumerable: true, get() {
      const size = value.fontSize, style = bound(), leading = (style ? style.lineHeight : value.lineHeight) || {};
      const line = size * (leading.unit === "PERCENT" ? leading.value / 100 : 1.2);
      if (value.textAutoResize === "WIDTH_AND_HEIGHT") return line;
      const perLine = Math.max(1, Math.floor(value.width / (size * 0.55)));
      return value.characters.split("\n").reduce((lines, paragraph) => lines + Math.max(1, Math.ceil(Array.from(paragraph).length / perLine)), 0) * line;
    } });
    return value;
  }
  const figma = { currentPage: node("PAGE"), ui: { postMessage(message) { messages.push(message); } },
    showUI() {}, loadFontAsync: async () => {},
    createPage() { if (options.pageLimit && pages.length + 1 >= options.pageLimit) throw new Error("Page limit reached"); const page = node("PAGE"); pages.push(page); return page; },
    setCurrentPageAsync: async page => { figma.currentPage = page; }, createFrame: () => node("FRAME"),
    createText: () => node("TEXT"), createRectangle: () => node("RECTANGLE"), createVector: () => node("VECTOR"),
    createImage: bytes => ({ hash: `image-${++id}`, bytes: bytes.length, getSizeAsync: async () => ({ width: 1, height: 1 }) }), viewport: { scrollAndZoomIntoView() {} },
    createPaintStyle: () => style("PAINT"), createTextStyle: () => style("TEXT"),
    getLocalPaintStylesAsync: async () => [...styles.values()].filter(value => value.type === "PAINT"),
    getLocalTextStylesAsync: async () => [...styles.values()].filter(value => value.type === "TEXT") };
  const context = vm.createContext({ figma, __html__: "<html></html>", Uint8Array });
  vm.runInContext(readFileSync(new URL("./code.js", import.meta.url), "utf8"), context);
  return { figma, messages, pages, styles, node,
    // Messages reach the UI as structured clones, never as live plugin objects.
    async send(message) { await figma.ui.onmessage(message); return JSON.parse(JSON.stringify(messages.at(-1))); },
    role(frame, role) { return frame.findAll(layer => layer.getSharedPluginData("maplecontent", "role") === role); } };
}
