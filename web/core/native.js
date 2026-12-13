export const native = window.webkit?.messageHandlers?.pet;
export const post = m => native?.postMessage(m);
