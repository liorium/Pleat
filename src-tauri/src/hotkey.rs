//! Pleat: globální zkratka, která okno schová a znovu ukáže (výchozí
//! Ctrl+Shift+Space, mění a ruší se v okně Nastavení).
//!
//! RegisterHotKey patří vláknu okna, proto se volá přes run_on_main_thread;
//! WM_HOTKEY pak chytá subclass hlavního okna (stejně jako aktivaci ve snap.rs).

use tauri::WebviewWindow;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, SW_HIDE, SW_RESTORE, SW_SHOW,
    WM_HOTKEY,
};

const HOTKEY_ID: i32 = 1;
/// Id 1 má subclass aktivace ve snap.rs.
const HOTKEY_SUBCLASS: usize = 2;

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

/// Okno v popředí schová; schované, minimalizované nebo překryté ukáže a aktivuje.
///
/// Přímo přes Win32, ne přes Tauri: s `show` + `set_focus` se překryté okno do
/// popředí nedostalo (ověřeno živě), a Tauri se u viditelnosti řídí
/// zapamatovaným stavem okna, ne skutečným.
unsafe fn toggle(hwnd: HWND) {
    let minimized = IsIconic(hwnd).as_bool();
    if IsWindowVisible(hwnd).as_bool() && !minimized && GetForegroundWindow() == hwnd {
        let _ = ShowWindow(hwnd, SW_HIDE);
    } else {
        let _ = ShowWindow(hwnd, if minimized { SW_RESTORE } else { SW_SHOW });
        // Vlákno, které dostalo WM_HOTKEY, smí okno dát do popředí.
        let _ = SetForegroundWindow(hwnd);
    }
}

/// Subclass hlavního okna: jen WM_HOTKEY, všechno ostatní zpracuje Tauri dál.
unsafe extern "system" fn hotkey_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    if message == WM_HOTKEY && wparam.0 == HOTKEY_ID as usize {
        toggle(hwnd);
        return LRESULT(0);
    }
    DefSubclassProc(hwnd, message, wparam, lparam)
}
