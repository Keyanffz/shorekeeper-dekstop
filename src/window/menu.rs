//! Menu klik kanan: Tetap di tempat dan Suara, sebagai item menu WebKit.

use gtk::gio::SimpleAction;
use gtk::gio::prelude::*;
use gtk::glib::ToVariant;
use webkit2gtk::{ContextMenuExt, ContextMenuItem, WebView, WebViewExt};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Toggle {
    Stay,
    Sound,
}

impl Toggle {
    fn key(self) -> &'static str {
        match self {
            Toggle::Stay => "stay",
            Toggle::Sound => "sound",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Toggle::Stay => "Tetap di tempat",
            Toggle::Sound => "Suara",
        }
    }
}

/// `state` memberi nilai sekarang tiap menu dibuka; `on_toggle` dipanggil dengan nilai baru.
/// `on_open` dijalankan setiap menu dibuka (pet berhenti jalan supaya menu tidak lari).
pub fn attach(
    view: &WebView,
    state: impl Fn(Toggle) -> bool + 'static,
    on_open: impl Fn() + 'static,
    on_toggle: impl Fn(Toggle, bool) + Clone + 'static,
) {
    view.connect_context_menu(move |_, menu, _, _| {
        menu.remove_all();
        on_open();
        for toggle in [Toggle::Stay, Toggle::Sound] {
            let action =
                SimpleAction::new_stateful(toggle.key(), None, &state(toggle).to_variant());
            let on_toggle = on_toggle.clone();
            action.connect_activate(move |action, _| {
                let on = !action
                    .state()
                    .and_then(|s| s.get::<bool>())
                    .unwrap_or(false);
                action.set_state(&on.to_variant());
                on_toggle(toggle, on);
            });
            menu.append(&ContextMenuItem::from_gaction(
                &action,
                toggle.label(),
                None,
            ));
        }
        false
    });
}
