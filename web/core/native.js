// Rust mendaftarkan handler ini; di browser biasa tidak ada, jadi fitur jendela mati sendiri dan `npm run dev` tetap bisa dipakai.
export const native = window.webkit?.messageHandlers?.pet;
export const post = m => native?.postMessage(m);
