// Pure conversion functions. No Foundry globals or distributed rules databases.
export const ID = "charred-importer";
export const STATS = ["will", "perception", "power", "forte", "agility", "speed"];
export const ABILITIES = [...STATS, "health", "steel", "circles", "resources"];
export const copy = value => structuredClone(value);
export const normalize = value => String(value).normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
export const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const requireValue = (ok, message) => { if (!ok) throw new Error(message); };
const count = (n, label) => { requireValue(Number.isSafeInteger(n) && n >= 0 && n <= 10000, `${label} must be a nonnegative integer (at most 10000).`); return n; };
const named = (value, label) => requireValue(typeof value === "string" && value.trim().length > 0 && value.length <= 1000, `${label} must contain a name (at most 1000 characters).`);

export function parseChar(text) {
  requireValue(typeof text === "string" && text.length <= 2_000_000, "Choose a .char file smaller than 2 MB.");
  let c;
  try { c = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("This file is not valid .char JSON."); }
  requireValue(c && typeof c === "object" && !Array.isArray(c), "Expected a character object.");
  // Reject dangerous property names before data ever reaches Foundry's merge utilities.
  const inspect = (v, depth = 0) => {
    requireValue(depth < 40, "Character data is nested too deeply.");
    if (!v || typeof v !== "object") return;
    for (const [k, child] of Object.entries(v)) {
      requireValue(!["__proto__", "prototype", "constructor"].includes(k), `Unsupported property: ${k}`);
      inspect(child, depth + 1);
    }
  };
  inspect(c);
  requireValue(c.serialize_version === 1, `Unsupported serialize_version: ${c.serialize_version}. Expected 1.`);
  named(c.name, "Character"); named(c.stock, "Stock");
  requireValue(Array.isArray(c.stats) && c.stats.length === 6, "Expected the six core stats.");
  const seen = new Set();
  for (const s of c.stats) {
    requireValue(s && STATS.includes(normalize(s.name)) && !seen.has(normalize(s.name)), "Invalid or repeated stat.");
    seen.add(normalize(s.name));
    requireValue(["B", "G"].includes(s.shade), "Charred v1 stat shades must be B or G.");
    for (const k of ["mentalPoints", "physicalPoints", "eitherPoints"]) count(s[k], `${s.name}.${k}`);
    requireValue(s.mentalPoints + s.physicalPoints + s.eitherPoints - (s.shade === "G" ? 5 : 0) >= 1, `${s.name} has no positive exponent.`);
  }
  c.skills ??= {};
  for (const key of ["lifepath", "general"]) {
    c.skills[key] ??= [];
    requireValue(Array.isArray(c.skills[key]), `skills.${key} must be a list.`);
    for (const s of c.skills[key]) {
      named(s?.name, "Skill"); count(s.lifepathPoints, "Lifepath skill points"); count(s.generalPoints, "General skill points");
    }
  }
  for (const key of ["lifepaths", "traits", "gear", "property", "relationships", "affiliations", "reputations"]) {
    c[key] ??= [];
    requireValue(Array.isArray(c[key]) && c[key].length <= 1000, `${key} must be a list of at most 1000 entries.`);
    for (const entry of c[key]) {
      requireValue(entry && typeof entry === "object", `Invalid ${key} entry.`);
      named(key === "lifepaths" ? entry[1] : key === "traits" ? entry.name : entry.desc, key);
      if (key === "lifepaths") { named(entry[0], "Lifepath setting"); if (entry[4] != null) count(entry[4], "Lifepath years"); }
      if (["gear", "property"].includes(key)) count(entry.cost, "Resource point cost");
      if (key === "relationships") requireValue(["minor", "significant", "powerful"].includes(entry.importance), "Unknown relationship importance.");
      if (key === "affiliations") requireValue(["small", "large", "national"].includes(entry.importance), "Unknown affiliation importance.");
      if (key === "reputations") requireValue(["local", "regional", "national"].includes(entry.importance), "Unknown reputation importance.");
    }
  }
  requireValue(c.skills.lifepath.length + c.skills.general.length <= 1000, "Too many skills.");
  c.attr_mod_questions ??= {};
  requireValue(c.attr_mod_questions && typeof c.attr_mod_questions === "object" && !Array.isArray(c.attr_mod_questions), "Invalid attribute questions.");
  for (const qs of Object.values(c.attr_mod_questions)) {
    requireValue(Array.isArray(qs), "Attribute questions must be lists.");
    for (const q of qs) requireValue(typeof q?.question === "string" && typeof q.answer === "boolean", "Invalid attribute question or answer.");
  }
  return c;
}

export function average(stats, roots) {
  requireValue(roots.length > 0 && roots.every(r => stats[r]), "Choose valid skill roots or provide a final exponent.");
  const shades = ["B", "G", "W"];
  const shade = shades[Math.min(...roots.map(r => shades.indexOf(stats[r].shade)))];
  return { shade, exp: Math.floor(roots.reduce((n, r) => n + stats[r].exp + (stats[r].shade !== shade ? 2 : 0), 0) / roots.length) };
}

export function skillValue(stats, source, definition, override = {}) {
  const points = source.lifepathPoints + source.generalPoints;
  const roots = [override.root1 ?? definition.root1, override.root2 ?? definition.root2].filter(Boolean).map(normalize);
  const training = override.training ?? definition.training ?? /training$/i.test(source.name);
  const magical = override.magical ?? definition.magical ?? false;
  const base = average(stats, roots);
  const exp = override.exp ?? (Math.floor(base.exp / 2) + points - (magical ? 2 : 1));
  requireValue(Number.isSafeInteger(exp) && exp >= 0 && exp <= 100, `Invalid exponent for ${source.name}.`);
  requireValue(points >= (magical ? 2 : 1) || override.exp != null, `${source.name} has insufficient points to open.`);
  return { root1: roots[0], root2: roots[1] ?? "", training, magical, exp, shade: override.shade ?? base.shade, learning: false };
}

const AFF = {small: [1, 10], large: [2, 25], national: [3, 50]};
const REP = {local: [1, 7], regional: [2, 25], national: [3, 45]};
export function entries(c) {
  const rows = [];
  const add = (kind, source, types, name) => rows.push({ id: String(rows.length), kind, source, types, name });
  for (const source of c.lifepaths) add("lifepath", source, ["lifepath"], source[1]);
  const skills = new Map();
  for (const s of [...c.skills.lifepath, ...c.skills.general]) {
    const key = normalize(s.name);
    if (skills.has(key)) {
      // The same skill in both lists is ambiguous; prevent accidental double expenditure.
      throw new Error(`Skill appears more than once: ${s.name}. Resolve duplicate entries in the export.`);
    }
    skills.set(key, s);
    if (s.lifepathPoints + s.generalPoints > 0) add("skill", s, ["skill"], s.name);
  }
  for (const s of c.traits) add("trait", s, ["trait"], s.name);
  for (const s of c.gear) add("gear", s, ["possession", "melee weapon", "ranged weapon", "armor", "spell"], s.desc);
  for (const s of c.property) add("property", s, ["property"], s.desc);
  for (const kind of ["relationship", "affiliation", "reputation"]) for (const s of c[`${kind}s`]) add(kind, s, [kind], s.desc);
  return rows;
}

const HEALTH = new Map([
  ["Does the character live in squalor and filth?", -1], ["Is the character frail or sickly?", -1],
  ["Was the character severely wounded in the past?", -1], ["Has the character been tortured and enslaved?", -1],
  ["Is the character athletic and active?", 1],
  ["Does the character live in a really clean and happy place, like the hills in the Sound of Music?", 1]
]);
export function baseCharacter(c, rows, resolved, overrides = {}) {
  const warnings = [];
  const system = { stock: c.stock, lifepathString: c.lifepaths.map(lp => lp[1]).join(", "), settings: {showBurner: false, roundUpMortalWound: c.stock === "troll"}, stride: ({dwarf:6, elf:8, roden:8, wolf:11})[c.stock] ?? 7 };
  for (const s of c.stats) system[normalize(s.name)] = {exp: s.mentalPoints + s.physicalPoints + s.eitherPoints - (s.shade === "G" ? 5 : 0), shade: s.shade};
  // Apply final stat corrections before calculating dependent skills and attributes.
  for (const k of STATS) if (overrides[k]) Object.assign(system[k], overrides[k]);
  let age = 0, missingAge = false;
  for (let i = 0; i < c.lifepaths.length; i++) {
    const lp = c.lifepaths[i], row = rows.find(r => r.kind === "lifepath" && r.source === lp);
    const years = lp[4] ?? resolved.get(row?.id)?.system?.time;
    if (!Number.isFinite(years)) missingAge = true; else age += years;
    if (i > 0 && lp[0] !== c.lifepaths[i - 1][0] && c.stock !== "wolf") age++;
  }
  system.age = overrides.age ?? (missingAge || !c.lifepaths.length ? null : age);
  if (system.age == null) warnings.push("Age could not be calculated; the sheet default was left unchanged.");
  const health = average(system, ["will", "forte"]);
  health.exp += ["dwarf", "elf", "orc"].includes(c.stock) ? 1 : 0;
  for (const q of c.attr_mod_questions.Health ?? []) if (q.answer) {
    if (HEALTH.has(q.question)) health.exp += HEALTH.get(q.question);
    else warnings.push(`Unrecognized Health question: ${q.question}`);
  }
  system.health = health;
  const combat = c.lifepaths.some(lp => ["conscript", "squire", "knight", "bandit", "pirate", "military order", "sword singer"].includes(normalize(lp[1])) || ["professional soldier subsetting", "black legion subsetting", "dwarven host subsetting", "protector subsetting"].includes(normalize(lp[0])));
  let steel = 3 + Number(combat) + Number(c.traits.some(t => ["gifted", "faithful"].includes(normalize(t.name)))) + Number(system.perception.exp >= 6) + Number(system.will.exp > 5) + Number(system.will.exp > 7) + Number(system.forte.exp >= 6);
  const steelQuestions = new Map([
    ["Has the character ever been severely wounded?", combat ? 1 : -1],
    ["Has the character ever murdered or killed with his own hand more than once?", 1],
    ["Has the character been tortured, enslaved or beaten terribly over time?", Math.sign(system.will.exp - 4)],
    ["Has the character lead a sheltered life, free of violence and pain?", -1],
    ["Has the character been raised in a competitive (but non-violent) culture - sports, debate, strategy games, courting?", 1],
    ["Has the character given birth to a child?", 1]
  ]);
  for (const q of c.attr_mod_questions.Steel ?? []) if (q.answer) {
    if (steelQuestions.has(q.question)) steel += steelQuestions.get(q.question);
    else warnings.push(`Unrecognized Steel question: ${q.question}`);
  }
  system.steel = {exp: steel, shade: "B"};
  const propertyCost = c.property.reduce((n, v) => n + v.cost, 0);
  const reputationCost = c.reputations.reduce((n, v) => n + REP[v.importance][1], 0);
  system.circles = {exp: Math.max(1, Math.floor(system.will.exp / 2)) + Number(propertyCost + reputationCost >= 50), shade:"B"};
  system.resources = {exp: Math.floor((propertyCost + reputationCost + c.affiliations.reduce((n, v) => n + AFF[v.importance][1], 0)) / 15), shade:"B"};
  for (const k of ABILITIES) if (overrides[k]) Object.assign(system[k], overrides[k]);
  if (overrides.stride != null) system.stride = overrides.stride;
  if (overrides.custom1) system.custom1 = copy(overrides.custom1);
  for (const attr of Object.keys(c.attr_mod_questions)) if (!["Health", "Steel"].includes(attr)) warnings.push(`${attr} could not be calculated; set it on the imported sheet.`);
  if (c.stock !== "man") warnings.push("Add common stock traits and review the emotional attribute; these cannot be fully reconstructed from this file.");
  if (c.brutal_life_withdrawn || c.lifepaths.some(lp => lp[2] || lp[3])) warnings.push("Brutal Life choices require manual review of traits and stat penalties.");
  if (Object.keys(c.approp_weapons ?? {}).length || c.lifepaths.some(lp => lp[5])) warnings.push("Appropriate weapons / weapon-of-choice selections are preserved in source data. Add the specific weapon items manually.");
  return {system, warnings};
}

export function createItem(row, document, stats, override = {}) {
  if (row.kind === "lifepath" || override.skip) return null;
  // Personal connections always come directly from the export, never a compendium.
  const personal = ["relationship", "affiliation", "reputation"].includes(row.kind);
  if (personal) document = undefined;
  const data = document ? copy(document) : {name: row.name, type: row.types[0], system:{}};
  // Explicit allowlist prevents document IDs, ownership, folder and effects leaking into the actor.
  const item = {name: row.name, type:data.type, img:data.img, system:copy(data.system ?? {}), flags:copy(data.flags ?? {})};
  if (data.effects) item.effects = copy(data.effects).map(({_id, ...effect}) => effect);
  const s = item.system;
  if (!document && row.kind !== "trait") s.description = personal ? row.source.desc : "Imported from Web Burner.";
  if (row.kind === "skill") {
    if (!document && /-wise$/i.test(row.name)) s.root1 = "perception";
    Object.assign(s, skillValue(stats, row.source, s, override));
    Object.assign(s, {routine:0, difficult:0, challenging:0, persona:0, fate:0, deeds:0, learningProgress:0});
    if (!document) s.skilltype = "special";
    if (s.magical) s.open = true;
  }
  if (!document && row.kind === "trait") { s.traittype = override.traittype ?? "character"; s.text = "Imported placeholder. Set the trait type and mechanics from your rules."; }
  if (["gear", "property"].includes(row.kind)) s.pointCost = row.source.cost;
  if (row.kind === "relationship") Object.assign(s, {influence:row.source.importance, immediateFamily:!!row.source.isImmedFam, otherFamily:!!row.source.isOtherFam, romantic:!!row.source.isRomantic, forbidden:!!row.source.isForbidden, hateful:!!row.source.isHateful, building:false});
  if (row.kind === "affiliation") s.dice = AFF[row.source.importance][0];
  if (row.kind === "reputation") s.dice = REP[row.source.importance][0];
  item.flags[ID] = {source:copy(row.source), sourceUuid:document?.uuid ?? null, placeholder:!document && !personal};
  return item;
}

export function buildActor(c, rows, resolved, actorType = "character", importWarnings = [], report = []) {
  requireValue(["character", "npc"].includes(actorType), "Choose Character or NPC.");
  const {system, warnings} = baseCharacter(c, rows, resolved);
  warnings.push(...importWarnings);
  if (system.age == null) delete system.age;
  for (const k of ABILITIES) requireValue(Number.isInteger(system[k].exp) && system[k].exp >= 0 && system[k].exp <= 100 && ["B","G","W"].includes(system[k].shade), `Invalid ${k} value.`);
  const items = [];
  for (const row of rows) {
    try { const item = createItem(row, resolved.get(row.id), system); if (item) items.push(item); }
    catch (error) { warnings.push(`${row.kind} "${row.name}" was skipped: ${error.message}`); }
  }
  // BWActor skips its starting items when Actor.create receives embedded items.
  for (const type of ["belief", "instinct"]) for (const label of ["1", "2", "3", "Special"]) items.push({name:`${type === "belief" ? "Belief" : "Instinct"} ${label}`,type,system:{text:""}});
  if (actorType === "npc") {
    // NPC sheets store these values; unlike character sheets they don't derive them.
    const reflexes = average(system, ["perception", "agility", "speed"]);
    reflexes.exp = Math.floor((system.perception.exp + system.agility.exp + system.speed.exp) / 3) + ["perception", "agility", "speed"].filter(k => system[k].shade !== reflexes.shade).length;
    const woundShade = average(system, ["power", "forte"]).shade;
    const mortal = (c.stock === "troll" ? Math.ceil : Math.floor)((system.power.exp + system.forte.exp) / 2) + 6 + Number(system.power.shade !== system.forte.shade);
    const su = Math.floor(system.forte.exp / 2) + 1, gap = Math.ceil(system.forte.exp / 2);
    const tr = Math.min(mortal - 1, su + gap * 4), se = Math.min(tr - 1, su + gap * 3);
    const mi = Math.min(se - 1, su + gap * 2), li = Math.min(mi - 1, su + gap);
    system.reflexes = reflexes.exp; system.reflexesShade = reflexes.shade;
    system.hesitation = 10 - system.will.exp - ({B:0,G:2,W:3})[system.will.shade];
    system.ptgs = {suThresh:su, liThresh:li, miThresh:mi, seThresh:se, trThresh:tr, moThresh:mortal, suShade:system.forte.shade, liShade:woundShade, miShade:woundShade, seShade:woundShade, trShade:woundShade, woundShade};
    system.bio = `${escapeHTML(c.stock)}${system.age == null ? "" : `, age ${system.age}`}<br>${escapeHTML(system.lifepathString)}`;
    delete system.age; delete system.stock; delete system.lifepathString;
    delete system.settings;
  }
  return {name:c.name.trim(), type:actorType, system, items, flags:{[ID]:{version:2, source:copy(c), warnings:[...new Set(warnings)], report:copy(report)} }};
}
