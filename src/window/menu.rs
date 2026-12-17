use gtk::gio::SimpleAction;
use gtk::gio::prelude::*;
use gtk::glib::ToVariant;
use webkit2gtk::{ContextMenu, ContextMenuExt, ContextMenuItem, WebView, WebViewExt};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Toggle {
    Stay,
    Gestures,
    Sound,
    Wake,
}

impl Toggle {
    fn key(self) -> &'static str {
        match self {
            Toggle::Stay => "stay",
            Toggle::Gestures => "gestures",
            Toggle::Sound => "sound",
            Toggle::Wake => "wake",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Toggle::Stay => "Tetap di tempat",
            Toggle::Gestures => "Gerak santai",
            Toggle::Sound => "Suara",
            Toggle::Wake => "Halo Shorekeeper",
        }
    }
}

pub fn attach(
    view: &WebView,
    state: impl Fn(Toggle) -> bool + 'static,
    on_open: impl Fn() + 'static,
    panel: std::rc::Rc<super::chat::Chat>,
    on_toggle: impl Fn(Toggle, bool) + Clone + 'static,
) {
    view.connect_context_menu(move |_, menu, _, _| {
        menu.remove_all();
        on_open();
        let chat = SimpleAction::new("chat", None);
        let open = panel.clone();
        chat.connect_activate(move |_, _| open.show());
        menu.append(&ContextMenuItem::from_gaction(&chat, "Ngobrol", None));
        let session = SimpleAction::new("session", None);
        session.set_enabled(panel.can_start_session());
        let label = if panel.session_active() {
            "Akhiri obrolan suara"
        } else {
            "Ngobrol langsung"
        };
        let live = panel.clone();
        session.connect_activate(move |_, _| live.toggle_session());
        menu.append(&ContextMenuItem::from_gaction(&session, label, None));
        let moves = ContextMenu::new();
        for (kind, label) in [
            ("butterfly", "Panggil kupu-kupu"),
            ("dance", "Menari"),
            ("bow", "Beri hormat"),
            ("stretch", "Peregangan"),
            ("wave", "Melambai"),
        ] {
            let action = SimpleAction::new(kind, None);
            let avatar = panel.clone();
            action.connect_activate(move |_, _| avatar.perform(kind));
            moves.append(&ContextMenuItem::from_gaction(&action, label, None));
        }
        menu.append(&ContextMenuItem::with_submenu("Gerakan", &moves));
        for toggle in [Toggle::Stay, Toggle::Gestures, Toggle::Sound, Toggle::Wake] {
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
