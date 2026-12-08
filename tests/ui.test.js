import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {agnes,pack} from "./fixtures.js";

test("one-step import supports Character and NPC, partial imports and failures",async()=>{
  const dom=new JSDOM("<!doctype html><body></body>",{url:"https://foundry.example"});
  globalThis.document=dom.window.document;
  globalThis.HTMLElement=dom.window.HTMLElement;
  class ApplicationV2 {
    constructor(){this.element=document.createElement("div");document.body.append(this.element);this.rendered=false;}
    async render(){const html=await this._renderHTML();this._replaceHTML(html,this.element);this.rendered=true;this._onRender({},{});return this;}
    _onRender(){}
    async close(){this.rendered=false;this.element.remove();}
  }
  globalThis.foundry={applications:{api:{ApplicationV2}}};
  const p=pack();
  globalThis.game={system:{id:"burningwheel"},user:{can:()=>true},packs:{contents:[p]},items:{contents:[]}};
  const messages=[];globalThis.ui={notifications:{info:m=>messages.push(m),warn:m=>messages.push(m),error:m=>messages.push(m)}};
  let created,createCalls=0;
  globalThis.Actor={async create(data){created=data;createCalls++;return {name:data.name,sheet:{render(){}}};}};
  const {Importer}=await import("../scripts/ui.js");
  const file={size:3000,text:async()=>JSON.stringify(agnes())};
  const open=async(type="character")=>{
    const app=await new Importer().render();
    Object.defineProperty(app.element.querySelector('[name="file"]'),"files",{value:[file]});
    app.element.querySelector('[name="actorType"]').value=type;
    assert.equal(app.element.querySelectorAll('input[type="checkbox"]').length,0);
    assert.equal(app.element.querySelectorAll("button").length,1);
    return app;
  };
  const app=await open();await app.importFile();
  assert.equal(createCalls,1);assert.equal(created.type,"character");assert.equal(created.system.age,41);
  assert.equal(app.rendered,false);assert.equal(messages[0],"Imported Agnes.");
  const npc=await open("npc");await npc.importFile();
  assert.equal(createCalls,2);assert.equal(created.type,"npc");assert.equal(created.system.ptgs.moThresh,9);
  const originalWarn=console.warn;console.warn=()=>{};
  try {
    game.packs.contents=[];
    const partial=await open();await partial.importFile();
    assert.equal(createCalls,3);assert.equal(partial.rendered,false);
    assert.ok(messages.some(m=>m.includes("Not found locally")));
    assert.equal(created.items.find(i=>i.name==="Test Guild").system.dice,2);
  } finally {console.warn=originalWarn;}
  const failure=await open();Actor.create=async()=>{throw Error("Server rejected actor");};
  await failure.importFile();
  assert.equal(failure.rendered,true);assert.match(failure.element.textContent,/Server rejected/);
  assert.equal(failure.element.querySelector("button").disabled,false);
  game.user.can=()=>false;
  const forbidden=await open();await forbidden.importFile();assert.equal(createCalls,3);
  assert.match(forbidden.element.textContent,/permission/);
  dom.window.close();
});
