import { Dialog } from "./Dialog";
import { useT } from "../i18n";
import { addException, removeException, type SortChoice, type SortMode } from "../lib/sortMemory";
import * as storage from "../lib/storage";
import { readSortMemory, useSortMemory } from "../lib/useSortMemory";
import type { ViewMode } from "../types";

/**
 * Pleat: okno Nastavení (Ctrl+,). Zatím jen paměť řazení a zobrazení — režim
 * a výjimky. Ostatní volby zůstávají v menu Více.
 */
export function SettingsDialog({
  currentDir,
  currentSort,
  currentView,
  onClose,
}: {
  /** Složka aktivního panelu; null = panel složku neukazuje (Koš, štítky, hledání). */
  currentDir: string | null;
  /** Řazení a zobrazení, které je v té složce právě vidět — nová výjimka je převezme. */
  currentSort: SortChoice;
  currentView: ViewMode;
  onClose: () => void;
}) {
  const t = useT();
  const memory = useSortMemory();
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
    </Dialog>
  );
}
