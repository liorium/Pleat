// Pleat: ověří převod stisku na globální zkratku (src/lib/windowHotkey.ts).
// Spuštění: node scripts/window-hotkey-check.mjs (Node 22.18+ umí .ts bez překladu).

import assert from "node:assert/strict";

import {
  DEFAULT_WINDOW_HOTKEY,
  hotkeyFromEvent,
  resolveWindowHotkey,
  sanitizeWindowHotkey,
} from "../src/lib/windowHotkey.ts";

const press = (code, mods = "") => ({
  code,
  ctrlKey: mods.includes("c"),
  altKey: mods.includes("a"),
  shiftKey: mods.includes("s"),
  metaKey: mods.includes("w"),
});

// Písmena, číslice, funkční klávesy a znaky podle fyzické klávesy.
assert.deepEqual(hotkeyFromEvent(press("KeyE", "ca")), { modifiers: 3, vk: 0x45, label: "Ctrl+Alt+E" });
assert.deepEqual(hotkeyFromEvent(press("Digit1", "a")), { modifiers: 1, vk: 0x31, label: "Alt+1" });
assert.deepEqual(hotkeyFromEvent(press("F12", "c")), { modifiers: 2, vk: 0x7b, label: "Ctrl+F12" });
assert.deepEqual(hotkeyFromEvent(press("Backquote", "c")), { modifiers: 2, vk: 0xc0, label: "Ctrl+`" });
assert.deepEqual(hotkeyFromEvent(press("Space", "casw")), { modifiers: 15, vk: 0x20, label: "Ctrl+Alt+Shift+Win+Space" });

// Bez Ctrl / Alt / Win by zkratka spolkla psaní.
assert.equal(hotkeyFromEvent(press("KeyE")), "modifier");
assert.equal(hotkeyFromEvent(press("KeyE", "s")), "modifier");

// Klávesy, které zkratkou být nemůžou; Alt+F4 zavírá okna.
assert.equal(hotkeyFromEvent(press("ControlLeft", "c")), null);
assert.equal(hotkeyFromEvent(press("Escape", "c")), null);
assert.equal(hotkeyFromEvent(press("F25", "c")), null);
assert.equal(hotkeyFromEvent(press("F4", "a")), null);
assert.equal(hotkeyFromEvent(press("F4", "as")), null);
assert.deepEqual(hotkeyFromEvent(press("F4", "ca")), { modifiers: 3, vk: 0x73, label: "Ctrl+Alt+F4" });

// Načtení ze souboru: jen úplná a platná hodnota.
const saved = { modifiers: 3, vk: 0x45, label: "Ctrl+Alt+E" };
assert.deepEqual(sanitizeWindowHotkey(JSON.parse(JSON.stringify(saved))), saved);
for (const bad of [null, "x", {}, { ...saved, modifiers: 4 }, { ...saved, modifiers: 16 }, { ...saved, vk: 0 }, { ...saved, vk: 1.5 }, { ...saved, label: "" }]) {
  assert.equal(sanitizeWindowHotkey(bad), null);
}

// Výchozí zkratka: platí, dokud není nic uloženo; zrušená (false) zůstane zrušená.
assert.deepEqual(hotkeyFromEvent(press("Space", "cs")), DEFAULT_WINDOW_HOTKEY);
assert.deepEqual(sanitizeWindowHotkey(DEFAULT_WINDOW_HOTKEY), DEFAULT_WINDOW_HOTKEY);
assert.deepEqual(resolveWindowHotkey(null), DEFAULT_WINDOW_HOTKEY);
assert.deepEqual(resolveWindowHotkey(undefined), DEFAULT_WINDOW_HOTKEY);
assert.equal(resolveWindowHotkey(false), null);
assert.deepEqual(resolveWindowHotkey(saved), saved);
assert.equal(resolveWindowHotkey({ ...saved, vk: 0 }), null);

console.log("window-hotkey-check — OK");
