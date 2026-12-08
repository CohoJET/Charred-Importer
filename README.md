# Charred Importer for Burning Wheel

Import Charred / Web Burner `.char` files into Foundry's Burning Wheel system.

## Install

In Foundry Setup → Add-on Modules → Install Module, paste this Manifest URL:

```text
https://github.com/CohoJET/Charred-Importer/releases/latest/download/module.json
```

Enable **Charred Importer for Burning Wheel** in your world. Existing users can click **Check for Updates** in Foundry's module manager.

Targets Foundry 14 and Burning Wheel 1.7.1. Live Foundry sheet and roll verification is still pending; conversion and interface tests use a simulated Foundry environment.

## Use

Open Actors → **Import Web Burner Character**, select a `.char` file, choose **Character** or **NPC**, and click **Import**. The actor is created and its sheet opens immediately. Missing data produces a warning; there is no comparison screen or confirmation checkbox.

The importer searches readable world Item compendiums first, other installed Item compendiums second, and World Items last. It uses exact names after normalizing case, whitespace, apostrophes, and dashes. Duplicate matches use the first match and produce a warning.

- Skills use local definitions to calculate roots and exponents. Unknown skills that cannot be calculated are skipped with a warning. Custom `-wise` skills can be created using Perception.
- Traits use local definitions when available; missing traits are created as named character traits with a warning.
- Equipment and property are created even when no match exists. Unmatched equipment becomes a named possession without invented weapon or armor stats. Matched equipment retains its existing local stats.
- Relationships, affiliations, and reputations are always created directly from the export, including their relationship flags and dice. They do not require compendium matches.
- Character and NPC imports receive belief and instinct slots. NPC imports also calculate their stored Reflexes, Hesitation, and wound thresholds.

No existing actor is modified. The source and warnings are preserved in `actor.flags["charred-importer"]`. Full warning details are also logged in the browser console. Nothing is uploaded or fetched from the internet during import.

You can also open the importer from a macro:

```js
game.modules.get("charred-importer").api.open();
```

## Limits

The `.char` format stores building choices rather than final sheet values. Common stock traits, some trait-driven adjustments, emotional attributes, Brutal Life effects, and weapon-of-choice selections may need to be set on the imported sheet. If lifepath durations cannot be found, age stays at the sheet's default and a warning is shown. No rules databases are bundled.

Calculations follow Charred Black v1, including its implemented Steel Will bonuses at greater than 5 and greater than 7. Correct the result on the sheet if your table uses the printed question thresholds of 5 and 7.

## Development and releases

Requires Node 24+ and PowerShell for packaging on Windows:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
```

Tests use a self-contained synthetic character and mock compendiums. Personal `.char` files and reference checkouts are ignored by Git and excluded from release archives.

For a release, update `module.json`, `package.json`, the lockfile, and the versioned download URL. Push a matching `vVERSION` tag; GitHub Actions tests, builds, and publishes the manifest and ZIP. The stable manifest URL follows the latest release.

Development references: [Burning Wheel system](https://github.com/StasTserk/foundry-burningwheel), [Charred Black](https://github.com/modality/charred-black), and [Foundry ApplicationV2 API](https://foundryvtt.com/api/classes/foundry.applications.api.ApplicationV2.html).

Unofficial integration, unaffiliated with Burning Wheel HQ or Foundry Gaming.
