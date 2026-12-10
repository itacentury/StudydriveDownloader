const MUT_SELECTOR = '[data-specific-auth-trigger="download"]';
const EXT_BY_MIME = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };
const KNOWN_EXTS = new Set(["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "odt", "odp", "ods",
    "rtf", "txt", "csv", "zip", "png", "jpg", "jpeg", "pps", "ppsx", "odg", "tex", "md", "gif", "webp",
    "tif", "tiff", "heic", "rar", "7z", "epub"]);

let title;
let documentId;
let titleBase;
let titleFileExtension;
let encodedName;
let alternativeName;
let docInfo;
// Pending or finished initialize() for documentPath
let initPromise = null;
// PDF bytes loaded by Studydrive's viewer, sent by preview_capture.js
let capturedPreview = null;
// Studydrive may switch documents without reloading, so a capture is only valid for its page
let capturedPath = null;
// The page documentId and titleBase belong to; Studydrive may navigate without reloading
let documentPath = null;

window.addEventListener("message", event => {
    if (event.source !== window || event.data?.source !== "studydrive-enhancer-preview") return;
    if (event.data.path !== location.pathname) return;
    // Any page script can post this message, and the preview URL does not contain the document id.
    // So only accept PDFs and keep the first one: the viewer loads it early, later posts may be
    // spoofed or belong to other previews on the page.
    const bytes = event.data.bytes;
    if (!startsWithPdf(bytes)) return;
    if (capturedPath === location.pathname && capturedPreview) return;
    capturedPreview = bytes;
    capturedPath = location.pathname;
});

// Also in preview_capture.js; the files run in different worlds and cannot share code
function startsWithPdf(bytes) {
    if (!(bytes?.byteLength >= 4)) return false;
    return String.fromCharCode(...new Uint8Array(bytes, 0, 4)) === "%PDF";
}

const mo = new MutationObserver(onMutation);
// in case the content script was injected after the page is partially loaded
onMutation([{
    addedNodes: [document.documentElement]
}]);
observe();

// Keeps observing, so a button re-rendered by Studydrive is replaced again.
// The clones lose the trigger attribute and therefore never match.
function onMutation(mutations) {
    for (const {
            addedNodes
        }
        of mutations) {
        for (const n of addedNodes) {
            if (n.tagName) {
                if (n.matches(MUT_SELECTOR)) {
                    replaceButton(n);
                } else if (n.firstElementChild && n.querySelector(MUT_SELECTOR)) {
                    for (const el of n.querySelectorAll(MUT_SELECTOR)) replaceButton(el);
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
    return /\/doc\//.test(location.pathname);
}

function replaceButton(downloadButton) {
    if (!isDocPage()) return;
    const clone = downloadButton.cloneNode(true);
    clone.removeAttribute('data-specific-auth-trigger');
    downloadButton.parentNode.replaceChild(clone, downloadButton);

    const spinner = document.createElement("div");
    spinner.className = "download-spinner";
    clone.appendChild(spinner);
    clone.addEventListener('click', () => downloadDocument(clone));
    setLoading(clone, true);
    const start = () => initialize().finally(() => setLoading(clone, false));
    if (document.readyState !== 'loading') {
        start();
    } else {
        document.addEventListener('DOMContentLoaded', start);
    }
}

// Loads the document state once per page path, again after a failure; never rejects
function initialize() {
    if (initPromise && documentPath === location.pathname) return initPromise;
    documentPath = location.pathname;
    documentId = documentPath.split("/").filter(Boolean).pop();
    initPromise = loadDocument(documentPath);
    return initPromise;
}

async function loadDocument(path) {
    try {
        // A failed request must not prevent the title fallback below
        const info = await getDocInfo(documentId).catch(e => {
            console.error(e);
            return null;
        });
        // A newer initialize() for another page took over meanwhile
        if (path !== documentPath) return;
        docInfo = info;
        rememberTokenDoc(docInfo);
        alternativeName = getFilename(docInfo);
        title = document.querySelector("h1")?.textContent.trim() || alternativeName || documentId;
        titleFileExtension = getExtension(title);
        titleBase = titleFileExtension !== null ? title.slice(0, -(titleFileExtension.length + 1)) : title;
        encodedName = titleFileExtension !== null ? documentId + "." + titleFileExtension : encodeURIComponent(title);
        if (info === null) initPromise = null;
    } catch (e) {
        console.error(e);
    }
}

// Names like "Kapitel 3. Zusammenfassung" or "Übung 3.1" contain dots that do not start an extension
// Known false positives: "Folien v2.final" gives "final", "Vorlesung 1-3.Teil" gives "Teil"
function getExtension(name) {
    const dot = name?.lastIndexOf(".") ?? -1;
    const suffix = dot > 0 ? name.slice(dot + 1) : "";
    return /^(?=.*[a-z])[a-z0-9]{1,5}$/i.test(suffix) ? suffix : null;
}

function setLoading(button, loading) {
    button.querySelector(".download-spinner").style.display = loading ? "block" : "none";
    button.disabled = loading;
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
    return typeof previewUrl === "string" && previewUrl.startsWith("https://cdn.studydrive.net") && previewUrl.includes("token");
}

// The current document's token works, so it is the best fallback for documents without one
function rememberTokenDoc(docJson) {
    if (hasTokenPreview(docJson)) chrome.storage.local.set({ docId: documentId });
}

function getFilename(docJson) {
    const filename = docJson?.data?.filename;
    return typeof filename === "string" && filename ? filename : null;
}

async function getToken(docId) {
    // Temporary failures (e.g. 429 or 5xx) throw, so the caller keeps the stored docId
    const docJson = await getDocInfo(docId);
    if (hasTokenPreview(docJson)) {
        const previewUrl = docJson.data.file_preview;
        const previewUrlObj = new URL(previewUrl);
        const token = previewUrlObj.searchParams.get('token');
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

    chrome.storage.local.get(["docId"], async items => {
        try {
            // Studydrive may have navigated to another document since the last initialize()
            await initialize();
            // A stored docId may belong to a deleted document, so prefer the current one
            const tokenDocId = hasTokenPreview(docInfo) ? documentId : items.docId;
            const usesStoredId = !hasTokenPreview(docInfo);
            if (tokenDocId === undefined) {
                alert("Please try downloading a pdf document as your first download!");
                return;
            }

            const token = await getToken(tokenDocId).catch(e => {
                // The server refuses this stored docId, so let a working document replace it
                if (usesStoredId && [401, 403].includes(e.status)) {
                    dropStoredId(tokenDocId);
                    e.message += ". Open any PDF document once, then try again.";
                }
                throw e;
            });
            if (!token) {
                if (usesStoredId) dropStoredId(tokenDocId);
                const hint = usesStoredId
                    ? "Open any PDF document once, then try again."
                    : "Reload the page and try again.";
                alert(`Download failed: no access token. ${hint}`);
                return;
            }

            let urlString = `https://cdn.studydrive.net/d/prod/documents/${documentId}/original/${encodedName}?token=${token}`;
            //        console.log(urlString);

            let fileResponse = await fetch(urlString);
            //        console.log("fileResponse");
            //        console.log(fileResponse);
            let usedAlternative = false;
            if (fileResponse.status === 404 && alternativeName) {
                urlString = `https://cdn.studydrive.net/d/prod/documents/${documentId}/original/${encodeURIComponent(alternativeName)}?token=${token}`;
                fileResponse = await fetch(urlString);
                usedAlternative = true;
            }
            if (fileResponse.status === 404) {
                await offerPreview();
                return;
            }
            if (!fileResponse.ok) {
                const authFailed = [401, 403].includes(fileResponse.status);
                // Drop a stored docId that no longer works, so a working one is stored next time
                if (authFailed && usesStoredId) dropStoredId(tokenDocId);
                const hint = !authFailed ? ""
                    : usesStoredId ? " Open any PDF document once, then try again."
                    : " Reload the page and try again.";
                alert(`Download failed (HTTP ${fileResponse.status}).${hint}`);
                return;
            }
            // The name that was found on the CDN knows the real file type best
            const altExt = getExtension(alternativeName);
            const ext = usedAlternative
                ? altExt ?? titleFileExtension ?? "pdf"
                : titleFileExtension ?? altExt ?? "pdf";
            // A title suffix that neither matches the CDN name's extension nor is a known file type
            // was part of the name, e.g. "Blatt 1.2b"
            const titleExt = titleFileExtension?.toLowerCase();
            const titleExtIsReal = titleExt !== undefined
                && (titleExt === altExt?.toLowerCase() || KNOWN_EXTS.has(titleExt));
            const base = usedAlternative && altExt && !titleExtIsReal ? title : titleBase;
            saveBlob(await fileResponse.blob(), `${base}.${ext}`);
        } catch (e) {
            console.error(e);
            alert("Download failed: " + e.message);
        } finally {
            setLoading(button, false);
        }
    });
}

async function offerPreview() {
    const notAvailable = "The original file of this document is not available.";
    const preview = capturedPath === documentPath ? capturedPreview : null;
    if (preview) {
        if (!confirm(`${notAvailable}\n\nDownload the PDF loaded by the document viewer instead? It may contain only some of the pages.`)) return;
        saveBlob(new Blob([preview], { type: "application/pdf" }), `${titleBase} (preview).pdf`);
        return;
    }
    // The preview URL carries a token that may have expired since page load
    const info = await getDocInfo(documentId).catch(() => null) ?? docInfo;
    const previewUrl = info?.data?.file_preview;
    if (!previewUrl) {
        alert("This document cannot be downloaded: the original file is not available.");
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
    const mime = previewBlob.type.split(";")[0].trim();
    const ext = EXT_BY_MIME[mime] ?? "pdf";
    saveBlob(previewBlob, `${titleBase} (preview).${ext}`);
}

function saveBlob(fileBlob, fileName) {
    let fileURL = URL.createObjectURL(fileBlob);

    // create <a> tag dynamically
    let fileLink = document.createElement('a');
    fileLink.href = fileURL;

    // it forces the name of the downloaded file
    fileLink.download = fileName;

    // triggers the click event
    fileLink.click();
    // The download starts asynchronously; Firefox may drop it if the URL is revoked too early
    setTimeout(() => URL.revokeObjectURL(fileURL), 10_000);
}
