"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.META_FIELDS = exports.MAX_ROWS_PER_TAB = exports.MAX_CHARS = exports.TEXT_MIME_CLAUSE = exports.TEXT_KINDS = exports.MIME = void 0;
exports.kindOf = kindOf;
exports.indexability = indexability;
exports.fileMeta = fileMeta;
exports.render = render;
exports.renderTab = renderTab;
exports.cap = cap;
exports.MIME = {
    doc: "application/vnd.google-apps.document",
    sheet: "application/vnd.google-apps.spreadsheet",
    slides: "application/vnd.google-apps.presentation",
    folder: "application/vnd.google-apps.folder",
    form: "application/vnd.google-apps.form",
    drawing: "application/vnd.google-apps.drawing",
    shortcut: "application/vnd.google-apps.shortcut",
    pdf: "application/pdf",
};
const WORD = ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
const EXCEL = ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"];
const POWERPOINT = ["application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"];
const ARCHIVE = ["application/zip", "application/x-zip-compressed", "application/x-tar", "application/gzip"];
/** The graph's word for a MIME type: the same mapping as `kind` in producers/drive.yml. */
function kindOf(mimeType) {
    const m = mimeType ?? "";
    if (m === exports.MIME.doc)
        return "doc";
    if (m === exports.MIME.sheet)
        return "sheet";
    if (m === exports.MIME.slides)
        return "slides";
    if (m === exports.MIME.folder)
        return "folder";
    if (m === exports.MIME.form)
        return "form";
    if (m === exports.MIME.drawing)
        return "drawing";
    if (m === exports.MIME.pdf)
        return "pdf";
    if (WORD.includes(m))
        return "word";
    if (EXCEL.includes(m))
        return "excel";
    if (POWERPOINT.includes(m))
        return "powerpoint";
    if (m.startsWith("image/"))
        return "image";
    if (m.startsWith("video/"))
        return "video";
    if (m.startsWith("audio/"))
        return "audio";
    if (m.startsWith("text/") || m === "application/json")
        return "text";
    if (ARCHIVE.includes(m))
        return "archive";
    return "other";
}
/** The kinds this realm renders as text today. */
exports.TEXT_KINDS = ["doc", "sheet", "slides", "text"];
/** The MIME types behind TEXT_KINDS, for a Drive query that should only list indexable files. */
exports.TEXT_MIME_CLAUSE = `(mimeType = '${exports.MIME.doc}' or mimeType = '${exports.MIME.sheet}' or mimeType = '${exports.MIME.slides}' ` +
    `or mimeType = 'text/plain' or mimeType = 'text/markdown' or mimeType = 'text/csv')`;
/** Whether [kind] can be rendered, and if not, the reason in words a person can act on. */
function indexability(kind, mimeType) {
    if (exports.TEXT_KINDS.includes(kind)) {
        // csv lands under 'excel' in kindOf; plain text under 'text'
        return { indexable: true };
    }
    if (mimeType === "text/csv")
        return { indexable: true };
    const why = {
        folder: "a folder has no text; index the files inside it",
        pdf: "PDF text extraction is not available yet",
        word: "Word documents are not readable yet; open it in Google Docs to convert it",
        excel: "Excel files are not readable yet; open it in Google Sheets to convert it",
        powerpoint: "PowerPoint files are not readable yet; open it in Google Slides to convert it",
        image: "an image has no text to index",
        video: "a video has no text to index",
        audio: "an audio file has no text to index",
        form: "a Google Form's questions are not exported by Drive",
        drawing: "a drawing has no text to index",
        archive: "an archive's contents are not unpacked",
    };
    return { indexable: false, reason: why[kind] ?? `files of type ${mimeType ?? "unknown"} are not readable` };
}
/** Text kept per file. Above it the document says what was left out; nothing is cut silently. */
exports.MAX_CHARS = 400_000;
/** Rows rendered per Sheet tab, for the same reason. */
exports.MAX_ROWS_PER_TAB = 2_000;
/** Drive metadata every caller needs; one files.get. */
exports.META_FIELDS = "id,name,mimeType,modifiedTime,ownedByMe,owners(emailAddress,displayName),webViewLink,trashed,size";
async function fileMeta(g, fileId) {
    return g.drive.filesGet({ fileId, fields: exports.META_FIELDS, supportsAllDrives: true });
}
/** Render one file. Throws, naming the file, for a kind that is not readable. */
async function render(g, meta) {
    const fileId = meta.id;
    const title = meta.name ?? fileId;
    const kind = kindOf(meta.mimeType);
    const able = indexability(kind, meta.mimeType);
    if (!able.indexable)
        throw new Error(`'${title}' cannot be read as text: ${able.reason}.`);
    if (kind === "doc")
        return cap(await exportText(g, fileId, ["text/markdown", "text/plain"]), title);
    if (kind === "slides")
        return cap(`# ${title}\n\n` + (await exportText(g, fileId, ["text/plain"])), title);
    if (kind === "sheet")
        return renderSheet(g, fileId, title);
    return cap(await downloadText(g, fileId), title);
}
async function exportText(g, fileId, formats) {
    let last;
    for (const mimeType of formats) {
        try {
            return asText(await g.drive.filesExport({ fileId, mimeType }));
        }
        catch (e) {
            last = e;
        }
    }
    throw last instanceof Error ? last : new Error(String(last));
}
async function downloadText(g, fileId) {
    return asText(await g.drive.filesGet({ fileId, alt: "media", supportsAllDrives: true }));
}
/*
 * Drive's own CSV export covers only the first tab, so a Sheet is read through the Sheets values
 * API: every visible tab, as a `## <tab>` section with its cells as a pipe table.
 */
async function renderSheet(g, fileId, title) {
    const spreadsheet = await g.sheets.spreadsheetsGet({ spreadsheetId: fileId, fields: "sheets(properties(title,hidden))" });
    const tabs = (spreadsheet.sheets ?? [])
        .map((s) => s.properties)
        .filter((p) => !!p?.title && !p.hidden)
        .map((p) => p.title);
    if (tabs.length === 0)
        return { markdown: `# ${title}\n\n(no visible tabs)`, chars: 0, truncated: false };
    const batch = await g.sheets.spreadsheetsValuesBatchGet({
        spreadsheetId: fileId,
        ranges: tabs.map((t) => `'${t.replace(/'/g, "''")}'`),
        valueRenderOption: "FORMATTED_VALUE",
    });
    let truncated = false;
    const sections = tabs.map((tab, i) => {
        const rows = (batch.valueRanges?.[i]?.values ?? []);
        const out = renderTab(tab, rows);
        truncated ||= out.truncated;
        return out.text;
    });
    const capped = cap([`# ${title}`, ...sections].join("\n\n"), title);
    return { ...capped, truncated: capped.truncated || truncated };
}
function renderTab(tab, rows) {
    const nonEmpty = rows.filter((r) => r.some((v) => String(v ?? "").trim() !== ""));
    if (nonEmpty.length === 0)
        return { text: `## ${tab}\n\n(empty tab)`, truncated: false };
    const shown = nonEmpty.slice(0, exports.MAX_ROWS_PER_TAB);
    const width = Math.max(...shown.map((r) => r.length));
    const cell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
    const line = (r = []) => `| ${Array.from({ length: width }, (_, c) => cell(r[c])).join(" | ")} |`;
    const lines = [`## ${tab}`, "", line(shown[0]), `|${" --- |".repeat(width)}`, ...shown.slice(1).map(line)];
    const dropped = nonEmpty.length - shown.length;
    if (dropped > 0)
        lines.push("", `(${dropped} more rows of '${tab}' are not indexed; open the sheet for them)`);
    return { text: lines.join("\n"), truncated: dropped > 0 };
}
function cap(text, title) {
    const clean = text.replace(/\r\n/g, "\n").replace(/\u0000/g, "");
    if (clean.length <= exports.MAX_CHARS)
        return { markdown: clean, chars: clean.length, truncated: false };
    const kept = clean.slice(0, exports.MAX_CHARS);
    return {
        markdown: `${kept}\n\n(The rest of '${title}', ${clean.length - exports.MAX_CHARS} more characters, is not indexed; open the file for it.)`,
        chars: exports.MAX_CHARS,
        truncated: true,
    };
}
function asText(body) {
    if (typeof body === "string")
        return body;
    if (body && typeof body === "object" && typeof body.text === "string") {
        return body.text;
    }
    throw new Error(`Drive answered with ${body === null ? "nothing" : typeof body} where text was expected`);
}
