import type { SortDirection, SortKey } from "../format";
import type { ViewMode } from "../types";

/**
 * Pleat: paměť řazení (okno Nastavení). Řazení panelu neurčuje záložka, ale
 * tahle pravidla: buď jedno společné řazení pro všechny složky, nebo vlastní
 * řazení každé složky. Výjimky mají vlastní řazení vždy.
 * Zobrazení (ikony / seznam / sloupce) se řídí stejnými pravidly.
 *
 * Jen čistá pravidla bez Reactu a bez úložiště (ověřuje je
 * scripts/sort-memory-check.mjs). Klíč složky je vždy `pathKey()` ze storage.ts —
 * dodává ho volající (useSortMemory.ts, SettingsDialog.tsx).
 */

/** `foldersFirst` chybí = složky první (starší uložený tvar ho nemá). */
export type SortChoice = { key: SortKey; direction: SortDirection; foldersFirst?: boolean };

/** all = stejné řazení ve všech složkách, folder = každá složka zvlášť. */
export type SortMode = "all" | "folder";

export type SortMemory = {
  mode: SortMode;
  /** Společné řazení; platí i pro složku, která vlastní záznam ještě nemá. */
  shared: SortChoice;
  /** Výjimky: klíč složky → cesta tak, jak ji uživatel přidal (pro zobrazení). */
  exceptions: Record<string, string>;
  /** Vlastní řazení složek podle klíče. */
  // shortcut: bez limitu počtu složek — zapisuje se jen při ruční změně řazení;
  // limit přidat, kdyby settings.json znatelně narostl.
  folders: Record<string, SortChoice>;
  /** Společné zobrazení a vlastní zobrazení složek — stejná pravidla jako řazení. */
  sharedView: ViewMode;
  folderViews: Record<string, ViewMode>;
};

export const DEFAULT_SORT_MEMORY: SortMemory = {
  mode: "all",
  shared: { key: "name", direction: "asc" },
  exceptions: {},
  folders: {},
  sharedView: "icon",
  folderViews: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeChoice(value: unknown): SortChoice | null {
  if (!isRecord(value)) return null;
  const { key, direction, foldersFirst } = value;
  if (key !== "name" && key !== "modified" && key !== "size" && key !== "kind") return null;
  return {
    key,
    direction: direction === "desc" ? "desc" : "asc",
    ...(typeof foldersFirst === "boolean" ? { foldersFirst } : {}),
  };
}

function sanitizeView(value: unknown): ViewMode | null {
  return value === "icon" || value === "list" || value === "column" ? value : null;
}

/** Hodnota ze settings.json — cokoli neplatného se zahodí, zbytek zůstane. */
export function sanitizeSortMemory(value: unknown): SortMemory {
  if (!isRecord(value)) return DEFAULT_SORT_MEMORY;

  const exceptions: Record<string, string> = {};
  if (isRecord(value.exceptions)) {
    for (const [key, path] of Object.entries(value.exceptions)) {
      if (key !== "" && typeof path === "string" && path !== "") exceptions[key] = path;
    }
  }

  const folders: Record<string, SortChoice> = {};
  if (isRecord(value.folders)) {
    for (const [key, raw] of Object.entries(value.folders)) {
      const choice = sanitizeChoice(raw);
      if (key !== "" && choice !== null) folders[key] = choice;
    }
  }

  // Starší uložený tvar zobrazení nemá — platí výchozí ikony.
  const folderViews: Record<string, ViewMode> = {};
  if (isRecord(value.folderViews)) {
    for (const [key, raw] of Object.entries(value.folderViews)) {
      const view = sanitizeView(raw);
      if (key !== "" && view !== null) folderViews[key] = view;
    }
  }

  return {
    mode: value.mode === "folder" ? "folder" : "all",
    shared: sanitizeChoice(value.shared) ?? DEFAULT_SORT_MEMORY.shared,
    exceptions,
    folders,
    sharedView: sanitizeView(value.sharedView) ?? DEFAULT_SORT_MEMORY.sharedView,
    folderViews,
  };
}

/** Má složka vlastní řazení? V režimu „folder" každá, jinak jen výjimky. */
export function hasOwnSort(memory: SortMemory, key: string): boolean {
  return memory.mode === "folder" || Object.prototype.hasOwnProperty.call(memory.exceptions, key);
}

/** Řazení, které se má ve složce ukázat. */
export function resolveSort(memory: SortMemory, key: string): SortChoice {
  if (!hasOwnSort(memory, key)) return memory.shared;
  return Object.prototype.hasOwnProperty.call(memory.folders, key) ? memory.folders[key] : memory.shared;
}

/** Uživatel ve složce změnil řazení — zapíše se složce, nebo jako společné. */
export function recordSort(memory: SortMemory, key: string, sort: SortChoice): SortMemory {
  if (!hasOwnSort(memory, key)) return { ...memory, shared: sort };
  return { ...memory, folders: { ...memory.folders, [key]: sort } };
}

/** Zobrazení, které se má ve složce ukázat. */
export function resolveView(memory: SortMemory, key: string): ViewMode {
  if (!hasOwnSort(memory, key)) return memory.sharedView;
  return Object.prototype.hasOwnProperty.call(memory.folderViews, key) ? memory.folderViews[key] : memory.sharedView;
}

/** Uživatel ve složce přepnul zobrazení — zapíše se složce, nebo jako společné. */
export function recordView(memory: SortMemory, key: string, view: ViewMode): SortMemory {
  if (!hasOwnSort(memory, key)) return { ...memory, sharedView: view };
  return { ...memory, folderViews: { ...memory.folderViews, [key]: view } };
}

/** Přidá výjimku. Dostane řazení a zobrazení, které je ve složce právě vidět — nic se nezmění. */
export function addException(
  memory: SortMemory,
  key: string,
  path: string,
  shown: SortChoice,
  shownView: ViewMode,
): SortMemory {
  if (Object.prototype.hasOwnProperty.call(memory.exceptions, key)) return memory;
  return {
    ...memory,
    exceptions: { ...memory.exceptions, [key]: path },
    folders: { ...memory.folders, [key]: shown },
    folderViews: { ...memory.folderViews, [key]: shownView },
  };
}

/** Odebere výjimku i její řazení a zobrazení — jinak by se vynořily po přepnutí režimu. */
export function removeException(memory: SortMemory, key: string): SortMemory {
  if (!Object.prototype.hasOwnProperty.call(memory.exceptions, key)) return memory;
  const exceptions = { ...memory.exceptions };
  const folders = { ...memory.folders };
  const folderViews = { ...memory.folderViews };
  delete exceptions[key];
  delete folders[key];
  delete folderViews[key];
  return { ...memory, exceptions, folders, folderViews };
}
