"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleDriveFile = void 0;
/**
 * A Drive file as an object: find one with Virtual Cypher, then ask it.
 *
 *   MATCH (me:AssistantUser)-[:HAS_DRIVE_FILE]->(f:GoogleDriveFile)
 *   WHERE toLower(f.name) CONTAINS 'board' AND f.kind = 'doc' RETURN f
 *
 * then `f.text()`, `f.indexState()`, `f.index()`. Each runs with the signed-in person's Google
 * access; the text is the same Markdown the search index holds.
 */
const runtime_types_1 = require("@embabel/runtime-types");
const drive_index_1 = require("../lib/drive-index");
const drive_text_1 = require("../lib/drive-text");
class GoogleDriveFile extends runtime_types_1.Entity {
    /**
     * This file's text as Markdown: a Doc with its headings, a Sheet one section and table per tab,
     * Slides as text. Up to `maxChars` (default 20000, at most 400000); `truncated` says when more
     * exists. Throws, naming the file, for a kind that cannot be read (PDF, Word, images, folders).
     */
    async text(args = {}) {
        const max = Math.min(400_000, Math.max(1, Math.floor(Number(args?.maxChars ?? 20_000)) || 20_000));
        const meta = await (0, drive_text_1.fileMeta)(this.gateway, this.driveId());
        const rendered = await (0, drive_text_1.render)(this.gateway, meta);
        const truncated = rendered.truncated || rendered.markdown.length > max;
        return { title: meta.name ?? this.driveId(), markdown: rendered.markdown.slice(0, max), chars: rendered.chars, truncated };
    }
    /**
     * Whether this file is searchable by meaning: 'indexed' (current), 'stale' (changed in Drive
     * since it was indexed), 'never', or 'unreadable' with the reason; with both versions.
     */
    async indexState() {
        return (0, drive_index_1.stateOf)(this.gateway, this.driveId());
    }
    /**
     * Index this file now so it is found by meaning and by its words, with the matching passage.
     * Leaves a current file alone ('fresh') unless `force`. Returns the outcome; 'unreadable' and
     * 'failed' carry the reason.
     */
    async index(args = {}) {
        return (0, drive_index_1.indexOne)(this.gateway, this.driveId(), { force: args?.force === true });
    }
    /** Whether this kind of file can be indexed at all, and why not if not. No Drive call. */
    async readable() {
        const able = (0, drive_text_1.indexability)((0, drive_text_1.kindOf)(this.mimeType), this.mimeType);
        return { readable: able.indexable, reason: able.reason };
    }
    driveId() {
        const id = String(this.fileId ?? "").trim();
        if (!id)
            throw new Error("not a GoogleDriveFile: the object has no fileId; find one with MATCH (me:AssistantUser)-[:HAS_DRIVE_FILE]->(f:GoogleDriveFile) … RETURN f");
        return id;
    }
}
exports.GoogleDriveFile = GoogleDriveFile;
