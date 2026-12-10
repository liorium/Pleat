// Pleat: ověří pravidla zkratek, které jde měnit v Nastavení (src/lib/shortcuts.ts).
// Spuštění: node scripts/shortcuts-check.mjs (Node 22.18+ umí .ts bez překladu).

import assert from "node:assert/strict";

import { bindingFromEvent, bindingLabel, matchesBinding, sameBinding, sanitizeShortcuts } from "../src/lib/shortcuts.ts";

/** Stisk jako z KeyboardEvent; `key` jen tam, kde na něm záleží (shoda s originály). */
const press = (code, { ctrl = false, alt = false, shift = false, meta = false, key = "" } = {}) => ({
  code,
  key,
  ctrlKey: ctrl,
  altKey: alt,
  shiftKey: shift,
  metaKey: meta,
});

// Popisek: Ctrl, Alt, Shift, klávesa — stejně jako zkratky v registru.
assert.equal(bindingLabel({ code: "KeyC", ctrl: true, shift: true }), "Ctrl+Shift+C");
assert.equal(bindingLabel({ code: "Backquote", alt: true }), "Alt+`");
assert.equal(bindingLabel({ code: "Comma", ctrl: true }), "Ctrl+,");
assert.equal(bindingLabel({ code: "Digit5", ctrl: true, alt: true }), "Ctrl+Alt+5");
assert.equal(bindingLabel({ code: "F7" }), "F7");

// Stisk → zkratka.
assert.deepEqual(bindingFromEvent(press("KeyC", { ctrl: true, shift: true })), { code: "KeyC", ctrl: true, shift: true });
assert.deepEqual(bindingFromEvent(press("Digit5", { alt: true })), { code: "Digit5", alt: true });
assert.deepEqual(bindingFromEvent(press("Digit3", { ctrl: true, shift: true })), { code: "Digit3", ctrl: true, shift: true });
assert.deepEqual(bindingFromEvent(press("F7")), { code: "F7" });
assert.deepEqual(bindingFromEvent(press("F7", { shift: true })), { code: "F7", shift: true });
// Bez Ctrl / Alt by zkratka spolkla psaní a hledání podle prvních písmen.
assert.equal(bindingFromEvent(press("KeyA")), "modifier");
assert.equal(bindingFromEvent(press("KeyA", { shift: true })), "modifier");
assert.equal(bindingFromEvent(press("Space")), "modifier");
// Vyhrazené: Ctrl+1…9 přepíná záložky, Alt+F4 a Alt+Space patří Windows.
assert.equal(bindingFromEvent(press("Digit3", { ctrl: true })), "reserved");
assert.equal(bindingFromEvent(press("F4", { alt: true })), "reserved");
assert.equal(bindingFromEvent(press("Space", { alt: true })), "reserved");
// Samotný modifikátor (skutečná klávesnice ho pošle jako první stisk), šipky, Enter, Win → nic.
assert.equal(bindingFromEvent(press("ControlLeft", { ctrl: true })), null);
assert.equal(bindingFromEvent(press("AltLeft", { alt: true })), null);
assert.equal(bindingFromEvent(press("ShiftLeft", { shift: true })), null);
assert.equal(bindingFromEvent(press("ArrowLeft", { alt: true })), null);
assert.equal(bindingFromEvent(press("Enter")), null);
assert.equal(bindingFromEvent(press("KeyC", { ctrl: true, meta: true })), null);

// Shoda se stiskem: originály mají někdy `key`, nové zkratky `code`.
assert.equal(matchesBinding({ key: "c", ctrl: true }, press("KeyC", { ctrl: true, key: "c" })), true);
assert.equal(matchesBinding({ key: "c", ctrl: true }, press("KeyC", { ctrl: true, shift: true, key: "C" })), false);
assert.equal(matchesBinding({ code: "KeyC", ctrl: true, shift: true }, press("KeyC", { ctrl: true, shift: true, key: "C" })), true);
assert.equal(matchesBinding({ code: "Digit1", alt: true }, press("Digit1", { alt: true, key: "+" })), true);

// Stejná zkratka bez ohledu na zápis false.
assert.equal(sameBinding({ code: "Digit1", alt: true }, { code: "Digit1", alt: true, ctrl: false }), true);
assert.equal(sameBinding({ code: "Digit1", alt: true }, { code: "Digit1" }), false);

// Soubor: jen měnitelné příkazy a platné zkratky, zbytek se zahodí.
const editable = ["sortByName", "settings", "toggleFoldersFirst", "copyPath"];
assert.deepEqual(
  sanitizeShortcuts(
    {
      sortByName: { code: "Digit5", alt: true, shift: false },
      copy: { code: "KeyQ", ctrl: true },
      settings: { code: "KeyA" },
      toggleFoldersFirst: { code: "Nope", alt: true },
      copyPath: "Ctrl+Shift+C",
    },
    editable,
  ),
  { sortByName: { code: "Digit5", alt: true } },
);
assert.deepEqual(sanitizeShortcuts(null, editable), {});
assert.deepEqual(sanitizeShortcuts([], editable), {});
const saved = { settings: { code: "F9" }, copyPath: { code: "KeyP", ctrl: true, alt: true } };
assert.deepEqual(sanitizeShortcuts(JSON.parse(JSON.stringify(saved)), editable), saved);

console.log("shortcuts-check — OK");
