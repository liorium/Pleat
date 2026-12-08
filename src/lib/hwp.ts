// Náhled dokumentů hwp/hwpx přes rhwp (WebAssembly). Knihovna i wasm se načtou
// až při prvním náhledu takového souboru — do startovního balíku se nedostanou.
import wasmUrl from "@rhwp/core/rhwp_bg.wasm?url";

import { invoke } from "../fileops";

/** Stejný strop jako MAX_DOCUMENT_BYTES v main.rs. */
export const HWP_MAX_BYTES = 50 * 1024 * 1024;

export type HwpPageSize = { width: number; height: number };

export type HwpHandle = {
  /** Rozměry stran v CSS px; index = číslo strany od nuly. */
  pages: HwpPageSize[];
  /** Vykreslí stranu a vrátí adresu `data:image/svg+xml;charset=utf-8,…`. */
  renderPage(index: number): string;
  free(): void;
};

type Rhwp = typeof import("@rhwp/core");

let loading: Promise<Rhwp> | null = null;

/** Načte a inicializuje rhwp jednou za běh aplikace; po chybě to příště zkusí znovu. */
function loadRhwp(): Promise<Rhwp> {
  loading ??= (async () => {
    const rhwp = await import("@rhwp/core");
    // README balíčku žádá globální measureTextWidth; verze 0.9.2 ji nikde nevolá (text měří sama přes canvas).
    await rhwp.default({ module_or_path: wasmUrl });
    return rhwp;
  })().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** Načte rhwp (jen poprvé), přečte soubor a otevře dokument. Při chybě odmítne. */
export async function openHwp(path: string): Promise<HwpHandle> {
  const [rhwp, buffer] = await Promise.all([
    loadRhwp(),
    invoke<ArrayBuffer>("read_file_bytes", { path, maxBytes: HWP_MAX_BYTES }),
  ]);
  const doc = new rhwp.HwpDocument(new Uint8Array(buffer));
  let freed = false;
  // Jen jednou a bez výjimky: po chybě uvnitř wasm zůstane dokument vypůjčený a free() vyhodí —
  // v úklidu efektu by taková výjimka odpojila celé okno.
  const free = () => {
    if (freed) return;
    freed = true;
    try {
      doc.free();
    } catch {
      // Paměť dokumentu už vrátit nejde.
    }
  };
  try {
    const pages = Array.from({ length: doc.pageCount() }, (_, index): HwpPageSize => {
      const info = JSON.parse(doc.getPageInfo(index)) as HwpPageSize;
      return { width: info.width, height: info.height };
    });
    return {
      pages,
      renderPage: (index) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(doc.renderPageSvg(index)),
      free,
    };
  } catch (err) {
    free();
    throw err;
  }
}
