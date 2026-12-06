"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sync = sync;
exports.indexFolder = indexFolder;
exports.indexFiles = indexFiles;
exports.status = status;
exports.read = read;
exports.probe = probe;
/**
 * Indexing Google Drive for search: Drive files into the documents store, where they are found by
 * meaning and by exact words, with the matching passage, and kept current.
 *
 *   sync        — keep the working set indexed: what you opened, changed or starred lately
 *   indexFolder — index the readable files in a folder (and its subfolders)
 *   indexFiles  — index named files now
 *   status      — indexed, stale or never, per file
 *   read        — one file's text, as the index holds it
 *
 * Every indexed file is a Document with uri `drive://<fileId>` and Drive's modifiedTime as its
 * version: indexing again replaces it, and an unchanged file is never exported twice. Docs keep
 * their headings, each Sheet tab is a section, Slides are read as text; PDF, Word, Excel and
 * PowerPoint files are not readable yet and are reported as such, never indexed as junk.
 */
const drive_index_1 = require("../lib/drive-index");
const drive_text_1 = require("../lib/drive-text");
/** Exports per call: a run that meets more changed files says how many it left for the next. */
const BUDGET = 40;
/**
 * Keep the person's working set of Drive files indexed: every Doc, Sheet, Slides deck and text
 * file they opened, changed or starred in the last `days` (default 30), newest first, at most
 * `limit` files considered (default 300). Unchanged files cost one local check each; changed ones
 * are exported and indexed, at most 40 per call, the rest counted in `deferred` for the next call.
 * Safe to run any time and as often as wanted. Returns counts and the files indexed or failed.
 */
async function sync(ctx, args = {}) {
    const days = clamp(args.days ?? 30, 1, 365);
    const limit = clamp(args.limit ?? 300, 1, 2000);
    return (0, drive_index_1.indexMany)(ctx, await (0, drive_index_1.list)(ctx, (0, drive_index_1.workingSetQuery)(days), limit), BUDGET);
}
/**
 * Index the readable files in one Drive folder: `folderId` from a GoogleDriveFile whose kind is
 * 'folder' (f.id). `depth` 0 is the folder itself, 1 adds its subfolders, up to 3 (default 1).
 * At most `limit` files (default 200), at most 40 exported per call; call again for `deferred`.
 * `force` re-exports files whose held version is current.
 */
async function indexFolder(ctx, args) {
    if (!args?.folderId)
        throw new Error("folderId is required: the id of a GoogleDriveFile whose kind is 'folder'");
    const files = await (0, drive_index_1.folderFiles)(ctx, args.folderId, clamp(args.depth ?? 1, 0, 3), clamp(args.limit ?? 200, 1, 1000));
    return (0, drive_index_1.indexMany)(ctx, files, BUDGET, args.force === true);
}
/**
 * Index named Drive files now (`fileIds`, the GoogleDriveFile ids, at most 40). A file whose held
 * version is Drive's current one is left as it is ('fresh') unless `force`. Each file's outcome:
 * indexed, fresh, unreadable (with why), trashed or failed (with Drive's or the store's message).
 */
async function indexFiles(ctx, args) {
    const ids = [...new Set((args?.fileIds ?? []).filter(Boolean))];
    if (ids.length === 0)
        throw new Error("fileIds is required: one or more GoogleDriveFile ids");
    if (ids.length > BUDGET)
        throw new Error(`at most ${BUDGET} files per call; ${ids.length} were given`);
    const out = [];
    for (const id of ids)
        out.push(await (0, drive_index_1.indexOne)(ctx, id, { force: args.force === true }));
    return out;
}
/**
 * Whether each named file (`fileIds`, at most 100) is searchable: 'indexed' (current), 'stale'
 * (changed in Drive since), 'never', or 'unreadable' with the reason. With the held and live
 * versions, so a stale answer can say how old it is.
 */
async function status(ctx, args) {
    const ids = [...new Set((args?.fileIds ?? []).filter(Boolean))];
    if (ids.length > 100)
        throw new Error(`at most 100 files per call; ${ids.length} were given`);
    const out = [];
    for (const id of ids)
        out.push(await (0, drive_index_1.stateOf)(ctx, id));
    return out;
}
/**
 * One Drive file's text as Markdown, the same rendering the index holds: a Doc with its headings,
 * a Sheet one section and table per tab, Slides as text. Up to `maxChars` (default 20000, at most
 * 400000); `truncated` says when more exists. Throws, naming the file, for a kind that cannot be
 * read (PDF, Word, images, folders).
 */
async function read(ctx, args) {
    if (!args?.fileId)
        throw new Error("fileId is required");
    const max = clamp(args.maxChars ?? 20_000, 1, 400_000);
    const meta = await (0, drive_text_1.fileMeta)(ctx, args.fileId);
    const rendered = await (0, drive_text_1.render)(ctx, meta);
    return {
        fileId: args.fileId,
        title: meta.name ?? args.fileId,
        kind: (0, drive_text_1.kindOf)(meta.mimeType),
        version: meta.modifiedTime,
        markdown: rendered.markdown.slice(0, max),
        chars: rendered.chars,
        truncated: rendered.truncated || rendered.markdown.length > max,
    };
}
function clamp(n, lo, hi) {
    const v = Math.floor(Number(n));
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
}
/** Diagnostic: tries each host call the indexer makes and reports what each answered. Temporary. */
async function probe(ctx, args = {}) {
    const out = {};
    const step = async (name, f) => {
        try {
            const v = await f();
            out[name] = "ok " + JSON.stringify(v).slice(0, 300);
        }
        catch (e) {
            out[name] = "ERR " + (e instanceof Error ? e.message : String(e)).slice(0, 600);
        }
    };
    out.namespaces = Object.keys(ctx).join(",");
    await step("list", () => ctx.drive.filesList({ q: "trashed = false and mimeType = 'application/vnd.google-apps.document'", pageSize: 2, fields: "files(id,name,modifiedTime)" }));
    const id = args?.fileId ?? "10EwpZOuuzVyUEkSAonyGyCiwYn3NmTzdhmO4IqQB7Yg";
    await step("get", () => ctx.drive.filesGet({ fileId: id, fields: "id,name,mimeType,modifiedTime" }));
    await step("export", () => ctx.drive.filesExport({ fileId: id, mimeType: "text/markdown" }));
    await step("status", () => ctx.ingest.status({ uri: "drive://" + id }));
    return out;
}
