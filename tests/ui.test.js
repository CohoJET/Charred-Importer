import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {agnes,pack} from "./fixtures.js";

test("file → local lookup → preview → corrected preview → actor creation",async()=>{
  const dom=new JSDOM("<!doctype html><body></body>",{url:"https://foundry.example"});
  globalThis.document=dom.window.document;
  globalThis.HTMLElement=dom.window.HTMLElement;
  globalThis.FormData=dom.window.FormData;
  class ApplicationV2 {
    constructor(){this.element=document.createElement("div");document.body.append(this.element);this.rendered=false;}
    async render(){const html=await this._renderHTML();this._replaceHTML(html,this.element);this.rendered=true;this._onRender({},{});return this;}
    _onRender(){}
    async close(){this.rendered=false;this.element.remove();}
  }
  globalThis.foundry={applications:{api:{ApplicationV2}}};
  const p=pack(),settings=new Map([["packOrder",[]],["worldFallback",false],["aliases","{}"]]);
  globalThis.game={system:{id:"burningwheel"},user:{isGM:true,can:()=>true},packs:{contents:[p],get:id=>id===p.collection?p:undefined},items:{contents:[]},settings:{get:(_id,k)=>settings.get(k),set:async(_id,k,v)=>settings.set(k,v)}};
  const messages=[];globalThis.ui={notifications:{info:m=>messages.push(m)}};
  let created,createCalls=0;
  globalThis.Actor={async create(data){created=data;createCalls++;return {name:data.name,sheet:{render(){}}};}};
  const {Importer}=await import("../scripts/ui.js");
  const app=await new Importer().render();
  const file={size:3000,text:async()=>JSON.stringify(agnes())};
  Object.defineProperty(app.element.querySelector('[name="file"]'),"files",{value:[file]});
  await app.act("load");
  assert.equal(app.character.name,"Agnes");assert.equal(app.issues.length,0);
  assert.ok(app.element.textContent.includes("Age: 41"));
  assert.ok(app.element.textContent.includes("Bureaucracy"));
  assert.equal(app.element.querySelectorAll(".ci-row").length,26);
  assert.equal(settings.get("packOrder")[0],"world.bw");
  app.element.querySelector('[name="ability-will"]').value="7";
  await app.act("recalculate");
  assert.ok(app.element.textContent.includes("will: B7"));
  assert.equal(app.report.finalValues.will.exp,7);
  app.element.querySelector('[name="reviewed"]').checked=true;
  await app.act("import");
  assert.equal(createCalls,1);assert.equal(created.name,"Agnes");assert.equal(created.system.will.exp,7);
  assert.equal(app.rendered,false);assert.equal(messages[0],"Imported Agnes.");

  const second=await new Importer().render();
  Object.defineProperty(second.element.querySelector('[name="file"]'),"files",{value:[file]});
  await second.act("load");
  second.element.querySelector('[name="age"]').value="42";
  second.element.querySelector('[name="reviewed"]').checked=true;
  const originalError=console.error;console.error=()=>{};
  try { await second.act("import"); } finally {console.error=originalError;}
  assert.equal(createCalls,1,"changed values need a fresh preview before creation");
  assert.ok(second.error.includes("Preview updated"));
  second.element.querySelector('[name="reviewed"]').checked=true;
  await second.act("import");
  assert.equal(createCalls,2);assert.equal(created.system.age,42);

  const third=await new Importer().render();
  Object.defineProperty(third.element.querySelector('[name="file"]'),"files",{value:[file]});
  await third.act("load");
  third.character.name='<img src=x onerror="alert(1)">';
  await third.render();
  assert.equal(third.element.querySelector("img"),null,"file names are rendered as text");
  third.element.querySelector('[name="reviewed"]').checked=true;
  Actor.create=async()=>{throw Error("Server rejected actor");};
  console.error=()=>{};
  try {await third.act("import");} finally {console.error=originalError;}
  assert.equal(third.rendered,true);assert.ok(third.error.includes("Server rejected"));
  assert.equal(createCalls,2);

  const hooks=new Map();
  globalThis.Hooks={once:(name,fn)=>hooks.set(name,fn),on:(name,fn)=>hooks.set(name,fn)};
  game.modules=new Map([["charred-importer",{}]]);
  game.settings.register=()=>{};
  const {openImporter}=await import("../scripts/main.js");
  hooks.get("ready")();
  assert.equal(game.modules.get("charred-importer").api.open,openImporter);
  const directory=document.createElement("div");
  directory.innerHTML='<header class="directory-header"><div class="header-actions"></div></header>';
  const directoryHook=hooks.get("renderActorDirectory");
  directoryHook({},directory);directoryHook({},directory);
  assert.equal(directory.querySelectorAll(".ci-open").length,1);
  ui.notifications.warn=m=>messages.push(m);ui.notifications.error=m=>messages.push(m);
  game.user.can=()=>false;
  openImporter();assert.ok(messages.at(-1).includes("permission"));
  const empty=document.createElement("div");empty.innerHTML=directory.innerHTML;empty.querySelector("button").remove();
  directoryHook({},empty);assert.equal(empty.querySelector("button"),null);
  game.system.id="other";openImporter();assert.ok(messages.at(-1).includes("requires"));
  dom.window.close();
});
