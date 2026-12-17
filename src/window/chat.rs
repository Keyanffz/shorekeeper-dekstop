mod commands;
mod countdown;
use countdown::{Controls, Timer};
mod answer;
mod playback;
mod voice;
mod wake;
use voice::Voice;

pub enum Event {
    Alarm,
    Perform(&'static str),
    Timer(u64, bool),
    Mic(&'static str),
    Level(u8),
    Reply,
    Speech(glib::Bytes),
    Quiet,
}

use crate::assistant::{Action, Conversation, Model, Provider, memory::Memory};
use gtk::glib::{self, Propagation};
use gtk::prelude::*;
use gtk::{Orientation, gio};
use std::cell::RefCell;
use std::rc::Rc;
use std::time::{Duration, Instant};

pub struct Chat {
    window: gtk::Window,
    view: gtk::TextView,
    buffer: gtk::TextBuffer,
    entry: gtk::Entry,
    send: gtk::Button,
    header: gtk::HeaderBar,
    conversation: RefCell<Conversation>,
    controls: Controls,
    timer: RefCell<Option<Timer>>,
    model: RefCell<Option<Model>>,
    memory: Rc<RefCell<Memory>>,
    last_reply: RefCell<String>,
    last_ai: std::cell::Cell<bool>,
    pending: RefCell<Option<gio::Subprocess>>,
    prepared: RefCell<Option<gio::Subprocess>>,
    voice: Voice,
    wake: wake::Wake,
    react: Box<dyn Fn(Event) -> bool>,
}

impl Chat {
    pub fn new(sound: bool, react: impl Fn(Event) -> bool + 'static) -> Rc<Self> {
        let window = gtk::Window::new(gtk::WindowType::Toplevel);
        window.set_default_size(440, 480);
        window.set_title("Ngobrol dengan Shorekeeper");
        let header = gtk::HeaderBar::new();
        header.set_title(Some("Shorekeeper"));
        header.set_show_close_button(true);
        window.set_titlebar(Some(&header));
        let layout = gtk::Box::new(Orientation::Vertical, 10);
        layout.set_border_width(14);
        let buffer = gtk::TextBuffer::new(None::<&gtk::TextTagTable>);
        let view = gtk::TextView::with_buffer(&buffer);
        view.set_editable(false);
        view.set_cursor_visible(false);
        view.set_wrap_mode(gtk::WrapMode::WordChar);
        view.set_left_margin(12);
        view.set_right_margin(12);
        view.set_top_margin(12);
        view.set_bottom_margin(12);
        let scroll = gtk::ScrolledWindow::new(gtk::Adjustment::NONE, gtk::Adjustment::NONE);
        scroll.add(&view);
        layout.pack_start(&scroll, true, true, 0);
        let controls = Controls::new();
        layout.pack_start(&controls.row, false, false, 0);
        let entry = gtk::Entry::new();
        entry.set_placeholder_text(Some("Tulis pesan…"));
        entry.set_max_length(512);
        entry.set_input_hints(gtk::InputHints::NO_SPELLCHECK);
        let send = gtk::Button::with_label("Kirim");
        send.style_context().add_class("suggested-action");
        let row = gtk::Box::new(Orientation::Horizontal, 8);
        let voice = Voice::new(sound);
        header.pack_start(&voice.read);
        row.pack_start(&voice.mic, false, false, 0);
        row.pack_start(&entry, true, true, 0);
        row.pack_start(&send, false, false, 0);
        row.set_size_request(-1, 44);
        layout.pack_start(&row, false, false, 0);
        window.add(&layout);
        let memory = Rc::new(RefCell::new(Memory::load()));
        let name = memory.borrow().name().to_owned();
        let greeting = if name.is_empty() { "Rover" } else { &name };
        let welcome = format!(
            "Hai, {greeting}. Aku menyimpan nama dan obrolan AI di laptop. Gemini menerima pesanmu dan konteks yang relevan. Bilang “mode dasar” untuk offline atau ketik “hapus chat” untuk menghapus memori lokal."
        );
        let chat = Rc::new(Self {
            window,
            view,
            buffer,
            entry,
            send,
            header,
            conversation: RefCell::new(Conversation::with_name(name)),
            controls,
            timer: Default::default(),
            model: RefCell::new(Some(Model::new(Provider::Gemini, memory.clone()))),
            memory,
            last_reply: Default::default(),
            last_ai: Default::default(),
            pending: Default::default(),
            prepared: Default::default(),
            voice,
            wake: Default::default(),
            react: Box::new(react),
        });
        chat.connect();
        chat.connect_voice();
        chat.connect_preparation();
        chat.connect_timer();
        chat.status();
        chat.append("Shorekeeper", &welcome);
        chat
    }

    fn connect(self: &Rc<Self>) {
        let weak = Rc::downgrade(self);
        self.send.connect_clicked(move |_| {
            if let Some(chat) = weak.upgrade() {
                if let Some(child) = chat.pending.take() {
                    chat.send.set_sensitive(false);
                    child.force_exit();
                } else {
                    chat.submit();
                }
            }
        });
        let weak = Rc::downgrade(self);
        self.entry.connect_activate(move |_| {
            if let Some(chat) = weak.upgrade() {
                chat.submit();
            }
        });
        self.window.connect_delete_event(|w, _| {
            w.hide();
            Propagation::Stop
        });
        self.window.connect_key_press_event(|w, key| {
            if key.keyval() == gtk::gdk::keys::constants::Escape {
                w.hide();
                return Propagation::Stop;
            }
            Propagation::Proceed
        });
    }

    pub fn perform(&self, kind: &'static str) {
        (self.react)(Event::Perform(kind));
    }

    pub fn show(self: &Rc<Self>) {
        self.window.show_all();
        self.window.present();
        self.entry.grab_focus();
    }

    fn status(&self) {
        self.header.set_subtitle(Some(
            self.model
                .borrow()
                .as_ref()
                .map_or("Mode dasar · Offline", |m| m.provider.label()),
        ));
    }

    fn append(&self, speaker: &str, text: &str) {
        let mut end = self.buffer.end_iter();
        self.buffer
            .insert_markup(&mut end, &format!("<b>{speaker}</b>\n"));
        self.buffer.insert(&mut end, &format!("{text}\n\n"));
        if self.buffer.char_count() > 32000 {
            let mut cut = self.buffer.iter_at_offset(self.buffer.char_count() - 24000);
            cut.forward_line();
            self.buffer.delete(&mut self.buffer.start_iter(), &mut cut);
        }
        self.buffer.place_cursor(&self.buffer.end_iter());
        if let Some(mark) = self.buffer.get_insert() {
            self.view.scroll_mark_onscreen(&mark);
        }
    }

    fn reply(self: &Rc<Self>, text: &str) {
        self.append("Shorekeeper", text);
        (self.react)(Event::Reply);
        self.finish_answer(text, false);
    }

    fn finish_answer(self: &Rc<Self>, text: &str, ai: bool) {
        self.last_reply.replace(text.to_owned());
        self.last_ai.set(ai);
        self.speak(text, ai);
    }

    fn submit(self: &Rc<Self>) {
        let input = self.entry.text().trim().to_owned();
        if input.is_empty() || !self.send.is_sensitive() || self.pending.borrow().is_some() {
            return;
        }
        self.suspend();
        self.quiet();
        self.entry.set_text("");
        self.entry.grab_focus();
        self.process(input);
        self.resume();
    }
}

#[cfg(test)]
mod tests;
