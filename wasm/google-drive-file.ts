/**
 * A Drive file as an object: find one with Virtual Cypher, then ask it.
 *
 *   MATCH (me:AssistantUser)-[:HAS_DRIVE_FILE]->(f:GoogleDriveFile)
 *   WHERE toLower(f.name) CONTAINS 'board' AND f.kind = 'doc' RETURN f
 *
 * then `f.text()`, `f.indexState()`, `f.index()`. Each runs with the signed-in person's Google
 * access; the text is the same Markdown the search index holds.
 */
import { Entity } from "@embabel/realm-types";
import { indexOne, stateOf } from "./lib/drive-index.ts";
import type { Ctx, FileOutcome, StateOfFile } from "./lib/drive-index.ts";
import { fileMeta, indexability, kindOf, render } from "./lib/drive-text.ts";

export class GoogleDriveFile extends Entity {
  protected declare readonly gateway: Ctx;
  declare fileId: string;
  declare name: string;
  declare mimeType: string;
  declare kind: string;
  declare modifiedAt: string;

  /**
   * This file's text as Markdown: a Doc with its headings, a Sheet one section and table per tab,
   * Slides as text. Up to `maxChars` (default 20000, at most 400000); `truncated` says when more
   * exists. Throws, naming the file, for a kind that cannot be read (PDF, Word, images, folders).
   */
  async text(args: { maxChars?: number } = {}): Promise<{ title: string; markdown: string; chars: number; truncated: boolean }> {
    const max = Math.min(400_000, Math.max(1, Math.floor(Number(args?.maxChars ?? 20_000)) || 20_000));
    const meta = await fileMeta(this.gateway, this.driveId());
    const rendered = await render(this.gateway, meta);
    const truncated = rendered.truncated || rendered.markdown.length > max;
    return { title: meta.name ?? this.driveId(), markdown: rendered.markdown.slice(0, max), chars: rendered.chars, truncated };
  }

  /**
   * Whether this file is searchable by meaning: 'indexed' (current), 'stale' (changed in Drive
   * since it was indexed), 'never', or 'unreadable' with the reason; with both versions.
   */
  async indexState(): Promise<StateOfFile> {
    return stateOf(this.gateway, this.driveId());
  }

  /**
   * Index this file now so it is found by meaning and by its words, with the matching passage.
   * Leaves a current file alone ('fresh') unless `force`. Returns the outcome; 'unreadable' and
   * 'failed' carry the reason.
   */
  async index(args: { force?: boolean } = {}): Promise<FileOutcome> {
    return indexOne(this.gateway, this.driveId(), { force: args?.force === true });
  }

  /** Whether this kind of file can be indexed at all, and why not if not. No Drive call. */
  async readable(): Promise<{ readable: boolean; reason?: string }> {
    const able = indexability(kindOf(this.mimeType), this.mimeType);
    return { readable: able.indexable, reason: able.reason };
  }

  private driveId(): string {
    const id = String(this.fileId ?? "").trim();
    if (!id) throw new Error("not a GoogleDriveFile: the object has no fileId; find one with MATCH (me:AssistantUser)-[:HAS_DRIVE_FILE]->(f:GoogleDriveFile) … RETURN f");
    return id;
  }
}

