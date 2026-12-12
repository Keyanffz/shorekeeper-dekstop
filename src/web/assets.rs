//! Aset halaman disajikan lewat skema `pet://` milik WebKit, tanpa server HTTP dan tanpa port.
//! Hanya folder di `ALLOWED` yang bisa dibaca; `..` dan path lain ditolak.

use gtk::gio::prelude::*;
use gtk::gio::{self, IOErrorEnum};
use gtk::glib;
use std::path::{Component, Path, PathBuf};
use webkit2gtk::{
    SecurityManagerExt, URISchemeRequest, URISchemeRequestExt, WebContext, WebContextExt,
};

pub const SCHEME: &str = "pet";
/// Alamat halaman utama.
pub const INDEX: &str = "pet://app/web/index.html";
const ALLOWED: [&str; 4] = [
    "web/",
    "build/shorekeeper.glb",
    "build/shading/",
    "node_modules/three/",
];

/// Path file untuk path URI (`/web/main.js`), atau `None` kalau di luar daftar izin.
pub fn resolve(root: &Path, uri_path: &str) -> Option<PathBuf> {
    let relative = uri_path.strip_prefix('/')?;
    let clean = Path::new(relative)
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    let allowed = ALLOWED.iter().any(|p| {
        if p.ends_with('/') {
            relative.starts_with(p)
        } else {
            relative == *p
        }
    });
    (clean && allowed).then(|| root.join(relative))
}

pub fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()) {
        Some("html") => "text/html",
        Some("js" | "mjs") => "text/javascript",
        Some("json") => "application/json",
        Some("glsl") => "text/plain",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("glb") => "model/gltf-binary",
        Some("css") => "text/css",
        _ => "application/octet-stream",
    }
}

/// Daftarkan skema di konteks WebKit. File dibaca WebKit sebagai stream, tidak dimuat penuh di main loop.
pub fn register(context: &WebContext, root: PathBuf) {
    if let Some(security) = context.security_manager() {
        security.register_uri_scheme_as_secure(SCHEME);
        security.register_uri_scheme_as_cors_enabled(SCHEME);
    }
    context.register_uri_scheme(SCHEME, move |request| serve(&root, request));
}

fn serve(root: &Path, request: &URISchemeRequest) {
    let Some(path) = request.path().and_then(|p| resolve(root, &p)) else {
        return request.finish_error(&mut not_found());
    };
    match open(&path) {
        Ok((stream, size)) => request.finish(&stream, size, Some(content_type(&path))),
        Err(mut e) => request.finish_error(&mut e),
    }
}

fn open(path: &Path) -> Result<(gio::FileInputStream, i64), glib::Error> {
    let file = gio::File::for_path(path);
    let size = file
        .query_info(
            "standard::size",
            gio::FileQueryInfoFlags::NONE,
            gio::Cancellable::NONE,
        )?
        .size();
    Ok((file.read(gio::Cancellable::NONE)?, size))
}

fn not_found() -> glib::Error {
    glib::Error::new(IOErrorEnum::NotFound, "aset tidak diizinkan atau tidak ada")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_only_allowed_paths() {
        let root = Path::new("/proyek");
        assert_eq!(
            resolve(root, "/web/main.js"),
            Some(PathBuf::from("/proyek/web/main.js"))
        );
        assert!(resolve(root, "/build/shorekeeper.glb").is_some());
        assert!(resolve(root, "/node_modules/three/build/three.module.js").is_some());
        for bad in [
            "/web/../model-resmi/x.pmx",
            "/model-resmi/x.pmx",
            "/suara/a.ogg",
            "/build/shorekeeper.glb.bak",
            "web/main.js",
            "/node_modules/other/x.js",
            "//etc/passwd",
        ] {
            assert_eq!(resolve(root, bad), None, "{bad}");
        }
    }

    #[test]
    fn module_scripts_get_javascript_type() {
        assert_eq!(content_type(Path::new("a/main.js")), "text/javascript");
        assert_eq!(content_type(Path::new("x.glb")), "model/gltf-binary");
        assert_eq!(content_type(Path::new("x")), "application/octet-stream");
    }
}
