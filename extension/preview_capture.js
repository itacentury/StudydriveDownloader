// Runs in the page (MAIN world) to see the requests of Studydrive's own viewer.
// Adapted from phawdk/studydrive-download (https://github.com/phawdk/studydrive-download). That
// repository and its account no longer exist, so its license could not be verified.
(() => {
    // The MAIN world is not unloaded by an extension update, so without this flag every update would
    // wrap the hooks once more and post each PDF once per layer. Symbol.for is shared by all copies.
    // It is kept on window, not on our fetch wrapper, which a page script may wrap in turn.
    // Known limit: a copy from before this flag gets wrapped once more. That only costs memory:
    // the receiver keeps the first post.
    const HOOKED = Symbol.for("studydrive-enhancer-preview-hooked");
    if (window[HOOKED]) return;
    window[HOOKED] = true;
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

    // Only document pages have a viewer; other pages may load previews as thumbnails
    function isDocPath(path) {
        return /\/doc\//.test(path);
    }

    // path is the page that started the request; Studydrive may navigate before the body arrives.
    // transfer moves the buffer instead of copying it; only for buffers nobody else uses.
    function post(bytes, path, transfer) {
        const message = { source: MESSAGE_SOURCE, bytes, path };
        window.postMessage(message, window.location.origin, transfer ? [bytes] : []);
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
            if (response.status === 200 && isDocPath(path) && isPreviewUrl(url)) {
                // Not awaited, so the viewer gets its response without delay
                response.clone().arrayBuffer()
                    .then(bytes => { if (startsWithPdf(bytes)) post(bytes, path, true); })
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
            const isCapturable = isDocPath(location.pathname) && isPreviewUrl(String(url));
            previewPaths.set(this, isCapturable ? location.pathname : null);
            // One listener per XHR, otherwise a reused one would post the same PDF several times
            if (previewPaths.get(this) !== null && !hookedXhrs.has(this)) {
                hookedXhrs.add(this);
                this.addEventListener("load", async () => {
                    try {
                        const path = previewPaths.get(this);
                        if (path === null || this.status !== 200) return;
                        let body = this.response;
                        // An ArrayBuffer response still belongs to the viewer, a converted Blob does not
                        const ownsBody = body instanceof Blob;
                        if (ownsBody) body = await body.arrayBuffer();
                        if (body instanceof ArrayBuffer && startsWithPdf(body)) post(body, path, ownsBody);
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
