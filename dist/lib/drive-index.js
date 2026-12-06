"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeQ = exports.uriOf = exports.TAGS = exports.SOURCE_KIND = void 0;
exports.decideState = decideState;
exports.stateOf = stateOf;
exports.indexOne = indexOne;
exports.indexMany = indexMany;
exports.list = list;
exports.workingSetQuery = workingSetQuery;
exports.folderFiles = folderFiles;
const drive_text_1 = require("./drive-text");
exports.SOURCE_KIND = "drive";
/** Every indexed Drive file carries this tag, so search can be held to Drive inside the index. */
exports.TAGS = ["drive"];
const uriOf = (fileId) => `drive://${fileId}`;
exports.uriOf = uriOf;
/** The decision a file's held and live versions make, separate from fetching either. */
function decideState(live, held) {
    const able = (0, drive_text_1.indexability)((0, drive_text_1.kindOf)(live.mimeType), live.mimeType);
    if (!able.indexable)
        return { state: "unreadable", reason: able.reason };
    if (!held.exists)
        return { state: "never" };
    return held.sourceModifiedAt === live.modifiedTime ? { state: "indexed" } : { state: "stale" };
}
async function stateOf(ctx, fileId, meta) {
    const live = meta ?? (await (0, drive_text_1.fileMeta)(ctx, fileId));
    const held = await ctx.ingest.status({ uri: (0, exports.uriOf)(fileId) });
    const decided = decideState(live, held);
    return {
        fileId,
        title: live.name ?? fileId,
        kind: (0, drive_text_1.kindOf)(live.mimeType),
        state: decided.state,
        heldVersion: held.exists ? held.sourceModifiedAt : undefined,
        liveVersion: live.modifiedTime,
        indexedAt: held.exists ? held.ingestedAt : undefined,
        reason: decided.reason,
    };
}
/**
 * Index one file unless the held version is already Drive's. `force` exports it regardless.
 * Errors from the export or the store come back as outcome 'failed' with Drive's or the store's
 * own message, so one bad file never hides the rest of a batch; a caller indexing a single file
 * sees the failure in `reason`.
 */
async function indexOne(ctx, fileId, opts = {}) {
    const uri = (0, exports.uriOf)(fileId);
    let meta;
    try {
        meta = opts.meta ?? (await (0, drive_text_1.fileMeta)(ctx, fileId));
    }
    catch (e) {
        return { fileId, uri, title: fileId, kind: "other", outcome: "failed", reason: message(e) };
    }
    const base = { fileId, uri, title: meta.name ?? fileId, kind: (0, drive_text_1.kindOf)(meta.mimeType), version: meta.modifiedTime };
    if (meta.trashed)
        return { ...base, outcome: "trashed", reason: "the file is in Drive's trash" };
    const able = (0, drive_text_1.indexability)(base.kind, meta.mimeType);
    if (!able.indexable)
        return { ...base, outcome: "unreadable", reason: able.reason };
    try {
        if (!opts.force) {
            const held = await ctx.ingest.status({ uri });
            if (held.exists && held.sourceModifiedAt === meta.modifiedTime)
                return { ...base, outcome: "fresh" };
        }
        const rendered = await (0, drive_text_1.render)(ctx, meta);
        await ctx.ingest.document({
            content: rendered.markdown,
            uri,
            title: base.title,
            sourceKind: exports.SOURCE_KIND,
            sourceModifiedAt: meta.modifiedTime,
            // a file shared WITH the person belongs to its owner, not to them (EXTERNAL_DOCUMENTS §5)
            ownerEmail: meta.ownedByMe === false ? meta.owners?.[0]?.emailAddress : undefined,
            tags: exports.TAGS,
        });
        return { ...base, outcome: "indexed", chars: rendered.chars, truncated: rendered.truncated };
    }
    catch (e) {
        return { ...base, outcome: "failed", reason: message(e) };
    }
}
/** Index [files] in order, exporting at most [budget]; the rest are counted as deferred. */
async function indexMany(ctx, files, budget, force = false) {
    const summary = { candidates: files.length, indexed: 0, fresh: 0, unreadable: 0, failed: 0, deferred: 0, changed: [] };
    let exports = 0;
    for (const f of files) {
        const fileId = f.id;
        if (!(0, drive_text_1.indexability)((0, drive_text_1.kindOf)(f.mimeType), f.mimeType).indexable) {
            summary.unreadable++;
            continue;
        }
        if (!force) {
            const held = await ctx.ingest.status({ uri: (0, exports.uriOf)(fileId) });
            if (held.exists && held.sourceModifiedAt === f.modifiedTime) {
                summary.fresh++;
                continue;
            }
        }
        if (exports >= budget) {
            summary.deferred++;
            continue;
        }
        exports++;
        // the listing already carries what indexOne would fetch, and the version check is done
        const outcome = await indexOne(ctx, fileId, { force: true, meta: { ...f, trashed: false } });
        if (outcome.outcome === "indexed")
            summary.indexed++;
        else if (outcome.outcome === "failed")
            summary.failed++;
        else if (outcome.outcome === "unreadable")
            summary.unreadable++;
        if (outcome.outcome === "indexed" || outcome.outcome === "failed")
            summary.changed.push(outcome);
    }
    return summary;
}
const LIST_FIELDS = `files(id,name,mimeType,modifiedTime,ownedByMe,owners(emailAddress)),nextPageToken`;
/** List Drive files matching [q], newest change first, up to [max]. */
async function list(ctx, q, max, orderBy = "modifiedTime desc") {
    const out = [];
    let pageToken;
    do {
        const page = await ctx.drive.filesList({
            q,
            fields: LIST_FIELDS,
            orderBy,
            pageSize: Math.min(1000, max - out.length),
            pageToken,
            spaces: "drive",
            includeItemsFromAllDrives: true,
            supportsAllDrives: true,
        });
        out.push(...(page.files ?? []));
        pageToken = page.nextPageToken;
    } while (pageToken && out.length < max);
    return out.slice(0, max);
}
/**
 * The working set: readable files the person opened, changed or starred within [days]. Drive
 * applies the whole selection itself, so the listing is the scope and nothing is filtered after.
 */
function workingSetQuery(days, now = new Date()) {
    const since = new Date(now.getTime() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    return `trashed = false and ${drive_text_1.TEXT_MIME_CLAUSE} and (modifiedTime > '${since}' or viewedByMeTime > '${since}' or starred = true)`;
}
/** The readable files directly inside [folderId], and with [depth] > 0 inside its subfolders too. */
async function folderFiles(ctx, folderId, depth, max) {
    const found = [];
    let level = [folderId];
    for (let d = 0; d <= depth && level.length > 0 && found.length < max; d++) {
        const next = [];
        for (const parent of level) {
            if (found.length >= max)
                break;
            const q = `trashed = false and '${(0, exports.escapeQ)(parent)}' in parents and (${drive_text_1.TEXT_MIME_CLAUSE.slice(1, -1)} or mimeType = '${drive_text_1.MIME.folder}')`;
            for (const f of await list(ctx, q, max - found.length, "folder,modifiedTime desc")) {
                if (f.mimeType === drive_text_1.MIME.folder)
                    next.push(f.id);
                else
                    found.push(f);
            }
        }
        level = next;
    }
    return found.slice(0, max);
}
const escapeQ = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
exports.escapeQ = escapeQ;
function message(e) {
    const text = e instanceof Error ? e.message : String(e);
    return text.length > 400 ? text.slice(0, 400) + "…" : text;
}
