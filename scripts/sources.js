import {normalize, copy, entries, buildActor} from "./core.js";

// Pack order is significant. Only an unambiguous exact match in the highest
// matching source wins automatically. Suggestions always need a selection.
export class LocalSources {
  constructor(packs, worldItems = []) { this.packs = packs; this.worldItems = worldItems; this.index = []; this.errors = []; this.cache = new Map(); }
  async load() {
    this.index = []; this.errors = [];
    for (const pack of this.packs) {
      try {
        const index = await pack.getIndex({fields:["name", "type"]});
        for (const i of index) this.index.push({id:`Compendium.${pack.collection}.${i._id}`, name:i.name, type:i.type, source:pack.metadata.label, pack, documentId:i._id});
      } catch (error) { this.errors.push(`${pack.metadata.label}: ${error.message}`); }
    }
    for (const item of this.worldItems) this.index.push({id:item.uuid, name:item.name, type:item.type, source:"World Items", document:item});
    return this;
  }
  match(row, aliases = {}) {
    const key = `${row.kind}:${normalize(row.name)}`;
    const alias = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
    const candidates = this.index.filter(i => row.types.includes(i.type));
    if (alias) {
      const target = candidates.find(i => i.id === alias);
      return {selected:target?.id ?? "", candidates, status:target ? "alias" : "missing alias"};
    }
    const exact = candidates.filter(i => normalize(i.name) === normalize(row.name));
    const top = exact[0];
    const sameSource = top ? exact.filter(i => i.pack ? i.pack.collection === top.pack?.collection : !top.pack) : [];
    return {selected:sameSource.length === 1 ? top.id : "", candidates, status:sameSource.length === 1 ? "matched" : exact.length ? "ambiguous" : "missing"};
  }
  async document(id) {
    if (!id) return undefined;
    if (this.cache.has(id)) return copy(this.cache.get(id));
    const entry = this.index.find(i => i.id === id);
    if (!entry) throw new Error(`Item is no longer available: ${id}`);
    const doc = entry.document ?? await entry.pack.getDocument(entry.documentId);
    if (!doc) throw new Error(`Could not load ${entry.name} from ${entry.source}.`);
    const data = {...doc.toObject(), uuid:doc.uuid};
    this.cache.set(id, data);
    return copy(data);
  }
}

export async function prepareImport(character, sources, actorType) {
  const rows = entries(character), resolved = new Map(), warnings = [...sources.errors], report = [];
  for (const row of rows) {
    if (["relationship", "affiliation", "reputation"].includes(row.kind)) continue;
    const match = sources.match(row);
    let selected = match.selected;
    if (match.status === "ambiguous") {
      selected = match.candidates.find(c => normalize(c.name) === normalize(row.name))?.id;
      warnings.push(`Multiple matches for "${row.name}"; used the first local match.`);
    }
    if (selected) {
      try { resolved.set(row.id, await sources.document(selected)); }
      catch (error) { warnings.push(error.message); }
    }
    if (!resolved.has(row.id)) warnings.push(`Not found locally: ${row.kind} "${row.name}".`);
    report.push({name:row.name, kind:row.kind, source:resolved.get(row.id)?.uuid ?? null});
  }
  return buildActor(character, rows, resolved, actorType, warnings, report);
}
