import {ID, STATS, ABILITIES, parseChar, entries, baseCharacter, createItem, buildActor, escapeHTML as h, normalize} from "./core.js";
import {LocalSources} from "./sources.js";

const rootOptions = (selected = "") => ["", ...STATS, "custom1", "custom2"].map(k => `<option value="${k}" ${k === selected ? "selected" : ""}>${k || "None"}</option>`).join("");
const shadeOptions = selected => ["B","G","W"].map(k => `<option ${k === selected ? "selected" : ""}>${k}</option>`).join("");
const field = (label, input) => `<label>${h(label)} ${input}</label>`;

export class Importer extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {id:"charred-importer", classes:["charred-importer"], window:{title:"Import Web Burner Character", resizable:true}, position:{width:920, height:760}};
  character = null;
  rows = [];
  matches = new Map();
  selections = {};
  resolved = new Map();
  overrides = {};
  itemOverrides = {};
  issues = [];
  error = "";
  busy = false;

  async _renderHTML() {
    const root = document.createElement("div");
    root.innerHTML = `<form class="ci-form">${this.error ? `<p role="alert" class="ci-error">${h(this.error)}</p>` : ""}${this.character ? this.previewHTML() : this.fileHTML()}</form>`;
    return root;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    this.previewSignature = this.formSignature();
    root.querySelector("form").addEventListener("submit", e => e.preventDefault());
    for (const button of root.querySelectorAll("button[data-ci]")) button.addEventListener("click", e => { e.preventDefault(); this.act(button.dataset.ci); });
    for (const input of root.querySelectorAll("[data-search]")) input.addEventListener("input", () => {
      const id = input.dataset.search, select = root.querySelector(`[name="match-${id}"]`);
      const selected = select.value;
      select.innerHTML = this.matchOptions(this.rows.find(r => r.id === id), input.value, selected);
    });
  }
  formSignature() { return JSON.stringify([...new FormData(this.element.querySelector("form"))].filter(([key]) => key !== "reviewed")); }
  fileHTML() {
    const saved = game.settings.get(ID, "packOrder");
    const packs = game.packs.contents.filter(p => p.documentName === "Item" && p.visible);
    packs.sort((a,b) => {
      const ai = saved.indexOf(a.collection), bi = saved.indexOf(b.collection);
      return (ai < 0 ? 9999 : ai) - (bi < 0 ? 9999 : bi) || a.metadata.label.localeCompare(b.metadata.label);
    });
    return `<p>Choose a Charred / Web Burner v1 file. Local compendiums supply skill roots, trait mechanics, descriptions, and equipment.</p>
      ${field("Character file", '<input name="file" type="file" accept=".char,application/json" required>')}
      <h3>Compendiums</h3><p>Lower priority numbers are searched first. Equal priorities follow the order below. Only selected Item packs are read.</p>
      <div class="ci-packs">${packs.map((p,i) => `<label class="ci-pack"><input type="checkbox" name="pack" value="${h(p.collection)}" ${!saved.length || saved.includes(p.collection) ? "checked" : ""}><span>${h(p.metadata.label)} <small>${h(p.collection)}</small></span><input aria-label="Priority for ${h(p.metadata.label)}" type="number" min="1" name="priority-${h(p.collection)}" value="${i+1}"></label>`).join("") || "<p>No readable Item compendiums. You can use World Items or enter missing details manually.</p>"}</div>
      ${field("Use World Items as a fallback", `<input type="checkbox" name="world" ${game.settings.get(ID,"worldFallback") ? "checked" : ""}>`)}
      <p>Aliases can be configured in Module Settings. Nothing is uploaded or fetched from the internet.</p>
      <footer><button type="button" data-ci="load">Read file and find matches</button></footer>`;
  }
  matchOptions(row, query = "", selected = this.selections[row.id] ?? "") {
    const candidates = this.matches.get(row.id).candidates;
    const q = normalize(query);
    const list = candidates.filter(c => !q || normalize(`${c.name} ${c.source}`).includes(q));
    list.sort((a,b) => Number(normalize(b.name) === normalize(row.name)) - Number(normalize(a.name) === normalize(row.name)));
    const shown = list.slice(0,60);
    const choice = candidates.find(c => c.id === selected);
    if (choice && !shown.some(c => c.id === selected)) shown.unshift(choice);
    return `<option value="">${row.kind === "lifepath" ? "No match / use final age" : "Create placeholder / enter details"}</option>${shown.map(c => `<option value="${h(c.id)}" ${c.id === selected ? "selected" : ""}>${h(c.name)} — ${h(c.source)} (${h(c.type)})</option>`).join("")}`;
  }
  previewHTML() {
    const {system,warnings} = baseCharacter(this.character,this.rows,this.resolved,this.overrides);
    this.report = {character:this.character.name, finalValues:system, corrections:this.overrides, warnings:[...warnings,...this.sources.errors], rows:this.rows.map(row => ({name:row.name, kind:row.kind, selected:this.selections[row.id] || null, skipped:!!this.itemOverrides[row.id]?.skip, placeholder:!this.selections[row.id] && row.kind !== "lifepath", source:this.resolved.get(row.id)?.uuid ?? null})), errors:this.issues};
    return `<h2>${h(this.character.name)} <small>${h(this.character.stock)}</small></h2>
      <p>Review matches and final values. Blank correction fields use the calculated value. Recalculate after changing matches or corrections.</p>
      <details open><summary>Review notes (${warnings.length + this.sources.errors.length})</summary><ul>${[...warnings,...this.sources.errors].map(w => `<li>${h(w)}</li>`).join("")}</ul><p>Steel follows Charred's implemented Will thresholds (&gt;5 and &gt;7); correct it here if your table uses the question's printed thresholds (5 and 7).</p></details>
      <h3>Final values and corrections</h3><div class="ci-abilities">${ABILITIES.map(k => field(`${k}: ${system[k].shade}${system[k].exp}`, `<span><input aria-label="${k} exponent correction" name="ability-${k}" type="number" min="0" max="100" placeholder="${system[k].exp}" value="${this.overrides[k]?.exp ?? ""}"><select aria-label="${k} shade" name="shade-${k}">${shadeOptions(this.overrides[k]?.shade ?? system[k].shade)}</select></span>`)).join("")}
      ${field(`Age: ${system.age ?? "unknown"}`, `<input name="age" type="number" min="0" max="10000" placeholder="${system.age ?? "Required"}" value="${this.overrides.age ?? ""}">`)}
      ${field(`Stride: ${system.stride}`, `<input name="stride" type="number" min="0" max="100" placeholder="${system.stride}" value="${this.overrides.stride ?? ""}">`)}
      ${field("Custom attribute name", `<input name="custom-name" value="${h(this.overrides.custom1?.name ?? "")}" placeholder="e.g. Grief">`)}
      ${field("Custom attribute exponent", `<span><input name="custom-exp" type="number" min="0" max="100" value="${this.overrides.custom1?.exp ?? ""}"><select name="custom-shade">${shadeOptions(this.overrides.custom1?.shade ?? "B")}</select></span>`)}</div>
      <h3>Item matches</h3><p>Search each row to find other candidates (up to 60 shown). Duplicate names within a pack require a choice. Unopened skills are omitted. Lifepaths supply age and remain in character history.</p>
      <div class="ci-rows">${this.rows.map(row => this.rowHTML(row, system)).join("")}</div>
      ${this.issues.length ? `<div class="ci-error"><strong>Resolve these before import:</strong><ul>${this.issues.map(i => `<li>${h(i)}</li>`).join("")}</ul></div>` : ""}
      <label class="ci-review"><input type="checkbox" name="reviewed"> I reviewed final values, missing items, trait effects, and stock traits.</label>
      <footer><button type="button" data-ci="reset">Choose another file</button><button type="button" data-ci="recalculate">Recalculate preview</button><button type="button" data-ci="report">Download report</button><button type="button" data-ci="import">Create character</button></footer>`;
  }
  rowHTML(row, stats) {
    const doc = this.resolved.get(row.id), o = this.itemOverrides[row.id] ?? {};
    let result = row.kind === "lifepath" ? "History only" : "";
    try { const item = createItem(row,doc,stats,o); if (item?.type === "skill") result = item.system.training ? `Training (${item.system.shade}${item.system.exp})` : `${item.system.shade}${item.system.exp}`; } catch (e) { result = e.message; }
    const root1 = o.root1 ?? doc?.system?.root1 ?? (/-wise$/i.test(row.name) ? "perception" : "");
    const root2 = o.root2 ?? doc?.system?.root2 ?? "";
    const status = o.skip ? "Skipped" : doc ? `Matched: ${this.matches.get(row.id).candidates.find(c => c.id === this.selections[row.id])?.source}` : this.matches.get(row.id).status === "ambiguous" ? "Ambiguous — choose a match" : this.matches.get(row.id).status === "missing alias" ? "Alias unavailable — choose a match" : row.kind === "lifepath" ? "Missing duration" : "Placeholder — review mechanics";
    return `<section class="ci-row"><div class="ci-row-title"><strong>${h(row.name)}</strong><small>${h(row.kind)} · ${h(status)} · ${h(result)}</small></div>
      <input type="search" data-search="${row.id}" aria-label="Search matches for ${h(row.name)}" placeholder="Search local items…">
      <select aria-label="Match for ${h(row.name)}" name="match-${row.id}">${this.matchOptions(row)}</select>
      ${row.kind !== "lifepath" ? field("Skip", `<input type="checkbox" name="skip-${row.id}" ${o.skip ? "checked" : ""}>`) : ""}
      ${row.kind === "skill" ? `<div class="ci-skill">${field("Root", `<select name="root1-${row.id}">${rootOptions(root1)}</select>`)}${field("Second root", `<select name="root2-${row.id}">${rootOptions(root2)}</select>`)}${field("Final exponent", `<input type="number" min="0" max="100" name="exp-${row.id}" value="${o.exp ?? ""}" placeholder="Auto">`)}${field("Shade", `<select name="skill-shade-${row.id}"><option value="">Auto</option>${["B","G","W"].map(s=>`<option ${o.shade===s?"selected":""}>${s}</option>`).join("")}</select>`)}${field("Training", `<input type="checkbox" name="training-${row.id}" ${(o.training ?? doc?.system?.training ?? /training$/i.test(row.name)) ? "checked" : ""}>`)}${field("Magical", `<input type="checkbox" name="magical-${row.id}" ${(o.magical ?? doc?.system?.magical) ? "checked" : ""}>`)}</div>` : ""}
      ${row.kind === "trait" && !doc ? field("Placeholder trait type", `<select name="traittype-${row.id}">${["character","die","call-on"].map(t=>`<option ${o.traittype===t?"selected":""}>${t}</option>`).join("")}</select>`) : ""}
      </section>`;
  }
  collect() {
    const form = this.element.querySelector("form"), fd = new FormData(form);
    const number = name => {
      const raw = fd.get(name);
      if (raw === "" || raw == null) return undefined;
      const n = Number(raw);
      if (!Number.isSafeInteger(n) || n < 0 || n > (name === "age" ? 10000 : 100)) throw new Error(`Invalid numeric correction: ${name}`);
      return n;
    };
    this.overrides = {};
    for (const k of ABILITIES) {
      const exp = number(`ability-${k}`), shade = fd.get(`shade-${k}`);
      // Always record the shade choice; blank exponent keeps the automatic value.
      this.overrides[k] = {shade, ...(exp == null ? {} : {exp})};
    }
    this.overrides.age = number("age"); this.overrides.stride = number("stride");
    const customName = String(fd.get("custom-name") ?? "").trim();
    if (customName) {
      const exp = number("custom-exp");
      if (exp == null) throw new Error("Enter a final exponent for the custom attribute.");
      this.overrides.custom1 = {name:customName, exp, shade:fd.get("custom-shade")};
    }
    for (const row of this.rows) {
      const selection = fd.get(`match-${row.id}`) ?? "";
      const changed = selection !== this.selections[row.id];
      const o = {skip:fd.has(`skip-${row.id}`)};
      if (row.kind === "skill") {
        // A newly selected document supplies its roots and flags on the next preview.
        if (!changed) Object.assign(o, {root1:fd.get(`root1-${row.id}`),root2:fd.get(`root2-${row.id}`),training:fd.has(`training-${row.id}`),magical:fd.has(`magical-${row.id}`)});
        const exp = number(`exp-${row.id}`); if (exp != null) o.exp = exp;
        if (fd.get(`skill-shade-${row.id}`)) o.shade = fd.get(`skill-shade-${row.id}`);
      }
      if (fd.get(`traittype-${row.id}`)) o.traittype = fd.get(`traittype-${row.id}`);
      this.itemOverrides[row.id] = o;
      this.selections[row.id] = selection;
    }
    return fd.has("reviewed");
  }
  async resolve() {
    const next = new Map();
    for (const row of this.rows) if (this.selections[row.id] && !this.itemOverrides[row.id]?.skip) next.set(row.id, await this.sources.document(this.selections[row.id]));
    this.resolved = next;
    const {system} = baseCharacter(this.character,this.rows,next,this.overrides);
    this.issues = [];
    if (system.age == null) this.issues.push("Enter the final age or match all lifepaths.");
    for (const row of this.rows) try { createItem(row,next.get(row.id),system,this.itemOverrides[row.id]); } catch(e) { this.issues.push(`${row.name}: ${e.message}`); }
  }
  async act(action) {
    if (this.busy) return;
    this.busy = true; this.error = "";
    this.element.querySelectorAll("button").forEach(b=>b.disabled=true);
    try {
      if (action === "load") {
        const form = this.element.querySelector("form"), fd = new FormData(form), file = form.querySelector('[name="file"]').files[0];
        if (!file) throw new Error("Choose a .char file.");
        if (file.size > 2_000_000) throw new Error("Choose a file smaller than 2 MB.");
        const character = parseChar(await file.text()), rows = entries(character);
        const packIds = fd.getAll("pack").sort((a,b)=>Number(fd.get(`priority-${a}`))-Number(fd.get(`priority-${b}`)));
        const aliases = JSON.parse(game.settings.get(ID,"aliases") || "{}");
        if (!aliases || Array.isArray(aliases) || typeof aliases !== "object" || Object.values(aliases).some(v=>typeof v!=="string")) throw new Error("Aliases must be a JSON object mapping kind:name to item UUID strings.");
        this.sources = await new LocalSources(packIds.map(id=>game.packs.get(id)), fd.has("world") ? game.items.contents : []).load();
        this.selections = {}; this.itemOverrides = {}; this.overrides = {}; this.matches = new Map();
        for (const row of rows) { const match = this.sources.match(row, aliases); this.matches.set(row.id,match); this.selections[row.id] = match.selected; }
        this.rows = rows; this.character = character;
        await this.resolve();
        if (game.user.isGM) { await game.settings.set(ID,"packOrder",packIds); await game.settings.set(ID,"worldFallback",fd.has("world")); }
      } else if (action === "reset") {
        this.character = null; this.error = ""; this.issues = [];
      } else {
        const changed = this.formSignature() !== this.previewSignature;
        const reviewed = this.collect();
        await this.resolve();
        // Refresh the report from the same data used for actor creation.
        this.previewHTML();
        if (action === "report") {
          const blob = new Blob([JSON.stringify(this.report,null,2)], {type:"application/json"});
          const url = URL.createObjectURL(blob), a = document.createElement("a");
          a.href=url; a.download="charred-import-report.json"; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
        }
        if (action === "import") {
          if (changed) throw new Error("Preview updated with your changes. Review the recalculated values, then check the review box and create the character.");
          if (!reviewed) throw new Error("Review the preview and check the review box before creating the character.");
          if (!game.user.can("ACTOR_CREATE")) throw new Error("You do not have permission to create actors.");
          if (game.system.id !== "burningwheel") throw new Error("This importer requires the Burning Wheel system.");
          if (this.issues.length) throw new Error("Resolve the listed import errors first.");
          const data = buildActor(this.character,this.rows,this.resolved,this.overrides,this.itemOverrides,this.report.rows);
          // A single document creation includes all embedded items. No existing actor is modified.
          const actor = await Actor.create(data, {renderSheet:false});
          if (!actor) throw new Error("Actor creation was cancelled by Foundry or another module.");
          ui.notifications.info(`Imported ${actor.name}.`);
          await this.close();
          actor.sheet?.render({force:true});
          return;
        }
      }
    } catch (error) { this.error = error.message; console.error(`${ID}:`, error); }
    finally { this.busy=false; }
    if (this.rendered) await this.render({force:true});
  }
}
