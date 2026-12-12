//! Jendela layer-shell transparan di lapisan Top, ditempel ke kiri-atas dan digeser lewat margin.

pub mod menu;
pub mod position;

use crate::config::NAMESPACE;
use gtk::cairo;
use gtk::glib;
use gtk::prelude::*;
use gtk_layer_shell::{Edge, KeyboardMode, Layer, LayerShell};

pub struct PetWindow {
    pub window: gtk::Window,
    size: Option<(i32, i32)>,
}

impl PetWindow {
    pub fn new() -> Self {
        let window = gtk::Window::new(gtk::WindowType::Toplevel);
        window.set_title(NAMESPACE);
        window.init_layer_shell();
        window.set_namespace(NAMESPACE);
        window.set_layer(Layer::Top);
        window.set_keyboard_mode(KeyboardMode::None);
        // Margin dihitung dari tepi layar, bukan dari bawah bar.
        window.set_exclusive_zone(-1);
        window.set_anchor(Edge::Top, true);
        window.set_anchor(Edge::Left, true);
        if let Some(visual) = WidgetExt::screen(&window).and_then(|s| s.rgba_visual()) {
            window.set_visual(Some(&visual));
        }
        window.set_app_paintable(true);
        // Kosongkan jendela sebelum WebKit menggambar, supaya tidak ada kotak hitam/putih sekilas.
        window.connect_draw(|_, cr| {
            cr.set_operator(cairo::Operator::Clear);
            let _ = cr.paint();
            cr.set_operator(cairo::Operator::Over);
            glib::Propagation::Proceed
        });
        Self { window, size: None }
    }

    pub fn set_left(&self, x: i32) {
        self.window.set_layer_shell_margin(Edge::Left, x);
    }

    pub fn set_top(&self, y: i32) {
        self.window.set_layer_shell_margin(Edge::Top, y);
    }

    pub fn set_size(&mut self, w: i32, h: i32) {
        if self.size != Some((w, h)) {
            self.size = Some((w, h));
            self.window.set_size_request(w, h);
            self.window.resize(w, h);
        }
    }

    /// Hanya kotak-kotak ini yang menerima klik; sisanya tembus ke jendela di bawah.
    pub fn set_input_mask(&self, rects: &[[i32; 4]]) {
        let rects: Vec<_> = rects
            .iter()
            .map(|r| cairo::RectangleInt::new(r[0], r[1], r[2], r[3]))
            .collect();
        self.window
            .input_shape_combine_region(Some(&cairo::Region::create_rectangles(&rects)));
    }
}
