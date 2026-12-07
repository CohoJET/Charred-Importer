import {ID} from "./core.js";
import {Importer} from "./ui.js";

Hooks.once("init", () => {
  game.settings.register(ID,"packOrder", {scope:"world",config:false,type:Array,default:[]});
  game.settings.register(ID,"worldFallback", {name:"Use World Items as fallback",hint:"Look in World Items after the selected compendiums.",scope:"world",config:true,type:Boolean,default:false});
  game.settings.register(ID,"aliases", {name:"Item aliases (JSON)",hint:'Map kind:normalized name to a local Item UUID. Example: {"skill:rule of law":"Compendium.world.skills.ITEM_ID"}. Kinds: skill, trait, gear, property, lifepath, relationship, affiliation, reputation.',scope:"world",config:true,type:String,default:"{}"});
});

export function openImporter() {
  if (game.system.id !== "burningwheel") return ui.notifications.error("Charred Importer requires the Burning Wheel system.");
  if (!game.user.can("ACTOR_CREATE")) return ui.notifications.warn("You need permission to create actors.");
  return new Importer().render({force:true});
}

Hooks.once("ready", () => {
  game.modules.get(ID).api = {open:openImporter};
});

Hooks.on("renderActorDirectory", (_app, element) => {
  if (game.system.id !== "burningwheel" || !game.user.can("ACTOR_CREATE")) return;
  const root = element instanceof HTMLElement ? element : element[0];
  if (!root || root.querySelector(".ci-open")) return;
  const target = root.querySelector(".directory-header .header-actions") ?? root.querySelector(".directory-header");
  if (!target) return;
  const button = document.createElement("button");
  button.type="button"; button.className="ci-open";
  button.innerHTML='<i class="fas fa-file-import" inert></i> Import Web Burner Character';
  button.addEventListener("click",openImporter);
  target.append(button);
});
