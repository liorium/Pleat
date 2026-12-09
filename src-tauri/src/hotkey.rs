//! Pleat: globální zkratka, která okno schová a znovu ukáže (výchozí
//! Ctrl+Shift+Space, mění a ruší se v okně Nastavení).
//!
//! RegisterHotKey patří vláknu okna, proto se volá přes run_on_main_thread;
//! WM_HOTKEY pak chytá subclass hlavního okna (stejně jako aktivaci ve snap.rs).
//! Dokud je okno schované, drží ikonu v oznamovací oblasti; klik na ni okno ukáže.

use tauri::WebviewWindow;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
};
use windows::Win32::UI::Shell::{
    DefSubclassProc, SetWindowSubclass, Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE,
    NOTIFYICONDATAW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowTextW, IsIconic, IsWindowVisible, LoadIconW, SendMessageW, SetForegroundWindow,
    ShowWindow, HICON, ICON_SMALL, IDI_APPLICATION, SW_HIDE, SW_RESTORE, SW_SHOW, WM_APP, WM_DESTROY, WM_GETICON,
    WM_HOTKEY, WM_LBUTTONUP,
};

const HOTKEY_ID: i32 = 1;
/// Id 1 má subclass aktivace ve snap.rs.
const HOTKEY_SUBCLASS: usize = 2;
const TRAY_ID: u32 = 1;
/// Touhle zprávou ikona hlásí myš (tao ani wry zprávy z rozsahu WM_APP neposílají).
const TRAY_MESSAGE: u32 = WM_APP + 1;

/// Volat z hlavního vlákna (setup).
pub fn install(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else { return };
    unsafe {
        let _ = SetWindowSubclass(hwnd, Some(hotkey_proc), HOTKEY_SUBCLASS, 0);
    }
}

/// Zaregistruje zkratku (`modifiers`: 1 Alt, 2 Ctrl, 4 Shift, 8 Win; `vk` =
/// virtuální kód klávesy), `vk == 0` ji zruší. Vrací false, když ji systém
/// odmítl — typicky ji už drží jiný program.
#[tauri::command(async)]
pub fn set_window_hotkey(window: WebviewWindow, modifiers: u32, vk: u32) -> bool {
    let known = (MOD_ALT | MOD_CONTROL | MOD_SHIFT | MOD_WIN).0;
    let required = (MOD_ALT | MOD_CONTROL | MOD_WIN).0;
    // Bez Ctrl / Alt / Win by zkratka spolkla běžné psaní ve všech programech.
    if vk != 0 && (modifiers & !known != 0 || modifiers & required == 0) {
        return false;
    }

    let (sender, receiver) = std::sync::mpsc::channel();
    let target = window.clone();
    let queued = window.run_on_main_thread(move || {
        let ok = target.hwnd().is_ok_and(|hwnd| unsafe {
            let _ = UnregisterHotKey(Some(hwnd), HOTKEY_ID);
            vk == 0 || RegisterHotKey(Some(hwnd), HOTKEY_ID, HOT_KEY_MODIFIERS(modifiers) | MOD_NOREPEAT, vk).is_ok()
        });
        let _ = sender.send(ok);
    });
    queued.is_ok() && receiver.recv().unwrap_or(false)
}

/// Přidá (`show`) nebo odebere ikonu v oznamovací oblasti. Schované okno nemá
/// tlačítko na hlavním panelu — bez ikony by nebylo poznat, že aplikace běží.
// shortcut: po restartu Průzkumníka (TaskbarCreated) se ikona neobnoví, zkratka funguje dál; doplnit, kdyby to vadilo.
unsafe fn tray(hwnd: HWND, show: bool) {
    let mut data =
        NOTIFYICONDATAW { cbSize: size_of::<NOTIFYICONDATAW>() as u32, hWnd: hwnd, uID: TRAY_ID, ..Default::default() };
    if !show {
        let _ = Shell_NotifyIconW(NIM_DELETE, &data);
        return;
    }
    // Ikona okna (nastavuje ji Tauri); s prázdnou by v liště zůstalo jen prázdné místo.
    let icon = HICON(SendMessageW(hwnd, WM_GETICON, Some(WPARAM(ICON_SMALL as usize)), None).0 as _);
    data.hIcon = if icon.is_invalid() { LoadIconW(None, IDI_APPLICATION).unwrap_or_default() } else { icon };
    data.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
    data.uCallbackMessage = TRAY_MESSAGE;
    GetWindowTextW(hwnd, &mut data.szTip);
    let _ = Shell_NotifyIconW(NIM_ADD, &data);
}

/// Ukáže okno a dá ho do popředí; ikona v oznamovací oblasti zmizí.
///
/// Přímo přes Win32, ne přes Tauri: s `show` + `set_focus` se překryté okno do
/// popředí nedostalo (ověřeno živě), a Tauri se u viditelnosti řídí
/// zapamatovaným stavem okna, ne skutečným.
unsafe fn show(hwnd: HWND) {
    let _ = ShowWindow(hwnd, if IsIconic(hwnd).as_bool() { SW_RESTORE } else { SW_SHOW });
    // Vlákno, které dostalo WM_HOTKEY nebo klik na ikonu, smí okno dát do popředí.
    let _ = SetForegroundWindow(hwnd);
    tray(hwnd, false);
}

/// Okno v popředí schová; schované, minimalizované nebo překryté ukáže a aktivuje.
unsafe fn toggle(hwnd: HWND) {
    // Pleat: vpředu může být i okno náhledu dokumentu (fokus v dokumentu).
    let front = GetForegroundWindow();
    if IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() && (front == hwnd || crate::native_preview::is_host(front)) {
        let _ = ShowWindow(hwnd, SW_HIDE);
        tray(hwnd, true);
    } else {
        show(hwnd);
    }
}

/// Subclass hlavního okna: zkratka a ikona, všechno ostatní zpracuje Tauri dál.
unsafe extern "system" fn hotkey_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    match message {
        WM_HOTKEY if wparam.0 == HOTKEY_ID as usize => toggle(hwnd),
        // Bez NIM_SETVERSION nese wParam id ikony a lParam zprávu myši.
        TRAY_MESSAGE if wparam.0 == TRAY_ID as usize => {
            if lparam.0 as u32 == WM_LBUTTONUP {
                show(hwnd);
            }
        }
        WM_DESTROY => {
            tray(hwnd, false);
            return DefSubclassProc(hwnd, message, wparam, lparam);
        }
        _ => return DefSubclassProc(hwnd, message, wparam, lparam),
    }
    LRESULT(0)
}
