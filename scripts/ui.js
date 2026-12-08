import {ID, parseChar, escapeHTML as h} from "./core.js";
import {LocalSources, prepareImport} from "./sources.js";

export class Importer extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {id:"charred-importer", classes:["charred-importer"], window:{title:"Import Web Burner Character"}, position:{width:440,height:"auto"}};
  busy = false;

  async _renderHTML() {
    const root = document.createElement("div");
    root.innerHTML = `<form class="ci-form">
      <label>Character file<input name="file" type="file" accept=".char,application/json" required></label>
      <label>Create as<select name="actorType"><option value="character">Character</option><option value="npc">NPC</option></select></label>
      <button type="submit">Import</button>
      <p class="ci-status" role="status"></p>
    </form>`;
    return root;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelector("form").addEventListener("submit", event => {
      event.preventDefault();
      this.importFile();
    });
  }
  async importFile() {
    if (this.busy) return;
    const form = this.element.querySelector("form"), status = form.querySelector(".ci-status");
    const file = form.querySelector('[name="file"]').files[0];
    this.busy = true;
    form.querySelector("button").disabled = true;
    try {
      if (game.system.id !== "burningwheel") throw new Error("This importer requires the Burning Wheel system.");
      if (!game.user.can("ACTOR_CREATE")) throw new Error("You do not have permission to create actors.");
      if (!file) throw new Error("Choose a .char file.");
      if (file.size > 2_000_000) throw new Error("Choose a file smaller than 2 MB.");
      const character = parseChar(await file.text());
      status.textContent = "Importing...";
      const packs = game.packs.contents.filter(p => p.documentName === "Item" && p.visible);
      // World compendiums first, then other installed packs, then World Items.
      packs.sort((a,b) => Number(b.collection.startsWith("world.")) - Number(a.collection.startsWith("world.")));
      const sources = await new LocalSources(packs, game.items.contents).load();
      const data = await prepareImport(character, sources, form.elements.actorType.value);
      const actor = await Actor.create(data, {renderSheet:false});
      if (!actor) throw new Error("Actor creation was cancelled.");
      const warnings = data.flags[ID].warnings;
      ui.notifications.info(`Imported ${h(actor.name)}.`);
      if (warnings.length) {
        const remaining = warnings.length > 5 ? ` (${warnings.length - 5} more; full list in the browser console.)` : "";
        ui.notifications.warn(h(`Import notes: ${warnings.slice(0,5).join(" ")}${remaining}`));
        console.warn(`${ID}: ${actor.name}`, warnings);
      }
      await this.close();
      actor.sheet?.render({force:true});
    } catch (error) {
      status.textContent = error.message;
      ui.notifications.error(h(error.message));
    } finally {
      this.busy = false;
      form.querySelector("button").disabled = false;
    }
  }
}
