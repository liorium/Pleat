# hwp·hwpx 미리보기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **구현 뒤의 기록(2026-12-09):** 이 계획대로 구현을 마쳤고, 사용자가 같은 날 설치본에서 동작을 확인했습니다. 설치 파일은 12,436,773바이트입니다(이전 2,809,076바이트). 계획과 달라진 점은 세 가지입니다. (1) `measureTextWidth`를 정의하지 않습니다(작업 2의 단계 4에 반영했습니다). (2) 읽기 명령은 파일을 한 번만 열어서 상한까지만 읽고, 명령을 직접 호출하는 상한 테스트가 하나 늘어서 새 테스트는 5개, 전체는 16개입니다. (3) `free`는 한 번만 실행되고 예외를 밖으로 던지지 않습니다. wasm 안에서 오류가 난 뒤에는 `doc.free()`가 예외를 던질 수 있는데, 그 예외가 창 전체를 비웠기 때문입니다. 아래의 체크박스는 실행 기록으로 쓰지 않았으므로 비어 있습니다.

**Goal:** 미리보기(Space)에서 hwp와 hwpx 문서의 쪽들을 rhwp로 그려서 보여 줍니다.

**Architecture:** Rust 명령이 문서의 바이트를 돌려주고, 화면 쪽의 로더(`src/lib/hwp.ts`)가 rhwp의 WebAssembly를 처음 필요할 때 한 번만 초기화해서 문서를 엽니다. 새 컴포넌트(`HwpPreview`)가 쪽의 자리를 만들고, 보이는 쪽만 SVG로 그려서 `<img>`의 data 주소로 표시합니다.

**Tech Stack:** Tauri 2, Rust, React 19, TypeScript, Vite 7, `@rhwp/core` 0.9.2

**Spec:** `docs/superpowers/specs/2026-12-08-hwp-preview-design.md` (이 계획은 설계안을 근거로 하므로, 실행하는 사람은 두 문서를 모두 읽습니다)

## Global Constraints

- 브랜치는 `pleat`입니다. `master`에는 커밋하지 않습니다. **커밋과 push는 사용자가 요청할 때에만 합니다.** 그래서 각 작업은 커밋 대신 `git status --short`로 바뀐 파일을 확인하는 것으로 끝납니다.
- 의존성은 `@rhwp/core` 정확히 `0.9.2` 하나만 추가합니다. `package-lock.json`에는 이 패키지의 항목만 추가되어야 합니다.
- 새 번역 키를 만들지 않습니다. 사용하는 키는 `common.loading`, `quicklook.unavailable`, `quicklook.cannotLoad`, `kind.formatDocument`뿐입니다.
- 읽기 명령은 확장자가 `hwp`, `hwpx`인 파일만(대소문자 구분 없음), 50MB(`50 * 1024 * 1024`바이트)까지만 읽습니다.
- 그린 결과는 `<img>`의 `data:image/svg+xml` 주소로만 표시합니다. SVG 문자열을 `innerHTML`이나 `dangerouslySetInnerHTML`로 넣지 않습니다.
- 네트워크 요청을 추가하지 않습니다. `connect-src`는 바꾸지 않습니다.
- 원본 파일(`filetypes.ts`, `QuickLook.tsx`, `main.rs`, `tauri.conf.json`)의 수정은 필요한 줄로 제한하고, 서식 변경이나 이름 변경을 하지 않습니다. 코드 주석은 체코어로 씁니다. 파일의 줄 끝은 LF입니다.
- 개발용 앱은 항상 `--config scripts/docs-media/demo-conf.json`으로 실행하고, 화면 확인 스크립트는 저장소의 `connect()`(`scripts/docs-media/cdp.mjs`) 또는 `setup()`(`scripts/docs-media/setup.mjs`)만 거칩니다. 스크립트는 저장소 밖의 임시 폴더에 둡니다.
- 설치된 Pleat(`%LOCALAPPDATA%\Pleat\pleat.exe`), 빌드한 `pleat.exe`, 설치 파일은 실행하지 않습니다. `%LOCALAPPDATA%\Pleat` 안의 `icons`와 `thumbnails`는 지우지 않습니다.
- UI 문구와 문서에 다른 회사의 제품 이름을 쓰지 않습니다(기능의 이름은 Preview, 미리보기).

### 실행 환경

- cargo가 PATH에 없으면 Git Bash에서는 `export PATH="$HOME/.cargo/bin:$PATH"`를 먼저 실행합니다.
- 개발용 앱을 켜는 순서: (1) `C:\Demo` 아래에 `Documents`, `Projects`, `Photos\Summer 2026` 폴더가 있는지 확인하고 없으면 만듭니다. (2) 앱이 꺼진 상태에서 `node scripts/docs-media/mksettings.mjs`를 실행합니다(인자가 없으면 데모 설정 폴더에 dark, en으로 씁니다. 앱을 켤 때마다 다시 실행합니다). (3) 백그라운드로 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 npm run tauri dev -- --config scripts/docs-media/demo-conf.json`을 실행하고, `curl -s http://127.0.0.1:9333/json/list`에 `"type": "page"`가 나올 때까지 기다립니다.
- 개발용 앱을 끌 때는 백그라운드 작업을 멈춘 뒤, 명령줄로 이 프로젝트의 프로세스(npm, tauri, cargo, vite, `target\debug\dirwise.exe`)인지 확인하고 PID로 종료합니다. 끝낼 때는 `%APPDATA%`와 `%LOCALAPPDATA%`의 `com.krystof2ops.finderwin.demo` 폴더와 `C:\Demo`의 하위 폴더를 지웁니다(`C:\Demo` 자체는 남깁니다).
- 시험 파일은 `C:\Demo\Documents`에 둡니다. 준비 방법은 설계안의 "수용 기준"에 있습니다. 이 계획에서 쓰는 이름은 다음과 같습니다.

| 파일 | 내용 |
| --- | --- |
| `daisy.hwp` | 한컴 예제 `DaisyStyle1.hwp`의 사본(1쪽, 그림 포함) |
| `biz04.hwp`, `biz05.hwp` | 한컴 업무 서식 `Business04.hwt`, `Business05.hwt`의 사본 |
| `converted.hwpx` | `daisy.hwp`를 kordoc `convert_to_hwpx`로 변환한 것(확장자가 숨겨져도 이름이 구별되도록 다른 이름을 씁니다) |
| `multi.hwpx` | kordoc `generate_document`로 만든 4쪽 문서(표 바로 다음에 장 제목) |
| `long.hwpx` | 같은 방법으로 만든 20쪽 이상의 문서 |
| `fake.hwp` | 내용이 `hello`인 텍스트 파일 |
| `empty.hwp` | 0바이트 파일 |
| `big.hwp` | `fsutil file createnew`로 만든 52,428,801바이트 파일(상한보다 1바이트 큼) |
| `photo.png` | 아무 PNG 그림 한 장 |

이름순으로 정렬하면 `big`, `biz04`, `biz05`, `converted`, `daisy`, `empty`, `fake`, `long`, `multi`, `photo`의 순서가 됩니다. 아래 확인들은 이 순서를 전제로 합니다.

### 화면 확인 스크립트의 공통 형태

임시 폴더에 `hwp-check.mjs`를 하나 만들고, 인자로 받은 모드에 따라 아래 작업들의 확인을 수행합니다. 공통 부분은 다음과 같습니다.

- `setup(1280, 800, { emulate: false, tabs: { active: 0, items: [panel("Documents", "list")] } })`로 연결하고 1초 기다립니다(`setup`과 `panel`은 `scripts/docs-media/setup.mjs`에서 가져옵니다).
- 연결 직후에 화면에서 `window.__csp = []`와 `window.__errors = []`를 만들고, `securitypolicyviolation`, `error`, `unhandledrejection` 이벤트를 각각 그 배열에 기록하는 리스너를 등록합니다.
- 파일을 여는 방법: `[role="option"][data-path="C:\\Demo\\Documents\\<이름>"]` 행의 가운데를 `c.click`으로 누르고 300ms 뒤에 `c.key(" ", "Space", 32)`를 보냅니다. 다른 키는 `c.key("Escape", "Escape", 27)`, `c.key("ArrowRight", "ArrowRight", 39)`, `c.key("ArrowLeft", "ArrowLeft", 37)`입니다.
- 미리보기의 본문은 `[role="dialog"]` 안에 있습니다. 쪽의 자리는 `[data-hwp-page]`, 그려진 쪽은 `[data-hwp-page] img`입니다. 대화상자의 `aria-label`에는 표시 이름이 들어가는데, 설정에 따라 확장자가 빠질 수 있으므로 확장자를 뺀 이름이 포함되는지로 비교합니다.
- 불러온 자원의 목록은 `performance.getEntriesByType("resource").map((e) => e.name)`으로 읽습니다. Tauri 명령의 호출은 `http://ipc.localhost/<명령 이름>` 주소로 이 목록에 나타납니다. 이 목록은 250개에서 가득 차면 새 항목을 기록하지 않으므로, 목록을 읽는 확인은 측정할 동작의 직전에 `performance.clearResourceTimings()`를 호출합니다.

## Review Focus

테스트가 다루지 않으면 실제 사용에서 문제가 되기 쉬운 입력입니다. 각 항목의 확인은 해당 작업에 넣었습니다.

1. **쪽수가 많은 문서**: 열자마자 모든 쪽을 그리면 화면이 오래 멈춥니다. 처음에는 보이는 쪽 근처만 그려져야 합니다(작업 4, 단계 7).
2. **방향키를 빠르게 눌러 여러 hwp를 지나감**: 지나간 파일의 결과가 나중에 도착해서 화면에 섞이거나 예외가 나면 안 됩니다(작업 4, 단계 8).
3. **미리보기를 여는 순간에 파일이 사라짐**: 대체 카드가 표시되거나 미리보기가 닫혀야 하고, 처리되지 않은 예외가 없어야 합니다(작업 4, 단계 8).
4. **암호가 걸린 문서**: 대체 카드가 표시되어야 합니다. rhwp로 만든 암호 문서로 확인합니다(작업 4, 단계 9).
5. **문서의 글꼴이 PC에 없음**: 대체 글꼴로라도 쪽이 표시되어야 합니다. 시험 파일을 만들 수 있을 때에만 확인합니다(작업 4, 단계 9).

---

### Task 1: 문서 바이트를 읽는 Rust 명령

**Files:**
- Modify: `src-tauri/src/main.rs` (`read_text_file`의 바로 아래에 추가, `generate_handler!` 목록의 `read_text_file,` 다음 줄에 등록, 파일 끝의 테스트 모듈들 뒤에 테스트 추가)

**Interfaces:**
- Produces: Tauri 명령 `read_file_bytes(path: String, max_bytes: u64) -> CmdResult<tauri::ipc::Response>`. 화면에서는 `invoke<ArrayBuffer>("read_file_bytes", { path, maxBytes })`로 호출합니다.
- Produces(내부): `fn read_document_bytes(path: &str, limit: u64) -> CmdResult<Vec<u8>>`, `const MAX_DOCUMENT_BYTES: u64 = 50 * 1024 * 1024`, `const DOCUMENT_EXTENSIONS: [&str; 2] = ["hwp", "hwpx"]`

- [ ] **Step 1: 실패하는 테스트를 작성합니다** (`main.rs`의 끝)

```rust
#[cfg(test)]
mod document_bytes_tests {
    use super::*;

    fn temp(name: &str, bytes: &[u8]) -> String {
        let path = std::env::temp_dir().join(format!("pleat-doc-{}-{name}", std::process::id()));
        fs::write(&path, bytes).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn reads_hwp_and_hwpx_regardless_of_case() {
        for name in ["a.hwp", "b.HWPX"] {
            let path = temp(name, b"abc");
            assert_eq!(read_document_bytes(&path, 10).unwrap(), b"abc");
            fs::remove_file(&path).unwrap();
        }
    }

    #[test]
    fn rejects_other_extensions() {
        let path = temp("c.txt", b"abc");
        assert!(read_document_bytes(&path, 10).is_err());
        fs::remove_file(&path).unwrap();
    }

    #[test]
    fn rejects_files_over_the_limit() {
        let path = temp("d.hwp", b"abcdefghijk");
        assert!(read_document_bytes(&path, 10).is_err());
        assert_eq!(read_document_bytes(&path, 11).unwrap().len(), 11);
        fs::remove_file(&path).unwrap();
    }

    #[test]
    fn missing_file_is_an_error() {
        assert!(read_document_bytes("C:\\pleat-missing\\x.hwp", 10).is_err());
    }
}
```

- [ ] **Step 2: 테스트가 실패하는지 확인합니다**

Run (`src-tauri`에서): `cargo test document_bytes`
Expected: `read_document_bytes`를 찾을 수 없다는 컴파일 오류

- [ ] **Step 3: `read_document_bytes`와 `read_file_bytes`를 구현합니다**

확장자가 목록에 없거나 파일 크기가 `limit`을 넘으면 `AppError::at(path, AppError::new("error.notAccessible"))`을 돌려줍니다(화면에 표시되지 않는 오류입니다). 입출력 오류는 `read_text_file`처럼 `describe_io`로 바꿉니다. 크기는 읽기 전에 `metadata().len()`으로 확인합니다. 상수와 두 함수를 합쳐서 30줄 이내로 쓰고(테스트 제외), 새 크레이트를 추가하지 않습니다. 명령은 `read_document_bytes(&path, max_bytes.min(MAX_DOCUMENT_BYTES))`의 결과를 `tauri::ipc::Response::new`로 감쌉니다. 속성은 `#[tauri::command(async)]`입니다.

- [ ] **Step 4: 테스트와 검사를 통과하는지 확인합니다**

Run (`src-tauri`에서): `cargo test document_bytes` → 4개 통과
Run: `cargo check` → 오류 없음
Run: `cargo clippy -- -D warnings -A clippy::chunks_exact_to_as_chunks` → 경고 없음

- [ ] **Step 5: 바뀐 파일을 확인합니다**

Run: `git status --short` → ` M src-tauri/src/main.rs`만 추가됨

---

### Task 2: 첫 쪽이 표시되는 가장 작은 경로

설계안의 "구현 순서에 대한 요구" 1번입니다. 이 작업이 통과하지 못하면 다음 작업으로 넘어가지 않고 사용자에게 보고합니다.

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install`이 수정)
- Modify: `src-tauri/tauri.conf.json` (`app.security.csp`, `app.security.devCsp`)
- Modify: `src/lib/filetypes.ts` (`PreviewKind`, `TYPES`의 문서 묶음)
- Create: `src/lib/hwp.ts`
- Create: `src/components/HwpPreview.tsx`
- Modify: `src/components/QuickLook.tsx` (가져오기 한 줄, `PreviewBody`의 분기 하나)

**Interfaces:**
- Consumes: 작업 1의 `invoke<ArrayBuffer>("read_file_bytes", { path, maxBytes })`
- Produces (`src/lib/hwp.ts`):

```ts
export const HWP_MAX_BYTES = 50 * 1024 * 1024;
export type HwpPageSize = { width: number; height: number };
export type HwpHandle = {
  /** Rozměry stran v CSS px; index = číslo strany od nuly. */
  pages: HwpPageSize[];
  /** Vykreslí stranu a vrátí adresu `data:image/svg+xml;charset=utf-8,…`. */
  renderPage(index: number): string;
  free(): void;
};
/** Načte rhwp (jen poprvé), přečte soubor a otevře dokument. Při chybě odmítne. */
export function openHwp(path: string): Promise<HwpHandle>;
```

- Produces (`src/components/HwpPreview.tsx`):

```ts
export type HwpFallback = "quicklook.unavailable" | "quicklook.cannotLoad";
export function HwpPreview(props: {
  entry: FileEntry;
  /** Zobrazený název souboru — alt obrázků stran. */
  name: string;
  loading: React.ReactNode;
  fallback: (message: HwpFallback) => React.ReactNode;
}): React.ReactNode;
```

- [ ] **Step 1: 의존성을 추가하고 잠금 파일의 변경을 확인합니다**

Run: `npm install @rhwp/core@0.9.2 --save-exact`
Run: `git diff package.json package-lock.json`
Expected: `package.json`에 `"@rhwp/core": "0.9.2"` 한 줄, `package-lock.json`에 `node_modules/@rhwp/core` 항목과 루트 의존성 한 줄만 추가됨. 다른 패키지의 버전이 바뀌었으면 `git checkout package-lock.json package.json`으로 되돌리고 원인을 보고합니다.

- [ ] **Step 2: 보안 설정에 `script-src`를 넣습니다** (`src-tauri/tauri.conf.json`)

`csp`에 `"script-src": "'self' 'wasm-unsafe-eval'"`을 `default-src` 다음에 추가합니다. `devCsp`의 `script-src`는 `"'self' 'unsafe-inline' 'wasm-unsafe-eval'"`로 바꿉니다. 다른 지시문은 건드리지 않습니다.

- [ ] **Step 3: 종류 표에 hwp와 hwpx를 추가합니다** (`src/lib/filetypes.ts`)

`PreviewKind`에 `"hwp"`를 추가하고, `TYPES`의 문서 묶음(`pptx` 다음)에 아래 두 줄을 추가합니다.

```ts
  hwp: type(["kind.formatDocument", "HWP"], "document", "hwp"),
  hwpx: type(["kind.formatDocument", "HWPX"], "document", "hwp"),
```

- [ ] **Step 4: 로더 `src/lib/hwp.ts`를 작성합니다**

- `@rhwp/core`는 `import("@rhwp/core")`로만 불러옵니다(파일 위쪽의 정적 가져오기는 형식 전용 `import type`만 허용).
- wasm의 주소는 `import wasmUrl from "@rhwp/core/rhwp_bg.wasm?url"`로 얻어서 `init({ module_or_path: wasmUrl })`에 넘깁니다.
- `globalThis.measureTextWidth`는 정의하지 않습니다. 패키지의 README는 정의하라고 하지만 0.9.2는 이 이름을 어디에서도 호출하지 않습니다(근거는 설계안의 "rhwp 불러오기"에 있습니다).
- 초기화의 Promise를 모듈 변수에 저장해서 재사용하고, 실패하면 변수를 비웁니다.
- `openHwp`는 초기화와 `invoke<ArrayBuffer>("read_file_bytes", { path, maxBytes: HWP_MAX_BYTES })`를 `Promise.all`로 동시에 기다린 뒤 `new HwpDocument(new Uint8Array(buffer))`를 만듭니다. `pages`는 `pageCount()`만큼 `JSON.parse(doc.getPageInfo(i))`의 `width`와 `height`로 채웁니다. `renderPage`는 `"data:image/svg+xml;charset=utf-8," + encodeURIComponent(doc.renderPageSvg(index))`를 돌려줍니다. `free`는 `doc.free()`를 호출합니다. 문서를 만든 뒤에 예외가 나면 `doc.free()`를 호출하고 다시 던집니다.
- `invoke`는 `../fileops`의 래퍼를 사용합니다.

- [ ] **Step 5: `HwpPreview`의 최소 형태를 작성합니다** (`src/components/HwpPreview.tsx`)

이 작업에서는 첫 쪽만 표시합니다. 마운트되면 `openHwp(entry.path)`를 호출하고, 기다리는 동안 `loading`을 표시합니다. 성공하면 스크롤되는 영역(`fw-scroll h-full w-full overflow-auto`) 안에 `data-hwp-page="0"`인 흰 바탕의 자리를 하나 만들고(폭은 `min(100%, {width}px)`, `aspectRatio`는 `width / height`), 그 안에 `<img src={handle.renderPage(0)} alt={name}>`을 넣습니다. 실패하면 `fallback("quicklook.cannotLoad")`, 쪽수가 0이면 `fallback("quicklook.unavailable")`을 표시합니다. 컴포넌트가 사라질 때는 결과를 버리고 `handle.free()`를 호출하며, 사라진 뒤에 `openHwp`가 끝난 경우에도 `free()`를 호출합니다.

- [ ] **Step 6: `QuickLook.tsx`의 `PreviewBody`에 분기를 추가합니다**

`import { HwpPreview } from "./HwpPreview";`를 추가하고, `case "text":` 다음에 아래 분기를 넣습니다. `Centered`와 `Unsupported`는 내보내지 않습니다.

```tsx
    case "hwp":
      return (
        <HwpPreview
          entry={entry}
          name={names.entry(entry)}
          loading={<Centered><p className="text-[13px] text-secondary">{t("common.loading")}</p></Centered>}
          fallback={(message) => <Unsupported entry={entry} message={t(message)} />}
        />
      );
```

- [ ] **Step 7: 정적 검사를 통과하는지 확인합니다**

Run: `npx tsc --noEmit` → 오류 없음
Run: `npm run i18n:check` → 통과
Run: `git diff --stat src/i18n` → 출력 없음(새 키 없음)

- [ ] **Step 8: 개발용 앱에서 첫 쪽이 표시되는지 확인합니다** (스크립트 모드 `first`)

`daisy.hwp`를 열고, 15초 안에 `[role="dialog"] [data-hwp-page="0"] img`가 생기고 그 `naturalWidth`가 0보다 큰지 확인합니다. Space를 보낸 시각부터 걸린 시간을 출력합니다.
Expected: 그림이 표시됨, `window.__csp`와 `window.__errors`가 빈 배열, 자원 목록에 `rhwp_bg`가 들어간 주소가 있음, `daisy.hwp` 행의 글자에 `HWP Document`가 들어 있음. `converted.hwpx`도 같은 방법으로 표시되고 행의 글자에 `HWPX Document`가 들어 있음.

같은 스크립트에서 두 가지를 더 확인합니다.

- 잘못된 입력 뒤의 복구: `fake.hwp`와 `empty.hwp`를 차례로 열면 `[data-hwp-page]`가 없고 대화상자에 `Can't load the content.`가 표시되며, 그 뒤에 `daisy.hwp`를 열면 쪽이 다시 표시됩니다. 계획을 쓰면서 Node에서 확인한 바로는 rhwp가 빈 바이트와 `hello`에 예외를 던지고 그 뒤에도 정상 파일을 다시 엽니다. 실제 창에서 정상 파일이 다시 열리지 않으면 방식 A의 문제이므로 여기서 멈추고 보고합니다.
- 보안 설정의 적용 여부: `document.querySelector('meta[http-equiv="Content-Security-Policy"]')`의 유무와, `fetch(location.href)`로 받은 응답의 `content-security-policy` 헤더를 출력합니다. 둘 다 없으면 개발용 실행은 `script-src`를 검증하지 못한 것이므로, 보고에 "설치본 확인이 유일한 검증"이라고 적습니다.

개발 서버에서 `@rhwp/core`를 가져오다가 실패하면(사전 묶음 과정의 문제), `vite.config.ts`에 `optimizeDeps: { exclude: ["@rhwp/core"] }`를 추가하고 그 사실을 보고에 넣습니다. 그래도 표시되지 않으면 여기서 멈추고 콘솔의 오류와 함께 사용자에게 보고합니다.

- [ ] **Step 9: 바뀐 파일을 확인합니다**

Run: `git status --short` → 이 작업의 Files에 적힌 파일만 추가로 바뀜

---

### Task 3: 고지 파일 포함, 설치 파일 빌드, 설치본 확인

설계안의 "구현 순서에 대한 요구" 2번입니다.

**Files:**
- Modify: `src-tauri/tauri.conf.json` (`bundle.resources`)

**Interfaces:**
- Consumes: 작업 2까지의 상태(첫 쪽이 표시됨)
- Produces: `src-tauri/target/release/bundle/nsis/Pleat_1.7.0_x64-setup.exe`

- [ ] **Step 1: `bundle`에 `resources`를 추가합니다**

```json
    "resources": {
      "../node_modules/@rhwp/core/LICENSE": "licenses/rhwp/LICENSE",
      "../node_modules/@rhwp/core/notices/": "licenses/rhwp/notices/"
    },
```

- [ ] **Step 2: 개발용 앱이 꺼진 상태에서 설치 파일을 빌드합니다**

Run (백그라운드, 몇 분 걸림): `npm run tauri build`
Expected: 오류 없이 끝나고 `Pleat_1.7.0_x64-setup.exe`가 새로 만들어짐

- [ ] **Step 3: 크기와 내용물을 확인합니다**

- 설치 파일과 `src-tauri/target/release/pleat.exe`의 크기를 기록합니다(이전 값: 설치 파일 2,809,076바이트, `pleat.exe` 6,654,464바이트).
- `dist/assets`에 `rhwp_bg`로 시작하는 `.wasm` 파일이 하나 있는지 확인합니다.
- `grep -l "__wbindgen" dist/assets/*.js`의 결과가 `index-`로 시작하지 않는 파일 하나뿐인지 확인합니다(`__wbindgen`은 rhwp의 연결 코드에만 있는 문자열이므로, 앱이 시작할 때의 묶음에 rhwp가 들어가지 않았다는 뜻입니다).
- `src-tauri/target/release/licenses/rhwp/LICENSE`가 있고 `licenses/rhwp/notices` 아래의 파일이 84개인지 확인합니다. 그 위치에 없으면 빌드 출력에서 실제 위치를 찾아 기록하고, 찾지 못하면 사용자의 설치 뒤에 `%LOCALAPPDATA%\Pleat\licenses`를 읽어서 확인합니다.

- [ ] **Step 4: 사용자에게 설치 확인을 요청하고 결과를 기다립니다**

설치 파일의 경로와 측정한 크기를 알리고, 설치한 뒤 hwp 파일에서 Space를 눌러 첫 쪽이 표시되는지 확인해 달라고 요청합니다. 이 시점의 빌드는 첫 쪽만 표시한다는 것도 알립니다. 사용자가 이 확인을 마지막으로 미루겠다고 하면 다음 작업으로 넘어갑니다. 설치본에서 대체 카드가 표시되었다면 다음 작업으로 넘어가지 않고 원인을 조사하는 방법을 사용자와 정합니다.

---

### Task 4: 모든 쪽의 나열, 지연 그리기, 실패 처리

**Files:**
- Modify: `src/components/HwpPreview.tsx`

**Interfaces:**
- Consumes: 작업 2의 `openHwp`, `HwpHandle`, `HWP_MAX_BYTES`, `HwpFallback`
- Produces: 설계안의 "표시"와 "실패 처리"를 모두 만족하는 `HwpPreview`(속성의 형태는 작업 2와 같음)

- [ ] **Step 1: 확인 스크립트에 모드를 추가합니다** (아래 단계 3~9가 쓰는 모드들: `pages`, `keys`, `bad`, `cap`, `lock`, `network`, `long`, `rapid`)

- [ ] **Step 2: `HwpPreview`를 완성합니다**

- `entry.size > HWP_MAX_BYTES`이면 `openHwp`를 호출하지 않고 `fallback("quicklook.unavailable")`을 표시합니다.
- 마운트된 뒤 120ms가 지나면 `openHwp`를 시작합니다(그 전에 사라지면 시작하지 않음).
- 쪽마다 `data-hwp-page={index}`인 자리를 만듭니다. 자리의 크기는 작업 2와 같고, 자리들은 세로로 나열하며 가로로는 가운데에 둡니다. 간격과 그림자는 기존 디자인 토큰을 사용합니다.
- 스크롤 영역을 `root`로, `rootMargin`을 `"100% 0px"`로 하는 `IntersectionObserver`가 보이는 자리의 번호를 대기열에 넣습니다. 대기열은 번호가 작은 것부터 한 번에 한 쪽씩 처리하고, 쪽 사이에는 `setTimeout(…, 0)`으로 화면이 갱신될 기회를 줍니다. 0번 쪽은 관찰 결과를 기다리지 않고 가장 먼저 그립니다. 그린 쪽은 유지합니다.
- `renderPage`가 예외를 던지면 그 쪽은 빈 자리로 두고 다음 쪽을 계속 처리합니다.
- 사라질 때는 타이머와 대기열을 버리고, 관찰을 끊고, `handle.free()`를 호출합니다.

- [ ] **Step 3: 여러 쪽과 지연 그리기를 확인합니다** (모드 `pages`)

`multi.hwpx`를 엽니다.
Expected: `[data-hwp-page]`가 4개, 연 직후에 그려진 쪽(`img`가 있는 자리)이 1개 이상 3개 이하. 스크롤 영역을 맨 아래로 내린 뒤(`c.wheel`) 2초 안에 3번 자리에 `img`가 생김.

- [ ] **Step 4: 기존 동작을 확인합니다** (모드 `keys`)

Expected: `daisy.hwp`를 열고 `Escape`를 보내면 500ms 뒤에 `[role="dialog"]`가 없음. 다시 열고 Space를 보내도 같음. `multi.hwpx`를 열고 `ArrowRight`를 보내면 `aria-label`에 `photo`가 들어가고 `[data-hwp-page]`가 없음. 이어서 `ArrowLeft`를 보내면 `aria-label`에 `multi`가 들어가고 0번 쪽이 다시 표시됨. 닫은 뒤의 `document.activeElement`(태그와 `data-path`)가 `photo.png`를 열었다 닫았을 때와 같은 종류의 요소임(목록의 행).

- [ ] **Step 5: 그릴 수 없는 파일을 확인합니다** (모드 `bad`, `cap`)

`bad`는 작업 2의 단계 8에서 한 확인을 완성된 컴포넌트로 다시 하는 것입니다.
Expected: `fake.hwp`와 `empty.hwp`에서는 `[data-hwp-page]`가 없고 대화상자에 `Can't load the content.`가 표시됨. 그 뒤에 `daisy.hwp`를 열면 쪽이 표시됨. `big.hwp`에서는 `No preview available`로 시작하는 문구가 표시되고, 여는 동안의 자원 목록에 `read_file_bytes`가 들어간 주소가 없음. 모든 경우에 `window.__errors`가 빈 배열.

- [ ] **Step 6: 잠금과 네트워크를 확인합니다** (모드 `lock`, `network`)

Expected (`lock`): `daisy.hwp`의 미리보기가 열려 있는 동안 Node의 `fs.renameSync`로 이름을 바꾸고 되돌리는 것이 성공함.
Expected (`network`): 앱을 새로 켠 뒤(이 모드는 다른 모드보다 먼저, 따로 실행합니다) `photo.png`만 미리보는 동안에는 자원 목록에 `rhwp_bg`가 없음. 이어서 `daisy.hwp`를 미리본 뒤의 자원 목록에는 `http://localhost:1420`, `http://ipc.localhost`, `http://asset.localhost`로 시작하지 않는 `http` 주소가 없음.

- [ ] **Step 7: 쪽수가 많은 문서를 확인합니다** (모드 `long`, Review Focus 1)

`long.hwpx`를 엽니다.
Expected: `[data-hwp-page]`의 수가 쪽수와 같고(20 이상), 연 직후 2초가 지났을 때 그려진 쪽이 3개 이하. Space를 보낸 뒤 첫 쪽이 표시되기까지의 시간을 출력함.

- [ ] **Step 8: 빠른 전환과 사라진 파일을 확인합니다** (모드 `rapid`, Review Focus 2와 3)

Expected (빠른 전환): `biz04.hwp`를 열고 `ArrowRight`를 30ms 간격으로 3번 보낸 뒤(`biz05`, `converted`를 지나 `daisy`에 도착) 3초 기다리면, `aria-label`에 `daisy`가 들어가고 `[data-hwp-page]`의 수가 `daisy.hwp`의 쪽수(1)와 같으며 0번 쪽이 표시되고 `window.__errors`가 빈 배열.
Expected (사라진 파일): `converted.hwpx`의 사본 `gone.hwpx`를 만들고 목록에 나타난 뒤에 그 행을 누르고, Node로 파일을 지운 직후에 Space를 보내면, 대체 카드가 표시되거나 미리보기가 열리지 않으며 `window.__errors`가 빈 배열.

- [ ] **Step 9: 암호 문서와 글꼴이 없는 문서를 확인합니다** (Review Focus 4와 5, 만들 수 있을 때에만)

두 시험 파일의 이름은 `z-`로 시작하게 해서, 앞의 확인들이 전제한 정렬 순서를 바꾸지 않게 합니다.

- 암호 문서: 임시 폴더에 설치한 `@rhwp/core`를 Node에서 `initSync`로 초기화하고 `new HwpDocument(bytes).exportHwpWithPassword("x")`의 결과를 `z-locked.hwp`로 저장합니다(계획을 쓰면서 이 방법으로 파일이 만들어지고, 암호 없이 열면 rhwp가 예외를 던지는 것을 Node에서 확인했습니다). 미리보기에서 `Can't load the content.`가 표시되고 `window.__errors`가 빈 배열인지 확인합니다. 한컴에서 암호를 건 문서와 배포용 문서는 확인하지 못한 것으로 보고합니다.
- 글꼴이 없는 문서: `multi.hwpx`의 압축을 풀어 `Contents/header.xml`의 글꼴 이름 하나를 이 PC에 없는 이름으로 바꾸고 다시 압축해서 `z-nofont.hwpx`로 저장해 봅니다. 만들어지면 쪽이 표시되는지 확인합니다. 만들지 못하면 시간을 더 쓰지 않고 "확인하지 못함"으로 보고합니다.

- [ ] **Step 10: 정적 검사와 바뀐 파일을 확인합니다**

Run: `npx tsc --noEmit` → 오류 없음
Run: `grep -n "innerHTML\|dangerouslySetInnerHTML" src/components/HwpPreview.tsx src/lib/hwp.ts` → 출력 없음
Run: `git status --short` → 작업 3 이후로 `src/components/HwpPreview.tsx`만 바뀜

---

### Task 5: 전체 검사, 측정과 기록, 최종 설치 파일

**Files:**
- Modify: 없음(검사에서 문제가 나오면 해당 작업의 파일)

- [ ] **Step 1: 전체 검사를 실행합니다**

Run: `npm run build` → 통과
Run (`src-tauri`에서): `cargo check`, `cargo clippy -- -D warnings -A clippy::chunks_exact_to_as_chunks`, `cargo test` → 15개 통과(기존 11개와 새 4개), 1개 ignored

- [ ] **Step 2: 측정값과 정확도를 기록합니다**

- 앱을 새로 켠 뒤 `daisy.hwp`를 처음 열 때 첫 쪽이 표시되기까지의 시간을 세 번 재서 기록합니다(매번 앱을 다시 켭니다).
- `biz04.hwp`, `biz05.hwp`, `multi.hwpx`의 미리보기를 `c.shot()`으로 저장하고, 같은 파일을 kordoc `render_document`로 그린 결과와 나란히 봅니다. 오른쪽 정렬된 줄의 넘침과 표 위의 제목 겹침이 실제 창에서도 나타나는지를 보고에 적습니다. 통과 조건은 아닙니다.

- [ ] **Step 3: 개발 환경을 정리합니다**

"실행 환경"의 방법으로 개발용 앱의 프로세스를 종료하고, 데모 설정 폴더와 `C:\Demo`의 하위 폴더를 지웁니다. 포트 1420과 9333이 비었는지 확인합니다.

- [ ] **Step 4: 최종 설치 파일을 빌드하고 다시 확인합니다**

Run (백그라운드): `npm run tauri build`
작업 3의 단계 3을 다시 수행하고 크기를 기록합니다.

- [ ] **Step 5: 지식 그래프를 갱신하고 사용자에게 보고합니다**

Run: `graphify update .`
보고에 넣을 것: 설치 파일의 경로와 크기, 측정한 시간, 정확도 기록, 확인하지 못한 항목, 설치본에서 확인해 달라는 요청(여러 쪽 문서의 스크롤, Esc와 방향키, 처음 여는 시간의 체감). 커밋은 사용자가 요청하면 기능별로 나누어서 합니다(예: `미리보기: 문서 바이트를 읽는 명령 추가`, `미리보기: hwp·hwpx 문서 표시`). 설계안과 이 계획 문서(`docs/superpowers/`)를 커밋에 넣을지는 그때 사용자에게 묻습니다.
