const MUT_SELECTOR = '[data-specific-auth-trigger="download"]';
// Versions before 1.5 replaced the button with a clone. After an extension update such clones stay
// in open tabs without a listener, so the click listener below handles them too.
// Known limit: clones made before this marker existed (1.3.1) still need a page reload.
const STALE_CLONE = "[data-sde-clone]";
const BUTTON_SELECTOR = `${MUT_SELECTOR}, ${STALE_CLONE}`;
const EXT_BY_MIME = {
    "application/pdf": "pdf",
    "image/png": "png",
    "image/jpeg": "jpg",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-powerpoint": "ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "application/zip": "zip",
};
const KNOWN_EXTS = new Set(["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "odt", "odp", "ods",
    "rtf", "txt", "csv", "zip", "png", "jpg", "jpeg", "pps", "ppsx", "odg", "tex", "md", "gif", "webp",
    "tif", "tiff", "heic", "rar", "7z", "epub"]);
// Opening a document with a token preview stores its id as the fallback for documents without one
const OPEN_PDF_HINT = "Open any PDF document once, then try again.";

// Pending or finished loadDocument() for initPath; Studydrive may navigate without reloading
let initPromise = null;
let initPath = null;
// PDF bytes loaded by Studydrive's viewer, sent by preview_capture.js
let capturedPreview = null;
// Studydrive may switch documents without reloading, so a capture is only valid for its page
let capturedPath = null;
// Set when different PDFs arrived for capturedPath, so nobody can tell which one is the document
let captureConflict = false;

window.addEventListener("message", event => {
    if (event.source !== window || event.data?.source !== "studydrive-enhancer-preview") return;
    if (event.data.path !== location.pathname) return;
    // Any page script can post this message, and the preview URL does not contain the document id.
    // So only accept PDFs, and give up on the capture once a PDF of another size arrives: it may
    // be spoofed or belong to another preview on the page, e.g. a related document. The download
    // then falls back to the API's preview. The viewer loading the same PDF again is fine.
    // Known limit: a foreign PDF still wins if the viewer's own capture never arrives. A nonce from
    // preview_capture.js would prevent spoofing, but browsers don't guarantee that the MAIN and
    // isolated scripts are injected in a fixed order.
    const bytes = event.data.bytes;
    if (!startsWithPdf(bytes)) return;
    if (capturedPath !== location.pathname) {
        capturedPath = location.pathname;
        capturedPreview = bytes;
        captureConflict = false;
        return;
    }
    if (capturedPreview && capturedPreview.byteLength !== bytes.byteLength) captureConflict = true;
    capturedPreview ??= bytes;
});

// Also in preview_capture.js; the files run in different worlds and cannot share code
function startsWithPdf(bytes) {
    if (!(bytes?.byteLength >= 4)) return false;
    return String.fromCharCode(...new Uint8Array(bytes, 0, 4)) === "%PDF";
}

// The button stays Studydrive's own: replacing a node its framework manages leaves stale or
// duplicate buttons after client-side navigation. The capture phase runs before its handlers.
window.addEventListener("click", onClick, true);

const mo = new MutationObserver(onMutation);
// In case the content script was injected after the page is partially loaded
for (const el of document.querySelectorAll(BUTTON_SELECTOR)) prepareButton(el);
observe();

function onClick(event) {
    const button = event.target.closest?.(BUTTON_SELECTOR);
    if (!button || !isDocPage() || belongsToOtherDoc(button)) return;
    // In Chrome an orphaned script keeps its listener after an extension update or reload, and
    // no new instance is injected into open tabs. Firefox unloads the old script completely.
    if (!chrome.runtime?.id) {
        event.preventDefault();
        event.stopImmediatePropagation();
        alert("The extension was updated. Reload the page and try again.");
        return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    downloadDocument(button);
}

// Keeps observing, so a button re-rendered by Studydrive gets its spinner again
function onMutation(mutations) {
    for (const { addedNodes } of mutations) {
        for (const n of addedNodes) {
            if (n.tagName) {
                if (n.matches(MUT_SELECTOR)) {
                    prepareButton(n);
                } else if (n.firstElementChild && n.querySelector(MUT_SELECTOR)) {
                    for (const el of n.querySelectorAll(MUT_SELECTOR)) prepareButton(el);
                }
            }
        }
    }
}

function observe() {
    mo.observe(document, {
        subtree: true,
        childList: true,
    });
}

// The scripts run on every page, since client-side navigation into a document injects nothing
function isDocPage() {
    return docIdOf(location.pathname) !== null;
}

// Document URLs end in the id; the language prefix and the slug may differ for the same document
function docIdOf(path) {
    return /\/doc\//.test(path) ? path.split("/").filter(Boolean).pop() : null;
}

// A button inside a card that links to another document, e.g. a related document, is not ours.
// Known limit: a card that is clickable without an <a> still gets its button replaced, and that
// button downloads the current page's document.
function belongsToOtherDoc(button) {
    const href = button.closest("a[href]")?.href;
    if (!href) return false;
    const id = docIdOf(new URL(href, location.href).pathname);
    return id !== null && id !== docIdOf(location.pathname);
}

// Loads the document early: that also stores a token docId for documents without one
function prepareButton(button) {
    if (!button.isConnected || !isDocPage() || belongsToOtherDoc(button)) return;
    setLoading(button, true);
    const start = () => initialize().catch(console.error).finally(() => setLoading(button, false));
    if (document.readyState !== "loading") {
        start();
    } else {
        document.addEventListener("DOMContentLoaded", start);
    }
}

// Loads the state of the current page's document once per path, again after a failure
function initialize() {
    const path = location.pathname;
    if (initPromise && initPath === path) return initPromise;
    initPath = path;
    // Free a capture of the previous page; keep one the viewer already made for this page
    if (capturedPath !== path) capturedPreview = null;
    const promise = loadDocument(path);
    initPromise = promise;
    const retry = () => {
        if (initPromise === promise) initPromise = null;
    };
    promise.then(doc => { if (doc.info === null) retry(); }, retry);
    return promise;
}

// The result belongs to path only, so a download keeps its document even if Studydrive navigates
async function loadDocument(path) {
    const id = docIdOf(path);
    // A failed request must not prevent the title fallback below
    const info = await getDocInfo(id).catch(e => {
        console.error(e);
        return null;
    });
    rememberTokenDoc(info, id);
    const altName = getFilename(info);
    const altExt = getExtension(altName);
    // The API answers for this id, while the heading may still show the previous document
    const displayName = getDisplayName(info);
    const apiExt = getApiExtension(info);
    if (displayName && apiExt) {
        const suffix = `.${apiExt}`.toLowerCase();
        let titleBase = displayName;
        if (displayName.toLowerCase().endsWith(suffix)) {
            // A display name that is only the suffix leaves no name; browsers would save "pdf.pdf"
            titleBase = displayName.slice(0, -suffix.length) || id;
        }
        const encodedName = `${id}.${apiExt}`;
        return { path, id, info, titleBase, titleExt: apiExt, encodedName, altName, altExt };
    }

    // After a navigation the heading belongs to another document
    const heading = location.pathname === path
        ? document.querySelector("h1")?.textContent.trim()
        : null;
    // Without the API's extension, the display name's suffix is checked like any other title's
    const title = displayName || heading || altName || id;
    const rawExt = getExtension(title);
    // A suffix that is neither a known file type nor the CDN name's extension is part of the name,
    // e.g. "Blatt 1.2b" or "Folien v2.final"
    const isRealExt = rawExt !== null
        && (KNOWN_EXTS.has(rawExt.toLowerCase()) || rawExt.toLowerCase() === altExt?.toLowerCase());
    const titleExt = isRealExt ? rawExt : null;
    const titleBase = isRealExt ? title.slice(0, -(rawExt.length + 1)) : title;
    const encodedName = isRealExt ? `${id}.${titleExt}` : encodeURIComponent(title);
    return { path, id, info, titleBase, titleExt, encodedName, altName, altExt };
}

// Names like "Kapitel 3. Zusammenfassung" or "Übung 3.1" contain dots that do not start an extension
// Known false positives: "Folien v2.final" gives "final", "Vorlesung 1-3.Teil" gives "Teil";
// loadDocument checks the suffix before trusting it
function getExtension(name) {
    const dot = name?.lastIndexOf(".") ?? -1;
    const suffix = dot > 0 ? name.slice(dot + 1) : "";
    return /^(?=.*[a-z])[a-z0-9]{1,5}$/i.test(suffix) ? suffix : null;
}

function setLoading(button, loading) {
    ensureSpinner(button).style.display = loading ? "block" : "none";
    button.disabled = loading;
}

// Studydrive may re-render the button's content and drop the spinner; a stale clone brings its own
function ensureSpinner(button) {
    const existing = button.querySelector(".download-spinner");
    if (existing) return existing;
    const spinner = document.createElement("div");
    spinner.className = "download-spinner";
    button.appendChild(spinner);
    return spinner;
}

async function getDocInfo(docId) {
    const options = {
        headers: {
            "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "omit",
    };
    const docJsonResponse = await fetch(`https://www.studydrive.net/document/${docId}`, options);
    if (docJsonResponse.ok) {
        const docJson = await docJsonResponse.json();
        return docJson;
    }
    // The document was deleted or made private
    if ([404, 410].includes(docJsonResponse.status)) return null;
    const { status } = docJsonResponse;
    throw Object.assign(new Error(`the document info could not be loaded (HTTP ${status})`), { status });
}

function hasTokenPreview(docJson) {
    const previewUrl = docJson?.data?.file_preview;
    return isCdnUrl(previewUrl) && previewUrl.includes("token");
}

// A prefix check would also accept hosts like cdn.studydrive.net.example
function isCdnUrl(url) {
    if (typeof url !== "string") return false;
    try {
        return new URL(url).origin === "https://cdn.studydrive.net";
    } catch {
        return false;
    }
}

// The current document's token works, so it is the best fallback for documents without one
function rememberTokenDoc(docJson, id) {
    if (hasTokenPreview(docJson)) chrome.storage.local.set({ docId: id });
}

function getFilename(docJson) {
    const filename = docJson?.data?.filename;
    return typeof filename === "string" && filename ? filename : null;
}

// The title without extension, e.g. "Organic Computing II_ Kürzung"
function getDisplayName(docJson) {
    const name = docJson?.data?.display_file_name;
    return typeof name === "string" && name ? name : null;
}

// Unlike a guessed suffix, the API's extension may be longer than five characters, e.g. "numbers"
function getApiExtension(docJson) {
    const ext = docJson?.data?.extension;
    return typeof ext === "string" && /^(?=.*[a-z])[a-z0-9]{1,16}$/i.test(ext) ? ext : null;
}

async function getToken(docId) {
    // Temporary failures (e.g. 429 or 5xx) throw, so the caller keeps the stored docId
    const docJson = await getDocInfo(docId);
    if (hasTokenPreview(docJson)) {
        const previewUrl = docJson.data.file_preview;
        const previewUrlObj = new URL(previewUrl);
        const token = previewUrlObj.searchParams.get("token");
        return token;
    }
    return null;
}

// Another tab may have stored a working id meanwhile, so only remove the one that failed
function dropStoredId(id) {
    chrome.storage.local.get(["docId"], items => {
        if (items.docId === id) chrome.storage.local.remove("docId");
    });
}

async function downloadDocument(button) {
    if (button.disabled) return;
    setLoading(button, true);

    // A click can still reach a script that is orphaned in between, whose extension APIs throw.
    // Keep only the storage call in this try: any other throw would show the wrong message.
    try {
        chrome.storage.local.get(["docId"], async items => {
            try {
                // Studydrive may have navigated to another document since the last initialize(),
                // and may navigate again while this download runs, so use only doc from here on
                const doc = await initialize();
                if (doc.id === null) {
                    alert("Open a document to download it.");
                    return;
                }
                // A stored docId may belong to a deleted document, so prefer the current one
                const tokenDocId = hasTokenPreview(doc.info) ? doc.id : items.docId;
                const usesStoredId = !hasTokenPreview(doc.info);
                if (tokenDocId === undefined) {
                    alert(`Download failed: no access token stored yet. ${OPEN_PDF_HINT}`);
                    return;
                }

                const token = await getToken(tokenDocId).catch(e => {
                    // The server refuses this stored docId, so let a working document replace it
                    if (usesStoredId && [401, 403].includes(e.status)) {
                        dropStoredId(tokenDocId);
                        e.message += `. ${OPEN_PDF_HINT}`;
                    }
                    throw e;
                });
                if (!token) {
                    if (usesStoredId) dropStoredId(tokenDocId);
                    const hint = usesStoredId
                        ? OPEN_PDF_HINT
                        : "Reload the page and try again.";
                    alert(`Download failed: no access token. ${hint}`);
                    return;
                }

                const cdnUrl = name =>
                    `https://cdn.studydrive.net/d/prod/documents/${doc.id}/original/${name}?token=${encodeURIComponent(token)}`;
                let fileResponse = await fetch(cdnUrl(doc.encodedName));
                // The token was just issued, so a refusal concerns this file, not the stored docId.
                // S3-like CDNs answer 403 for missing objects too.
                const isMissing = response => [403, 404].includes(response.status);
                let usedAlternative = false;
                const altEncoded = doc.altName && encodeURIComponent(doc.altName);
                if (isMissing(fileResponse) && altEncoded && altEncoded !== doc.encodedName) {
                    fileResponse = await fetch(cdnUrl(altEncoded));
                    usedAlternative = true;
                }
                if (isMissing(fileResponse)) {
                    await offerPreview(doc);
                    return;
                }
                if (!fileResponse.ok) {
                    alert(`Download failed (HTTP ${fileResponse.status}).`);
                    return;
                }
                const blob = await fileResponse.blob();
                // The name that was found on the CDN knows the real file type best
                const nameExt = usedAlternative ? doc.altExt ?? doc.titleExt : doc.titleExt ?? doc.altExt;
                saveBlob(blob, `${doc.titleBase}.${nameExt ?? extFromBlob(blob) ?? "pdf"}`);
                // The capture is only a fallback for a missing original, so it is no longer needed.
                // It is kept after a preview download, so a second click offers the same file.
                if (capturedPath === doc.path) capturedPreview = null;
            } catch (e) {
                console.error(e);
                alert(`Download failed: ${e.message}`);
            } finally {
                setLoading(button, false);
            }
        });
    } catch {
        setLoading(button, false);
        alert("The extension was updated. Reload the page and try again.");
    }
}

async function offerPreview(doc) {
    const notAvailable = "The original file of this document is not available or access was refused.";
    const preview = capturedPath === doc.path && !captureConflict ? capturedPreview : null;
    if (preview) {
        if (!confirm(`${notAvailable}\n\nDownload the PDF loaded by the document viewer instead? It may contain only some of the pages.`)) return;
        saveBlob(new Blob([preview], { type: "application/pdf" }), `${doc.titleBase} (preview).pdf`);
        return;
    }
    // The preview URL carries a token that may have expired since page load
    const info = await getDocInfo(doc.id).catch(() => null) ?? doc.info;
    const previewUrl = info?.data?.file_preview;
    if (!isCdnUrl(previewUrl)) {
        alert("This document cannot be downloaded: the original file is not available or access was refused.");
        return;
    }
    const pages = info?.data?.number_of_pages;
    const pageCount = Number.isInteger(pages) ? `${pages} ` : "";
    const wanted = confirm(
        `${notAvailable}\n\n` +
        `Download the preview instead? It may contain only some of the ${pageCount}pages.`
    );
    if (!wanted) return;
    const previewResponse = await fetch(previewUrl);
    if (!previewResponse.ok) {
        alert("The preview could not be downloaded either.");
        return;
    }
    const previewBlob = await previewResponse.blob();
    const ext = extFromBlob(previewBlob) ?? "pdf";
    saveBlob(previewBlob, `${doc.titleBase} (preview).${ext}`);
}

function extFromBlob(blob) {
    return EXT_BY_MIME[blob.type.split(";")[0].trim()];
}

function saveBlob(fileBlob, fileName) {
    const fileURL = URL.createObjectURL(fileBlob);

    // create <a> tag dynamically
    const fileLink = document.createElement("a");
    fileLink.href = fileURL;

    // it forces the name of the downloaded file
    fileLink.download = fileName;

    // triggers the click event
    fileLink.click();
    // The download starts asynchronously; Firefox may drop it if the URL is revoked too early
    setTimeout(() => URL.revokeObjectURL(fileURL), 10_000);
}
