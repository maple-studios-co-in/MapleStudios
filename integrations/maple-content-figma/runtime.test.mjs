// A small Plugin API adapter verifies our document mutations and manifest contract.
// It does not claim visual fidelity or substitute for a live company-file pilot.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

function runtime() {
  let id = 0;
  const messages = [], pages = [];
  function node(type) {
    const data = new Map();
    return { type, id: String(++id), children: [], width:100, height:100, x:0, y:0,
      appendChild(child) { child.parent=this; this.children.push(child); },
      resize(width, height) { this.width=width; this.height=height; },
      setPluginData(key, value) { data.set(key,value); }, getPluginData(key) { return data.get(key)||""; },
      remove() { pages.splice(pages.indexOf(this),1); } };
  }
  const figma = { currentPage:node("PAGE"), ui:{postMessage(message) { messages.push(message); }},
    showUI() {}, loadFontAsync:async()=>{}, createPage() { const page=node("PAGE"); pages.push(page); return page; },
    setCurrentPageAsync:async page=>{figma.currentPage=page;}, createFrame:()=>node("FRAME"),
    createText:()=>node("TEXT"), createRectangle:()=>node("RECTANGLE"), viewport:{scrollAndZoomIntoView() {}} };
  const context=vm.createContext({figma,__html__:"<html></html>",Uint8Array});
  vm.runInContext(readFileSync(new URL("./code.js",import.meta.url),"utf8"),context);
  return {figma,messages,pages,async send(message) { await figma.ui.onmessage(message); return messages.at(-1); }};
}
const deck = () => ({schemaVersion:1,deckId:"deck-1",revision:7,title:"Company deck",width:1080,height:1350,slides:[
  {id:"opening",type:"image",heading:"Opening",body:"Editable body",visualPrompt:"Studio",background:"#ffffff",textColor:"#112233",locked:false},
  {id:"clip",type:"video",heading:"Video",body:"Keep the clip",visualPrompt:"",assetId:"clip-media",background:"#ffffff",textColor:"#112233",locked:true}
]});

test("creates native text/frame revisions and exports supported edits with baseline identities",async()=>{
  const r=runtime(); const result=await r.send({type:"import",json:JSON.stringify(deck())});
  assert.equal(result.type,"status"); assert.equal(r.pages.length,1);
  const frames=r.figma.currentPage.selection;
  assert.equal(frames[0].width,1080); assert.equal(frames[0].height,1350);
  const heading=frames[0].children.find(n=>n.getPluginData("maple-role")==="heading");
  assert.equal(heading.type,"TEXT"); assert.equal(heading.fontName.family,"Inter");
  heading.characters="Manual refinement";
  frames[1].x=-1160; // explicit canvas reordering
  const exported=await r.send({type:"export",fileKey:"Abc123Company"});
  assert.equal(exported.type,"manifest");
  const manifest=exported.manifest;
  assert.equal(manifest.revision,7); assert.equal(manifest.fileKey,"Abc123Company");
  assert.equal(manifest.frames[0].slideId,"clip"); assert.equal(manifest.frames[0].assetId,"clip-media");
  assert.equal(manifest.frames[0].posterOnly,true); assert.equal(manifest.frames[0].locked,true);
  assert.equal(manifest.frames[1].heading,"Manual refinement");
  assert.equal(manifest.frames[1].texts[0].nodeId,heading.id);
  assert.equal(manifest.frames[1].texts[0].x,80);
  assert.equal(manifest.frames[1].texts[0].color,"#112233");
  await r.send({type:"import",json:JSON.stringify(deck())});
  assert.equal(r.pages.length,2); assert.equal(heading.characters,"Manual refinement");
});

test("refuses single selections, duplicate identities and conflicting baseline revisions",async()=>{
  const r=runtime(); await r.send({type:"import",json:JSON.stringify(deck())});
  const frames=[...r.figma.currentPage.selection];
  r.figma.currentPage.selection=[frames[0]];
  assert.match((await r.send({type:"export",fileKey:"Abc123Company"})).text,/2–10/);
  r.figma.currentPage.selection=[frames[0],frames[0]];
  assert.match((await r.send({type:"export",fileKey:"Abc123Company"})).text,/Duplicate slide IDs/);
  const next=deck(); next.revision=8; await r.send({type:"import",json:JSON.stringify(next)});
  r.figma.currentPage.selection=[frames[0],r.figma.currentPage.selection[1]];
  assert.match((await r.send({type:"export",fileKey:"Abc123Company"})).text,/baseline revision/);
});

test("refuses mixed text color and leaves no revision page after missing fonts",async()=>{
  const r=runtime(); await r.send({type:"import",json:JSON.stringify(deck())});
  const body=r.figma.currentPage.selection[0].children.find(n=>n.getPluginData("maple-role")==="body");
  body.fills=[{type:"SOLID",color:{r:0,g:0,b:0}}];
  assert.match((await r.send({type:"export",fileKey:"Abc123Company"})).text,/same solid/);
  r.figma.loadFontAsync=async()=>{throw new Error("Missing font");};
  assert.match((await r.send({type:"import",json:JSON.stringify(deck())})).text,/Inter Regular and Bold/);
  assert.equal(r.pages.length,1);
});

test("layout metadata and serif copy survive native frame roundtrip without inventing media", async () => {
  const r = runtime(); const value = deck();
  Object.assign(value.slides[0], { layout: "editorial", accent: "#B75B77", font: "serif", footer: "Made by Maple" });
  assert.equal((await r.send({ type: "import", json: JSON.stringify(value) })).type, "status");
  const frame = r.figma.currentPage.selection[0];
  assert.equal(frame.children.filter(n => n.name === "Image").length, 0);
  assert.equal(frame.children.find(n => n.getPluginData("maple-role") === "heading").fontName.family, "Georgia");
  const result = await r.send({ type: "export", fileKey: "Abc123Company" });
  assert.equal(result.type, "manifest");
  for (const key of ["layout", "accent", "font", "footer"]) assert.equal(result.manifest.frames[0][key], value.slides[0][key]);
});
