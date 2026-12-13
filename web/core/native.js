export const native = window.desktop ?? window.webkit?.messageHandlers?.pet;
export const post = m => native?.postMessage(m);
