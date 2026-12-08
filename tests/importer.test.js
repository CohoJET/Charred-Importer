import {test} from "node:test";
import assert from "node:assert/strict";
import {parseChar,entries,baseCharacter,buildActor,skillValue,average,createItem,normalize} from "../scripts/core.js";
import {LocalSources,prepareImport} from "../scripts/sources.js";
import {agnes,documents,pack,skills} from "./fixtures.js";

test("Agnes end-to-end: point costs, roots, age, questions and social resources",async()=>{
  const c=agnes(), rows=entries(c), p=pack(), sources=await new LocalSources([p]).load(), resolved=new Map();
  for (const r of rows) { const m=sources.match(r); if(m.selected) resolved.set(r.id,await sources.document(m.selected)); }
  assert.equal(p.calls.index,1);
  const original=documents();
  const actor=buildActor(c,rows,resolved);
  assert.deepEqual(Object.fromEntries(["will","perception","power","forte","agility","speed","health","steel","circles","resources"].map(k=>[k,actor.system[k].exp])),{will:6,perception:5,power:3,forte:3,agility:3,speed:3,health:3,steel:5,circles:4,resources:5});
  assert.equal(actor.system.age,41); // 40 years in paths + one setting transition.
  assert.equal(actor.system.settings.showBurner,false);
  for (const [name,,,exp] of skills) assert.equal(actor.items.find(i=>i.name===name).system.exp,exp,name);
  assert.equal(actor.items.filter(i=>i.type==="skill").length,12);
  assert.equal(actor.items.some(i=>i.name==="Paperwork-wise"),false);
  assert.equal(actor.items.find(i=>i.name==="Test Guild").system.dice,2);
  assert.equal(actor.items.find(i=>i.name==="Local Advocate").system.dice,2);
  assert.equal(actor.items.find(i=>i.name==="Bureaucracy").system.description,"Local skill description");
  assert.equal(actor.items.filter(i=>i.type==="belief").length,4);
  assert.equal(actor.items.filter(i=>i.type==="instinct").length,4);
  assert.equal(actor.items.filter(i=>i.name==="Bare Fist").length,0);
  assert.deepEqual(documents(),original);
  assert.ok(actor.items.every(i=>!i._id));
  assert.deepEqual(actor.flags["charred-importer"].source,c);
});

test("pack priority, type filtering, duplicate ambiguity, aliases, and world fallback",async()=>{
  const p1=pack("world.first",[{_id:"a",name:" READ ",type:"skill",system:{root1:"perception"}},{_id:"wrong",name:"Read",type:"trait",system:{}}]);
  const p2=pack("world.second",[{_id:"b",name:"Read",type:"skill",system:{root1:"will"}}]);
  const source=await new LocalSources([p1,p2],[{name:"Read",type:"skill",uuid:"Item.world"}]).load();
  const row={name:"read",kind:"skill",types:["skill"]};
  assert.equal(source.match(row).selected,"Compendium.world.first.a");
  assert.equal(source.match(row,{"skill:read":"Compendium.world.second.b"}).selected,"Compendium.world.second.b");
  assert.equal(source.match(row,{"skill:read":"Compendium.world.bad.x"}).status,"missing alias");
  source.index.push({...source.index[0],id:"Compendium.world.first.duplicate"});
  assert.equal(source.match(row).status,"ambiguous");
  assert.equal(source.match(row).selected,"");
  assert.equal(source.match({...row,name:"Reed"}).selected,"");
  assert.equal(p1.calls.document,0);
  await source.document("Compendium.world.first.a"); await source.document("Compendium.world.first.a");
  assert.equal(p1.calls.document,1);
  assert.equal(normalize("  King’s  Sword—wise "),"king's sword-wise");
});

test("unreadable packs are reported while other packs remain usable",async()=>{
  const bad={metadata:{label:"Private"},async getIndex(){throw Error("Denied");}};
  const sources=await new LocalSources([bad,pack()]).load();
  assert.equal(sources.errors[0],"Private: Denied");
  assert.ok(sources.match({name:"Read",kind:"skill",types:["skill"]}).selected);
});

test("gray shift cost, mixed shade averages, magical opening and corrections",()=>{
  const c=agnes(); c.stats[0].shade="G";c.stats[0].mentalPoints=11;
  const {system}=baseCharacter(c,entries(c),new Map(),{will:{exp:7}});
  assert.deepEqual(system.will,{exp:7,shade:"G"});
  assert.deepEqual(average(system,["will","perception"]),{exp:7,shade:"B"});
  assert.equal(skillValue(system,{name:"Spellcraft",lifepathPoints:2,generalPoints:0},{root1:"will",magical:true}).exp,3);
  assert.throws(()=>skillValue(system,{name:"Spellcraft",lifepathPoints:1,generalPoints:0},{root1:"will",magical:true}),/insufficient/);
  const skill=skillValue(system,{name:"Custom",lifepathPoints:1,generalPoints:0},{root1:"will"},{exp:9,shade:"W"});
  assert.equal(skill.exp,9);assert.equal(skill.shade,"W");
  assert.throws(()=>skillValue(system,{name:"Unknown",lifepathPoints:1,generalPoints:0},{}),/roots/);
});

test("missing data warns and imports the rest, including named equipment and personal connections",async()=>{
  const c=agnes(),rows=entries(c), base=baseCharacter(c,rows,new Map());
  assert.equal(base.system.age,null);
  c.relationships.push({desc:"Sibling",importance:"significant"});
  c.gear.push({desc:"Sword",cost:5});
  const actor=await prepareImport(c,await new LocalSources([]).load(),"character");
  assert.equal(actor.system.age,undefined);
  assert.equal(actor.items.some(i=>i.name==="Read"),false);
  assert.equal(actor.items.find(i=>i.name==="Bribe-wise").system.exp,3);
  assert.equal(actor.items.find(i=>i.name==="Test Guild").system.dice,2);
  assert.equal(actor.items.find(i=>i.name==="Local Advocate").system.dice,2);
  assert.equal(actor.items.find(i=>i.name==="Sibling").system.influence,"significant");
  const sword=actor.items.find(i=>i.name==="Sword");
  assert.equal(sword.type,"possession");assert.equal(sword.system.attacks,undefined);
  assert.equal(actor.items.find(i=>i.name==="Seen It All").type,"trait");
  const warnings=actor.flags["charred-importer"].warnings.join(" ");
  assert.match(warnings,/Read.*skipped/);assert.match(warnings,/Not found locally: gear "Sword"/);
  assert.doesNotMatch(warnings,/Not found locally: (affiliation|relationship|reputation)/);
});

test("NPC imports calculate stored derived values and always build personal connections from the export",async()=>{
  const c=agnes();c.relationships.push({desc:"Sibling",importance:"significant",isImmedFam:true});
  const p=pack();
  const sources=await new LocalSources([p]).load();
  sources.index.push({id:"bad",name:"Test Guild",type:"affiliation",source:"World"});
  const originalMatch=sources.match.bind(sources);
  sources.match=row=>{assert.ok(!["relationship","affiliation","reputation"].includes(row.kind));return originalMatch(row);};
  const actor=await prepareImport(c,sources,"npc");
  assert.equal(actor.type,"npc");assert.equal(actor.system.reflexes,3);assert.equal(actor.system.hesitation,4);
  assert.deepEqual(["suThresh","liThresh","miThresh","seThresh","trThresh","moThresh"].map(k=>actor.system.ptgs[k]),[2,4,6,7,8,9]);
  assert.equal(actor.system.reflexesShade,"B");assert.match(actor.system.bio,/age 41/);
  assert.equal(actor.system.stock,undefined);assert.equal(actor.system.settings,undefined);
  assert.equal(actor.items.find(i=>i.name==="Test Guild").system.dice,2);
  assert.equal(actor.items.find(i=>i.name==="Sibling").system.immediateFamily,true);
  const social=actor.items.find(i=>i.name==="Test Guild");
  assert.equal(social.flags["charred-importer"].placeholder,false);
  assert.throws(()=>buildActor(c,entries(c),new Map(),"invalid"),/Character or NPC/);
});

test("automatic import resolves duplicate matches and tolerates a failed document load",async()=>{
  const docs=documents();docs.push({...docs[0],_id:"duplicate"});
  const p=pack("world.bw",docs), originalGet=p.getDocument;
  p.getDocument=async function(id){if(id==="item1") throw Error("Write document unavailable");return originalGet.call(this,id);};
  const actor=await prepareImport(agnes(),await new LocalSources([p]).load(),"character");
  assert.equal(actor.items.find(i=>i.name==="Bureaucracy").system.exp,6);
  assert.equal(actor.items.some(i=>i.name==="Write"),false);
  assert.match(actor.flags["charred-importer"].warnings.join(" "),/Multiple matches.*Bureaucracy/);
});

test("relationship flags, custom attributes, training, and document isolation",()=>{
  const c=agnes();c.relationships.push({desc:"Sibling",importance:"significant",isImmedFam:true,isOtherFam:false,isRomantic:false,isForbidden:true,isHateful:true});
  const rows=entries(c), row=rows.find(r=>r.kind==="relationship");
  const {system}=baseCharacter(c,rows,new Map(),{custom1:{name:"Grief",exp:4,shade:"B"}});
  assert.equal(system.custom1.name,"Grief");
  const item=createItem(row,undefined,system);
  assert.equal(item.system.influence,"significant");assert.equal(item.system.building,false);assert.equal(item.system.immediateFamily,true);assert.equal(item.system.hateful,true);
  const skillRow=rows.find(r=>r.kind==="skill");
  const doc={_id:"bad",ownership:{default:3},name:"Old",type:"skill",system:{root1:"will",exp:99,routine:8,persona:4},effects:[{_id:"effect",name:"Effect",changes:[]}],flags:{test:{x:1}}};
  const cloned=createItem(skillRow,doc,system,{training:true});
  assert.equal(cloned.system.training,true);assert.equal(cloned.effects[0]._id,undefined);
  assert.equal(cloned.system.routine,0);assert.equal(cloned.system.persona,0);
  cloned.system.exp=20; cloned.flags.test.x=2;
  assert.equal(doc.system.exp,99);assert.equal(doc.flags.test.x,1);assert.equal(cloned.ownership,undefined);
});

test("invalid formats and unsupported data fail explicitly",()=>{
  assert.throws(()=>parseChar("bad"),/JSON/);
  assert.throws(()=>parseChar('{"__proto__":{}}'),/Unsupported property/);
  const c=agnes();c.serialize_version=2;assert.throws(()=>parseChar(JSON.stringify(c)),/serialize_version/);
  c.serialize_version=1;c.stats[0].mentalPoints=-1;assert.throws(()=>parseChar(JSON.stringify(c)),/nonnegative/);
  const repeated=agnes();repeated.stats[1]=repeated.stats[0];assert.throws(()=>parseChar(JSON.stringify(repeated)),/repeated/);
  const rel=agnes();rel.affiliations[0].importance="planetary";assert.throws(()=>parseChar(JSON.stringify(rel)),/importance/);
  const duplicate=agnes();duplicate.skills.general.push({...duplicate.skills.lifepath[0]});assert.throws(()=>entries(duplicate),/more than once/);
});
