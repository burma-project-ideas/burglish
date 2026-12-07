let worker;
let request;

export function segment(options) {
    if (request) {
        throw new Error("myWord is already segmenting text.");
    }
    if (!worker) {
        worker = new Worker(new URL("../js/myword-worker.js", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }) => {
            const current = request;
            request = null;
            if (Object.hasOwn(data, "error")) {
                current.reject(new Error(data.error || "myWord failed to segment text."));
            } else {
                current.resolve(data.output);
            }
        };
        worker.onerror = event => {
            request?.reject(new Error(event.message || "myWord failed to load."));
            request = null;
            worker.terminate();
            worker = null;
        };
    }
    return new Promise((resolve, reject) => {
        request = { resolve, reject };
        worker.postMessage(options);
    });
}

export function copy(text) {
    if (!navigator.clipboard) {
        throw new Error("Clipboard unavailable.");
    }
    return navigator.clipboard.writeText(text);
}

export function download(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function dispose() {
    worker?.terminate();
    worker = null;
    request?.reject(new Error("myWord was closed."));
    request = null;
}
