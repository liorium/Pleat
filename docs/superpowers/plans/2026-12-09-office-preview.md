# docx·ppt·pptx 미리보기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 미리보기(Space)에서 docx, ppt, pptx 문서를 PC에 등록된 미리보기 처리기(워드, 파워포인트)로 표시합니다.

**Architecture:** Rust 모듈(`native_preview.rs`)이 메인 창이 소유하는 팝업 창을 만들고, 문서마다 전용 STA 스레드에서 처리기를 별도의 프로세스로 띄워 그 창에 그리게 합니다. 화면 쪽의 새 컴포넌트(`NativePreview`)는 미리보기 카드의 본문 자리를 재서 Rust에 알리고, 처리기가 넘겨준 Esc를 기존의 닫기 경로에 연결합니다.

**Tech Stack:** Tauri 2, Rust(`windows` 0.61의 기존 feature), React 19, TypeScript

**Spec:** `docs/superpowers/specs/2026-12-09-office-preview-design.md` (이 계획은 설계안을 근거로 하므로, 실행하는 사람은 두 문서를 모두 읽습니다)

## Global Constraints

- 브랜치는 `pleat`입니다. `master`에는 커밋하지 않습니다. **커밋과 push는 사용자가 요청할 때에만 합니다.** 그래서 각 작업은 커밋 대신 `git status --short`로 바뀐 파일을 확인하는 것으로 끝납니다.
- 새 크레이트, 새 feature, 새 npm 패키지를 추가하지 않습니다. `Cargo.toml`, `tauri.conf.json`, `package.json`과 잠금 파일은 바뀌지 않습니다.
- 바뀌는 파일은 설계안의 "바뀌는 파일" 표에 있는 것뿐입니다. 원본 파일의 수정은 필요한 줄로 제한하고, 서식 변경이나 이름 변경을 하지 않습니다. `src-tauri/src/snap.rs`는 고치지 않습니다. 코드 주석은 체코어로 쓰고, 파일의 줄 끝은 LF입니다.
- 처리기는 `CoCreateInstance`의 `CLSCTX_LOCAL_SERVER`로만 만듭니다. `CLSCTX_INPROC_SERVER`는 쓰지 않습니다.
- 여는 명령은 확장자가 `docx`, `ppt`, `pptx`인 경로만 받습니다(대소문자 구분 없음).
- 처리기에 넘기는 가속기 표에는 Esc 하나만 넣습니다.
- 스레드의 소유: 호스트 창의 생성, 표시, 숨김, 이동, 파괴는 메인 스레드(`run_on_main_thread`)에서만 합니다. 메인 창과 호스트 창에 서브클래스를 거는 것도 메인 스레드에서만 합니다(`SetWindowSubclass`는 그 창을 소유한 스레드에서 호출해야 하고, 다른 스레드에서는 조용히 실패합니다). 처리기의 호출(`SetWindow`, `DoPreview`, `SetRect`, `SetFocus`, `Unload`, 해제)은 그 문서의 스레드에서만 합니다. 상태의 잠금을 잡은 채로 메인 스레드의 응답을 기다리지 않습니다.
- 문서를 닫을 때의 순서는 `Unload`, 처리기 해제, 호스트 창 파괴입니다.
- 메인 창의 서브클래스 번호는 3입니다(`snap.rs`가 1, `hotkey.rs`가 2).
- Pleat의 코드도, 구현하는 사람도 워드, 파워포인트, 한글 프로세스를 종료하지 않습니다.
- 네트워크 요청을 추가하지 않습니다.
- UI 문구는 `t()`와 사전의 키로만 표시합니다. 새 키는 설계안의 표에 있는 `quicklook.downloadedFile`, `quicklook.previewAnyway` 두 개뿐이고, 문구는 그 표의 것을 그대로 씁니다.
- Rust 새 모듈은 테스트를 빼고 400줄 이내로 씁니다.
- 개발용 앱은 항상 `--config scripts/docs-media/demo-conf.json`으로 실행하고, 화면 확인 스크립트는 저장소의 `connect()`(`scripts/docs-media/cdp.mjs`) 또는 `setup()`(`scripts/docs-media/setup.mjs`)만 거칩니다. 스크립트는 저장소 밖의 임시 폴더에 둡니다.
- 실제 키와 마우스 입력을 보내지 않습니다. CDP 입력과 창 API 호출(`SetWindowPos`, `ShowWindow`, `PostMessage`, `SendMessageTimeout`)은 사용할 수 있습니다.
- 설치된 Pleat(`%LOCALAPPDATA%\Pleat\pleat.exe`), 빌드한 `pleat.exe`, 설치 파일은 실행하지 않습니다.

### 시험 코드에서 가져오지 않는 것

2026-12-09의 시험 코드는 저장소에 없고, 이 계획은 그 사본에 의존하지 않습니다. 사본을 참고하더라도 아래는 옮기지 않습니다.

- `CLSCTX_LOCAL_SERVER`가 실패하면 `CLSCTX_INPROC_SERVER`로 넘어가는 분기
- `SetWindow`와 `DoPreview`의 실패를 기록만 하고 계속 진행하는 부분(실패하면 `Unload`한 뒤 오류를 돌려줍니다)
- 키 네 개가 든 가속기 표(Esc 하나만 넣습니다)
- 화면 쪽의 350ms 고정 지연, `onMoved`와 `onResized`로 따라가기, `preview-spike-closing` 이벤트
- 전역 작업 스레드 하나와 명령 대기열(문서마다 스레드를 씁니다)
- 기록 파일, 포커스 관찰 스레드, 메인 스레드 지연 측정 스레드

### 실행 환경

- cargo가 PATH에 없으면 Git Bash에서는 `export PATH="$HOME/.cargo/bin:$PATH"`를 먼저 실행합니다. Rust 파일은 개발용 앱이 꺼진 상태에서 고칩니다.
- 개발용 앱을 켜는 순서: (1) `C:\Demo` 아래에 `Documents`, `Projects`, `Photos\Summer 2026` 폴더를 만듭니다. (2) 앱이 꺼진 상태에서 `node scripts/docs-media/mksettings.mjs`를 실행합니다(앱을 켤 때마다 다시 실행합니다). (3) 백그라운드로 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 npm run tauri dev -- --config scripts/docs-media/demo-conf.json`을 실행하고, `curl -s http://127.0.0.1:9333/json/list`에 `"type": "page"`가 나올 때까지 기다립니다.
- 개발용 앱을 끌 때는 명령줄로 이 프로젝트의 프로세스(npm, tauri, cargo, vite, `target\debug\dirwise.exe`)인지 확인하고 PID로 종료합니다. 끝낼 때는 `%APPDATA%`와 `%LOCALAPPDATA%`의 `com.krystof2ops.finderwin.demo` 폴더와 `C:\Demo`의 하위 폴더를 지웁니다(`C:\Demo` 자체는 남깁니다).

### 시험 파일

`C:\Demo\Documents`에 둡니다. 앞의 세 개를 만드는 방법은 설계안의 "수용 기준"에 있습니다.

| 파일 | 내용 |
| --- | --- |
| `report.docx` | 직접 만든 여러 쪽짜리 문서 |
| `deck.pptx` | 오피스의 서식 `QuizShow.potx`를 프레젠테이션으로 바꾼 것 |
| `slides.ppt` | 오피스의 `PROTTPLN.PPT`의 사본 |
| `memo.txt`, `photo.png` | 아무 텍스트 파일과 그림 한 장 |
| `x-empty.docx`, `x-fake.docx` | 0바이트 파일, 내용이 `hello`인 텍스트 파일 |
| `y-web.docx` | `report.docx`의 사본에 PowerShell의 `Set-Content -Stream Zone.Identifier`로 `[ZoneTransfer]`와 `ZoneId=3` 두 줄을 붙인 것 |
| `z 한글 이름.docx` | `report.docx`의 사본(한글과 공백이 든 경로) |

이름순으로 `deck`, `memo`, `photo`, `report`, `slides`, `x-empty`, `x-fake`, `y-web`, `z 한글 이름`의 순서가 됩니다. 아래 확인들은 이 순서를 전제로 하므로, 처음 실행할 때 목록의 순서를 확인합니다.

### 확인 도구

임시 폴더에 두 개를 만들고, 작업이 진행되면서 모드를 추가합니다.

- `native-check.mjs`(CDP): `setup(1280, 800, { emulate: false, tabs: { active: 0, items: [panel("Documents", "list")] } })`로 연결합니다. 파일은 `[role="option"][data-path="C:\\Demo\\Documents\\<이름>"]` 행을 `c.click`으로 누르고 300ms 뒤에 `c.key(" ", "Space", 32)`를 보내서 엽니다. 본문 자리는 `[role="dialog"] [data-native-preview]`이고, 그 사각형에 `devicePixelRatio`를 곱한 값이 문서 창의 기대 위치입니다. 대화상자의 `aria-label`은 확장자가 빠질 수 있으므로 확장자를 뺀 이름으로 비교합니다.
- `native-win.ps1`(pwsh, DPI 인식): `target\debug` 아래의 `dirwise` 프로세스에서 클래스가 `Tauri Window`인 메인 창을 찾고, 클래스가 `Static`이고 소유 창(`GW_OWNER`)이 메인 창인 최상위 창을 문서 창으로 봅니다. 모드는 `state`(문서 창의 수와 표시 여부, 메인 창의 클라이언트 영역을 기준으로 한 사각형, 맨 앞의 창과 포커스가 메인 창, 문서 창, 문서 창의 자식, 그 밖의 것 가운데 무엇인지), `watch [초]`(같은 값이 바뀔 때마다 시각과 함께 기록, 초를 주지 않으면 개발용 앱의 프로세스가 끝날 때까지), `stall <초>`(50ms마다 메인 창에 `SendMessageTimeout`으로 `WM_NULL`을 보내서 가장 긴 응답 시간을 출력), `move`, `resize`, `hide`, `show`, `minimize`, `restore`(메인 창에 `SetWindowPos` 또는 `ShowWindow`), `hotkey`(메인 창에 `PostMessage`로 `WM_HOTKEY`, wParam 1), `close`(`WM_CLOSE`)입니다. 다른 프로그램의 창은 이름을 읽지 않고 "그 밖의 것"으로만 기록합니다.

CDP로 보낸 키는 실제 포커스와 관계없이 웹 화면에 들어갑니다. 그래서 키 동작의 확인에는 `state`로 읽은 맨 앞의 창과 포커스를 함께 기록합니다. 메인 스레드의 멈춤은 페이지의 타이머로는 잴 수 없으므로 `stall`로 잽니다.

## Review Focus

설계안의 수용 기준에는 없지만 실제 사용에서 문제가 되기 쉬운 경우입니다. 각 항목의 확인은 해당 작업에 넣었습니다.

1. **문서를 불러오는 중에 우클릭 메뉴가 열려 있음**: 여는 작업이 끝나도 문서 창이 메뉴를 가리면 안 됩니다(작업 4, 단계 5).
2. **pptx가 표시된 직후에 닫고 바로 다른 문서를 엶**: 앞 문서의 뒷정리가 최대 2초 걸리는 동안에도 문서 창이 남지 않고 다음 문서가 표시되어야 합니다(작업 1, 단계 9).
3. **한글과 공백이 든 경로**: 다른 파일과 똑같이 표시되어야 합니다(작업 1, 단계 8).
4. **미리보기가 열린 채로 Pleat 창이 최소화됨**: 최소화된 창도 `IsWindowVisible`이 참이고 좌표가 화면 밖의 값이어서, 따라가기 처리가 문서 창을 다시 표시하기 쉽습니다. 문서 창이 화면에 남으면 안 되고, 복원하면 제자리에 나타나야 합니다(작업 3, 단계 5).
5. **미리보기가 열린 채로 Pleat 창을 닫음**: 문서의 스레드가 남아 있어도 프로세스가 끝나야 합니다(작업 6, 단계 4).

---

### Task 1: 가장 작은 경로(열기, 닫기, Esc 전달, 포커스 넘기기)

설계안의 "구현 순서에 대한 요구" 1번입니다.

**Files:**
- Create: `src-tauri/src/native_preview.rs`
- Modify: `src-tauri/src/main.rs` (`mod native_drag;`의 다음 줄에 `mod native_preview;`, `generate_handler!`의 `read_file_bytes,` 다음에 명령 두 개)
- Modify: `src/lib/filetypes.ts` (`PreviewKind`, `TYPES`의 `docx`, `ppt`, `pptx`)
- Create: `src/components/NativePreview.tsx`
- Modify: `src/components/QuickLook.tsx` (가져오기 한 줄, `PreviewBody`의 속성과 분기 하나, `PreviewBody`를 쓰는 곳)

**Interfaces:**
- Produces (`native_preview.rs`). 오류의 키는 두 가지입니다: `quicklook.unavailable`(확장자가 목록에 없거나 등록된 처리기가 없음)과 `quicklook.cannotLoad`(그 밖의 모든 실패와, 도중에 버려진 요청). 처리기가 Esc를 넘기면 Tauri 이벤트 `native-preview-key`를 payload `"Escape"`로 보냅니다.

```rust
/// Otevře náhled v obdélníku (fyzické px klientské oblasti hlavního okna).
/// Vrací se, až je dokument vidět, nebo s chybou.
#[tauri::command(async)]
pub fn native_preview_open(window: WebviewWindow, path: String, x: i32, y: i32, width: i32, height: i32) -> CmdResult<()>;
/// Okno náhledu hned schová a spustí úklid; bez otevřeného náhledu nedělá nic.
#[tauri::command(async)]
pub fn native_preview_close();
fn supported(path: &str) -> bool;
```

- Produces (`NativePreview.tsx`):

```ts
export type NativeFallback = "quicklook.unavailable" | "quicklook.cannotLoad";
export function NativePreview(props: {
  entry: FileEntry;
  /** Karta je otevřená (false = teprve se otevírá, nebo se už zavírá). */
  visible: boolean;
  loading: ReactNode;
  fallback: (message: NativeFallback) => ReactNode;
}): ReactNode;
```

- [ ] **Step 1: 실패하는 테스트를 작성합니다** (`native_preview.rs`의 끝, 모듈은 `main.rs`에 먼저 등록합니다)

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_three_extensions() {
        for path in ["C:\\a\\x.docx", "C:\\a\\x.PPTX", "C:\\a\\한글 이름.Ppt"] {
            assert!(supported(path), "{path}");
        }
        for path in ["C:\\a\\x.doc", "C:\\a\\x.xlsx", "C:\\a\\x.txt", "C:\\a\\docx", "C:\\a\\x.docx.exe", ""] {
            assert!(!supported(path), "{path}");
        }
    }
}
```

- [ ] **Step 2: 테스트가 실패하는지 확인합니다**

Run (`src-tauri`에서): `cargo test native_preview`
Expected: `supported`를 찾을 수 없다는 컴파일 오류

- [ ] **Step 3: Rust 모듈을 구현합니다**

여는 순서와 닫는 순서는 설계안의 "문서 열기"와 "문서 닫기"를 따릅니다. 내부 구조는 구현자가 정하되, 아래는 지킵니다.

- 요청마다 번호를 붙이고(`AtomicU64`), 현재 문서의 기록(요청 번호, 호스트 창, 그 문서의 스레드로 명령을 보내는 `Sender`)을 하나만 둡니다. 여는 명령은 처리기를 만들기 전에 이 기록을 등록합니다.
- 호스트 창은 메인 스레드에서 숨긴 상태로 만듭니다: 클래스 `Static`, `WS_POPUP | WS_CLIPCHILDREN`, `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`, 소유 창은 메인 창, 위치는 `ClientToScreen(메인 창, (x, y))`. 만든 직후에 호스트 창에 서브클래스를 걸어서, `WM_SETFOCUS`를 받으면 그 문서의 스레드에 포커스 명령을 보냅니다. 스레드는 그 명령에 `IPreviewHandler::SetFocus()`를 호출합니다.
- 문서의 스레드는 `CoInitializeEx(None, COINIT_APARTMENTTHREADED)`로 시작해서, 처리기의 CLSID 찾기, `CoCreateInstance`, 초기화, `SetSite`, `SetWindow`, `DoPreview`를 차례로 호출하고, 단계 사이마다 요청이 아직 최신인지 확인합니다. 초기화는 처리기가 지원하는 첫 번째 방법을 씁니다: `SHCreateStreamOnFileEx(경로, STGM_READ.0 | STGM_SHARE_DENY_NONE.0, 0, false, None)`으로 만든 스트림과 `IInitializeWithStream`, `SHCreateItemFromParsingName`으로 만든 항목과 `IInitializeWithItem`, 경로와 `IInitializeWithFile`. 세 방법 모두 두 번째 인자는 `STGM_READ.0`입니다.
- 실패의 키: CLSID를 찾지 못하면 `quicklook.unavailable`, 그 밖의 실패와 버려진 요청은 `quicklook.cannotLoad`입니다. `SetWindow`나 `DoPreview`가 실패하면 `Unload`를 호출한 뒤에 실패로 처리합니다. 실패하거나 버려진 문서의 스레드는 처리기를 해제하고 호스트 창을 파괴한 뒤 끝납니다.
- 표시는 메인 스레드에서 `SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW`로 하고, 그 직전에 요청 번호를 한 번 더 확인합니다(닫기가 먼저 숨긴 창을 다시 표시하지 않기 위해서입니다).
- 표시한 뒤에 스레드는 닫기 명령이 올 때까지 아래의 반복을 돕니다. 처리기가 프레임을 호출하려면 이 스레드가 메시지를 처리해야 합니다.

```rust
// Příkazy se vyberou neblokujícím try_recv; pak:
MsgWaitForMultipleObjectsEx(None, 30, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
let mut message = MSG::default();
while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
    let _ = TranslateMessage(&message);
    DispatchMessageW(&message);
}
```

- 닫기 명령(`native_preview_close`와, 새 문서를 여는 명령의 첫 단계)은 요청 번호를 올리고, 현재 문서의 기록을 꺼내고, 메인 스레드에서 호스트 창을 `SWP_HIDEWINDOW`로 숨기고, 그 문서의 스레드에 닫으라는 명령을 보냅니다. 뒷정리를 기다리지 않습니다.
- 프레임은 아래의 형태로 구현하고, `let frame: IPreviewHandlerFrame = Frame.into();`로 만들어서 `IObjectWithSite::SetSite`에 넘깁니다. 이 시그니처와 반환값은 시험에서 동작을 확인한 것입니다.

```rust
#[implement(IPreviewHandlerFrame)]
struct Frame;

impl IPreviewHandlerFrame_Impl for Frame_Impl {
    fn GetWindowContext(&self) -> windows::core::Result<PREVIEWHANDLERFRAMEINFO> {
        // Tabulku uvolňuje handler.
        let table = [ACCEL { fVirt: FVIRTKEY, key: VK_ESCAPE.0, cmd: VK_ESCAPE.0 }];
        let haccel = unsafe { CreateAcceleratorTableW(&table) }?;
        Ok(PREVIEWHANDLERFRAMEINFO { haccel, cAccelEntries: table.len() as u32 })
    }

    fn TranslateAccelerator(&self, pmsg: *const MSG) -> windows::core::Result<()> {
        // Ok = klávesu vzal rám; S_FALSE = ať ji zpracuje handler (Word posílá i klávesy mimo tabulku).
        let escape = unsafe { pmsg.as_ref() }
            .is_some_and(|message| message.message == WM_KEYDOWN && message.wParam.0 == VK_ESCAPE.0 as usize);
        if !escape {
            return Err(S_FALSE.into());
        }
        // … emit "native-preview-key" s payloadem "Escape"
        Ok(())
    }
}
```

- [ ] **Step 4: 테스트와 검사를 통과하는지 확인합니다**

Run (`src-tauri`에서): `cargo test native_preview` → 1개 통과
Run: `cargo check` → 오류 없음
Run: `cargo clippy -- -D warnings -A clippy::chunks_exact_to_as_chunks` → 경고 없음

- [ ] **Step 5: 종류 표에 `native`를 추가합니다** (`src/lib/filetypes.ts`)

`PreviewKind`에 `"native"`를 추가하고, `TYPES`의 `docx`, `ppt`, `pptx` 세 줄에 세 번째 인자 `"native"`를 붙입니다. 종류의 문구와 묶음은 바꾸지 않습니다.

- [ ] **Step 6: `NativePreview`를 작성합니다** (`src/components/NativePreview.tsx`)

- 항상 `data-native-preview` 속성이 붙은 `h-full w-full` 요소 하나를 그리고, 그 안에 상태에 따라 `loading`, `fallback(키)`, 또는 빈 내용(표시 중)을 넣습니다.
- 아래가 모두 맞을 때 `invoke("native_preview_open", { path, x, y, width, height })`를 한 번 호출합니다(`invoke`는 `../fileops`의 래퍼). 좌표는 그 요소의 `getBoundingClientRect()`에 `devicePixelRatio`를 곱해서 반올림한 값입니다.
  - `visible`이 참입니다.
  - 컴포넌트가 만들어진 뒤 120ms가 지났습니다.
  - 사각형이 연속한 세 프레임에서 같습니다(카드가 열리는 애니메이션 중에는 축소된 크기로 측정되기 때문입니다).
- 실패하면 `BackendFailure`의 `backend.key`가 `quicklook.unavailable`인 경우에만 그 키를, 그 밖에는 `quicklook.cannotLoad`를 `fallback`에 넘깁니다.
- `visible`이 거짓이 되거나 컴포넌트가 사라지면, 여는 호출을 한 경우에 한해 `invoke("native_preview_close")`를 한 번 호출합니다. 그 뒤에 도착한 여는 호출의 결과는 버립니다.
- `listen<string>("native-preview-key", …)`으로 받은 키를 `window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))`로 넣어서 `QuickLook`의 기존 키 처리가 닫게 합니다.

- [ ] **Step 7: `QuickLook`에 연결합니다** (`src/components/QuickLook.tsx`)

`PreviewBody`의 속성에 `visible: boolean`을 추가하고, `QuickLook`이 자신의 `visible` 상태를 넘깁니다. `case "hwp"`의 다음에 `case "native"`를 추가해서 `NativePreview`를 `key={entry.path}`로 그리고, `loading`과 `fallback`은 hwp 분기와 같은 것을 넘깁니다.

Run: `npx tsc --noEmit` → 오류 없음

- [ ] **Step 8: 확인 도구를 만들고, 표시를 확인합니다** (수용 기준 1, 2와 Review Focus 3)

"확인 도구"의 두 스크립트를 만들고(`native-win.ps1`은 `state`, `watch`, `stall`, `native-check.mjs`는 `open`), 개발용 앱을 켭니다. `report.docx`, `deck.pptx`, `slides.ppt`, `z 한글 이름.docx`를 각각 엽니다.
Expected: 15초 안에 표시된 문서 창이 정확히 하나이고, 그 사각형이 본문 자리의 기대 위치와 가로, 세로, 폭, 높이 모두 1픽셀 안에서 일치함. 맨 앞의 창과 포커스가 문서 창이나 그 자식이 아님(표시가 활성 창을 가져가지 않음). 여는 동안 돌린 `stall`의 가장 긴 응답 시간이 100ms 이하. 각 파일의 여는 시간과 이 PC의 `devicePixelRatio`를 기록함.

- [ ] **Step 9: 닫기와 전환을 확인합니다** (수용 기준 3, 4, 5와 Review Focus 2, 모드 `keys`, `close`, `rapid`)

Expected (`keys`): `report.docx`를 열고 `Escape`를 보내면 500ms 뒤에 `[role="dialog"]`가 없음. Space도 같음. `report.docx`에서 `ArrowLeft`는 `photo`, 다시 `ArrowRight` 두 번은 `slides`로 넘어가고 문서 창이 그때마다 바뀜. 닫은 뒤의 `document.activeElement`가 목록의 행임.
Expected (`close`): `watch`가 돌아가는 동안 `deck.pptx`가 표시된 직후에 `Escape`를 보내면, 키를 보낸 시각부터 문서 창이 숨겨진 시각까지가 100ms 이하.
Expected (`rapid`): `deck.pptx`를 열고 표시된 직후에 `ArrowRight`(`memo`)와 `ArrowLeft`(`deck`)를 30ms 간격으로 보내면, 두 번째 키의 2초 뒤에 표시된 문서 창이 하나이고 기대 위치와 일치함. `deck.pptx`를 열자마자(표시되기 전에) 같은 키를 보낸 경우도 같음. 10초 뒤에 `state`가 보고하는 문서 창이 하나뿐임(숨겨진 채로 남은 창이 없음).

`rapid`가 통과하지 못하면 설계안의 대안인 "작업 스레드 하나를 계속 사용"하는 구조로 바꾸고, 기준을 4초로 바꿔서 다시 확인하며, 바꾼 사실을 보고에 적습니다.

- [ ] **Step 10: 바뀐 파일을 확인합니다**

Run: `git status --short` → `main.rs`, `filetypes.ts`, `QuickLook.tsx`의 수정과 새 파일 두 개뿐임

---

### Task 2: 사용자의 첫 확인(개발용 창)

설계안의 "구현 순서에 대한 요구" 2번입니다. **이 작업이 통과하지 못하면 작업 3을 시작하지 않습니다.**

**Files:** 없음

- [ ] **Step 1: 관찰을 준비합니다**

개발용 앱이 `C:\Demo\Documents`를 보여 주는 상태에서, `native-check.mjs`의 새 모드 `observe`로 페이지에 `window.__keys = []`와 `keydown` 리스너를 capture 단계로 설치합니다. 리스너는 키의 이름, `isTrusted`, 시각을 기록합니다. 처리기가 넘겨서 `NativePreview`가 만든 키는 `isTrusted`가 거짓이므로 웹 화면에서 직접 누른 키와 구별됩니다. 이어서 `native-win.ps1 -Mode watch`를 시간 제한 없이 백그라운드로 실행해서 출력을 임시 파일에 받습니다. 사용자의 답이 몇 시간 뒤에 올 수 있기 때문입니다. 관찰을 설치한 뒤에는 저장소의 파일을 고치지 않습니다(페이지가 다시 불려서 기록이 사라집니다).

- [ ] **Step 2: 사용자에게 세 단계를 부탁합니다**

1. `report.docx`를 선택하고 Space로 미리보기를 연 뒤, 클릭하지 않은 채 문서 위에서 휠을 굴려 보고, 문서 안을 한 번 클릭한 다음 Esc를 누릅니다.
2. `deck.pptx`에서 같은 순서로 합니다.
3. `report.docx`를 다시 열어서 문서 안을 클릭하고, 다른 앱에 갔다가 돌아온 뒤 Esc를 누릅니다.

함께 묻습니다: 클릭하지 않은 상태에서 휠로 문서가 넘어갔는지(docx와 pptx 각각, 예 또는 아니요).

함께 알립니다: 이 시점의 빌드는 창을 옮기거나 최소화해도 문서가 따라오지 않으므로(작업 3에서 만듭니다), 확인하는 동안에는 창을 그대로 두어 달라고 부탁합니다.

- [ ] **Step 3: 기록을 읽고 판정합니다**

먼저 `window.__keys`가 아직 있는지 확인합니다. 페이지가 다시 불려서 사라졌으면 `watch`의 기록만으로 판정합니다: 문서 창이 맨 앞인 채로 숨겨졌으면 Esc가 처리기에서 넘어온 것이고, 메인 창이 먼저 맨 앞이 된 뒤에 숨겨졌으면 문서 바깥을 클릭해서 닫은 것입니다.

Expected: `window.__keys`에 `isTrusted`가 거짓인 `Escape`가 세 개 있고, `watch`의 기록에서 그 각각의 직전 상태가 "맨 앞의 창은 문서 창, 포커스는 문서 창의 자식"이며 직후에 문서 창이 숨겨짐. 3단계에서는 "그 밖의 것"으로 나갔다가 돌아온 뒤의 포커스가 문서 창 자신이 아니라 그 자식임.

- 모두 맞으면 작업 3으로 넘어갑니다. 휠의 답은 보고에 기록하고, "아니요"이면 설계안의 "알려진 한계"대로 둡니다.
- 3단계만 맞지 않으면(돌아온 뒤의 포커스가 문서 창 자신에 남음) 대체 처리를 넣습니다: 문서의 스레드가 포커스 명령에서 `SetFocus()`를 호출한 뒤에도 `GetGUIThreadInfo(0, …)`의 포커스가 호스트 창 자신이면, 메인 스레드에서 메인 창에 `SetForegroundWindow`를 호출합니다. 문서 안의 일반 클릭에서는 포커스가 처리기의 창으로 가므로 이 조건에 걸리지 않습니다. 넣은 뒤에 3단계만 다시 부탁합니다.
- 1단계나 2단계가 맞지 않으면 멈추고, 기록과 함께 대안(방식 B, 닫기 전용의 다른 수단)을 사용자에게 보고합니다.

---

### Task 3: 창 따라가기, 숨기기, 크기 변경, 단축키 조건

**Files:**
- Modify: `src-tauri/src/native_preview.rs`
- Modify: `src-tauri/src/main.rs` (`generate_handler!`에 명령 하나)
- Modify: `src-tauri/src/hotkey.rs` (`toggle`의 조건)

**Interfaces:**
- Consumes: 작업 1의 상태(현재 문서의 기록, 호스트 창)
- Produces:

```rust
/// Nová poloha, velikost a viditelnost okna náhledu (fyzické px klientské oblasti hlavního okna).
/// Hodnoty platí i pro dokument, který se teprve otevírá.
#[tauri::command(async)]
pub fn native_preview_place(x: i32, y: i32, width: i32, height: i32, visible: bool);
/// Je `window` hostitelské okno právě otevřeného náhledu?
pub fn is_host(window: HWND) -> bool;
```

- [ ] **Step 1: 위치와 표시 여부를 한곳에서 적용하게 바꿉니다** (`native_preview.rs`)

- 기억하는 값: 사각형(메인 창의 클라이언트 영역 기준), 화면 쪽이 알린 `visible`, 문서가 표시할 준비가 되었는지(`DoPreview`가 끝남). 여는 명령은 맨 처음에(메인 스레드로 넘어가기 전에) 사각형을 받은 값으로, `visible`을 참으로 되돌립니다. 그 직후에 도착하는 위치 명령과 순서가 뒤바뀔 틈을 줄이기 위해서입니다.
- 메인 스레드에서 실행하는 적용 함수 하나를 두고, 작업 1의 표시 코드를 이 함수의 호출로 바꿉니다. 이 함수는 아래의 경우에 호스트 창을 `SWP_HIDEWINDOW`로 숨기고, 그 밖에는 `ClientToScreen`으로 바꾼 위치와 크기로 옮기면서 `SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW`로 표시합니다.
  - 문서가 준비되지 않았거나, 기억한 `visible`이 거짓입니다.
  - 메인 창이 숨겨져 있습니다(`IsWindowVisible`이 거짓).
  - 메인 창이 최소화되어 있습니다(`IsIconic`이 참). 이때에는 좌표도 계산하지 않습니다.
- 메인 창에 서브클래스(번호 3)를 문서를 처음 열 때 걸고, `WM_WINDOWPOSCHANGED`에서 `DefSubclassProc`를 호출한 뒤에 적용 함수를 호출합니다.
- `native_preview_place`는 값을 기억하고 메인 스레드에서 적용 함수를 호출하며, 크기가 달라졌으면 그 문서의 스레드에 크기 명령을 보냅니다. 스레드는 `SetRect(&RECT { left: 0, top: 0, right: width, bottom: height })`를 호출합니다.
- `is_host`는 현재 문서의 호스트 창과 같은지를 돌려줍니다.

- [ ] **Step 2: 단축키의 조건을 넓힙니다** (`hotkey.rs`의 `toggle`)

숨기는 조건의 `GetForegroundWindow() == hwnd`를, 맨 앞의 창이 `hwnd`이거나 `crate::native_preview::is_host(맨 앞의 창)`인 경우로 바꿉니다. 메인 창이 소유한 모든 창으로 넓히지 않는 이유는 설계안의 "창 이동, 크기 변경, 숨기기"에 있습니다.

- [ ] **Step 3: 검사를 통과하는지 확인합니다**

Run (`src-tauri`에서): `cargo check`, `cargo clippy -- -D warnings -A clippy::chunks_exact_to_as_chunks`, `cargo test native_preview` → 통과

- [ ] **Step 4: 이동과 위치 명령을 확인합니다** (수용 기준 6의 앞부분, 모드 `move`, `place`)

Expected (`move`): `report.docx`가 표시된 상태에서 바깥에서 메인 창을 (60, 40)만큼 옮겼다가 되돌리면, `SetWindowPos`가 돌아온 직후에 읽은 문서 창의 위치가 두 번 모두 같은 만큼 옮겨져 있음.
Expected (`place`): 페이지에서 `native_preview_place`를 직접 호출해서 사각형을 (20, 10)만큼 옮기고 폭을 100 줄이면 0.5초 안에 문서 창이 그 값과 일치함. `visible`을 거짓으로 보내면 숨겨지고, 참으로 보내면 다시 표시됨. 확인 뒤에 원래의 값으로 되돌림.

- [ ] **Step 5: 숨김, 최소화, 단축키를 확인합니다** (수용 기준 7과 Review Focus 4, 모드 `hide`, `show`, `minimize`, `restore`, `hotkey`)

Expected: `hide` 뒤에 표시된 문서 창이 없고, `show` 뒤에 다시 표시되며 기대 위치와 일치함. `minimize` 뒤에도 표시된 문서 창이 없고, `restore` 뒤에 다시 표시되며 기대 위치와 일치함.
Expected (`hotkey`, 개발용 창이 맨 앞의 창일 때에만 실행): 미리보기가 닫힌 상태에서 `WM_HOTKEY`를 한 번 보내면 메인 창이 숨겨지고, 다시 보내면 표시됨(기존 동작이 그대로임). `report.docx`가 표시된 상태에서도 같고, 문서 창이 함께 숨겨졌다가 함께 표시됨. 개발용 창이 맨 앞이 아니면 이 확인을 건너뛰고 보고에 적습니다. 문서 창이 맨 앞인 경우(문서 안을 클릭한 상태)는 실제 클릭이 필요하므로 사용자의 마지막 확인에서 봅니다.

- [ ] **Step 6: 바뀐 파일을 확인합니다**

Run: `git status --short` → 작업 1의 파일들에 ` M src-tauri/src/hotkey.rs`만 추가됨

---

### Task 4: 화면 쪽의 위치 보고와 겹침 처리

**Files:**
- Modify: `src/components/NativePreview.tsx`

**Interfaces:**
- Consumes: 작업 3의 `invoke("native_preview_place", { x, y, width, height, visible })`
- Produces: 속성의 형태는 작업 1과 같음

- [ ] **Step 1: 겹침을 판단하는 함수를 넣습니다**

본문 자리의 가로와 세로를 각각 1/6, 1/2, 5/6으로 나눈 아홉 지점에서 `document.elementFromPoint`가 돌려준 요소가 본문 자리의 요소 안에 있지 않으면 가려진 것으로 봅니다. `document.querySelectorAll("[data-fw-menu]")`의 사각형 가운데 본문 자리의 사각형과 겹치는 것이 있어도 가려진 것으로 봅니다.

- [ ] **Step 2: 매 프레임의 확인과 보고를 넣습니다**

- 컴포넌트가 있는 동안 `requestAnimationFrame`으로 사각형과 겹침을 확인합니다.
- 여는 호출의 조건에 "가려져 있지 않음"을 추가합니다. 그래서 여는 시점의 `visible`은 항상 참이고, 여는 명령이 기억하는 값과 일치합니다. 이 조건은 계획을 쓰면서 더한 것이며, 설계안의 "화면 쪽" 2번에도 반영했습니다.
- 여는 호출을 한 뒤부터는 사각형이나 겹침이 마지막으로 보낸 값과 달라졌을 때에만 `native_preview_place`를 호출합니다. 문서를 불러오는 중에도 보냅니다.
- `native_preview_place`는 한 번에 하나씩 보냅니다. 앞 호출의 응답이 오기 전에 값이 또 바뀌면 가장 최근의 값만 남겼다가 응답 뒤에 보냅니다. 명령은 스레드 풀에서 실행되어 도착한 순서대로 처리된다는 보장이 없기 때문입니다.

Run: `npx tsc --noEmit` → 오류 없음

- [ ] **Step 3: 크기 변경을 확인합니다** (수용 기준 6의 뒷부분, 모드 `resize`)

Expected: `report.docx`가 표시된 상태에서 바깥에서 메인 창의 크기를 1100×720으로 바꾸면 0.5초 안에 문서 창이 새 본문 자리의 기대 위치와 일치함. 원래의 크기로 되돌려도 같음.

- [ ] **Step 4: 우클릭 메뉴와의 겹침을 확인합니다** (수용 기준 8, 모드 `menu`)

`report.docx`가 표시된 상태에서 카드의 머리줄의 왼쪽 끝, 가운데, 오른쪽 끝(버튼이 아닌 곳)에 각각 CDP로 우클릭을 보냅니다(`c.send("Input.dispatchMouseEvent", …)`에 `button: "right"`로 누름과 뗌을 보냅니다. `c.click`은 왼쪽 버튼만 보냅니다).
Expected: 세 경우 모두 `[data-fw-menu]`가 나타나고 0.5초 안에 표시된 문서 창이 없음. 메뉴를 닫으면 0.5초 안에 다시 표시됨. 메뉴는 기존 동작대로 닫습니다(Esc가 미리보기까지 닫는다면 머리줄의 빈 곳을 클릭합니다).

- [ ] **Step 5: 불러오는 중의 메뉴를 확인합니다** (Review Focus 1)

`deck.pptx`를 열고 500ms 뒤에(여는 호출이 나간 뒤, 표시되기 전) 머리줄에 우클릭을 보냅니다.
Expected: 3초 뒤에도 표시된 문서 창이 없음. 메뉴를 닫으면 0.5초 안에 표시됨. 우클릭이 여는 호출보다 먼저 들어간 경우에도 결과는 같아야 합니다.

- [ ] **Step 6: 작업 1의 확인을 다시 실행합니다**

모드 `open`, `keys`, `close`, `rapid`를 다시 실행해서 결과가 그대로인지 확인합니다.

Run: `git status --short` → 작업 3과 같음

---

### Task 5: 인터넷에서 받은 파일

**Files:**
- Modify: `src-tauri/src/native_preview.rs`
- Modify: `src/components/NativePreview.tsx`
- Modify: `src/components/QuickLook.tsx` (`Unsupported`, `native` 분기)
- Modify: `src/i18n/cs.ts`, `src/i18n/en.ts`, `src/i18n/ko.ts`

**Interfaces:** 여는 명령의 인자가 하나 늘어나므로, Rust와 화면 쪽을 이 작업에서 함께 바꿉니다.

```rust
pub fn native_preview_open(window: WebviewWindow, path: String, x: i32, y: i32, width: i32, height: i32, allow_downloaded: bool) -> CmdResult<()>;
/// Hodnota ZoneId ze streamu Zone.Identifier.
fn zone_id(text: &str) -> Option<u32>;
fn is_downloaded(path: &str) -> bool;
```

```ts
export type NativeFallback = "quicklook.unavailable" | "quicklook.cannotLoad" | "quicklook.downloadedFile";
// fallback: (message: NativeFallback, allow?: () => void) => ReactNode
// invoke("native_preview_open", { path, x, y, width, height, allowDownloaded })
```

- [ ] **Step 1: 실패하는 테스트를 추가합니다** (`native_preview.rs`의 테스트 모듈)

```rust
    #[test]
    fn reads_the_zone_id() {
        assert_eq!(zone_id("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://example.com/a.docx\r\n"), Some(3));
        assert_eq!(zone_id("[ZoneTransfer]\nzoneid = 4\n"), Some(4));
        assert_eq!(zone_id("[ZoneTransfer]\r\nHostUrl=about:internet\r\n"), None);
        assert_eq!(zone_id("ZoneId=abc"), None);
        assert_eq!(zone_id(""), None);
    }

    #[test]
    fn only_marked_files_count_as_downloaded() {
        let path = std::env::temp_dir().join(format!("pleat-zone-{}.docx", std::process::id()));
        let path = path.to_string_lossy().into_owned();
        std::fs::write(&path, b"x").unwrap();
        assert!(!is_downloaded(&path));
        // Text mimo UTF-8 v HostUrl nesmí kontrolu vypnout.
        std::fs::write(format!("{path}:Zone.Identifier"), b"[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=\xff\xfe\r\n").unwrap();
        assert!(is_downloaded(&path));
        std::fs::write(format!("{path}:Zone.Identifier"), b"[ZoneTransfer]\r\nZoneId=2\r\n").unwrap();
        assert!(!is_downloaded(&path));
        std::fs::remove_file(&path).unwrap();
    }
```

Run (`src-tauri`에서): `cargo test native_preview` → `zone_id`를 찾을 수 없다는 컴파일 오류

- [ ] **Step 2: 판별과 인자를 구현합니다** (`native_preview.rs`)

`is_downloaded`는 `<경로>:Zone.Identifier`를 바이트로 읽어서 `String::from_utf8_lossy`로 바꾼 뒤 `zone_id`가 3 이상인지를 돌려주고, 읽지 못하면 거짓을 돌려줍니다. 여는 명령은 확장자 검사 다음에, 호스트 창을 만들기 전에 `!allow_downloaded && is_downloaded(&path)`이면 `quicklook.downloadedFile` 키의 오류를 돌려줍니다.

Run: `cargo test native_preview` → 3개 통과. `cargo check`와 clippy도 통과.

- [ ] **Step 3: 번역 키 두 개를 추가합니다**

세 사전의 `quicklook.unavailable` 다음 줄에 `quicklook.downloadedFile`과 `quicklook.previewAnyway`를 설계안의 표에 있는 문구로 추가합니다.

Run: `npm run i18n:check` → 통과

- [ ] **Step 4: 화면 쪽을 바꿉니다**

- `NativePreview`: 여는 호출에 `allowDownloaded`(처음에는 거짓)를 넘깁니다. 오류의 키가 `quicklook.downloadedFile`이면 `fallback("quicklook.downloadedFile", allow)`를 그립니다. `allow`를 호출하면 불러오는 중 상태로 돌아가서 `allowDownloaded`를 참으로 하여 다시 엽니다. 이 허용은 그 컴포넌트 안에서만 유지됩니다.
- `QuickLook.tsx`: `Unsupported`에 선택 속성 `children`을 추가해서 안내 문구 아래에 그립니다. `native` 분기의 `fallback`은 `allow`가 있을 때 `t("quicklook.previewAnyway")` 문구의 버튼을 `children`으로 넣습니다. 버튼의 모양은 머리줄의 "열기" 버튼과 같은 클래스를 씁니다.

Run: `npx tsc --noEmit` → 오류 없음

- [ ] **Step 5: 받은 파일을 확인합니다** (수용 기준 9, 모드 `web`)

Expected: 앞의 미리보기를 닫고 3초 뒤에(앞 문서의 뒷정리가 끝난 뒤에) `y-web.docx`를 열면 대화상자에 `This file came from the internet`으로 시작하는 문구와 `Preview anyway` 버튼이 표시되고, `state`가 보고하는 문서 창이 하나도 없음(호스트 창을 만들기 전에 거절됨). 버튼을 CDP로 누르면 문서 창이 기대 위치에 표시됨. 닫았다가 다시 열면 안내 카드가 다시 표시됨. 이어서 `report.docx`는 버튼 없이 바로 표시됨.

- [ ] **Step 6: 바뀐 파일을 확인합니다**

Run: `git status --short` → 작업 3의 목록에 사전 세 개의 수정만 추가됨

---

### Task 6: 전체 검사, 남은 수용 기준, 설치 파일, 사용자의 마지막 확인

**Files:**
- Modify: 없음(검사에서 문제가 나오면 해당 작업의 파일)

- [ ] **Step 1: 전체 검사를 실행합니다** (수용 기준 13, 14)

Run: `npm run build` → 통과
Run (`src-tauri`에서): `cargo check`, `cargo clippy -- -D warnings -A clippy::chunks_exact_to_as_chunks`, `cargo test` → 19개 통과(기존 16개와 새 3개), 1개 ignored

- [ ] **Step 2: 금지한 것과 임시 코드가 남지 않았는지 확인합니다**

Run: `grep -n "CLSCTX_INPROC_SERVER\|TerminateProcess\|taskkill" src-tauri/src/native_preview.rs` → 출력 없음
Run: `grep -rn "spike\|pleat-preview" src src-tauri/src` → 출력 없음
Run: `wc -l src-tauri/src/native_preview.rs` → 테스트를 빼고 400줄 이내
Run: `git status --short src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json package.json package-lock.json` → 출력 없음

처리기가 등록되지 않은 PC의 경로는 이 PC에서 실행해 볼 수 없으므로, CLSID를 찾지 못한 경우가 호스트 창을 남기지 않고 `quicklook.unavailable`로 끝나는지를 코드를 읽어서 확인합니다.

- [ ] **Step 3: 손상된 파일, 잠금, 네트워크를 확인합니다** (수용 기준 10, 11, 12, 모드 `bad`, `lock`, `network`)

Expected (`bad`): `x-fake.docx`와 `x-empty.docx`를 각각 열고 15초 기다리는 동안 `stall`의 가장 긴 응답 시간이 100ms 이하이고, 개발용 앱의 프로세스가 살아 있음. 닫은 뒤에 `report.docx`가 표시됨. 두 파일에서 화면에 무엇이 나왔는지(대체 카드의 문구, 또는 문서 창이 표시됨)를 기록함.
Expected (`lock`): `report.docx`와 `deck.pptx`가 각각 표시된 동안 Node의 `fs.renameSync`로 이름을 바꾸고 되돌리는 것이 성공함.
Expected (`network`): `performance.clearResourceTimings()` 뒤에 세 문서를 차례로 여닫은 다음의 자원 목록에 `http://localhost:1420`, `http://ipc.localhost`, `http://asset.localhost`로 시작하지 않는 `http` 주소가 없음.

- [ ] **Step 4: 미리보기가 열린 채로 창을 닫습니다** (Review Focus 5, 모드 `close`)

`deck.pptx`가 표시된 상태에서 `native-win.ps1 -Mode close`로 메인 창에 `WM_CLOSE`를 보냅니다.
Expected: 5초 안에 `target\debug\dirwise.exe` 프로세스가 끝남.

- [ ] **Step 5: 개발 환경을 정리합니다**

"실행 환경"의 방법으로 남은 개발용 프로세스를 종료하고, 데모 설정 폴더와 `C:\Demo`의 하위 폴더를 지웁니다. 포트 1420과 9333이 비었는지 확인합니다. 워드 프로세스가 남아 있으면 종료하지 않고 보고에 적습니다.

- [ ] **Step 6: 설치 파일을 빌드합니다**

Run (백그라운드, 몇 분 걸림): `npm run tauri build`
Expected: `src-tauri/target/release/bundle/nsis/Pleat_1.7.0_x64-setup.exe`가 새로 만들어짐. 크기를 기록합니다(이전 값 12,436,773바이트).

- [ ] **Step 7: 지식 그래프를 갱신하고 사용자에게 보고합니다**

Run: `graphify update .`

보고에 넣을 것: 설치 파일의 경로와 크기, 측정한 여는 시간, 전용 스레드 구조를 유지했는지, 휠의 결과, 손상된 파일에서 나온 화면, 건너뛴 확인과 확인하지 못한 항목(처리기가 없는 PC의 대체 카드는 코드 검토로만 확인했다는 것을 포함), 워드 프로세스가 남아 있는지. 그리고 설치본에서의 마지막 확인 세 단계를 부탁합니다(수용 기준 16).

1. docx 문서 안을 클릭한 뒤 카드의 머리줄을 클릭하고 Space를 누르면 닫히는지
2. 미리보기가 열린 채로 창의 제목 표시줄을 끌면 문서가 카드에 붙어서 따라오는지
3. 문서 안을 클릭한 상태에서 창 숨기기 단축키를 한 번 누르면 Pleat 창과 문서가 함께 숨겨지고, 다시 누르면 함께 표시되는지

커밋은 사용자가 요청하면 기능별로 나누어서 합니다(예: `미리보기: docx·ppt·pptx 문서 표시`, `단축키: 미리보기의 문서 창이 맨 앞일 때에도 창 숨기기`). 설계안과 이 계획 문서를 커밋에 넣을지는 그때 사용자에게 묻습니다.
