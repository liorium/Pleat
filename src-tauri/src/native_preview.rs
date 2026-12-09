//! Pleat: náhled docx, ppt a pptx přes preview handler Windows (Word, PowerPoint).
//!
//! Handler běží ve vlastním procesu (jen CLSCTX_LOCAL_SERVER) a kreslí do popup
//! okna, které vlastní hlavní okno. Dokumenty se otevírají jeden po druhém na jediném
//! STA vlákně a handler se po Unload použije znovu pro další dokument stejného typu:
//! PowerPoint po uvolnění handleru ~1,3 s končí, nový handler vytvořený mezitím selže
//! v Initialize (E_FAIL) a studený start PowerPointu trvá ~2 s. Hostitelské okno patří
//! hlavnímu vláknu (vytvoření, zobrazení, zrušení, subclass), handler volá jen pracovní vlákno.

use std::ffi::c_void;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::sync::{Mutex, MutexGuard, Once, OnceLock, PoisonError};
use std::time::Duration;

use tauri::{AppHandle, CloseRequestApi, Emitter, Manager, WebviewWindow, Window};
use windows::core::{implement, w, Interface, GUID, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, S_FALSE, WPARAM};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::System::Com::{
    CLSIDFromString, CoCreateInstance, CoInitializeEx, CLSCTX_LOCAL_SERVER, COINIT_APARTMENTTHREADED, STGM_READ,
    STGM_SHARE_DENY_NONE,
};
use windows::Win32::System::Ole::IObjectWithSite;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VIRTUAL_KEY, VK_CONTROL, VK_ESCAPE, VK_MENU, VK_SHIFT, VK_W,
};
use windows::Win32::UI::Shell::PropertiesSystem::{IInitializeWithFile, IInitializeWithStream};
use windows::Win32::UI::Shell::{
    AssocQueryStringW, DefSubclassProc, IInitializeWithItem, IPreviewHandler, IPreviewHandlerFrame,
    IPreviewHandlerFrame_Impl, IShellItem, RemoveWindowSubclass, SHCreateItemFromParsingName, SHCreateStreamOnFileEx,
    SetWindowSubclass, ASSOCF_INIT_DEFAULTTOSTAR, ASSOCSTR_SHELLEXTENSION, PREVIEWHANDLERFRAMEINFO,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateAcceleratorTableW, CreateWindowExW, DestroyWindow, DispatchMessageW, IsIconic, IsWindowVisible,
    MsgWaitForMultipleObjectsEx, PeekMessageW, PostMessageW, SetWindowPos, TranslateMessage, ACCEL, FCONTROL, FVIRTKEY, MSG,
    MWMO_INPUTAVAILABLE, PM_REMOVE, QS_ALLINPUT, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    SWP_SHOWWINDOW, WM_CLOSE, WM_KEYDOWN,
    WM_NCDESTROY, WM_SETFOCUS, WM_WINDOWPOSCHANGED, WS_CLIPCHILDREN, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
};

use crate::{AppError, CmdResult};

const UNAVAILABLE: &str = "quicklook.unavailable";
const FAILED: &str = "quicklook.cannotLoad";
const DOWNLOADED: &str = "quicklook.downloadedFile";
/// Subclass hostitelského okna (vlastní číslování, s hlavním oknem se neplete).
const HOST_SUBCLASS: usize = 1;
/// Subclass hlavního okna (snap.rs má 1, hotkey.rs 2).
const MAIN_SUBCLASS: usize = 3;
/// Po této době bez dokumentu se uložený handler uvolní.
const IDLE: Duration = Duration::from_secs(30);
/// Nejdéle tak dlouho čeká zavření hlavního okna na úklid náhledu (studený start Wordu by trval ~15 s).
const QUIT_LIMIT: Duration = Duration::from_secs(3);

enum Command {
    Focus,
    Resize(i32, i32),
    Close,
}

/// Právě otevřený (nebo otevíraný) dokument.
struct Session {
    id: u64,
    host: isize,
    sender: Sender<Command>,
    /// Dokument je vykreslený (DoPreview skončil) a smí se ukázat.
    ready: bool,
}

/// Obdélník náhledu (fyzické px klientské oblasti hlavního okna) a viditelnost podle stránky.
#[derive(Clone, Copy)]
struct Place { x: i32, y: i32, width: i32, height: i32, visible: bool }

/// Číslo posledního požadavku; starší rozpracované otevření se po každém kroku vzdá.
static LATEST: AtomicU64 = AtomicU64::new(0);
static CURRENT: Mutex<Option<Session>> = Mutex::new(None);
static APP: OnceLock<AppHandle> = OnceLock::new();
static MAIN: OnceLock<isize> = OnceLock::new();
static PLACE: Mutex<Place> = Mutex::new(Place { x: 0, y: 0, width: 0, height: 0, visible: true });
/// Hlavní okno se zavírá; další žádost o zavření už projde.
static QUITTING: AtomicBool = AtomicBool::new(false);

/// Zámek se nikdy nedrží během čekání na hlavní vlákno.
fn current() -> MutexGuard<'static, Option<Session>> {
    CURRENT.lock().unwrap_or_else(PoisonError::into_inner)
}

fn place() -> MutexGuard<'static, Place> {
    PLACE.lock().unwrap_or_else(PoisonError::into_inner)
}

fn hwnd(value: isize) -> HWND {
    HWND(value as *mut c_void)
}

fn on_main(task: impl FnOnce() + Send + 'static) {
    if let Some(app) = APP.get() {
        let _ = app.run_on_main_thread(task);
    }
}

fn supported(path: &str) -> bool {
    let ext = Path::new(path).extension().and_then(|ext| ext.to_str());
    ext.is_some_and(|ext| ["docx", "ppt", "pptx"].iter().any(|known| ext.eq_ignore_ascii_case(known)))
}

/// Hodnota ZoneId ze streamu Zone.Identifier.
fn zone_id(text: &str) -> Option<u32> {
    text.lines().find_map(|line| {
        let (key, value) = line.split_once('=')?;
        key.trim().eq_ignore_ascii_case("ZoneId").then(|| value.trim().parse().ok()).flatten()
    })
}

/// Soubor stažený z internetu (zóna 3 Internet nebo 4 Nedůvěryhodné); bez značky nebo při chybě čtení ne.
fn is_downloaded(path: &str) -> bool {
    std::fs::read(format!("{path}:Zone.Identifier"))
        .is_ok_and(|bytes| zone_id(&String::from_utf8_lossy(&bytes)).is_some_and(|zone| zone >= 3))
}

#[implement(IPreviewHandlerFrame)]
struct Frame;

impl IPreviewHandlerFrame_Impl for Frame_Impl {
    fn GetWindowContext(&self) -> windows::core::Result<PREVIEWHANDLERFRAMEINFO> {
        // Handler podle tabulky pozná, které klávesy rám chce; uvolňuje ji handler.
        let table = [
            ACCEL { fVirt: FVIRTKEY, key: VK_ESCAPE.0, cmd: VK_ESCAPE.0 },
            ACCEL { fVirt: FVIRTKEY | FCONTROL, key: VK_W.0, cmd: VK_W.0 },
        ];
        let haccel = unsafe { CreateAcceleratorTableW(&table) }?;
        Ok(PREVIEWHANDLERFRAMEINFO { haccel, cAccelEntries: table.len() as u32 })
    }

    fn TranslateAccelerator(&self, pmsg: *const MSG) -> windows::core::Result<()> {
        // Ok = klávesu vzal rám; S_FALSE = ať ji zpracuje handler (Word posílá i klávesy mimo tabulku).
        // Stav modifikátorů fyzicky: klávesu zpracovává jiný proces, stav fronty tohoto vlákna by neseděl.
        let down = |key: VIRTUAL_KEY| unsafe { GetAsyncKeyState(key.0 as i32) } < 0;
        let modifiers = (down(VK_CONTROL), down(VK_SHIFT), down(VK_MENU));
        let Some(key) = unsafe { pmsg.as_ref() }
            .and_then(|message| frame_key(message, modifiers.0, modifiers.1, modifiers.2))
        else {
            return Err(S_FALSE.into());
        };
        if let Some(app) = APP.get() {
            let _ = app.emit("native-preview-key", key);
        }
        Ok(())
    }
}

/// Klávesa, kterou rám převezme od handleru, jménem pro stránku: Esc zavře náhled, Ctrl+W záložku (na poslední okno).
fn frame_key(message: &MSG, ctrl: bool, shift: bool, alt: bool) -> Option<&'static str> {
    if message.message != WM_KEYDOWN {
        return None;
    }
    match VIRTUAL_KEY(message.wParam.0 as u16) {
        VK_ESCAPE => Some("Escape"),
        VK_W if ctrl && !shift && !alt => Some("Ctrl+W"),
        _ => None,
    }
}

/// Subclass hostitelského okna (hlavní vlákno).
unsafe extern "system" fn host_proc(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _: usize, _: usize) -> LRESULT {
    match message {
        // Po návratu z jiné aplikace dostane fokus samo hostitelské okno; bez předání by se Esc k handleru nedostal.
        WM_SETFOCUS => {
            if let Some(session) = current().as_ref().filter(|session| session.host == window.0 as isize) {
                let _ = session.sender.send(Command::Focus);
            }
        }
        WM_NCDESTROY => {
            let _ = RemoveWindowSubclass(window, Some(host_proc), HOST_SUBCLASS);
        }
        // Alt+F4 v dokumentu může dojít sem (nejvyšší předek okna handleru); zavřít se má celý Pleat, ne jen náhled.
        WM_CLOSE => {
            let main = hwnd(MAIN.get().copied().unwrap_or_default());
            let _ = PostMessageW(Some(main), WM_CLOSE, WPARAM(0), LPARAM(0));
            return LRESULT(0);
        }
        _ => {}
    }
    DefSubclassProc(window, message, wparam, lparam)
}

/// Subclass hlavního okna: okno náhledu jde za ním (přesun, velikost, skrytí, minimalizace).
unsafe extern "system" fn main_proc(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _: usize, _: usize) -> LRESULT {
    if message == WM_NCDESTROY {
        let _ = RemoveWindowSubclass(window, Some(main_proc), MAIN_SUBCLASS);
    }
    let result = DefSubclassProc(window, message, wparam, lparam);
    if message == WM_WINDOWPOSCHANGED {
        apply();
    }
    result
}

fn hide(host: isize) {
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW;
    let _ = unsafe { SetWindowPos(hwnd(host), None, 0, 0, 0, 0, flags) };
}

/// Hlavní vlákno: umístí okno připraveného dokumentu podle uložených hodnot, nebo ho schová
/// (stránka ho skryla, hlavní okno je skryté nebo minimalizované; pak se ani nepočítá poloha).
unsafe fn apply() {
    let Some(host) = current().as_ref().filter(|session| session.ready).map(|session| session.host) else {
        return;
    };
    let main = hwnd(MAIN.get().copied().unwrap_or_default());
    let Place { x, y, width, height, visible } = *place();
    if !visible || !IsWindowVisible(main).as_bool() || IsIconic(main).as_bool() {
        return hide(host);
    }
    let mut point = POINT { x, y };
    let _ = ClientToScreen(main, &mut point);
    let flags = SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW;
    let _ = SetWindowPos(hwnd(host), None, point.x, point.y, width, height, flags);
}

/// Volat z hlavního vlákna: skryté popup okno, které vlastní hlavní okno (polohu mu dá až `apply`).
unsafe fn create_host(main: HWND) -> Option<isize> {
    static SUBCLASSED: Once = Once::new();
    SUBCLASSED.call_once(|| {
        let _ = SetWindowSubclass(main, Some(main_proc), MAIN_SUBCLASS, 0);
    });
    let Place { width, height, .. } = *place();
    let (style, ex_style) = (WS_POPUP | WS_CLIPCHILDREN, WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
    let host = CreateWindowExW(ex_style, w!("Static"), None, style, 0, 0, width, height, Some(main), None, None, None).ok()?;
    let _ = SetWindowSubclass(host, Some(host_proc), HOST_SUBCLASS, 0);
    Some(host.0 as isize)
}

fn destroy(host: isize) {
    on_main(move || unsafe {
        let _ = DestroyWindow(hwnd(host));
    });
}

/// Označí dokument za připravený a ukáže ho, pokud je pořád aktuální (zavření ho mezitím mohlo schovat).
fn reveal(id: u64) -> bool {
    let (done, revealed) = channel();
    on_main(move || {
        let live = match current().as_mut() {
            Some(session) if session.id == id => {
                session.ready = true;
                true
            }
            _ => false,
        };
        if live {
            unsafe { apply() };
        }
        let _ = done.send(live);
    });
    revealed.recv().unwrap_or(false)
}

/// Zneplatní rozpracované otevření, okno náhledu hned schová a pracovnímu vláknu
/// řekne, ať dokument zavře (nečeká se na to). Vrací číslo nového požadavku.
fn retire() -> u64 {
    let (id, session) = {
        let mut current = current();
        (LATEST.fetch_add(1, SeqCst) + 1, current.take())
    };
    if let Some(Session { host, sender, .. }) = session {
        on_main(move || hide(host));
        let _ = sender.send(Command::Close);
    }
    id
}

/// Handler odložený po Unload pro další dokument stejného typu (CLSID).
type Cached = Option<(GUID, IPreviewHandler)>;

/// Načte dokument do odloženého nebo nového handleru a nechá ho vykreslit do `host`
/// (zatím skrytého). Překonaný požadavek handler odloží; handler, který selhal, se zahodí.
unsafe fn load(id: u64, path: &str, host: HWND, cache: &mut Cached) -> Result<(GUID, IPreviewHandler), &'static str> {
    let stale = || LATEST.load(SeqCst) != id;
    // Úlohu ve frontě mezitím předběhl další požadavek.
    if stale() {
        return Err(FAILED);
    }
    let ext = Path::new(path).extension().and_then(|ext| ext.to_str()).unwrap_or_default();
    let mut buffer = [0u16; 64];
    let mut len = buffer.len() as u32;
    AssocQueryStringW(
        ASSOCF_INIT_DEFAULTTOSTAR,
        ASSOCSTR_SHELLEXTENSION,
        &HSTRING::from(format!(".{ext}")),
        w!("{8895b1c6-b41f-4c1c-a562-0d564250836f}"),
        Some(PWSTR(buffer.as_mut_ptr())),
        &mut len,
    )
    .ok()
    .map_err(|_| UNAVAILABLE)?;
    let clsid = CLSIDFromString(PCWSTR(buffer.as_ptr())).map_err(|_| UNAVAILABLE)?;

    let handler = match cache.take() {
        Some((cached, handler)) if cached == clsid => handler,
        other => {
            // Handler jiného typu se uvolní dřív, než vznikne nový.
            drop(other);
            // Jen ve vlastním procesu: pád nebo zaseknutí handleru nesmí vzít s sebou aplikaci.
            CoCreateInstance(&clsid, None, CLSCTX_LOCAL_SERVER).map_err(|_| FAILED)?
        }
    };
    if stale() {
        *cache = Some((clsid, handler));
        return Err(FAILED);
    }

    let wide = HSTRING::from(path);
    if let Ok(init) = handler.cast::<IInitializeWithStream>() {
        let mode = STGM_READ.0 | STGM_SHARE_DENY_NONE.0;
        let stream = SHCreateStreamOnFileEx(&wide, mode, 0, false, None).map_err(|_| FAILED)?;
        init.Initialize(&stream, STGM_READ.0).map_err(|_| FAILED)?;
    } else if let Ok(init) = handler.cast::<IInitializeWithItem>() {
        let item: IShellItem = SHCreateItemFromParsingName(&wide, None).map_err(|_| FAILED)?;
        init.Initialize(&item, STGM_READ.0).map_err(|_| FAILED)?;
    } else if let Ok(init) = handler.cast::<IInitializeWithFile>() {
        init.Initialize(&wide, STGM_READ.0).map_err(|_| FAILED)?;
    } else {
        return Err(FAILED);
    }
    if stale() {
        let _ = handler.Unload();
        *cache = Some((clsid, handler));
        return Err(FAILED);
    }

    if let Ok(site) = handler.cast::<IObjectWithSite>() {
        let frame: IPreviewHandlerFrame = Frame.into();
        let _ = site.SetSite(&frame);
    }
    // Velikost mohla od otevření změnit stránka (příkaz Resize pak přijde až po otevření).
    let Place { width, height, .. } = *place();
    let rect = RECT { left: 0, top: 0, right: width, bottom: height };
    if handler.SetWindow(host, &rect).and_then(|()| handler.DoPreview()).is_err() {
        let _ = handler.Unload();
        return Err(FAILED);
    }
    if stale() {
        let _ = handler.Unload();
        *cache = Some((clsid, handler));
        return Err(FAILED);
    }
    Ok((clsid, handler))
}

struct Job {
    id: u64,
    path: String,
    host: isize,
    commands: Receiver<Command>,
    reply: Sender<Result<(), &'static str>>,
}

enum Work {
    Open(Job),
    /// Zavření aplikace: pustit odložený handler a pak teprve zrušit hlavní okno.
    Quit(Box<Window>),
}

/// Jediné STA vlákno pro všechny dokumenty, jeden po druhém (proč, viz začátek souboru).
fn worker() -> &'static Sender<Work> {
    static WORKER: OnceLock<Sender<Work>> = OnceLock::new();
    WORKER.get_or_init(|| {
        let (sender, jobs) = channel::<Work>();
        std::thread::spawn(move || {
            let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            let mut cache: Cached = None;
            loop {
                match jobs.recv_timeout(IDLE) {
                    Ok(Work::Open(job)) => document(job, &mut cache),
                    Ok(Work::Quit(window)) => {
                        cache = None;
                        let _ = window.destroy();
                    }
                    // Nepoužívaný handler pustí, ať PowerPoint skončí.
                    Err(RecvTimeoutError::Timeout) => cache = None,
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
        });
        sender
    })
}

/// Jeden dokument: otevře ho, odpoví příkazu a pumpuje zprávy až do zavření.
fn document(Job { id, path, host, commands, reply }: Job, cache: &mut Cached) {
    unsafe {
        let opened = load(id, &path, hwnd(host), cache).and_then(|(clsid, handler)| {
            if reveal(id) {
                return Ok((clsid, handler));
            }
            let _ = handler.Unload();
            *cache = Some((clsid, handler));
            Err(FAILED)
        });
        if opened.is_err() {
            // Neotevřený dokument nesmí zůstat jako aktuální: jeho okno se hned ruší.
            let mut current = current();
            if current.as_ref().is_some_and(|session| session.id == id) {
                *current = None;
            }
        }
        let _ = reply.send(opened.as_ref().map(|_| ()).map_err(|key| *key));
        if let Ok((clsid, handler)) = opened {
            'open: loop {
                loop {
                    match commands.try_recv() {
                        Ok(Command::Focus) => {
                            let _ = handler.SetFocus();
                        }
                        Ok(Command::Resize(width, height)) => {
                            let _ = handler.SetRect(&RECT { left: 0, top: 0, right: width, bottom: height });
                        }
                        Ok(Command::Close) | Err(TryRecvError::Disconnected) => break 'open,
                        Err(TryRecvError::Empty) => break,
                    }
                }
                // STA musí pumpovat zprávy: volání rámu (IPreviewHandlerFrame) chodí přes skryté okno COM.
                MsgWaitForMultipleObjectsEx(None, 30, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
                let mut message = MSG::default();
                while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                    let _ = TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
            }
            let _ = handler.Unload();
            *cache = Some((clsid, handler));
        }
        // Až po Unload; spolu s hostitelským oknem zmizí i okno handleru.
        destroy(host);
    }
}

/// Otevře náhled v obdélníku (fyzické px klientské oblasti hlavního okna).
/// Vrací se, až je dokument vidět, nebo s chybou.
#[tauri::command(async)]
pub fn native_preview_open(
    window: WebviewWindow, path: String, x: i32, y: i32, width: i32, height: i32, allow_downloaded: bool,
) -> CmdResult<()> {
    // Hned na začátku: příkaz polohy, který přijde těsně po tomto, se nesmí přepsat starší hodnotou.
    *place() = Place { x, y, width, height, visible: true };
    if !supported(&path) {
        return Err(AppError::new(UNAVAILABLE));
    }
    // Soubor stažený z internetu (Zone.Identifier) dostane handler jen na výslovné přání uživatele.
    if !allow_downloaded && is_downloaded(&path) {
        return Err(AppError::new(DOWNLOADED));
    }
    APP.get_or_init(|| window.app_handle().clone());
    let main = window.hwnd().map_err(|_| AppError::new(FAILED))?.0 as isize;
    MAIN.get_or_init(|| main);
    let id = retire();

    let (created, host) = channel();
    let queued = window.run_on_main_thread(move || {
        let _ = created.send(unsafe { create_host(hwnd(main)) });
    });
    let host = queued.ok().and_then(|()| host.recv().ok().flatten()).ok_or(AppError::new(FAILED))?;

    let (sender, commands) = channel();
    {
        let mut current = current();
        // Mezitím přišlo zavření nebo další dokument.
        if LATEST.load(SeqCst) != id {
            drop(current);
            destroy(host);
            return Err(AppError::new(FAILED));
        }
        *current = Some(Session { id, host, sender, ready: false });
    }
    let (reply, result) = channel();
    let _ = worker().send(Work::Open(Job { id, path, host, commands, reply }));
    loop {
        match result.recv_timeout(Duration::from_millis(50)) {
            Ok(result) => return result.map_err(AppError::new),
            // Překonaný požadavek nečeká na studený start Wordu (~15 s); pracovní vlákno po sobě uklidí samo.
            Err(RecvTimeoutError::Timeout) if LATEST.load(SeqCst) == id => {}
            Err(_) => return Err(AppError::new(FAILED)),
        }
    }
}

/// Nová poloha, velikost a viditelnost okna náhledu (fyzické px klientské oblasti hlavního okna).
/// Hodnoty platí i pro dokument, který se teprve otevírá.
#[tauri::command(async)]
pub fn native_preview_place(x: i32, y: i32, width: i32, height: i32, visible: bool) {
    let resized = {
        let mut place = place();
        let resized = (place.width, place.height) != (width, height);
        *place = Place { x, y, width, height, visible };
        resized
    };
    if let Some(session) = current().as_ref().filter(|_| resized) {
        let _ = session.sender.send(Command::Resize(width, height));
    }
    on_main(|| unsafe { apply() });
}

/// Je `window` hostitelské okno právě otevřeného náhledu?
pub fn is_host(window: HWND) -> bool {
    current().as_ref().is_some_and(|session| session.host == window.0 as isize)
}

/// Okno náhledu hned schová a spustí úklid; bez otevřeného náhledu nedělá nic.
#[tauri::command(async)]
pub fn native_preview_close() {
    retire();
}

/// Žádost o zavření hlavního okna (křížek, Alt+F4, close() ze stránky): okno se zruší, až pracovní
/// vlákno zavře dokument a pustí handler, nejpozději po QUIT_LIMIT. Bez toho PowerPoint zůstane
/// běžet i po skončení Pleatu. Druhá žádost už projde vždy.
pub fn close_requested(window: &Window, api: &CloseRequestApi) {
    if APP.get().is_none() || QUITTING.swap(true, SeqCst) {
        return;
    }
    api.prevent_close();
    retire();
    let _ = worker().send(Work::Quit(Box::new(window.clone())));
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(QUIT_LIMIT);
        let _ = window.destroy();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_takes_escape_and_ctrl_w() {
        let down = |key: u16| MSG { message: WM_KEYDOWN, wParam: WPARAM(key as usize), ..Default::default() };
        assert_eq!(frame_key(&down(VK_ESCAPE.0), false, false, false), Some("Escape"));
        assert_eq!(frame_key(&down(0x57), true, false, false), Some("Ctrl+W"));
        // Samotné W, Ctrl+Shift+W a AltGr+W (Ctrl+Alt) patří dokumentu.
        assert_eq!(frame_key(&down(0x57), false, false, false), None);
        assert_eq!(frame_key(&down(0x57), true, true, false), None);
        assert_eq!(frame_key(&down(0x57), true, false, true), None);
        assert_eq!(frame_key(&MSG { message: WM_CLOSE, wParam: WPARAM(0x57), ..Default::default() }, true, false, false), None);
    }

    #[test]
    fn accepts_only_the_three_extensions() {
        for path in ["C:\\a\\x.docx", "C:\\a\\x.PPTX", "C:\\a\\한글 이름.Ppt"] {
            assert!(supported(path), "{path}");
        }
        for path in ["C:\\a\\x.doc", "C:\\a\\x.xlsx", "C:\\a\\x.txt", "C:\\a\\docx", "C:\\a\\x.docx.exe", ""] {
            assert!(!supported(path), "{path}");
        }
    }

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
}
