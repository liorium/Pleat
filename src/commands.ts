import type { MessageKey } from "./i18n";
// Pleat: měnitelné zkratky (popisek, shoda se stiskem).
import { bindingLabel, matchesBinding, sanitizeShortcuts, type Binding } from "./lib/shortcuts";

/**
 * Registr příkazů aplikace — jediný zdroj pravdy pro klávesové zkratky,
 * menu Více, tlačítka toolbaru a paletu příkazů (Ctrl+K).
 *
 * Tady je, *co* příkaz je: název, zkratka k zobrazení, klávesy a kde smí
 * běžet. *Co dělá* dodává App (handler) — jen ona zná aktivní panel, výběr
 * a dialogy. Šipky, Enter, mezerník a psaní písmen nejsou příkazy, ale
 * pohyb ve výpisu; ty obsluhuje App sama.
 */

export type CommandId =
  | "palette"
  | "newFolder"
  | "newFile"
  | "newItem"
  | "newTab"
  | "closeTab"
  | "nextTab"
  | "previousTab"
  | "toggleSplit"
  | "switchPanel"
  | "copyToOther"
  | "moveToOther"
  | "viewIcons"
  | "viewList"
  | "viewColumns"
  // Pleat: řazení klávesou Alt+1…4.
  | "sortByName"
  | "sortByModified"
  | "sortBySize"
  | "sortByKind"
  | "toggleFoldersFirst"
  | "toggleHidden"
  | "toggleTheme"
  | "themeLight"
  | "themeDark"
  | "themeSystem"
  | "languageSystem"
  | "languageEnglish"
  | "languageCzech"
  | "languageKorean"
  | "motionSystem"
  | "motionOn"
  | "motionOff"
  | "transparencyOff"
  | "extensionsWindows"
  | "extensionsAlways"
  | "extensionsNever"
  | "iconSizeSmall"
  | "iconSizeMedium"
  | "iconSizeLarge"
  | "toggleTransparency"
  | "transparencySubtle"
  | "transparencyMedium"
  | "transparencyStrong"
  | "transparencyBlur"
  | "terminalAuto"
  | "terminalWindows"
  | "terminalPwsh"
  | "terminalPowerShell"
  | "terminalCmd"
  | "goBack"
  | "goForward"
  | "goParent"
  | "openSelection"
  | "editPath"
  | "find"
  | "refresh"
  | "undo"
  | "redo"
  | "copy"
  | "cut"
  | "paste"
  | "duplicate"
  | "selectAll"
  | "rename"
  | "delete"
  | "deletePermanently"
  | "openTrash"
  | "emptyTrash"
  | "copyPath"
  | "openTerminal"
  | "checkUpdates"
  | "settings"
  | "about";

/**
 * Kde smí zkratka běžet:
 * - `global` — vždy, i s fokusem v poli hledání (záložky, paleta),
 * - `overlay` — mimo textová pole, i ve výsledcích hledání a v tag view,
 * - `folder` — jen nad výpisem složky (výchozí; Delete nad výsledky hledání
 *   by mířil na neviditelnou podkladovou složku).
 */
export type CommandScope = "global" | "overlay" | "folder";

/** `code` = fyzická klávesa (nezávislá na rozložení), `key` = znak. */
export type KeyBinding = {
  key?: string;
  code?: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
};

type CommandDefinition = {
  title: MessageKey;
  /** Zkratka, jak se ukazuje v menu a paletě. */
  shortcut?: string;
  keys?: KeyBinding[];
  scope?: CommandScope;
  /** false = jen v menu / klávesou, v paletě ne (Ctrl+Tab apod.). */
  palette?: boolean;
  /** Pleat: zkratku jde změnit v Nastavení (jen příkazy Pleat; první položka keys = výchozí, podle code). */
  editable?: true;
};

/** Pořadí určuje i prioritu kláves: první povolený příkaz s danou klávesou vyhrává. */
const DEFINITIONS: Record<CommandId, CommandDefinition> = {
  palette: { title: "command.palette", shortcut: "Ctrl+K", keys: [{ code: "KeyK", ctrl: true }], scope: "global", palette: false },
  newTab: { title: "tabs.new", shortcut: "Ctrl+T", keys: [{ code: "KeyT", ctrl: true }], scope: "global" },
  closeTab: { title: "command.closeTab", shortcut: "Ctrl+W", keys: [{ code: "KeyW", ctrl: true }], scope: "global" },
  nextTab: { title: "command.nextTab", shortcut: "Ctrl+Tab", keys: [{ key: "Tab", ctrl: true }], scope: "global", palette: false },
  previousTab: {
    title: "command.previousTab",
    shortcut: "Ctrl+Shift+Tab",
    keys: [{ key: "Tab", ctrl: true, shift: true }],
    scope: "global",
    palette: false,
  },
  toggleSplit: { title: "split.toggle", shortcut: "Ctrl+Shift+D", keys: [{ code: "KeyD", ctrl: true, shift: true }], scope: "global" },
  switchPanel: {
    title: "command.switchPanel",
    shortcut: "Tab",
    keys: [{ key: "Tab" }, { key: "Tab", shift: true }],
    scope: "overlay",
    palette: false,
  },
  // F5 / F6 jako v Total Commanderu — jen v rozděleném okně (jinak je F5 obnovit).
  copyToOther: { title: "split.copyToOther", shortcut: "F5", keys: [{ key: "F5" }] },
  moveToOther: { title: "split.moveToOther", shortcut: "F6", keys: [{ key: "F6" }] },
  newFolder: { title: "menu.newFolder", shortcut: "Ctrl+Shift+N", keys: [{ code: "KeyN", ctrl: true, shift: true }] },
  newFile: { title: "menu.newFile" },
  // Otevře menu Nový v toolbaru (Složka, Textový dokument, typy z registru).
  newItem: { title: "command.newItem" },
  viewIcons: { title: "toolbar.viewAsIcons" },
  viewList: { title: "toolbar.viewAsList" },
  viewColumns: { title: "toolbar.viewAsColumns" },
  // Pleat: jako klik na záhlaví sloupce (stejný sloupec znovu = opačný směr); čísla v pořadí sloupců seznamu.
  // Podle fyzické klávesy — na české klávesnici jsou na číslicích háčky.
  sortByName: { title: "command.sortByName", shortcut: "Alt+1", keys: [{ code: "Digit1", alt: true }], editable: true },
  sortByModified: { title: "command.sortByModified", shortcut: "Alt+2", keys: [{ code: "Digit2", alt: true }], editable: true },
  sortBySize: { title: "command.sortBySize", shortcut: "Alt+3", keys: [{ code: "Digit3", alt: true }], editable: true },
  sortByKind: { title: "command.sortByKind", shortcut: "Alt+4", keys: [{ code: "Digit4", alt: true }], editable: true },
  // Pleat: složky první / promíchané se soubory — klávesa vlevo od 1.
  toggleFoldersFirst: { title: "command.foldersFirst", shortcut: "Alt+`", keys: [{ code: "Backquote", alt: true }], editable: true },
  toggleHidden: {
    title: "toolbar.showHidden",
    shortcut: "Ctrl+Shift+.",
    // Podle fyzické klávesy — tečka je na české klávesnici jinde než na anglické.
    keys: [{ code: "Period", ctrl: true, shift: true }],
    scope: "overlay",
  },
  toggleTheme: { title: "toolbar.darkMode" },
  themeLight: { title: "command.themeLight" },
  themeDark: { title: "command.themeDark" },
  themeSystem: { title: "command.themeSystem" },
  languageSystem: { title: "command.languageSystem" },
  languageEnglish: { title: "command.languageEnglish" },
  languageCzech: { title: "command.languageCzech" },
  languageKorean: { title: "command.languageKorean" },
  motionSystem: { title: "command.motionSystem" },
  motionOn: { title: "command.motionOn" },
  motionOff: { title: "command.motionOff" },
  // Menu Více → Vzhled ukazuje obě volby; paleta jen přepínač
  // („Průhlednost: zapnout / vypnout" podle stavu) a sílu.
  transparencyOff: { title: "transparency.off", palette: false },
  toggleTransparency: { title: "command.transparencyOn" },
  extensionsWindows: { title: "extensions.windows" },
  extensionsAlways: { title: "extensions.always" },
  extensionsNever: { title: "extensions.never" },
  // Velikost ikon (zobrazení Ikony); v jiném zobrazení na Ikony i přepne.
  iconSizeSmall: { title: "iconSize.small" },
  iconSizeMedium: { title: "iconSize.medium" },
  iconSizeLarge: { title: "iconSize.large" },
  transparencySubtle: { title: "transparency.subtle" },
  transparencyMedium: { title: "transparency.medium" },
  transparencyStrong: { title: "transparency.strong" },
  // Styl průhlednosti jen s rozmazanou (zatím vypnutá, lib/storage.ts).
  transparencyBlur: { title: "transparency.blur" },
  terminalAuto: { title: "command.terminalAuto" },
  terminalWindows: { title: "command.terminalWindows" },
  terminalPwsh: { title: "command.terminalPwsh" },
  terminalPowerShell: { title: "command.terminalPowerShell" },
  terminalCmd: { title: "command.terminalCmd" },
  goBack: {
    title: "toolbar.back",
    shortcut: "Alt+←",
    keys: [{ key: "ArrowLeft", alt: true }, { key: "Backspace" }],
    scope: "overlay",
  },
  goForward: { title: "toolbar.forward", shortcut: "Alt+→", keys: [{ key: "ArrowRight", alt: true }], scope: "overlay" },
  goParent: {
    title: "toolbar.parentFolder",
    shortcut: "Ctrl+↑",
    keys: [{ key: "ArrowUp", alt: true }, { key: "ArrowUp", ctrl: true }],
    scope: "overlay",
  },
  openSelection: { title: "menu.open", shortcut: "Ctrl+↓", keys: [{ key: "ArrowDown", ctrl: true }], palette: false },
  editPath: { title: "menu.editPath", shortcut: "Ctrl+L", keys: [{ code: "KeyL", ctrl: true }], scope: "overlay" },
  find: { title: "toolbar.search", shortcut: "Ctrl+F", keys: [{ code: "KeyF", ctrl: true }], scope: "overlay" },
  refresh: { title: "menu.refresh", shortcut: "Ctrl+R", keys: [{ key: "F5" }, { code: "KeyR", ctrl: true }], scope: "overlay" },
  // Ctrl+Z podle znaku: na QWERTZ je Z tam, kde ho uživatel vidí.
  undo: { title: "undo.undo", shortcut: "Ctrl+Z", keys: [{ key: "z", ctrl: true }], scope: "overlay" },
  redo: {
    title: "undo.redo",
    shortcut: "Ctrl+Shift+Z",
    keys: [{ key: "z", ctrl: true, shift: true }, { key: "y", ctrl: true }],
    scope: "overlay",
  },
  copy: { title: "menu.copy", shortcut: "Ctrl+C", keys: [{ key: "c", ctrl: true }], scope: "overlay" },
  cut: { title: "menu.cut", shortcut: "Ctrl+X", keys: [{ key: "x", ctrl: true }] },
  paste: { title: "menu.paste", shortcut: "Ctrl+V", keys: [{ key: "v", ctrl: true }] },
  duplicate: { title: "menu.duplicate", shortcut: "Ctrl+D", keys: [{ key: "d", ctrl: true }] },
  selectAll: { title: "menu.selectAll", shortcut: "Ctrl+A", keys: [{ key: "a", ctrl: true }] },
  rename: { title: "menu.rename", shortcut: "F2", keys: [{ key: "F2" }] },
  delete: { title: "menu.delete", shortcut: "Delete", keys: [{ key: "Delete" }] },
  deletePermanently: { title: "menu.deletePermanently", shortcut: "Shift+Delete", keys: [{ key: "Delete", shift: true }] },
  // Pleat: Ctrl+Shift+C — výběr (všechny cesty po řádcích), bez výběru aktuální složka.
  copyPath: {
    title: "menu.copyPath",
    shortcut: "Ctrl+Shift+C",
    keys: [{ code: "KeyC", ctrl: true, shift: true }],
    scope: "overlay",
    editable: true,
  },
  openTrash: { title: "menu.openTrash", scope: "global" },
  emptyTrash: { title: "menu.emptyTrash", scope: "global" },
  openTerminal: { title: "menu.openInTerminal", scope: "overlay" },
  // Ve Store buildu se nenabízí (ani v menu Více, viz Toolbar).
  checkUpdates: { title: "toolbar.checkUpdates", palette: !__STORE__ },
  // Pleat: okno Nastavení. Podle fyzické klávesy — čárka je na české klávesnici jinde.
  settings: { title: "settings.title", shortcut: "Ctrl+,", keys: [{ code: "Comma", ctrl: true }], scope: "global", editable: true },
  about: { title: "toolbar.about" },
};

export const COMMAND_IDS = Object.keys(DEFINITIONS) as CommandId[];

/** Pleat: změněné zkratky ze settings.json (jen příkazy s `editable`). */
export type ShortcutOverrides = Partial<Record<CommandId, Binding>>;

/** Pleat: příkazy, jejichž zkratku jde změnit v Nastavení. */
export const EDITABLE_COMMANDS = COMMAND_IDS.filter((id) => DEFINITIONS[id].editable);

/** Pleat: hodnota `shortcuts` ze settings.json → platné změny (neplatné = výchozí zkratka). */
export function readShortcutOverrides(raw: unknown): ShortcutOverrides {
  return sanitizeShortcuts(raw, EDITABLE_COMMANDS) as ShortcutOverrides;
}

/** Pleat: zkratka příkazu pro menu, která se skládají mimo registr (se změnou z Nastavení). */
export function shortcutOf(id: CommandId, overrides: ShortcutOverrides): string | undefined {
  const override = overrides[id];
  return override ? bindingLabel(override) : DEFINITIONS[id].shortcut;
}

/** Pleat: řádek seznamu zkratek v Nastavení; název z registru (bez přepisu z App jako „Zpět: Přejmenovat"). */
export type ShortcutRow = {
  id: CommandId;
  title: MessageKey;
  shortcut: string;
  keys: KeyBinding[];
  editable: boolean;
  overridden: boolean;
};

/** Pleat: příkazy se zkratkou v pořadí registru — pro seznam v Nastavení a hlídání shod. */
export function shortcutRows(overrides: ShortcutOverrides): ShortcutRow[] {
  return COMMAND_IDS.flatMap((id) => {
    const definition = DEFINITIONS[id];
    const override = definition.editable ? overrides[id] : undefined;
    const shortcut = override ? bindingLabel(override) : definition.shortcut;
    if (shortcut === undefined) return [];
    const keys = override ? [override] : (definition.keys ?? []);
    return [{ id, title: definition.title, shortcut, keys, editable: definition.editable === true, overridden: override !== undefined }];
  });
}

/** Pleat: výchozí zkratka měnitelného příkazu. */
export function defaultBindingOf(id: CommandId): Binding | undefined {
  const first = DEFINITIONS[id].keys?.[0];
  return first?.code === undefined ? undefined : { ...first, code: first.code };
}

/** Co dodává App: akce a stav. `title` přebíjí název (Zpět: Přejmenovat „x"). */
export type CommandHandler = {
  run: () => void;
  enabled?: boolean;
  checked?: boolean;
  title?: string;
};

export type Command = {
  id: CommandId;
  title: string;
  shortcut?: string;
  keys: KeyBinding[];
  scope: CommandScope;
  palette: boolean;
  enabled: boolean;
  checked?: boolean;
  run: () => void;
};

export type Commands = Record<CommandId, Command>;

/** Spojí definice s akcemi App. `translate` = t() v aktuálním jazyce. */
export function buildCommands(
  handlers: Record<CommandId, CommandHandler>,
  translate: (key: MessageKey) => string,
  /** Každé spuštění (klávesou, z menu, z palety) — počítadlo pro paletu. */
  onRun?: (id: CommandId) => void,
  /** Pleat: zkratky změněné v Nastavení. */
  overrides: ShortcutOverrides = {},
): Commands {
  const result = {} as Commands;
  for (const id of COMMAND_IDS) {
    const definition = DEFINITIONS[id];
    const handler = handlers[id];
    const override = definition.editable ? overrides[id] : undefined;
    result[id] = {
      id,
      title: handler.title ?? translate(definition.title),
      shortcut: override ? bindingLabel(override) : definition.shortcut,
      keys: override ? [override] : (definition.keys ?? []),
      scope: definition.scope ?? "folder",
      palette: definition.palette ?? true,
      enabled: handler.enabled ?? true,
      checked: handler.checked,
      run: () => {
        onRun?.(id);
        handler.run();
      },
    };
  }
  return result;
}

// Pleat: matchesBinding je v lib/shortcuts.ts — stejné pravidlo hlídá i shody při změně zkratky v Nastavení.

/**
 * Příkaz pro stisk klávesy. Zakázaný příkaz se přeskočí a hledá se dál —
 * F5 je v rozděleném okně kopie do druhého panelu, jinak obnovit.
 */
export function commandForKey(
  commands: Commands,
  event: KeyboardEvent,
  context: { typing: boolean; overlay: boolean },
): Command | null {
  for (const id of COMMAND_IDS) {
    const command = commands[id];
    if (!command.enabled) continue;
    if (context.typing && command.scope !== "global") continue;
    if (context.overlay && command.scope === "folder") continue;
    if (command.keys.some((binding) => matchesBinding(binding, event))) return command;
  }
  return null;
}
