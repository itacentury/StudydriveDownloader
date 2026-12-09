// Runs in the page (MAIN world) to see the requests of Studydrive's own viewer.
// Adapted from phawdk/studydrive-download: https://github.com/phawdk/studydrive-download
(() => {
    const PREVIEW_URL = /studydrive\.net\/file-preview/;
    const MESSAGE_SOURCE = "studydrive-enhancer-preview";

    function post(bytes) {
        window.postMessage({ source: MESSAGE_SOURCE, bytes }, window.location.origin);
    }

    const originalFetch = window.fetch;
    window.fetch = async function (input, init) {
        const response = await originalFetch.apply(this, arguments);
        try {
            const url = input instanceof Request ? input.url : String(input);
            if (response.ok && PREVIEW_URL.test(url)) {
                // Not awaited, so the viewer gets its response without delay
                response.clone().arrayBuffer().then(post).catch(console.error);
            }
        } catch (e) {
            console.error(e);
        }
        return response;
    };

    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
        try {
            if (PREVIEW_URL.test(String(url))) {
                this.addEventListener("load", async () => {
                    try {
                        if (this.status !== 200) return;
                        const body = this.response;
                        if (body instanceof ArrayBuffer) post(body);
                        else if (body instanceof Blob) post(await body.arrayBuffer());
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
