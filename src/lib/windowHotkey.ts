/**
 * Pleat: globální zkratka, která okno schová a znovu ukáže (okno Nastavení).
 * Tady jen čistý převod stisku na zkratku pro Windows (ověřuje ho
 * scripts/window-hotkey-check.mjs); registraci dělá hotkey.rs.
 */

/** Modifikátory pro RegisterHotKey: 1 Alt, 2 Ctrl, 4 Shift, 8 Win. */
export type WindowHotkey = { modifiers: number; vk: number; label: string };

/** Výchozí zkratka, dokud si uživatel nevybere jinou nebo ji nezruší. */
export const DEFAULT_WINDOW_HOTKEY: WindowHotkey = { modifiers: 6, vk: 0x20, label: "Ctrl+Shift+Space" };

export type HotkeyInput ={ code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean };

const OTHER_KEYS: Record<string, { vk: number; name: string }> = {
  Space: { vk: 0x20, name: "Space" },
  Backquote: { vk: 0xc0, name: "`" },
  Minus: { vk: 0xbd, name: "-" },
  Equal: { vk: 0xbb, name: "=" },
  BracketLeft: { vk: 0xdb, name: "[" },
  BracketRight: { vk: 0xdd, name: "]" },
  Backslash: { vk: 0xdc, name: "\\" },
  Semicolon: { vk: 0xba, name: ";" },
  Quote: { vk: 0xde, name: "'" },
  Comma: { vk: 0xbc, name: "," },
  Period: { vk: 0xbe, name: "." },
  Slash: { vk: 0xbf, name: "/" },
};

/** Fyzická klávesa (event.code) → virtuální kód Windows. Podle code, ne key —
 *  při korejském IME hlásí key „Process" a keyCode 229. */
function keyOf(code: string): { vk: number; name: string } | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return { vk: letter[1].charCodeAt(0), name: letter[1] };
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return { vk: 0x30 + Number(digit[1]), name: digit[1] };
  const fn = /^F(\d{1,2})$/.exec(code);
  if (fn && Number(fn[1]) >= 1 && Number(fn[1]) <= 24) return { vk: 0x6f + Number(fn[1]), name: code };
  return Object.prototype.hasOwnProperty.call(OTHER_KEYS, code) ? OTHER_KEYS[code] : null;
}

/** Název fyzické klávesy pro popisek („C", „`", „F7"); null = klávesa, která zkratkou být nemůže.
 *  Sdílí ho i zkratky příkazů (lib/shortcuts.ts). */
export function keyName(code: string): string | null {
  return keyOf(code)?.name ?? null;
}

/**
 * Stisk → zkratka. "modifier" = chybí Ctrl / Alt / Win (zkratka by ve všech
 * programech spolkla běžné psaní), null = klávesa, která zkratkou být nemůže.
 */
export function hotkeyFromEvent(event: HotkeyInput): WindowHotkey | "modifier" | null {
  const key = keyOf(event.code);
  if (key === null) return null;
  if (!event.ctrlKey && !event.altKey && !event.metaKey) return "modifier";
  // Alt+F4 zavírá okna v celém systému.
  if (key.vk === 0x73 && event.altKey && !event.ctrlKey && !event.metaKey) return null;

  const parts = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Win"];
  return {
    modifiers: (event.altKey ? 1 : 0) | (event.ctrlKey ? 2 : 0) | (event.shiftKey ? 4 : 0) | (event.metaKey ? 8 : 0),
    vk: key.vk,
    label: [...parts.filter((part) => part !== false), key.name].join("+"),
  };
}

/** Hodnota ze settings.json; cokoli neplatného = žádná zkratka. */
export function sanitizeWindowHotkey(value: unknown): WindowHotkey | null {
  if (typeof value !== "object" || value === null) return null;
  const { modifiers, vk, label } = value as Record<string, unknown>;
  if (typeof modifiers !== "number" || typeof vk !== "number" || typeof label !== "string") return null;
  if (!Number.isInteger(modifiers) || !Number.isInteger(vk) || vk <= 0 || vk > 0xff) return null;
  if ((modifiers & ~15) !== 0 || (modifiers & 11) === 0 || label === "") return null;
  return { modifiers, vk, label };
}

/**
 * Uložená hodnota → zkratka, která platí. Nic uloženého = výchozí; `false`
 * ukládá okno Nastavení, když uživatel zkratku zruší (jinak by se výchozí vrátila).
 */
export function resolveWindowHotkey(value: unknown): WindowHotkey | null {
  return value === null || value === undefined ? DEFAULT_WINDOW_HOTKEY : sanitizeWindowHotkey(value);
}
