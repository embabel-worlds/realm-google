/*
 * A Drive file as Markdown: the one rendering both indexing and reading use, so what the search
 * index holds and what an agent reads from a file can never disagree.
 *
 * Markdown, because the documents store chunks on headings: a Doc keeps its own headings, a Sheet
 * becomes one `## <tab>` section per tab, a deck one section per export. A kind Drive cannot turn
 * into text without a converter we do not have yet (PDF, Word, Excel, PowerPoint, images) is
 * refused by name rather than indexed as an export artefact.
 */
import type { Drive_File, GatewayContext } from "../../.embabel/gateway";

export const MIME = {
  doc: "application/vnd.google-apps.document",
  sheet: "application/vnd.google-apps.spreadsheet",
  slides: "application/vnd.google-apps.presentation",
  folder: "application/vnd.google-apps.folder",
  form: "application/vnd.google-apps.form",
  drawing: "application/vnd.google-apps.drawing",
  shortcut: "application/vnd.google-apps.shortcut",
  pdf: "application/pdf",
} as const;

export type Kind =
  | "doc" | "sheet" | "slides" | "folder" | "form" | "drawing" | "pdf" | "word" | "excel"
  | "powerpoint" | "image" | "video" | "audio" | "text" | "archive" | "other";

const WORD = ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
const EXCEL = ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"];
const POWERPOINT = ["application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"];
const ARCHIVE = ["application/zip", "application/x-zip-compressed", "application/x-tar", "application/gzip"];

/** The graph's word for a MIME type: the same mapping as `kind` in producers/drive.yml. */
export function kindOf(mimeType: string | undefined): Kind {
  const m = mimeType ?? "";
  if (m === MIME.doc) return "doc";
  if (m === MIME.sheet) return "sheet";
  if (m === MIME.slides) return "slides";
  if (m === MIME.folder) return "folder";
  if (m === MIME.form) return "form";
  if (m === MIME.drawing) return "drawing";
  if (m === MIME.pdf) return "pdf";
  if (WORD.includes(m)) return "word";
  if (EXCEL.includes(m)) return "excel";
  if (POWERPOINT.includes(m)) return "powerpoint";
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("text/") || m === "application/json") return "text";
  if (ARCHIVE.includes(m)) return "archive";
  return "other";
}

/** The kinds this realm renders as text today. */
export const TEXT_KINDS: readonly Kind[] = ["doc", "sheet", "slides", "text"];

/** The MIME types behind TEXT_KINDS, for a Drive query that should only list indexable files. */
export const TEXT_MIME_CLAUSE =
  `(mimeType = '${MIME.doc}' or mimeType = '${MIME.sheet}' or mimeType = '${MIME.slides}' ` +
  `or mimeType = 'text/plain' or mimeType = 'text/markdown' or mimeType = 'text/csv')`;

/** Whether [kind] can be rendered, and if not, the reason in words a person can act on. */
export function indexability(kind: Kind, mimeType?: string): { indexable: boolean; reason?: string } {
  if (TEXT_KINDS.includes(kind)) {
    // csv lands under 'excel' in kindOf; plain text under 'text'
    return { indexable: true };
  }
  if (mimeType === "text/csv") return { indexable: true };
  const why: Partial<Record<Kind, string>> = {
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
export const MAX_CHARS = 400_000;
/** Rows rendered per Sheet tab, for the same reason. */
export const MAX_ROWS_PER_TAB = 2_000;

export interface Rendered {
  markdown: string;
  chars: number;
  /** True when MAX_CHARS or MAX_ROWS_PER_TAB left something out; the text says what. */
  truncated: boolean;
}

/** Drive metadata every caller needs; one files.get. */
export const META_FIELDS =
  "id,name,mimeType,modifiedTime,ownedByMe,owners(emailAddress,displayName),webViewLink,trashed,size";

export async function fileMeta(g: GatewayContext, fileId: string): Promise<Drive_File> {
  return g.drive.filesGet({ fileId, fields: META_FIELDS, supportsAllDrives: true });
}

/** Render one file. Throws, naming the file, for a kind that is not readable. */
export async function render(g: GatewayContext, meta: Drive_File): Promise<Rendered> {
  const fileId = meta.id as string;
  const title = meta.name ?? fileId;
  const kind = kindOf(meta.mimeType);
  const able = indexability(kind, meta.mimeType);
  if (!able.indexable) throw new Error(`'${title}' cannot be read as text: ${able.reason}.`);

  if (kind === "doc") return cap(await exportText(g, fileId, ["text/markdown", "text/plain"]), title);
  if (kind === "slides") return cap(`# ${title}\n\n` + (await exportText(g, fileId, ["text/plain"])), title);
  if (kind === "sheet") return renderSheet(g, fileId, title);
  return cap(await downloadText(g, fileId), title);
}

async function exportText(g: GatewayContext, fileId: string, formats: string[]): Promise<string> {
  let last: unknown;
  for (const mimeType of formats) {
    try {
      return asText(await g.drive.filesExport({ fileId, mimeType }));
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

async function downloadText(g: GatewayContext, fileId: string): Promise<string> {
  return asText(await g.drive.filesGet({ fileId, alt: "media", supportsAllDrives: true }));
}

/*
 * Drive's own CSV export covers only the first tab, so a Sheet is read through the Sheets values
 * API: every visible tab, as a `## <tab>` section with its cells as a pipe table. One call per
 * tab, because Worlds passes no repeated query parameter and so `ranges` carries a single range.
 * An OBJECT tab is a chart on its own: it has no cells, and asking for them fails the whole file.
 */
async function renderSheet(g: GatewayContext, fileId: string, title: string): Promise<Rendered> {
  const spreadsheet = await g.sheets.spreadsheetsGet({ spreadsheetId: fileId, fields: "sheets(properties(title,hidden,sheetType))" });
  const tabs = (spreadsheet.sheets ?? [])
    .map((s) => s.properties)
    .filter((p): p is NonNullable<typeof p> => !!p?.title && !p.hidden && p.sheetType !== "OBJECT")
    .map((p) => p.title as string);
  if (tabs.length === 0) return { markdown: `# ${title}\n\n(no visible tabs)`, chars: 0, truncated: false };
  let truncated = false;
  const sections: string[] = [];
  for (const tab of tabs) {
    const batch = await g.sheets.spreadsheetsValuesBatchGet({
      spreadsheetId: fileId,
      ranges: `'${tab.replace(/'/g, "''")}'`,
      valueRenderOption: "FORMATTED_VALUE",
    });
    const out = renderTab(tab, (batch.valueRanges?.[0]?.values ?? []) as unknown[][]);
    truncated ||= out.truncated;
    sections.push(out.text);
  }
  const capped = cap([`# ${title}`, ...sections].join("\n\n"), title);
  return { ...capped, truncated: capped.truncated || truncated };
}

export function renderTab(tab: string, rows: unknown[][]): { text: string; truncated: boolean } {
  const nonEmpty = rows.filter((r) => r.some((v) => String(v ?? "").trim() !== ""));
  if (nonEmpty.length === 0) return { text: `## ${tab}\n\n(empty tab)`, truncated: false };
  const shown = nonEmpty.slice(0, MAX_ROWS_PER_TAB);
  const width = Math.max(...shown.map((r) => r.length));
  const cell = (v: unknown) => String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
  const line = (r: unknown[] = []) => `| ${Array.from({ length: width }, (_, c) => cell(r[c])).join(" | ")} |`;
  const lines = [`## ${tab}`, "", line(shown[0]), `|${" --- |".repeat(width)}`, ...shown.slice(1).map(line)];
  const dropped = nonEmpty.length - shown.length;
  if (dropped > 0) lines.push("", `(${dropped} more rows of '${tab}' are not indexed; open the sheet for them)`);
  return { text: lines.join("\n"), truncated: dropped > 0 };
}

export function cap(text: string, title: string): Rendered {
  // Split and join, not a regular expression: over a megabyte of text that is many times faster in WebAssembly.
  const clean = text.split("\r\n").join("\n").split("\u0000").join("");
  if (clean.length <= MAX_CHARS) return { markdown: clean, chars: clean.length, truncated: false };
  const kept = clean.slice(0, MAX_CHARS);
  return {
    markdown: `${kept}\n\n(The rest of '${title}', ${clean.length - MAX_CHARS} more characters, is not indexed; open the file for it.)`,
    chars: MAX_CHARS,
    truncated: true,
  };
}

function asText(body: unknown): string {
  if (typeof body === "string") return body;
  if (body && typeof body === "object" && typeof (body as { text?: unknown }).text === "string") {
    return (body as { text: string }).text;
  }
  throw new Error(`Drive answered with ${body === null ? "nothing" : typeof body} where text was expected`);
}
