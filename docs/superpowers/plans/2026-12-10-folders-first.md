# 폴더 먼저 표시 켜고 끄기, 예외 폴더의 정렬 고치기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alt+`와 메뉴로 "폴더 먼저 표시"를 켜고 끄며 정렬 기억에 함께 저장하고, 설정 창에서 예외 폴더마다 정렬과 보기 방식을 보고 고칠 수 있게 한다.

**Architecture:** 정렬 기억의 `SortChoice`에 선택 항목 `foldersFirst`를 더하고(없으면 켜짐), 패널이 그 값을 정렬 함수와 열 보기에 넘긴다. 켜고 끄기는 명령 목록의 새 명령 하나로 단축키·메뉴·팔레트에 연결한다. 설정 창은 기존 `resolveSort`·`recordSort`·`resolveView`·`recordView`를 예외 폴더 키로 불러 값을 보이고 고친다.

**Tech Stack:** React 19 + TypeScript, Node 스크립트 검사(`scripts/sort-memory-check.mjs`), CDP 확인(`scripts/docs-media/setup.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-10-folders-first-design.md`

## Global Constraints

- 원본 파일은 국소 수정하고, 이 포크에서 더한 줄에는 체코어 주석 `Pleat:`을 붙인다.
- UI 문구는 `t()`와 사전 키로만 쓰고, `cs.ts`·`en.ts`·`ko.ts`에 같은 키를 넣는다(`npm run i18n:check`).
- 단축키의 출처는 `src/commands.ts` 하나다. 메뉴에 단축키를 표시할 때도 거기서 읽는다.
- Rust는 바꾸지 않는다. 새 의존성은 없다.
- 개발용 앱은 데모 환경(`demo-conf.json`)으로만 실행하고, CDP는 `setup()`·`connect()`로만 쓴다.
- 커밋은 사용자가 요청할 때만 한다.

## Review Focus

- 예전 settings.json(`foldersFirst` 없음)을 읽은 사용자는 폴더가 계속 먼저 나와야 한다.
- 정렬 기준이나 방향을 바꿀 때 꺼 둔 `foldersFirst`가 켜짐으로 되돌아가면 안 된다.
- 예외 폴더를 추가할 때 화면에 보이던 `foldersFirst`가 그대로 옮겨져야 한다.
- 열 보기에서 정렬이 바뀌어도 열마다 같은 순서 규칙이 적용되어야 한다.
- "폴더마다 따로 기억" 모드에서는 설정 창의 예외 칸을 고칠 수 없어야 한다.

---

### Task 1: 정렬 기억에 foldersFirst 추가

**Files:**
- Modify: `src/lib/sortMemory.ts` (`SortChoice`, `sanitizeChoice`)
- Test: `scripts/sort-memory-check.mjs`

**Interfaces:**
- Produces: `SortChoice = { key: SortKey; direction: SortDirection; foldersFirst?: boolean }` — 없으면 켜짐.

- [ ] **Step 1: 검사 추가** — `sort-memory-check.mjs` 끝(`console.log` 앞)에:

```js
// Pleat: složky první — chybějící hodnota = zapnuto, uložená false přežije načtení i změnu řazení.
const mixed = { key: "modified", direction: "desc", foldersFirst: false };
assert.deepEqual(sanitizeSortMemory({ shared: byDate }).shared, byDate);
assert.deepEqual(sanitizeSortMemory({ shared: mixed }).shared, mixed);
assert.deepEqual(sanitizeSortMemory({ shared: { ...byName, foldersFirst: "no" } }).shared, byName);
const withMixed = recordSort(DEFAULT_SORT_MEMORY, "c:\\a", mixed);
assert.deepEqual(sanitizeSortMemory(JSON.parse(JSON.stringify(withMixed))), withMixed);
assert.deepEqual(resolveSort(addException(withMixed, "c:\\x", "C:\\X", mixed, "list"), "c:\\x"), mixed);
```

- [ ] **Step 2: 실패 확인** — Run: `node scripts/sort-memory-check.mjs` / Expected: AssertionError(두 번째 단언, `foldersFirst`가 사라짐)
- [ ] **Step 3: 구현** — `SortChoice`에 `foldersFirst?: boolean`. `sanitizeChoice`는 불리언일 때만 그대로 남긴다(`...(typeof value.foldersFirst === "boolean" ? { foldersFirst: value.foldersFirst } : {})`).
- [ ] **Step 4: 통과 확인** — Run: `node scripts/sort-memory-check.mjs` / Expected: `sort-memory-check — OK`

### Task 2: 폴더 먼저 표시 전환(정렬·패널·열 보기·명령·메뉴)

**Files:**
- Modify: `src/format.ts` (`sortEntries`), `src/panel.ts`, `src/columns.ts` (`ColumnSort`, 두 `sortEntries` 호출과 useMemo 의존성), `src/commands.ts`, `src/App.tsx`, `src/i18n/{cs,en,ko}.ts`
- Test: scratchpad `folders-check.mjs`(CDP)

**Interfaces:**
- Consumes: Task 1의 `SortChoice.foldersFirst`
- Produces:
  - `sortEntries(entries, key, direction, foldersFirst = true)`
  - 패널 반환 값 `foldersFirst: boolean`, `toggleFoldersFirst(): void`(폴더가 없는 패널에서는 아무것도 하지 않음)
  - `CommandId` `"toggleFoldersFirst"`, 키 `{ code: "Backquote", alt: true }`, 표시 `"Alt+`"`, scope 기본(folder)
  - `commands.ts`의 `export function shortcutOf(id: CommandId): string | undefined`
  - 사전 키 `sort.foldersFirst`(메뉴 항목), `command.foldersFirst`(팔레트)

- [ ] **Step 1: 확인 스크립트 작성** — `folders-check.mjs`: 데모 Documents(폴더 1개 이상과 파일) 목록 보기에서 행 순서를 읽어 "폴더가 모두 파일보다 앞"인지 판정. Alt+` → 수정한 날짜순으로 바꾼 뒤 폴더와 파일이 섞였는지, Alt+` 다시 → 폴더가 앞인지, 정렬 기준을 바꿔도(Alt+1) 꺼진 상태가 유지되는지, 아이콘 보기·열 보기에서도 같은지, 검색 칸 입력 중 Alt+`가 무시되는지, 팔레트에 항목과 `Alt+`` 표시가 있는지.
- [ ] **Step 2: 실패 확인** — Expected: Alt+` 뒤에도 폴더가 앞(FAIL)
- [ ] **Step 3: 구현**
  - `sortEntries`: 폴더 먼저 비교를 `foldersFirst`일 때만.
  - 패널: `const foldersFirst = remembered?.foldersFirst ?? true;` `chooseSort`가 `{ key, direction, foldersFirst }`를 기록. `toggleFoldersFirst`는 현재 key·direction과 반대 값을 기록. `sortEntries`와 `useColumns`에 넘김.
  - 열 보기: `ColumnSort`에 `foldersFirst: boolean`, 두 호출과 의존성에 반영.
  - 명령·핸들러(`activeFns.toggleFoldersFirst`, `checked: foldersFirst`), 사전 3개.
  - 도구 모음 정렬 메뉴와 오른쪽 클릭 "정렬 기준" 하위 메뉴 끝에 구분선과 체크 항목(`shortcut: shortcutOf("toggleFoldersFirst")`).
  - 설정 창으로 넘기는 `currentSort`에 `foldersFirst` 포함.
- [ ] **Step 4: 통과 확인** — `folders-check.mjs` 모두 PASS, `npx tsc --noEmit`, `npm run i18n:check`, `node scripts/sort-memory-check.mjs`.

### Task 3: 설정 창의 예외 폴더 편집 칸

**Files:**
- Modify: `src/components/SettingsDialog.tsx`, 필요하면 `src/index.css`(선택 상자 모양), `src/i18n/{cs,en,ko}.ts`(칸 이름용 키)
- Test: scratchpad `exceptions-check.mjs`(CDP)

**Interfaces:**
- Consumes: `resolveSort`, `recordSort`, `resolveView`, `recordView`(기존), Task 1의 `foldersFirst`

- [ ] **Step 1: 확인 스크립트 작성** — 데모 환경에서 설정 창(Ctrl+,)을 열고 현재 폴더를 예외로 추가 → 칸에 현재 정렬·보기·폴더 먼저 값이 나오는지, 선택 상자를 바꾸면(`change` 이벤트) 그 폴더의 화면 정렬이 바로 바뀌고 다른 폴더(공통 정렬)는 그대로인지, "폴더마다 따로 기억"을 고르면 칸이 비활성인지, 어두운 테마에서 선택 상자의 글자색과 배경색 대비.
- [ ] **Step 2: 실패 확인** — Expected: 예외 줄에 선택 상자가 없음(FAIL)
- [ ] **Step 3: 구현** — 예외 줄마다 경로·제거 줄 아래에 정렬 기준·방향·보기 방식 `<select>` 세 개와 "폴더 먼저 표시" 체크 상자. 값은 `resolveSort/resolveView(memory, key)`, 바꾸면 `storage.setSortMemory(recordSort/recordView(readSortMemory(), key, …))`. `perFolder`이면 `disabled`. 각 칸에 경로가 들어간 `aria-label`.
- [ ] **Step 4: 통과 확인** — `exceptions-check.mjs` 모두 PASS, `npm run build`.

### Task 4: 마무리

- [ ] Task 2 확인을 한 번 더 돌려 회귀가 없는지 본다.
- [ ] 개발용 앱 종료, 데모 폴더와 데모 설정 정리.
- [ ] `npm run tauri build`, `graphify update .`.
- [ ] 사용자에게 보고(실제 키보드의 Alt+`는 설치본에서 확인 부탁). 커밋은 요청할 때.
