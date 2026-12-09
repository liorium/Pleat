// Pleat: ověří pravidla paměti řazení a zobrazení (src/lib/sortMemory.ts).
// Spuštění: node scripts/sort-memory-check.mjs (Node 22.18+ umí .ts bez překladu).

import assert from "node:assert/strict";

import {
  DEFAULT_SORT_MEMORY,
  addException,
  recordSort,
  recordView,
  removeException,
  resolveSort,
  resolveView,
  sanitizeSortMemory,
} from "../src/lib/sortMemory.ts";

const byDate = { key: "modified", direction: "desc" };
const bySize = { key: "size", direction: "asc" };
const byName = { key: "name", direction: "asc" };

// Výchozí stav: všude název vzestupně.
assert.deepEqual(resolveSort(DEFAULT_SORT_MEMORY, "c:\\a"), byName);

// Režim „all": změna v jedné složce platí ve všech.
let memory = recordSort(DEFAULT_SORT_MEMORY, "c:\\a", byDate);
assert.deepEqual(resolveSort(memory, "c:\\b"), byDate);
assert.deepEqual(memory.folders, {});

// Výjimka převezme řazení, které je právě vidět, a dál má vlastní.
memory = addException(memory, "c:\\down", "C:\\Down", byDate, "icon");
assert.deepEqual(resolveSort(memory, "c:\\down"), byDate);
memory = recordSort(memory, "c:\\down", bySize);
assert.deepEqual(resolveSort(memory, "c:\\down"), bySize);
assert.deepEqual(resolveSort(memory, "c:\\a"), byDate, "výjimka nesmí přepsat společné řazení");

// Společná změna se výjimky netýká; podsložka výjimky výjimkou není.
memory = recordSort(memory, "c:\\a", byName);
assert.deepEqual(resolveSort(memory, "c:\\down"), bySize);
assert.deepEqual(resolveSort(memory, "c:\\down\\sub"), byName);

// Stejná výjimka podruhé nic nezmění.
assert.equal(addException(memory, "c:\\down", "C:\\Down", byName, "list"), memory);

// Režim „folder": každá složka zvlášť, bez záznamu platí společné řazení.
let perFolder = { ...memory, mode: "folder" };
assert.deepEqual(resolveSort(perFolder, "c:\\b"), byName);
perFolder = recordSort(perFolder, "c:\\b", byDate);
assert.deepEqual(resolveSort(perFolder, "c:\\b"), byDate);
assert.deepEqual(resolveSort(perFolder, "c:\\c"), byName);
assert.deepEqual(perFolder.shared, byName, "v režimu folder se společné řazení nemění");

// Zpět do „all": záznamy složek spí, výjimka platí dál.
const back = { ...perFolder, mode: "all" };
assert.deepEqual(resolveSort(back, "c:\\b"), byName);
assert.deepEqual(resolveSort(back, "c:\\down"), bySize);

// Odebrání výjimky smaže i její řazení.
const removed = removeException(back, "c:\\down");
assert.deepEqual(resolveSort(removed, "c:\\down"), byName);
assert.equal("c:\\down" in removed.folders, false);
assert.equal(removeException(removed, "c:\\down"), removed);

// Načtení ze souboru: neplatné části se zahodí, platné zůstanou.
assert.equal(sanitizeSortMemory(null), DEFAULT_SORT_MEMORY);
assert.equal(sanitizeSortMemory("x"), DEFAULT_SORT_MEMORY);
assert.deepEqual(
  sanitizeSortMemory({
    mode: "folder",
    shared: { key: "size", direction: "desc" },
    exceptions: { "c:\\down": "C:\\Down", "": "x", "c:\\bad": 5 },
    folders: { "c:\\down": { key: "kind" }, "c:\\bad": { key: "nope" }, "c:\\x": "y" },
  }),
  {
    mode: "folder",
    shared: { key: "size", direction: "desc" },
    exceptions: { "c:\\down": "C:\\Down" },
    folders: { "c:\\down": { key: "kind", direction: "asc" } },
    // Starší uložený tvar zobrazení nemá — řazení zůstane, zobrazení je výchozí.
    sharedView: "icon",
    folderViews: {},
  },
);
assert.deepEqual(sanitizeSortMemory({ mode: "x", shared: { key: "nope" }, exceptions: [], folders: 1 }), DEFAULT_SORT_MEMORY);
// Uložené a znovu načtené se nezmění.
assert.deepEqual(sanitizeSortMemory(JSON.parse(JSON.stringify(perFolder))), perFolder);

// Zobrazení se řídí stejnými pravidly a řazení se nedotkne.
assert.equal(resolveView(DEFAULT_SORT_MEMORY, "c:\\a"), "icon");
let views = recordView(DEFAULT_SORT_MEMORY, "c:\\a", "list");
assert.equal(resolveView(views, "c:\\b"), "list");
assert.deepEqual(views.folderViews, {});
assert.deepEqual(views.shared, byName);

// Výjimka převezme zobrazení, které je právě vidět, a dál má vlastní.
views = addException(views, "c:\\pics", "C:\\Pics", byName, "list");
assert.equal(resolveView(views, "c:\\pics"), "list");
views = recordView(views, "c:\\pics", "icon");
assert.equal(resolveView(views, "c:\\pics"), "icon");
assert.equal(resolveView(views, "c:\\a"), "list", "výjimka nesmí přepsat společné zobrazení");
assert.deepEqual(resolveSort(views, "c:\\pics"), byName);
views = recordView(views, "c:\\a", "column");
assert.equal(resolveView(views, "c:\\pics"), "icon");
assert.equal(resolveView(views, "c:\\pics\\sub"), "column");

// Režim „folder": každá složka zvlášť, bez záznamu platí společné zobrazení.
const viewsPerFolder = recordView({ ...views, mode: "folder" }, "c:\\b", "list");
assert.equal(resolveView(viewsPerFolder, "c:\\b"), "list");
assert.equal(resolveView(viewsPerFolder, "c:\\c"), "column");
assert.equal(viewsPerFolder.sharedView, "column");
assert.equal(resolveView({ ...viewsPerFolder, mode: "all" }, "c:\\b"), "column");

// Odebrání výjimky smaže i její zobrazení.
const noPics = removeException(views, "c:\\pics");
assert.equal(resolveView(noPics, "c:\\pics"), "column");
assert.equal("c:\\pics" in noPics.folderViews, false);

// Neplatné zobrazení ze souboru se zahodí; uložené a znovu načtené se nezmění.
assert.deepEqual(
  sanitizeSortMemory({ sharedView: "grid", folderViews: { "c:\\a": "list", "c:\\b": "nope", "": "list" } }),
  { ...DEFAULT_SORT_MEMORY, folderViews: { "c:\\a": "list" } },
);
assert.deepEqual(sanitizeSortMemory(JSON.parse(JSON.stringify(viewsPerFolder))), viewsPerFolder);

// Pleat: složky první — chybějící hodnota = zapnuto, uložená false přežije načtení i výjimku.
const mixed = { key: "modified", direction: "desc", foldersFirst: false };
assert.deepEqual(sanitizeSortMemory({ shared: byDate }).shared, byDate);
assert.deepEqual(sanitizeSortMemory({ shared: mixed }).shared, mixed);
assert.deepEqual(sanitizeSortMemory({ shared: { ...byName, foldersFirst: "no" } }).shared, byName);
const withMixed = recordSort(DEFAULT_SORT_MEMORY, "c:\\a", mixed);
assert.deepEqual(sanitizeSortMemory(JSON.parse(JSON.stringify(withMixed))), withMixed);
assert.deepEqual(resolveSort(addException(withMixed, "c:\\x", "C:\\X", mixed, "list"), "c:\\x"), mixed);

console.log("sort-memory-check — OK");
