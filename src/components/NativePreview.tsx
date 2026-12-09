import { useEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";

import { BackendFailure, invoke } from "../fileops";
import type { FileEntry } from "../types";

export type NativeFallback = "quicklook.unavailable" | "quicklook.cannotLoad" | "quicklook.downloadedFile";

type Props = {
  entry: FileEntry;
  /** Karta je otevřená (false = teprve se otevírá, nebo se už zavírá). */
  visible: boolean;
  loading: ReactNode;
  /** `allow` jen u souboru z internetu: otevře ho i tak. */
  fallback: (message: NativeFallback, allow?: () => void) => ReactNode;
};

/** Prodleva před otevřením: při rychlém listování šipkami se přeskočené dokumenty vůbec neotevřou. */
const OPEN_DELAY_MS = 120;
/** Během animace otevření má karta zmenšené rozměry; otevírá se až do ustálené plochy. */
const STABLE_FRAMES = 3;

type Place = { x: number; y: number; width: number; height: number; visible: boolean };

/**
 * Plochu zakrývá jiný prvek stránky (menu, tooltip, dialog): nativní okno leží nad celou
 * stránkou, takže by ho zakrylo. Devět bodů plochy + otevřená menu, která ji protínají.
 */
function covered(element: HTMLElement, area: DOMRect): boolean {
  for (const fx of [1 / 6, 1 / 2, 5 / 6]) {
    for (const fy of [1 / 6, 1 / 2, 5 / 6]) {
      const hit = document.elementFromPoint(area.left + area.width * fx, area.top + area.height * fy);
      if (!hit || !element.contains(hit)) return true;
    }
  }
  return [...document.querySelectorAll("[data-fw-menu]")].some((menu) => {
    const r = menu.getBoundingClientRect();
    return r.left < area.right && r.right > area.left && r.top < area.bottom && r.bottom > area.top;
  });
}

/**
 * Náhled docx / ppt / pptx: dokument kreslí preview handler Windows do nativního
 * okna (native_preview.rs) přesně nad touhle plochou.
 * Stav patří jednomu souboru — rodič komponentu pro jiný soubor vytváří znovu (`key`).
 */
export function NativePreview({ entry, visible, loading, fallback }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const created = useRef(performance.now());
  const [state, setState] = useState<"loading" | "shown" | NativeFallback>("loading");
  // Soubor z internetu se otevře až po „Přesto zobrazit“; povolení platí jen pro tuto komponentu (tento soubor).
  const [allowDownloaded, setAllowDownloaded] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let opened = false;
    let failed = false;
    let frame = 0;
    let last = "";
    let same = 0;
    // Příkazy polohy běží v poolu vláken a nemusí dorazit v pořadí: vždy jen jeden, mezitím jen poslední hodnota.
    let busy = false;
    let pending: Place | null = null;
    const place = (value: Place) => {
      if (busy) {
        pending = value;
        return;
      }
      busy = true;
      void invoke("native_preview_place", value)
        .catch(() => {})
        .finally(() => {
          busy = false;
          const next = pending;
          pending = null;
          if (next && !cancelled) place(next);
        });
    };
    const close = () => void invoke("native_preview_close").catch(() => {});
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const element = box.current;
      if (!element) return;
      const area = element.getBoundingClientRect();
      const scale = window.devicePixelRatio;
      const [x, y, width, height] = [area.left, area.top, area.width, area.height].map((value) =>
        Math.round(value * scale),
      );
      const clear = !covered(element, area);
      const current = `${x},${y},${width},${height},${clear}`;
      if (opened) {
        // Hlásí se i během načítání: Rust si hodnoty pamatuje pro okamžik, kdy dokument ukáže.
        if (current !== last) place({ x, y, width, height, visible: clear });
        last = current;
        return;
      }
      same = current === last ? same + 1 : 1;
      last = current;
      // Otevírá se jen do nezakryté plochy, takže viditelnost při otevření je vždy true.
      if (!clear || same < STABLE_FRAMES || performance.now() - created.current < OPEN_DELAY_MS) return;
      opened = true;
      invoke("native_preview_open", { path: entry.path, x, y, width, height, allowDownloaded }).then(
        () => {
          // Zavření mohlo příkaz otevření předběhnout; okno by jinak zůstalo viset nad aplikací.
          if (cancelled) close();
          else setState("shown");
        },
        (err: unknown) => {
          // Neotevřený náhled se nezavírá (zavření by mohlo předběhnout další otevření).
          failed = true;
          if (cancelled) return;
          const key = err instanceof BackendFailure ? err.backend.key : "";
          setState(key === "quicklook.unavailable" || key === "quicklook.downloadedFile" ? key : "quicklook.cannotLoad");
        },
      );
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (opened && !failed) close();
    };
  }, [entry.path, visible, allowDownloaded]);

  const allow = () => {
    setState("loading");
    setAllowDownloaded(true);
  };

  // Klávesnici má dokument; Esc a Ctrl+W, které handler předal rámu, dostane běžná obsluha kláves.
  useEffect(() => {
    const unlisten = listen<string>("native-preview-key", ({ payload: key }) => {
      // Ctrl+W ve tvaru, který najde zkratka z registru příkazů (podle fyzické klávesy).
      const init = key === "Ctrl+W" ? { key: "w", code: "KeyW", ctrlKey: true } : { key };
      window.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true }));
    });
    return () => void unlisten.then((off) => off());
  }, []);

  return (
    <div ref={box} data-native-preview className="h-full w-full">
      {state === "loading"
        ? loading
        : state === "shown"
          ? null
          : fallback(state, state === "quicklook.downloadedFile" ? allow : undefined)}
    </div>
  );
}
