# 경로 복사 단축키와 설정 창의 단축키 목록 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 경로 복사에 Ctrl+Shift+C를 붙이고, 설정 창의 "단축키" 항목에서 이 포크가 만든 단축키는 바꾸고 원본 단축키는 볼 수 있게 한다.

**Architecture:** 키 규칙(표시 글자, 누른 키를 단축키로 바꾸기, 저장 값 정리, 겹침 판정)은 순수 모듈 `src/lib/shortcuts.ts`에 둔다. 명령 정의에 `editable` 표시를 더하고, `buildCommands`가 settings.json의 `shortcuts` 값으로 그 명령의 키와 표시 글자를 바꾼다. 설정 창은 App이 넘겨준 명령 목록으로 두 묶음(바꿀 수 있음, 보기 전용)을 그린다.

**Tech Stack:** React 19 + TypeScript, Node 확인 스크립트(`.ts` 직접 import), CDP 확인(`scripts/docs-media/setup.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-10-shortcuts-settings-design.md`

## Global Constraints

- 원본 파일은 국소 수정하고, 더한 줄에는 체코어 주석 `Pleat:`을 붙인다.
- UI 문구는 `t()`와 사전 키(cs, en, ko)로만 쓴다. 한국어 문구는 `{name}` 같은 자리표시자 바로 뒤에 조사를 붙이지 않는다.
- 단축키의 출처는 `src/commands.ts` 하나다.
- Rust와 새 의존성은 없다. 개발용 앱은 데모 환경으로만 실행한다.
- 시험 중에 사용자의 실제 클립보드를 건드리지 않는다(클립보드 IPC를 가로챈다).

## Review Focus

- 바꾼 단축키가 원래 키와 함께 동작하면 안 된다(원래 키는 더 이상 반응하지 않아야 한다).
- `key`로 정의된 원본 단축키(Ctrl+C = `{key:"c"}`)와 `code`로 받은 새 키(`KeyC`)도 같은 키로 판정해야 한다.
- 기본값과 같은 키를 지정하면 저장 값을 지워야 한다(설정 파일에 기본값이 쌓이지 않게).
- 잘못된 settings.json 값(모르는 ID, 바꿀 수 없는 명령, 이상한 키)은 무시하고 기본값을 써야 한다.
- 메뉴의 "폴더 먼저 표시" 표시 글자가 바꾼 키를 따라가야 한다(useMemo 의존성).

---

### Task 1: 키 규칙 모듈

**Files:** Create `src/lib/shortcuts.ts`; Modify `src/lib/windowHotkey.ts`(키 이름 함수 export); Test: Create `scripts/shortcuts-check.mjs`

**Produces:**
- `type Binding = { code: string; ctrl?: boolean; shift?: boolean; alt?: boolean }`
- `bindingLabel(binding: { code?: string; key?: string; ctrl?; shift?; alt? }): string` — 순서 Ctrl, Alt, Shift. 예: `Ctrl+Shift+C`, `Alt+``, `Ctrl+,`
- `bindingFromEvent(e: { code; ctrlKey; altKey; shiftKey; metaKey }): Binding | "modifier" | "reserved" | null`
  - Win 키 → null, 키 이름이 없는 키(방향키, Enter, Tab 등) → null
  - Ctrl·Alt 없음 → F1~F12만 허용, 나머지는 "modifier"
  - Ctrl+1~9(Shift·Alt 없음), Alt+F4, Alt+Space → "reserved"
- `matchesBinding(binding, input): boolean` — 명령 실행과 같은 규칙(commands.ts에서 옮겨 옴). 겹침 판정은 녹화한 실제 키 입력에 이 함수를 써서 `key`로 정의된 원본(Ctrl+C)도 잡는다
- `sameBinding(a, b): boolean` — `code`와 수정 키 비교(기본값과 같은지 판단)
- `sanitizeShortcuts(value: unknown, editable: readonly string[]): Record<string, Binding>`

- [ ] 검사 작성(위 예와 Review Focus 2·4번), 실패 확인(모듈 없음), 구현, `node scripts/shortcuts-check.mjs` → `shortcuts-check — OK`

### Task 2: 명령 목록과 경로 복사

**Files:** Modify `src/commands.ts`, `src/App.tsx`, `src/lib/storage.ts`, `src/i18n/{cs,en,ko}.ts`

**Produces:**
- `CommandDefinition.editable?: true` — sortByName~Kind, toggleFoldersFirst, settings, copyPath
- `copyPath`: `shortcut: "Ctrl+Shift+C", keys: [{ code: "KeyC", ctrl: true, shift: true }]`
- `EDITABLE_COMMANDS: CommandId[]`, `defaultBindingOf(id): Binding | undefined`, `readShortcutOverrides(raw: unknown): ShortcutOverrides`
- `shortcutRows(overrides): ShortcutRow[]` — 단축키가 있는 명령을 명령 목록 순서로(`{ id, title, shortcut, keys, editable, overridden }`). 설정 창의 두 묶음과 겹침 판정에 쓴다
- `buildCommands(handlers, translate, onRun?, overrides?: Partial<Record<CommandId, Binding>>)` — 덮어쓴 명령은 `keys = [override]`, `shortcut = bindingLabel(override)`
- `shortcutOf(id, overrides)` — 메뉴용
- storage: `shortcuts: unknown`, `setShortcuts(value)`
- 경로 복사 실행: 고른 항목 경로를 `\r\n`으로 이어 복사(1개면 `op.copyPath`, 여러 개면 `op.copyPaths`), 없으면 현재 폴더. 검색 결과·태그 보기는 그 화면에서 고른 항목만(복사와 같은 규칙), 휴지통에서는 동작하지 않음

- [ ] CDP 확인(scratchpad `shortcut-check.mjs` 1부): 클립보드 IPC를 가로채고 Ctrl+Shift+C → 한 항목 / 두 항목 / 고른 항목 없음
- [ ] 실패 확인 → 구현 → 통과, `npx tsc --noEmit`, `npm run i18n:check`

### Task 3: 설정 창의 단축키 항목

**Files:** Modify `src/components/SettingsDialog.tsx`(settings.json을 직접 읽어 `shortcutRows`로 목록 구성), `src/i18n/{cs,en,ko}.ts`

- "창 숨기기 단축키" 항목을 "단축키" 항목 안의 첫 줄로 옮긴다(동작은 그대로).
- 바꿀 수 있는 줄: 명령 이름, 현재 키, [단축키 지정](누르는 동안 "단축키를 누르세요…"), [기본값으로](덮어쓴 값이 없으면 비활성).
- 지정 규칙: `bindingFromEvent` 결과가 "modifier"/"reserved"이면 안내하고, null(수정 키만 누름 등)이면 조용히 무시한다. 다른 명령(자기 자신 제외)의 키나 창 숨기기 단축키(표시 글자 비교)와 같으면 "이미 쓰는 단축키입니다: {name}". 기본값과 같으면 덮어쓴 값을 지운다.
- "기본값으로": 기본 키를 다른 명령이나 창 숨기기 단축키가 쓰고 있으면 되돌리지 않고 같은 안내를 보여 준다.
- 보기 전용 묶음: editable이 아니고 단축키가 있는 명령(명령 목록 순서, 정의의 제목 키) + "탭 1~9로 이동 Ctrl+1~9".

- [ ] CDP 확인(2부): Alt+1 → Alt+5로 변경 후 Alt+5가 이름 정렬, Alt+1은 무반응, 팔레트 표시 `Alt+5`, Ctrl+C 지정 거절과 안내, "기본값으로" 복원, settings.json에 `shortcuts` 저장, 보기 전용 묶음에 Ctrl+K와 Ctrl+1~9가 있음
- [ ] 실패 확인 → 구현 → 통과, 화면 찍기(ko, en)

### Task 4: 마무리

- [ ] 확인 스크립트 전부 재실행, `npm run build`, 개발용 앱 종료와 데모 정리, `npm run tauri build`, `graphify update .`
- [ ] 보고(실제 키보드 확인은 사용자 몫). 커밋은 요청할 때.
