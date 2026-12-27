/*
 * Drive into the documents store: the realm side of EXTERNAL_DOCUMENTS. One file lands under
 * `drive://<id>` with Drive's modifiedTime as its version, so indexing the same file again
 * replaces it, and a file whose held version matches Drive's is not exported at all.
 *
 * What gets indexed is chosen, never the whole Drive (EXTERNAL_DOCUMENTS §7): the files the person
 * opened or changed lately, the ones they starred, the folders they name, and any file asked
 * about. Everything else is still searchable live through Drive's own full-text search.
 */
import type { Drive_File, GatewayContext } from "../../.embabel/gateway";
import { MIME, TEXT_MIME_CLAUSE, fileMeta, indexability, kindOf, render } from "./drive-text.ts";

/** The host's source-neutral ingest surface; the generated gateway types do not include it. */
export interface IngestSurface {
  ingest: {
    document(args: {
      content: string;
      uri: string;
      title: string;
      sourceKind: string;
      sourceModifiedAt?: string;
      ownerEmail?: string;
      tags?: string[];
    }): Promise<unknown>;
    status(args: { uri: string }): Promise<{
      exists: boolean;
      title?: string;
      sourceModifiedAt?: string;
      ingestedAt?: string;
    }>;
  };
}

export type Ctx = GatewayContext & IngestSurface;

export const SOURCE_KIND = "drive";
/** Every indexed Drive file carries this tag, so search can be held to Drive inside the index. */
export const TAGS = ["drive"];
export const uriOf = (fileId: string) => `drive://${fileId}`;

export type Outcome = "indexed" | "fresh" | "unreadable" | "trashed" | "failed";

export interface FileOutcome {
  fileId: string;
  uri: string;
  title: string;
  kind: string;
  outcome: Outcome;
  /** Drive's modifiedTime: the version now held, or the one that would be. */
  version?: string;
  chars?: number;
  truncated?: boolean;
  /** Why a file was not indexed, in words a person can act on. */
  reason?: string;
}

export type IndexState = "indexed" | "stale" | "never" | "unreadable";

export interface StateOfFile {
  fileId: string;
  title: string;
  kind: string;
  state: IndexState;
  /** The version indexed, when there is one. */
  heldVersion?: string;
  /** Drive's current version. */
  liveVersion?: string;
  indexedAt?: string;
  reason?: string;
}

/** The decision a file's held and live versions make, separate from fetching either. */
export function decideState(
  live: Pick<Drive_File, "mimeType" | "modifiedTime">,
  held: { exists: boolean; sourceModifiedAt?: string },
): { state: IndexState; reason?: string } {
  const able = indexability(kindOf(live.mimeType), live.mimeType);
  if (!able.indexable) return { state: "unreadable", reason: able.reason };
  if (!held.exists) return { state: "never" };
  return held.sourceModifiedAt === live.modifiedTime ? { state: "indexed" } : { state: "stale" };
}

export async function stateOf(ctx: Ctx, fileId: string, meta?: Drive_File): Promise<StateOfFile> {
  const live = meta ?? (await fileMeta(ctx, fileId));
  const held = await ctx.ingest.status({ uri: uriOf(fileId) });
  const decided = decideState(live, held);
  return {
    fileId,
    title: live.name ?? fileId,
    kind: kindOf(live.mimeType),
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
export async function indexOne(ctx: Ctx, fileId: string, opts: { force?: boolean; meta?: Drive_File } = {}): Promise<FileOutcome> {
  const uri = uriOf(fileId);
  let meta: Drive_File;
  try {
    meta = opts.meta ?? (await fileMeta(ctx, fileId));
  } catch (e) {
    return { fileId, uri, title: fileId, kind: "other", outcome: "failed", reason: message(e) };
  }
  const base = { fileId, uri, title: meta.name ?? fileId, kind: kindOf(meta.mimeType), version: meta.modifiedTime };
  if (meta.trashed) return { ...base, outcome: "trashed", reason: "the file is in Drive's trash" };
  const able = indexability(base.kind, meta.mimeType);
  if (!able.indexable) return { ...base, outcome: "unreadable", reason: able.reason };
  try {
    if (!opts.force) {
      const held = await ctx.ingest.status({ uri });
      if (held.exists && held.sourceModifiedAt === meta.modifiedTime) return { ...base, outcome: "fresh" };
    }
    const rendered = await render(ctx, meta);
    await ctx.ingest.document({
      content: rendered.markdown,
      uri,
      title: base.title,
      sourceKind: SOURCE_KIND,
      sourceModifiedAt: meta.modifiedTime,
      // a file shared WITH the person belongs to its owner, not to them (EXTERNAL_DOCUMENTS §5)
      ownerEmail: meta.ownedByMe === false ? meta.owners?.[0]?.emailAddress : undefined,
      tags: TAGS,
    });
    return { ...base, outcome: "indexed", chars: rendered.chars, truncated: rendered.truncated };
  } catch (e) {
    return { ...base, outcome: "failed", reason: message(e) };
  }
}

export interface RunSummary {
  /** Files the scope named, before any was checked. */
  candidates: number;
  indexed: number;
  fresh: number;
  unreadable: number;
  failed: number;
  /** Changed files left for the next run because this one reached its export budget. */
  deferred: number;
  /** The files that were indexed, or failed: the ones worth showing. */
  changed: FileOutcome[];
}

/** Index [files] in order, exporting at most [budget]; the rest are counted as deferred. */
export async function indexMany(ctx: Ctx, files: Drive_File[], budget: number, force = false): Promise<RunSummary> {
  const summary: RunSummary = { candidates: files.length, indexed: 0, fresh: 0, unreadable: 0, failed: 0, deferred: 0, changed: [] };
  let exports = 0;
  for (const f of files) {
    const fileId = f.id as string;
    if (!indexability(kindOf(f.mimeType), f.mimeType).indexable) {
      summary.unreadable++;
      continue;
    }
    if (!force) {
      const held = await ctx.ingest.status({ uri: uriOf(fileId) });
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
    if (outcome.outcome === "indexed") summary.indexed++;
    else if (outcome.outcome === "failed") summary.failed++;
    else if (outcome.outcome === "unreadable") summary.unreadable++;
    if (outcome.outcome === "indexed" || outcome.outcome === "failed") summary.changed.push(outcome);
  }
  return summary;
}

const LIST_FIELDS = `files(id,name,mimeType,modifiedTime,ownedByMe,owners(emailAddress)),nextPageToken`;

/** List Drive files matching [q], newest change first, up to [max]. */
export async function list(ctx: Ctx, q: string, max: number, orderBy = "modifiedTime desc"): Promise<Drive_File[]> {
  const out: Drive_File[] = [];
  let pageToken: string | undefined;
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
export function workingSetQuery(days: number, now = new Date()): string {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return `trashed = false and ${TEXT_MIME_CLAUSE} and (modifiedTime > '${since}' or viewedByMeTime > '${since}' or starred = true)`;
}

/** The readable files directly inside [folderId], and with [depth] > 0 inside its subfolders too. */
export async function folderFiles(ctx: Ctx, folderId: string, depth: number, max: number): Promise<Drive_File[]> {
  const found: Drive_File[] = [];
  let level = [folderId];
  for (let d = 0; d <= depth && level.length > 0 && found.length < max; d++) {
    const next: string[] = [];
    for (const parent of level) {
      if (found.length >= max) break;
      const q = `trashed = false and '${escapeQ(parent)}' in parents and (${TEXT_MIME_CLAUSE.slice(1, -1)} or mimeType = '${MIME.folder}')`;
      for (const f of await list(ctx, q, max - found.length, "folder,modifiedTime desc")) {
        if (f.mimeType === MIME.folder) next.push(f.id as string);
        else found.push(f);
      }
    }
    level = next;
  }
  return found.slice(0, max);
}

export const escapeQ = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

function message(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return text.length > 400 ? text.slice(0, 400) + "…" : text;
}
