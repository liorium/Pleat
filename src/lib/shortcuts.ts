/**
 * Pleat: zkratky příkazů, které jde měnit v Nastavení (příkazy s `editable`
 * v commands.ts). Tady jen čistá pravidla — ověřuje je scripts/shortcuts-check.mjs.
 */

// S příponou .ts, ať modul načte i Node v kontrolním skriptu.
import { keyName } from "./windowHotkey.ts";

/** Uložená zkratka: fyzická klávesa (event.code) — na české i korejské klávesnici stejné místo. */
export type Binding = { code: string; ctrl?: boolean; shift?: boolean; alt?: boolean };

/** Zkratka z registru: originály mají místo `code` někdy `key` (znak). */
export type AnyBinding = { key?: string; code?: string; ctrl?: boolean; shift?: boolean; alt?: boolean };

export type KeyInput = { code: string; key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean };

function binding(code: string, ctrl: boolean, alt: boolean, shift: boolean): Binding {
  return { code, ...(ctrl ? { ctrl: true } : {}), ...(alt ? { alt: true } : {}), ...(shift ? { shift: true } : {}) };
}

/** Popisek jako v menu a paletě: Ctrl, Alt, Shift, klávesa. */
export function bindingLabel(value: Binding): string {
  const parts = [value.ctrl && "Ctrl", value.alt && "Alt", value.shift && "Shift", keyName(value.code) ?? value.code];
  return parts.filter((part) => part !== false && part !== undefined).join("+");
}

/**
 * Stisk → zkratka. "modifier" = chybí Ctrl / Alt (zkratka by spolkla psaní a hledání
 * podle prvních písmen; F1–F24 smí samy), "reserved" = klávesa patří záložkám nebo Windows,
 * null = klávesa, která zkratkou být nemůže (i samotný modifikátor — přijde jako první stisk).
 */
export function bindingFromEvent(event: Omit<KeyInput, "key">): Binding | "modifier" | "reserved" | null {
  if (event.metaKey || keyName(event.code) === null) return null;
  const { code, ctrlKey: ctrl, altKey: alt, shiftKey: shift } = event;
  if (!ctrl && !alt) return /^F\d+$/.test(code) ? binding(code, false, false, shift) : "modifier";
  // Ctrl+1…9 přepíná záložky (mimo registr), Alt+F4 zavírá okno, Alt+Space otevírá systémové menu.
  if (ctrl && !alt && !shift && /^Digit[1-9]$/.test(code)) return "reserved";
  if (alt && !ctrl && (code === "F4" || code === "Space")) return "reserved";
  return binding(code, ctrl, alt, shift);
}

/** Odpovídá stisk zkratce? Stejné pravidlo jako při spouštění příkazů (commandForKey). */
export function matchesBinding(value: AnyBinding, event: KeyInput): boolean {
  const ctrl = event.ctrlKey || event.metaKey;
  if (Boolean(value.ctrl) !== ctrl) return false;
  if (Boolean(value.shift) !== event.shiftKey) return false;
  if (Boolean(value.alt) !== event.altKey) return false;
  if (value.code !== undefined) return event.code === value.code;
  return value.key !== undefined && event.key.toLowerCase() === value.key.toLowerCase();
}

export function sameBinding(a: Binding, b: Binding): boolean {
  return a.code === b.code && Boolean(a.ctrl) === Boolean(b.ctrl) && Boolean(a.alt) === Boolean(b.alt) && Boolean(a.shift) === Boolean(b.shift);
}

/** Ze souboru jen měnitelné příkazy a zkratky, které by šly i nahrát; zbytek = výchozí. */
export function sanitizeShortcuts(value: unknown, editable: readonly string[]): Record<string, Binding> {
  const result: Record<string, Binding> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return result;
  for (const id of editable) {
    const item = (value as Record<string, unknown>)[id];
    if (typeof item !== "object" || item === null) continue;
    const { code, ctrl, alt, shift } = item as Record<string, unknown>;
    if (typeof code !== "string") continue;
    const parsed = bindingFromEvent({ code, ctrlKey: ctrl === true, altKey: alt === true, shiftKey: shift === true, metaKey: false });
    if (typeof parsed === "object" && parsed !== null) result[id] = parsed;
  }
  return result;
}
