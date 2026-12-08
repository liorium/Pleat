import { useState, type KeyboardEvent } from "react";

import { Dialog } from "./Dialog";
import { useT } from "../i18n";
import { addException, removeException, type SortChoice, type SortMode } from "../lib/sortMemory";
import * as storage from "../lib/storage";
import { readSortMemory, useSortMemory } from "../lib/useSortMemory";
import { useStorage } from "../lib/useStorage";
import { hotkeyFromEvent, type WindowHotkey } from "../lib/windowHotkey";
import { chooseWindowHotkey, readWindowHotkey, windowHotkeyActive } from "../lib/windowHotkeyStore";
import type { ViewMode } from "../types";

/**
 * Pleat: okno Nastavení (Ctrl+,) — paměť řazení a zobrazení (režim a výjimky),
 * počáteční složka a zkratka pro schování okna. Ostatní volby zůstávají v menu Více.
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
  const { startFolder, windowHotkey } = useStorage();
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
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {exceptions.map(([key, path]) => (
                  <li key={key} className="flex items-center justify-between gap-3">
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
                  </li>
                ))}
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

        <section aria-labelledby="fw-settings-hotkey" className="flex flex-col gap-1.5 border-t border-line pt-3">
          <h3 id="fw-settings-hotkey" className="font-medium">
            {t("settings.hotkey")}
          </h3>
          <p className="text-[12px] text-secondary">{t("settings.hotkeyHint")}</p>
          <p className="text-[12px]">{hotkey?.label ?? t("settings.notSet")}</p>
          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={recording}
              onClick={() => {
                setHotkeyError(null);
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
          <p role="status" className="min-h-[1lh] text-[12px] text-secondary">
            {hotkeyError === "modifier"
              ? t("settings.hotkeyNeedsModifier")
              : hotkeyError === "taken" || (hotkey !== null && !windowHotkeyActive())
                ? t("settings.hotkeyTaken")
                : ""}
          </p>
        </section>
      </div>
    </Dialog>
  );
}
