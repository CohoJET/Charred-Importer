# Charred Importer for Burning Wheel

Imports Charred / Web Burner `.char` JSON files into the `burningwheel` Foundry VTT system. Looks up skills, traits, gear and property in your own local compendiums, retaining their descriptions and mechanics.

## Compatibility and status

Initial release: 0.1.0. Targets Foundry VTT 14 and Burning Wheel system 1.7.1. Conversion and interface tests run in Node with a simulated Foundry environment. This release has **not yet been verified in a running Foundry server**; installation, actual actor sheets, rolls, and interaction with other modules need the manual smoke test below. Older Foundry/system versions are not supported.

## Installation

In Foundry Setup → Add-on Modules → Install Module, paste this **Manifest URL** and click Install:

```text
https://github.com/CohoJET/Charred-Importer/releases/latest/download/module.json
```

Then enable **Charred Importer for Burning Wheel** in your Burning Wheel world's Manage Modules screen.

For manual installation:

1. Extract `dist/charred-importer-0.1.0.zip` into your Foundry user data directory under `Data/modules/charred-importer/`. `module.json` must be directly inside that folder.
2. Restart Foundry if needed, open a Burning Wheel world, and enable **Charred Importer for Burning Wheel** in Manage Modules.
3. Open Actors and click **Import Web Burner Character**. A macro can also open it:

```js
game.modules.get("charred-importer").api.open();
```

GitHub releases include both the manifest and ZIP. The stable manifest URL follows the latest release, while each manifest points to its versioned ZIP.

## Importing

Choose a `.char` file, select your local Item compendiums and assign their priorities (lower numbers first). World Items can optionally serve as the last fallback. Pack preferences are saved by the GM.

The preview shows resolved items and missing mechanics. Search each row to pick a different local item; up to 60 candidates are shown per search. A unique exact name in the first matching pack is selected automatically. Duplicate names inside that pack require a choice. Matching normalizes case, whitespace, apostrophes, and dash characters; it never automatically accepts a fuzzy match. A match from a different source uses the character's original item name.

For missing skills, enter valid roots, the magical/training flags, and optionally a final exponent and shade. `-wise` skills default to Perception. Missing gear, property and traits become clearly flagged placeholders unless skipped. Placeholders do not invent weapon, armor, spell or die-trait mechanics. A generic gear placeholder is a possession; select the appropriate actual equipment item for combat mechanics.

Lifepaths supply durations and character history. If any duration is missing, enter the character's final age. Final exponent corrections and shades are editable for all six stats, Health, Steel, Circles and Resources. Stat corrections feed dependent calculations. A custom attribute can hold a final emotional attribute such as Grief. Blank exponent fields use the automatic calculation. After making changes, click **Recalculate preview**, review the result, check the review box, and create the character.

Import creates a new actor with embedded items, normal belief/instinct slots, and Bare Fist. It does not update an existing actor. The original source and import report are kept in the actor's `flags.charred-importer`; a JSON review report can also be downloaded before import. Import requires Foundry's actor creation permission and only reads packs available to the current user. Everything runs locally; runtime code makes no external network requests.

## Aliases

In Configure Settings → Charred Importer, **Item aliases (JSON)** can map `kind:normalized name` to a local Item UUID:

```json
{
  "skill:rule of law": "Compendium.world.skills.ITEM_ID",
  "gear:companion animal": "Compendium.world.equipment.ITEM_ID"
}
```

Use the real UUID from your world. The referenced pack must be selected. Supported kinds: `skill`, `trait`, `gear`, `property`, `lifepath`, `relationship`, `affiliation`, `reputation`. An unavailable alias stays unresolved rather than silently selecting something else.

## Calculations and limits

Verified against the Charred Black v1 serializer and calculation code:

- Stat exponents sum allocated points, subtracting five for gray shade.
- Opened skills use the shade-aware average of their roots, halved and rounded down, plus purchased points minus the opening cost (one, or two for magical skills). Zero-point skills are omitted. Local definitions supply magical/training status; verify those flags against your original burner.
- Age sums lifepath years plus one year per setting transition, except for wolves. An explicitly exported duration takes precedence over a local lifepath duration.
- Health and Steel use the exported question answers and the burner's automatic modifiers. Unknown questions are reported. Charred's code applies Steel Will bonuses at **greater than 5 and greater than 7**, despite its question text saying 5 and 7; this importer follows the code and exposes corrections.
- Resources uses property, affiliations and reputation costs divided by 15, rounded down. Circles uses half Will, minimum one, with the burner's property/reputation threshold bonus. Gear and relationship spending do not add Resources dice.

The export is a build recipe, not a finished character sheet. Common stock traits, trait-driven stat/skill bonuses and rounding, some emotional attribute and shade choices, and effects from Brutal Life cannot be completely reconstructed without more rules data. Review and correct them before importing. Required traits not present in the exported trait list must be added manually. Appropriate weapon selections are preserved in source flags but need actual equipment items added manually. Lifepath stat-choice tuples are preserved, not re-added to already allocated stat points. Derived Reflexes, Hesitation, Mortal Wound and wound thresholds are left to the system; trait-dependent system settings may need adjustment on the sheet. No rules compendiums or external rules datasets are bundled.

## Development

Requires Node 24+ and PowerShell for packaging on Windows:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
```

The tests use a self-contained synthetic character and a small hand-checked set of mock compendium documents. Personal `.char` files are ignored by Git. The ZIP excludes character files, tests, dependencies and reference checkouts. `tools/package.ps1` builds the ZIP. `.references/` contains ignored development checkouts of the upstream projects.

To publish a new release, update the version in `module.json` and `package.json`, update the versioned `download` URL, commit, and push a matching `vVERSION` tag. The GitHub Actions release workflow validates, tests, builds, and publishes the manifest and ZIP.

### Foundry smoke test

1. Install in a disposable Foundry 14 Burning Wheel 1.7.1 world with your skill, trait, equipment and lifepath compendiums.
2. Import Agnes. Check twelve opened skills; with matching roots, Bureaucracy B6, Write B4, Observation B5. With the fixture lifepath durations, age is 41. Expected base Health B3, Steel B5, Circles B4, Resources B5.
3. Open the sheet. Confirm belief/instinct slots, Bare Fist, property, a 2D affiliation and a 2D reputation. Roll a skill and attribute; confirm compendium trait mechanics and training are available.
4. Repeat with duplicate names, an unavailable pack, a custom wise, and a missing lifepath. Check manual selection, age correction, skip and placeholders. Confirm source compendiums have not changed.
5. Test a gray stat, a magical skill and a nonhuman character, correcting trait/stock effects in the preview. Check any trait-created affiliations or reputations for duplicates after creation.
6. Attempt import without actor creation permission. Confirm that no actor is created. Cancel an import and confirm the world is unchanged.

## References

- Burning Wheel system: https://github.com/StasTserk/foundry-burningwheel (development reference commit `a55336b`). The system's item browser and character burner informed document mapping and local-source UX.
- Charred Black: https://github.com/modality/charred-black — `burning-serialize.js`, `burning-classes.js`, and `burning.js` informed format and calculation behavior.
- Foundry ApplicationV2 API: https://foundryvtt.com/api/classes/foundry.applications.api.ApplicationV2.html

This is an unofficial integration, unaffiliated with Burning Wheel HQ or Foundry Gaming.
