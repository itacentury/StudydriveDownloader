// Runs in the page (MAIN world) to see the requests of Studydrive's own viewer.
// Adapted from phawdk/studydrive-download: https://github.com/phawdk/studydrive-download
(() => {
    const MESSAGE_SOURCE = "studydrive-enhancer-preview";
    // Kept here instead of on the XHR, where page scripts could see and change them
    const previewPaths = new WeakMap();
    const hookedXhrs = new WeakSet();

    function isPreviewUrl(url) {
        let parsed;
        try {
            parsed = new URL(url, location.href);
        } catch {
            return false;
        }
        const host = parsed.hostname;
        const isStudydrive = host === "studydrive.net" || host.endsWith(".studydrive.net");
        const path = parsed.pathname;
        return isStudydrive && (path === "/file-preview" || path.startsWith("/file-preview/"));
    }

    // path is the page that started the request; Studydrive may navigate before the body arrives
    function post(bytes, path) {
        window.postMessage({ source: MESSAGE_SOURCE, bytes, path }, window.location.origin);
    }

    // Also in download_button.js, which rechecks because page scripts can post this message
    function startsWithPdf(bytes) {
        if (bytes.byteLength < 4) return false;
        return String.fromCharCode(...new Uint8Array(bytes, 0, 4)) === "%PDF";
    }

    const originalFetch = window.fetch;
    window.fetch = async function (input, init) {
        const path = location.pathname;
        const response = await originalFetch.apply(this, arguments);
        try {
            const url = input instanceof Request ? input.url : String(input);
            // Viewers may load large files in chunks (HTTP 206); only whole PDFs are useful
            if (response.status === 200 && isPreviewUrl(url)) {
                // Not awaited, so the viewer gets its response without delay
                response.clone().arrayBuffer()
                    .then(bytes => { if (startsWithPdf(bytes)) post(bytes, path); })
                    .catch(console.error);
            }
        } catch (e) {
            console.error(e);
        }
        return response;
    };

    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
        try {
            // Set on every open(), since a reused XHR may load a different URL next time
            previewPaths.set(this, isPreviewUrl(String(url)) ? location.pathname : null);
            // One listener per XHR, otherwise a reused one would post the same PDF several times
            if (previewPaths.get(this) !== null && !hookedXhrs.has(this)) {
                hookedXhrs.add(this);
                this.addEventListener("load", async () => {
                    try {
                        const path = previewPaths.get(this);
                        if (path === null || this.status !== 200) return;
                        let body = this.response;
                        if (body instanceof Blob) body = await body.arrayBuffer();
                        if (body instanceof ArrayBuffer && startsWithPdf(body)) post(body, path);
                    } catch (e) {
                        console.error(e);
                    }
                });
            }
        } catch (e) {
            console.error(e);
        }
        return originalOpen.apply(this, arguments);
    };
})();
