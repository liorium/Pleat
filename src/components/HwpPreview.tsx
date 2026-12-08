import { useEffect, useRef, useState, type ReactNode } from "react";

import { HWP_MAX_BYTES, openHwp, type HwpHandle } from "../lib/hwp";
import type { FileEntry } from "../types";

export type HwpFallback = "quicklook.unavailable" | "quicklook.cannotLoad";

type Props = {
  entry: FileEntry;
  /** Zobrazený název souboru — základ alt textu obrázků stran. */
  name: string;
  loading: ReactNode;
  fallback: (message: HwpFallback) => ReactNode;
};

type State =
  | { status: "loading" }
  | { status: "ready"; handle: HwpHandle }
  | { status: "failed"; message: HwpFallback };

/** Prodleva před čtením: při rychlém listování šipkami se přeskočené dokumenty vůbec neotevřou. */
const OPEN_DELAY_MS = 120;

/**
 * Náhled dokumentu hwp/hwpx: strany vykreslené přes rhwp jako obrázky.
 * Stav patří jednomu souboru — rodič komponentu pro jiný soubor vytváří znovu (`key`).
 */
export function HwpPreview({ entry, name, loading, fallback }: Props) {
  const tooLarge = entry.size > HWP_MAX_BYTES;
  const [state, setState] = useState<State>({ status: "loading" });
  // Chybí = ještě nevykresleno, null = stranu nejde vykreslit (zůstane prázdná).
  // shortcut: vykreslené strany se drží až do zavření náhledu, u stovek stran s obrázky uvolňovat ty daleko od okna.
  const [images, setImages] = useState<Record<number, string | null>>({});
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tooLarge) return;
    let cancelled = false;
    let handle: HwpHandle | null = null;
    const timer = window.setTimeout(() => {
      openHwp(entry.path).then(
        (opened) => {
          if (cancelled) {
            opened.free();
            return;
          }
          handle = opened;
          setState(
            opened.pages.length === 0
              ? { status: "failed", message: "quicklook.unavailable" }
              : { status: "ready", handle: opened },
          );
        },
        () => {
          if (!cancelled) setState({ status: "failed", message: "quicklook.cannotLoad" });
        },
      );
    }, OPEN_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      handle?.free();
    };
  }, [entry.path, tooLarge]);

  const handle = state.status === "ready" ? state.handle : null;

  // Kreslí se jen strany u okna (o výšku okna nad a pod ním), po jedné a od nejnižšího čísla.
  useEffect(() => {
    const root = scroller.current;
    if (!handle || !root) return;
    const queue = new Set<number>([0]);
    const done = new Set<number>();
    let stopped = false;
    let timer = 0;
    const pump = () => {
      timer = 0;
      if (stopped || queue.size === 0) return;
      const index = Math.min(...queue);
      queue.delete(index);
      done.add(index);
      let url: string | null = null;
      try {
        url = handle.renderPage(index);
      } catch {
        // Strana, která nejde vykreslit, zůstane prázdná; ostatní pokračují.
      }
      setImages((current) => ({ ...current, [index]: url }));
      // Mezi stranami dostane prohlížeč šanci překreslit a zpracovat klávesy.
      if (queue.size > 0) timer = window.setTimeout(pump, 0);
    };
    const observer = new IntersectionObserver(
      (items) => {
        for (const item of items) {
          const index = Number((item.target as HTMLElement).dataset.hwpPage);
          if (!item.isIntersecting) queue.delete(index);
          else if (!done.has(index)) queue.add(index);
        }
        if (!timer && !stopped) timer = window.setTimeout(pump, 0);
      },
      { root, rootMargin: "100% 0px" },
    );
    for (const slot of root.querySelectorAll("[data-hwp-page]")) observer.observe(slot);
    // První strana hned, bez čekání na první hlášení observeru.
    pump();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [handle]);

  if (tooLarge) return fallback("quicklook.unavailable");
  if (state.status === "loading") return loading;
  if (state.status === "failed") return fallback(state.message);

  return (
    <div ref={scroller} className="fw-scroll flex h-full w-full flex-col items-center gap-4 overflow-auto p-5">
      {state.handle.pages.map((page, index) => {
        const image = images[index];
        return (
          <div
            key={index}
            data-hwp-page={index}
            className="shrink-0 bg-white"
            style={{
              width: `min(100%, ${page.width}px)`,
              aspectRatio: `${page.width} / ${page.height}`,
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {image && (
              <img src={image} alt={`${name} ${index + 1}`} draggable={false} className="block h-full w-full" />
            )}
          </div>
        );
      })}
    </div>
  );
}
