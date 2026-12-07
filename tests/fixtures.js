import {parseChar} from "../scripts/core.js";

// Synthetic regression character: tests do not publish or depend on a personal export.
export const agnes = () => parseChar(JSON.stringify({
  serialize_version:1, name:"Agnes", stock:"man",
  stats:["Will","Perception","Power","Forte","Agility","Speed"].map((name,i)=>({name,shade:"B",mentalPoints:i<2?[6,5][i]:0,physicalPoints:i<2?0:3,eitherPoints:0})),
  lifepaths:lifepaths.map(([name],i)=>[i<4?"City Dweller Setting":"Noble Court Subsetting",name,0,null,null,null,[]]),
  skills:{lifepath:skills.slice(0,-1).map(([name],i)=>({name,lifepathPoints:[4,3,3,3,2,3,3,3,3,1,4][i],generalPoints:0})).concat([{name:"Paperwork-wise",lifepathPoints:0,generalPoints:0}]),general:[{name:"Administration",lifepathPoints:0,generalPoints:4}]},
  traits:["Seen It All","Evasive","Bottomless Stomach"].map(name=>({name})),
  gear:[{desc:"Companion Animal",cost:3}],property:[{desc:"Property, A Villa Or Farm",cost:15},{desc:"Property, A House",cost:10}],
  relationships:[],affiliations:[{desc:"Test Guild",importance:"large"}],reputations:[{desc:"Local Advocate",importance:"regional"}],
  attr_mod_questions:{Health:[{question:"Was the character severely wounded in the past?",answer:true}],Steel:[{question:"Has the character ever been severely wounded?",answer:true},{question:"Has the character ever murdered or killed with his own hand more than once?",answer:true},{question:"Has the character been raised in a competitive (but non-violent) culture - sports, debate, strategy games, courting?",answer:true}]}
}));
// Small hand-checked fixture, not a distributed compendium or rules database.
export const skills = [
  ["Bureaucracy","will","",6], ["Write","perception","agility",4],
  ["Read","perception","",4], ["Accounting","perception","",4],
  ["Bribe-wise","perception","",3], ["Rule Of Law","perception","",4],
  ["Anatomy","perception","",4], ["Persuasion","will","",5],
  ["Etiquette","will","perception",4], ["Oratory","will","",3],
  ["Observation","perception","",5], ["Administration","perception","",5]
];
export const lifepaths = [["City Born",12],["Clerk",4],["Student",4],["Advocate",6],["Court Lawyer",8],["Coroner",6]];
export function documents() {
  return [
    ...skills.map(([name,root1,root2])=>({name,type:"skill",system:{root1,root2,training:false,magical:false,description:"Local skill description"}})),
    ...lifepaths.map(([name,time])=>({name,type:"lifepath",system:{time}})),
    ...["Seen It All","Evasive","Bottomless Stomach"].map(name=>({name,type:"trait",system:{traittype:"character",text:"Local trait description"}})),
    {name:"Companion Animal",type:"possession",system:{description:"A local animal"}},
    {name:"Property, A Villa Or Farm",type:"property",system:{description:"Local property"}},
    {name:"Property, A House",type:"property",system:{description:"Local property"}}
  ].map((d,i)=>({...d,_id:`item${i}`,uuid:`Compendium.world.bw.item${i}`}));
}
export function pack(collection = "world.bw", docs = documents()) {
  return {collection, documentName:"Item",visible:true, metadata:{label:collection},
    calls:{index:0,document:0},
    async getIndex() { this.calls.index++; return docs.map(d=>({_id:d._id,name:d.name,type:d.type})); },
    async getDocument(id) { this.calls.document++; const d = docs.find(d=>d._id===id); return d && {uuid:`Compendium.${collection}.${id}`,toObject:()=>structuredClone(d)}; }
  };
}
