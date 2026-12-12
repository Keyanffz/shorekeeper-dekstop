//! WebView yang menampilkan halaman three.js dan jalur komunikasinya dengan Rust.

pub mod assets;
pub mod bridge;

use gtk::gdk;
use gtk::glib;
use std::path::PathBuf;
use webkit2gtk::{
    JavascriptResult, SettingsExt, UserContentManager, UserContentManagerExt, WebContext, WebView,
    WebViewExt,
};

pub use bridge::{Call, Message};

/// Pilihan awal yang dibaca halaman dari query string.
pub struct PageOptions {
    pub veil: bool,
    pub sound: bool,
    pub stay: bool,
}

/// Buat WebView transparan dengan handler pesan `pet`. Halaman dimuat terpisah lewat `load`.
pub fn create_view(root: PathBuf) -> WebView {
    let context = WebContext::new();
    assets::register(&context, root);
    let manager = UserContentManager::new();
    manager.register_script_message_handler("pet");
    let view = WebView::builder()
        .web_context(&context)
        .user_content_manager(&manager)
        .build();
    view.set_background_color(&gdk::RGBA::new(0.0, 0.0, 0.0, 0.0));
    if let Some(settings) = WebViewExt::settings(&view) {
        settings.set_enable_write_console_messages_to_stdout(true);
    }
    view
}

/// `on_message` menerima pesan halaman yang sudah divalidasi.
pub fn connect_messages(view: &WebView, on_message: impl Fn(Message) + 'static) {
    let Some(manager) = view.user_content_manager() else {
        return;
    };
    manager.connect_script_message_received(Some("pet"), move |_, result| match decode(result) {
        Ok(message) => on_message(message),
        Err(e) => eprintln!("pet: pesan halaman ditolak: {e}"),
    });
}

pub fn load(view: &WebView, options: &PageOptions) {
    let flag = |on: bool| u8::from(on);
    view.load_uri(&format!(
        "{}?veil={}&sound={}&stay={}",
        assets::INDEX,
        flag(options.veil),
        flag(options.sound),
        flag(options.stay)
    ));
}

fn decode(result: &JavascriptResult) -> Result<Message, String> {
    let json = result
        .js_value()
        .and_then(|v| javascriptcore::ValueExt::to_json(&v, 0))
        .ok_or("bukan nilai JSON")?;
    bridge::parse(&json).map_err(|e| e.to_string())
}

/// Jalankan panggilan di halaman tanpa menunggu hasilnya.
pub fn call(view: &WebView, call: &Call) {
    view.evaluate_javascript(
        &call.script(),
        None,
        None,
        gtk::gio::Cancellable::NONE,
        |_| {},
    );
}

/// Data gambar dari `canvas.toDataURL()`.
pub fn decode_data_url(url: &str) -> Option<Vec<u8>> {
    let (_, data) = url.split_once(',')?;
    Some(glib::base64_decode(data))
}
