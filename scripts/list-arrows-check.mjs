// Pleat: ověří šipky vlevo / vpravo v seznamu (procházení složek jako v column view).
// Spuštění: node scripts/list-arrows-check.mjs — proti běžícímu dev buildu v demo
// prostředí (CLAUDE.md: --config scripts/docs-media/demo-conf.json, port 9333).
// Vlastní složku C:\Demo\Documents\Arrows si vytvoří a na konci ji smaže.

import fs from "node:fs";

import { panel, setup } from "./docs-media/setup.mjs";

const base = "C:\\Demo\\Documents\\Arrows";
fs.mkdirSync(`${base}\\Empty`, { recursive: true });
fs.mkdirSync(`${base}\\Sub\\Deep`, { recursive: true });
fs.writeFileSync(`${base}\\Sub\\Deep\\beta.txt`, "beta");

let failed = 0;
const check = (label, ok, detail) => {
  if (!ok) failed += 1;
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok ? "" : `: ${JSON.stringify(detail)}`}`);
};

const c = await setup(1280, 800, { tabs: { active: 0, items: [panel("Documents\\Arrows", "list"), panel("Projects", "list")] } });
await c.sleep(1000);

const folder = () => c.evaluate(`document.querySelector('.fw-toolbar h1')?.dataset.tooltip ?? null`);
const selected = () =>
  c.evaluate(`[...document.querySelectorAll('[role="option"][aria-selected="true"]')].map((row) => row.dataset.path)`);
const key = async (name, vk, modifiers = 0) => {
  await c.key(name, name, vk, modifiers);
  await c.sleep(800);
};
// Zapamatované zobrazení může záložku přepnout jinam — přepíná se tlačítkem v toolbaru.
const view = async (label) => {
  const at = await c.evaluate(
    `(() => { const r = document.querySelector('button[aria-label="${label}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  await c.click(at.x, at.y);
  await c.sleep(800);
};
const state = async () => ({ folder: await folder(), selected: await selected() });
const is = (now, dir, picked) => now.folder === dir && JSON.stringify(now.selected) === JSON.stringify(picked);

await view("View as List");
await key("Home", 36);
await key("ArrowDown", 40);
await key("ArrowRight", 39);
check("vpravo otevře složku a označí v ní první položku", is(await state(), `${base}\\Sub`, [`${base}\\Sub\\Deep`]), await state());
await key("ArrowRight", 39);
check("vpravo podruhé jde o úroveň hlouběji", is(await state(), `${base}\\Sub\\Deep`, [`${base}\\Sub\\Deep\\beta.txt`]), await state());
await key("ArrowRight", 39);
check("vpravo na souboru nic nedělá", is(await state(), `${base}\\Sub\\Deep`, [`${base}\\Sub\\Deep\\beta.txt`]), await state());
await key("ArrowLeft", 37);
check("vlevo jde o úroveň výš a označí opuštěnou složku", is(await state(), `${base}\\Sub`, [`${base}\\Sub\\Deep`]), await state());
await key("ArrowRight", 39, 8);
await key("ArrowLeft", 37, 8);
check("se Shiftem se nikam nejde", (await folder()) === `${base}\\Sub`, await state());
await key("ArrowLeft", 37);
await key("Home", 36);
await key("ArrowRight", 39);
check("prázdná složka zůstane bez výběru", is(await state(), `${base}\\Empty`, []), await state());
await key("ArrowLeft", 37);
check("z prázdné složky zpět", is(await state(), base, [`${base}\\Empty`]), await state());

await view("View as Icons");
await key("Home", 36);
await key("ArrowRight", 39);
check("v ikonách šipka jen posune výběr", is(await state(), base, [`${base}\\Sub`]), await state());
await view("View as List");

c.close();
fs.rmSync(base, { recursive: true, force: true });
console.log(failed === 0 ? "ok" : `failed: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
