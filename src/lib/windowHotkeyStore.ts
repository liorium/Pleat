import { invoke } from "../fileops";
import * as storage from "./storage";
import { resolveWindowHotkey, type WindowHotkey } from "./windowHotkey";

/**
 * Pleat: globální zkratka pro schování okna napojená na úložiště a na hotkey.rs.
 * Rust nastavení nečte — uloženou zkratku mu po startu pošle frontend.
 */

/** Zkratka, která platí: uložená, výchozí (nic uloženého), nebo žádná (zrušená). */
export function readWindowHotkey(raw: unknown = storage.getSnapshot().windowHotkey): WindowHotkey | null {
  return resolveWindowHotkey(raw);
}

function register(hotkey: WindowHotkey | null): Promise<boolean> {
  return invoke<boolean>("set_window_hotkey", { modifiers: hotkey?.modifiers ?? 0, vk: hotkey?.vk ?? 0 }).catch(
    () => false,
  );
}

// Uloženou zkratku mohl mezitím zabrat jiný program — okno Nastavení to ukáže.
let active = true;
export const windowHotkeyActive = (): boolean => active;

/** Po startu: zaregistruje uloženou (nebo výchozí) zkratku. */
export async function registerSavedWindowHotkey(): Promise<void> {
  const saved = readWindowHotkey();
  if (saved !== null) active = await register(saved);
}

/** Nová zkratka z okna Nastavení (null = zrušit). Uloží se jen ta, kterou systém přijal. */
export async function chooseWindowHotkey(hotkey: WindowHotkey | null): Promise<boolean> {
  const ok = await register(hotkey);
  if (ok) {
    active = true;
    // false = zrušená; null by po restartu znamenalo výchozí zkratku.
    await storage.setWindowHotkey(hotkey ?? false);
    return true;
  }
  // Neúspěšný pokus zrušil i dosavadní registraci — vrátit ji.
  const saved = readWindowHotkey();
  if (saved !== null) active = await register(saved);
  return false;
}
