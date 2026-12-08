import {
  recordSort,
  recordView,
  resolveSort,
  resolveView,
  sanitizeSortMemory,
  type SortChoice,
  type SortMemory,
} from "./sortMemory";
import * as storage from "./storage";
import { useStorage } from "./useStorage";
import type { ViewMode } from "../types";

/**
 * Pleat: paměť řazení napojená na úložiště. Pravidla jsou v sortMemory.ts,
 * tady jen čtení ze settings.json (přes storage.ts) a zápis.
 */

// Surová hodnota má novou identitu jen při zápisu — čistí se jednou, ne při každém renderu.
let lastRaw: unknown;
let lastMemory: SortMemory | null = null;

/** Paměť řazení v ověřeném tvaru; bez argumentu aktuální stav úložiště. */
export function readSortMemory(raw: unknown = storage.getSnapshot().sortMemory): SortMemory {
  if (lastMemory === null || raw !== lastRaw) {
    lastRaw = raw;
    lastMemory = sanitizeSortMemory(raw);
  }
  return lastMemory;
}

export function useSortMemory(): SortMemory {
  return readSortMemory(useStorage().sortMemory);
}

/** Řazení složky podle paměti; null = panel bez složky (platí stav záložky). */
export function useRememberedSort(path: string | null): SortChoice | null {
  const memory = useSortMemory();
  return path === null ? null : resolveSort(memory, storage.pathKey(path));
}

/** Uživatel ve složce změnil řazení (záhlaví sloupce, menu). */
export function rememberSort(path: string, sort: SortChoice): void {
  void storage.setSortMemory(recordSort(readSortMemory(), storage.pathKey(path), sort));
}

/** Zobrazení složky podle paměti — čte se i mimo render (obnova snímku záložky). */
export function rememberedView(path: string): ViewMode {
  return resolveView(readSortMemory(), storage.pathKey(path));
}

/** Zobrazení složky podle paměti; null = panel bez složky (platí stav záložky). */
export function useRememberedView(path: string | null): ViewMode | null {
  const memory = useSortMemory();
  return path === null ? null : resolveView(memory, storage.pathKey(path));
}

/** Uživatel ve složce přepnul zobrazení (toolbar, menu, zkratka). */
export function rememberView(path: string, view: ViewMode): void {
  void storage.setSortMemory(recordView(readSortMemory(), storage.pathKey(path), view));
}
