mod pet;

use crate::channel;
use crate::config::Paths;
use crate::desktop::{self, hyprland, music, notifications};
use crate::instance::{self, MARKER};
use crate::settings;
use crate::web::{self, Call, PageOptions};
use crate::window::position::{Position, width};
use crate::window::{PetWindow, menu};
use gtk::glib::{self, ControlFlow};
use gtk::prelude::*;
use pet::{Parts, Pet};
use std::cell::RefCell;
use std::error::Error;
use std::path::PathBuf;
use std::rc::Rc;
use std::time::Duration;

pub enum Mode {
    Toggle {
        fps: bool,
    },
    Snapshot {
        out: PathBuf,
        height: i32,
        veil: bool,
        pose: Option<&'static str>,
    },
}

type Shared = Rc<RefCell<Pet>>;

pub fn run(mode: Mode) -> Result<(), Box<dyn Error>> {
    let paths = Paths::from_env();
    let snapshot = matches!(mode, Mode::Snapshot { .. });
    let wait = if snapshot {
        Duration::ZERO
    } else {
        Duration::from_secs(3)
    };
    let hide = |pid| {
        if !snapshot {
            instance::terminate(pid)
        }
    };
    let Some(_lock) = instance::acquire(&paths.lockfile, &paths.pidfile, MARKER, wait, hide)?
    else {
        return if snapshot {
            Err("pet sedang tampil; sembunyikan dulu (Super+P) sebelum --snapshot".into())
        } else {
            Ok(())
        };
    };
    if !snapshot {
        std::fs::write(&paths.pidfile, std::process::id().to_string())?;
    }
    gtk::init()?;
    let hypr = hyprland::Hyprland::new(paths.hypr_socket.clone());
    let monitors = hypr
        .monitors()
        .map_err(|e| format!("Hyprland IPC tidak bisa dihubungi: {e}"))?;
    let monitor = monitors
        .iter()
        .find(|m| m.focused)
        .or(monitors.first())
        .cloned()
        .ok_or("Hyprland tidak melaporkan monitor")?;
    let screen = hyprland::logical_size(&monitor);
    let mut settings = settings::load(&paths.state, screen);
    let (snapshot_out, fps, pose) = match mode {
        Mode::Toggle { fps } => (None, fps, None),
        Mode::Snapshot {
            out,
            height,
            veil,
            pose,
        } => {
            let x = f64::from(screen.w - width(height) - 10);
            settings.pos = Position {
                x,
                y: f64::from(screen.h - height),
                h: height,
            };
            (settings.veil, settings.sound) = (veil, false);
            (Some(out), false, pose)
        }
    };
    let options = page(&settings);
    let view = web::create_view(paths.root.clone());
    let pet = build(Parts {
        window: PetWindow::new(),
        view,
        hypr,
        paths,
        monitor,
        settings,
        snapshot: snapshot_out,
        fps,
    });
    connect(&pet, pose)?;
    web::load(&pet.borrow().view, &options);
    gtk::main();
    let p = pet.borrow();
    match (&p.snapshot, p.snapshot_result.clone()) {
        (Some(_), None) => Err("snapshot tidak diterima dari halaman".into()),
        (_, Some(Err(e))) => Err(e.into()),
        _ => Ok(()),
    }
}

fn page(s: &settings::Settings) -> PageOptions {
    PageOptions {
        veil: s.veil,
        sound: s.sound,
        stay: s.stay,
    }
}

fn build(parts: Parts) -> Shared {
    Rc::new_cyclic(|me| RefCell::new(Pet::new(me.clone(), parts)))
}

fn connect(pet: &Shared, pose: Option<&'static str>) -> std::io::Result<()> {
    let weak = Rc::downgrade(pet);
    let with = move |f: fn(&mut Pet)| {
        let weak = weak.clone();
        move || {
            if let Some(p) = weak.upgrade() {
                f(&mut p.borrow_mut());
            }
        }
    };
    {
        let mut p = pet.borrow_mut();
        web::connect_messages(&p.view, on_shared(pet, Pet::handle));
        let weak = Rc::downgrade(pet);
        let chat =
            crate::window::chat::Chat::new(p.menu_state(menu::Toggle::Sound), move |event| {
                weak.upgrade()
                    .is_some_and(|p| p.borrow_mut().chat_event(event))
            });
        p.chat = Some(chat.clone());
        menu::attach(
            &p.view,
            state_fn(pet),
            with(Pet::menu_opened),
            chat,
            toggle_fn(pet),
        );
        p.window.window.add(&p.view);
        p.window.window.connect_destroy(|_| gtk::main_quit());
    }
    {
        let mut p = pet.borrow_mut();
        p.place(false);
        p.window.window.show_all();
    }
    repeat(Duration::from_millis(100), with(Pet::idle_tick));
    let desktop = channel::channel(on_shared(pet, Pet::on_desktop))?;
    desktop::spawn_poller(pet.borrow().hypr.clone(), desktop)?;
    let snapshot = pet.borrow().snapshot.is_some();
    if snapshot {
        if let Some(kind) = pose {
            let weak = Rc::downgrade(pet);
            let delay = if kind == "bow" { 4700 } else { 3900 };
            glib::timeout_add_local_once(Duration::from_millis(delay), move || {
                if let Some(p) = weak.upgrade() {
                    p.borrow().js(Call::Perform(kind));
                }
            });
        }
        let weak = Rc::downgrade(pet);
        glib::timeout_add_local_once(Duration::from_secs(6), move || {
            if let Some(p) = weak.upgrade() {
                p.borrow().js(Call::Snapshot);
            }
        });
    } else {
        music::watch(on_shared(pet, Pet::set_music));
        notifications::watch(channel::channel(on_shared(pet, |p, ()| p.on_notify()))?);
    }
    let hide = with(Pet::hide);
    glib::unix_signal_add_local_once(libc::SIGTERM, hide);
    Ok(())
}

fn repeat(every: Duration, f: impl Fn() + 'static) {
    glib::timeout_add_local(every, move || {
        f();
        ControlFlow::Continue
    });
}

fn on_shared<T: 'static>(pet: &Shared, f: fn(&mut Pet, T)) -> impl Fn(T) + 'static {
    let weak = Rc::downgrade(pet);
    move |value| {
        if let Some(p) = weak.upgrade() {
            f(&mut p.borrow_mut(), value);
        }
    }
}

fn state_fn(pet: &Shared) -> impl Fn(menu::Toggle) -> bool + 'static {
    let weak = Rc::downgrade(pet);
    move |t| weak.upgrade().is_some_and(|p| p.borrow().menu_state(t))
}

fn toggle_fn(pet: &Shared) -> impl Fn(menu::Toggle, bool) + Clone + 'static {
    let weak = Rc::downgrade(pet);
    move |t, on| {
        if let Some(p) = weak.upgrade() {
            p.borrow_mut().menu_toggled(t, on);
        }
    }
}
