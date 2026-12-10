import { useState, type KeyboardEvent } from "react";

import { Dialog } from "./Dialog";
import { defaultBindingOf, readShortcutOverrides, shortcutRows, type CommandId } from "../commands";
import type { SortKey } from "../format";
import { useT, type MessageKey } from "../i18n";
import {
  addException,
  recordSort,
  recordView,
  removeException,
  resolveSort,
  resolveView,
  type SortChoice,
  type SortMode,
} from "../lib/sortMemory";
import { bindingFromEvent, bindingLabel, matchesBinding, sameBinding, type Binding, type KeyInput } from "../lib/shortcuts";
import * as storage from "../lib/storage";
import { readSortMemory, useSortMemory } from "../lib/useSortMemory";
import { useStorage } from "../lib/useStorage";
import { hotkeyFromEvent, type WindowHotkey } from "../lib/windowHotkey";
import { chooseWindowHotkey, readWindowHotkey, windowHotkeyActive } from "../lib/windowHotkeyStore";
import type { ViewMode } from "../types";

// Pleat: volby řádku výjimky — stejné texty jako menu Řadit a přepínač zobrazení.
const SORT_KEYS: [SortKey, MessageKey][] = [
  ["name", "sort.name"],
  ["modified", "sort.modified"],
  ["size", "sort.size"],
  ["kind", "sort.kind"],
];
const VIEWS: [ViewMode, MessageKey][] = [
  ["icon", "toolbar.viewAsIcons"],
  ["list", "toolbar.viewAsList"],
  ["column", "toolbar.viewAsColumns"],
];

/**
 * Pleat: okno Nastavení (Ctrl+,) — paměť řazení a zobrazení (režim a výjimky),
 * počáteční složka a klávesové zkratky (schování okna, zkratky Pleat; ostatní jen pro čtení).
 * Ostatní volby zůstávají v menu Více.
 */
export function SettingsDialog({
  currentDir,
  shownDir,
  currentSort,
  currentView,
  onClose,
}: {
  /** Složka aktivního panelu; null = panel složku neukazuje (Koš, štítky, hledání). */
  currentDir: string | null;
  /** Složka, kterou uživatel vidí (v column view aktivní sloupec) — pro počáteční složku. */
  shownDir: string | null;
  /** Řazení a zobrazení, které je v té složce právě vidět — nová výjimka je převezme. */
  currentSort: SortChoice;
  currentView: ViewMode;
  onClose: () => void;
}) {
  const t = useT();
  const memory = useSortMemory();
  const { startFolder, windowHotkey, shortcuts } = useStorage();
  const hotkey = readWindowHotkey(windowHotkey);
  const [recording, setRecording] = useState(false);
  const [hotkeyError, setHotkeyError] = useState<"modifier" | "taken" | null>(null);

  const applyHotkey = async (next: WindowHotkey | null) => {
    setRecording(false);
    setHotkeyError((await chooseWindowHotkey(next)) ? null : "taken");
  };
  // Podle event.code — při korejském IME hlásí key „Process".
  const recordHotkey = (event: KeyboardEvent) => {
    // Tab smí odejít (blur záznam zruší), Esc zavírá okno ve sdíleném Dialogu.
    if (!recording || event.key === "Tab") return;
    event.preventDefault();
    const next = hotkeyFromEvent(event);
    if (next === null) return; // samotný modifikátor nebo nepodporovaná klávesa
    if (next === "modifier") setHotkeyError("modifier");
    else void applyHotkey(next);
  };
  // Pleat: zkratky příkazů — měnitelné (příkazy Pleat) a pevné (původní, jen pro čtení).
  const overrides = readShortcutOverrides(shortcuts);
  const rows = shortcutRows(overrides);
  const [recordingId, setRecordingId] = useState<CommandId | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  // Kdo už zkratku má: jiný příkaz (stejné pravidlo jako při spouštění — originály mají někdy `key`)
  // nebo zkratka pro schování okna. null = volná.
  const takenBy = (id: CommandId, input: KeyInput, label: string): string | null => {
    const other = rows.find((row) => row.id !== id && row.keys.some((key) => matchesBinding(key, input)));
    if (other) return t(other.title);
    return hotkey !== null && hotkey.label === label ? t("settings.hotkey") : null;
  };
  const saveShortcut = (id: CommandId, next: Binding | undefined) => {
    const changed = { ...overrides };
    const fallback = defaultBindingOf(id);
    // Výchozí zkratka se neukládá — v souboru zůstanou jen změny.
    if (next === undefined || (fallback !== undefined && sameBinding(fallback, next))) delete changed[id];
    else changed[id] = next;
    void storage.setShortcuts(changed);
  };
  const recordShortcut = (event: KeyboardEvent) => {
    // Jako u zkratky okna: Tab odchází, Esc zavírá okno; samotný modifikátor se přeskočí.
    if (recordingId === null || event.key === "Tab") return;
    event.preventDefault();
    const next = bindingFromEvent(event);
    if (next === null) return;
    if (next === "modifier") return setShortcutError(t("settings.shortcutNeedsModifier"));
    if (next === "reserved") return setShortcutError(t("settings.shortcutReserved"));
    const name = takenBy(recordingId, event, bindingLabel(next));
    if (name !== null) return setShortcutError(t("settings.shortcutTaken", { name }));
    saveShortcut(recordingId, next);
    setRecordingId(null);
    setShortcutError(null);
  };
  // Výchozí zkratku mezitím mohl dostat jiný příkaz — pak by měly dva stejnou klávesu.
  const resetShortcut = (id: CommandId) => {
    const fallback = defaultBindingOf(id);
    const input = fallback && { code: fallback.code, key: "", ctrlKey: fallback.ctrl === true, altKey: fallback.alt === true, shiftKey: fallback.shift === true, metaKey: false };
    const name = fallback && input ? takenBy(id, input, bindingLabel(fallback)) : null;
    if (name !== null) return setShortcutError(t("settings.shortcutTaken", { name }));
    setShortcutError(null);
    saveShortcut(id, undefined);
  };
  const perFolder = memory.mode === "folder";
  const exceptions = Object.entries(memory.exceptions);
  const currentKey = currentDir === null ? null : storage.pathKey(currentDir);
  const canAdd =
    !perFolder && currentDir !== null && currentKey !== null && !Object.prototype.hasOwnProperty.call(memory.exceptions, currentKey);

  // Zápis vždy nad aktuálním stavem úložiště, ne nad hodnotou z renderu.
  const setMode = (mode: SortMode) => void storage.setSortMemory({ ...readSortMemory(), mode });
  const add = () => {
    if (currentDir === null) return;
    void storage.setSortMemory(
      addException(readSortMemory(), storage.pathKey(currentDir), currentDir, currentSort, currentView),
    );
  };
  const remove = (key: string) => void storage.setSortMemory(removeException(readSortMemory(), key));
  // Pleat: změna jedné volby výjimky; ostatní volby zůstávají, jak jsou.
  const editSort = (key: string, change: Partial<SortChoice>) => {
    const latest = readSortMemory();
    void storage.setSortMemory(recordSort(latest, key, { ...resolveSort(latest, key), ...change }));
  };
  const editView = (key: string, view: ViewMode) => void storage.setSortMemory(recordView(readSortMemory(), key, view));

  return (
    <Dialog
      labelledBy="fw-settings-title"
      width={440}
      onClose={onClose}
      actions={[{ label: t("common.close"), onClick: onClose, kind: "primary", autoFocus: true }]}
    >
      <h2 id="fw-settings-title" className="text-[15px] leading-tight font-semibold">
        {t("settings.title")}
      </h2>

      {/* Okno smí mít jen 600 px na výšku — obsah se posouvá, nadpis a Zavřít zůstávají vidět. */}
      <div className="-mx-1 flex max-h-[calc(100vh-160px)] flex-col gap-3 overflow-y-auto px-1">
        <fieldset className="flex flex-col gap-1.5 border-t border-line pt-3">
          <legend className="float-left mb-1.5 w-full font-medium">{t("settings.sortMemory")}</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="fw-sort-mode" checked={!perFolder} onChange={() => setMode("all")} />
            {t("settings.sortAll")}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="fw-sort-mode" checked={perFolder} onChange={() => setMode("folder")} />
            {t("settings.sortPerFolder")}
          </label>
        </fieldset>

        <section aria-labelledby="fw-settings-exceptions" className="flex flex-col gap-1.5 border-t border-line pt-3">
          <h3 id="fw-settings-exceptions" className="font-medium">
            {t("settings.exceptions")}
          </h3>
          <p className="text-[12px] text-secondary">
            {perFolder ? t("settings.exceptionsUnused") : t("settings.exceptionsHint")}
          </p>

          <div className={`flex flex-col gap-1.5 ${perFolder ? "opacity-50" : ""}`}>
            {exceptions.length === 0 ? (
              <p className="py-1 text-[12px] text-secondary">{t("settings.noExceptions")}</p>
            ) : (
              // Pleat: řádek výjimky má i volby — oddělené čarou, posouvá se celé okno (ne vnořený seznam).
              <ul className="flex flex-col divide-y divide-line">
                {exceptions.map(([key, path]) => {
                  const sort = resolveSort(memory, key);
                  return (
                    <li key={key} className="flex flex-col gap-1.5 py-2.5 first:pt-0.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 text-[12px] break-all">{path}</span>
                        <button
                          type="button"
                          disabled={perFolder}
                          aria-label={t("settings.removeException", { path })}
                          onClick={() => remove(key)}
                          className="fw-button shrink-0"
                        >
                          {t("settings.remove")}
                        </button>
                      </div>
                      {/* Pleat: řazení a zobrazení výjimky — vidět a měnit přímo tady. */}
                      <div role="group" aria-label={path} className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={t("menu.sortBy")}
                          disabled={perFolder}
                          value={sort.key}
                          onChange={(event) => editSort(key, { key: event.target.value as SortKey })}
                          className="fw-button"
                        >
                          {SORT_KEYS.map(([value, label]) => (
                            <option key={value} value={value}>
                              {t(label)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={t("settings.sortDirection")}
                          disabled={perFolder}
                          value={sort.direction}
                          onChange={(event) => editSort(key, { direction: event.target.value === "desc" ? "desc" : "asc" })}
                          className="fw-button"
                        >
                          <option value="asc">{t("sort.ascending")}</option>
                          <option value="desc">{t("sort.descending")}</option>
                        </select>
                        <select
                          aria-label={t("settings.viewMode")}
                          disabled={perFolder}
                          value={resolveView(memory, key)}
                          onChange={(event) => editView(key, event.target.value as ViewMode)}
                          className="fw-button"
                        >
                          {VIEWS.map(([value, label]) => (
                            <option key={value} value={value}>
                              {t(label)}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1.5 text-[12px]">
                          <input
                            type="checkbox"
                            disabled={perFolder}
                            checked={sort.foldersFirst ?? true}
                            onChange={(event) => editSort(key, { foldersFirst: event.target.checked })}
                          />
                          {t("sort.foldersFirst")}
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div>
              <button type="button" disabled={!canAdd} onClick={add} className="fw-button">
                {t("settings.addCurrent")}
              </button>
            </div>
          </div>
        </section>

        <section aria-labelledby="fw-settings-start" className="flex flex-col gap-1.5 border-t border-line pt-3">
          <h3 id="fw-settings-start" className="font-medium">
            {t("settings.startFolder")}
          </h3>
          <p className="text-[12px] text-secondary">{t("settings.startFolderHint")}</p>
          <p className="text-[12px] break-all">{startFolder ?? t("settings.notSet")}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={shownDir === null || shownDir === startFolder}
              onClick={() => void storage.setStartFolder(shownDir)}
              className="fw-button"
            >
              {t("settings.startFolderUseCurrent")}
            </button>
            <button
              type="button"
              disabled={startFolder === null}
              aria-label={t("settings.startFolderClear")}
              onClick={() => void storage.setStartFolder(null)}
              className="fw-button"
            >
              {t("settings.clear")}
            </button>
          </div>
        </section>

        <section aria-labelledby="fw-settings-shortcuts" className="flex flex-col gap-1.5 border-t border-line pt-3">
          <h3 id="fw-settings-shortcuts" className="font-medium">
            {t("settings.shortcuts")}
          </h3>
          <h4 className="text-[12px] font-medium text-secondary">{t("settings.shortcutsEditable")}</h4>
          {/* Pleat: řádek = název, zkratka, tlačítka; čáry mezi řádky jako u výjimek. */}
          <ul className="flex flex-col divide-y divide-line">
            <li className="flex flex-col gap-1 pb-2">
              <div className="flex items-center gap-2">
                <span id="fw-shortcut-hotkey" className="min-w-0 flex-1">
                  {t("settings.hotkey")}
                </span>
                <span className="text-[12px] text-secondary">{hotkey?.label ?? t("settings.notSet")}</span>
                <button
                  type="button"
                  aria-pressed={recording}
                  aria-describedby="fw-shortcut-hotkey"
                  onClick={() => {
                    setHotkeyError(null);
                    setShortcutError(null);
                    setRecording(!recording);
                  }}
                  onKeyDown={recordHotkey}
                  onBlur={() => setRecording(false)}
                  className="fw-button"
                >
                  {recording ? t("settings.hotkeyRecording") : t("settings.hotkeyRecord")}
                </button>
                <button
                  type="button"
                  disabled={hotkey === null}
                  aria-label={t("settings.hotkeyClear")}
                  onClick={() => void applyHotkey(null)}
                  className="fw-button"
                >
                  {t("settings.clear")}
                </button>
              </div>
              <p className="text-[12px] text-secondary">{t("settings.hotkeyHint")}</p>
            </li>
            {rows
              .filter((row) => row.editable)
              .map((row) => (
                <li key={row.id} className="flex items-center gap-2 py-2">
                  <span id={`fw-shortcut-${row.id}`} className="min-w-0 flex-1">
                    {t(row.title)}
                  </span>
                  <span className="text-[12px] text-secondary">{row.shortcut}</span>
                  <button
                    type="button"
                    aria-pressed={recordingId === row.id}
                    aria-describedby={`fw-shortcut-${row.id}`}
                    onClick={() => {
                      setShortcutError(null);
                      setHotkeyError(null);
                      setRecordingId(recordingId === row.id ? null : row.id);
                    }}
                    onKeyDown={recordShortcut}
                    onBlur={() => setRecordingId(null)}
                    className="fw-button"
                  >
                    {recordingId === row.id ? t("settings.hotkeyRecording") : t("settings.hotkeyRecord")}
                  </button>
                  <button
                    type="button"
                    disabled={!row.overridden}
                    aria-describedby={`fw-shortcut-${row.id}`}
                    onClick={() => resetShortcut(row.id)}
                    className="fw-button"
                  >
                    {t("settings.shortcutReset")}
                  </button>
                </li>
              ))}
          </ul>
          <p role="status" data-shortcut-status className="min-h-[1lh] text-[12px] text-secondary">
            {shortcutError ??
              (hotkeyError === "modifier"
                ? t("settings.hotkeyNeedsModifier")
                : hotkeyError === "taken" || (hotkey !== null && !windowHotkeyActive())
                  ? t("settings.hotkeyTaken")
                  : "")}
          </p>
          <h4 className="text-[12px] font-medium text-secondary">{t("settings.shortcutsFixed")}</h4>
          <ul data-shortcuts-fixed className="flex flex-col text-[12px]">
            {rows
              .filter((row) => !row.editable)
              .map((row) => (
                <li key={row.id} className="flex items-center gap-2 py-0.5">
                  <span className="min-w-0 flex-1">{t(row.title)}</span>
                  <span className="text-secondary">{row.shortcut}</span>
                </li>
              ))}
            <li className="flex items-center gap-2 py-0.5">
              <span className="min-w-0 flex-1">{t("settings.shortcutTabs")}</span>
              <span className="text-secondary">{t("settings.shortcutTabsKeys")}</span>
            </li>
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
