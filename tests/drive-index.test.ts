/*
 * The indexing rules, against a fake gateway: what is exported, what is skipped as current, what is
 * refused by name, how a batch spends its export budget, and what each Drive kind renders as.
 */
import { describe, expect, it, vi } from "vitest";
import { decideState, indexMany, indexOne, workingSetQuery } from "../wasm/lib/drive-index";
import { MAX_CHARS, MIME, cap, indexability, kindOf, render, renderTab } from "../wasm/lib/drive-text";

type Held = Record<string, string>;

/** A gateway over an in-memory Drive and store. `held` maps uri to the version the store holds. */
function fakeCtx(files: Record<string, Record<string, unknown>>, held: Held = {}, exports: Record<string, string> = {}) {
  const ingested: Record<string, unknown>[] = [];
  const ctx = {
    drive: {
      filesGet: vi.fn(async (a: { fileId: string; alt?: string }) => {
        if (a.alt === "media") return exports[a.fileId] ?? "";
        const f = files[a.fileId];
        if (!f) throw new Error(`File not found: ${a.fileId}`);
        return f;
      }),
      filesExport: vi.fn(async (a: { fileId: string; mimeType: string }) => {
        const body = exports[`${a.fileId}:${a.mimeType}`];
        if (body === undefined) throw new Error(`export ${a.mimeType} not supported`);
        return body;
      }),
      filesList: vi.fn(),
    },
    sheets: {
      spreadsheetsGet: vi.fn(async () => ({ sheets: [{ properties: { title: "Q1" } }, { properties: { title: "Hidden", hidden: true } }, { properties: { title: "Q2" } }] })),
      spreadsheetsValuesBatchGet: vi.fn(async (a: { ranges: string }) => ({ valueRanges: [{ values: [["Region", "Sales"], a.ranges === "'Q1'" ? ["North", "10"] : ["South", "7|8"]] }] })),
    },
    ingest: {
      document: vi.fn(async (a: Record<string, unknown>) => { ingested.push(a); return { status: "ingested" }; }),
      status: vi.fn(async ({ uri }: { uri: string }) => (uri in held ? { exists: true, sourceModifiedAt: held[uri], ingestedAt: "2026-12-01T00:00:00Z" } : { exists: false })),
    },
  };
  return { ctx: ctx as never, ingested, raw: ctx };
}

const doc = (id: string, v = "2026-12-01T10:00:00.000Z", extra: Record<string, unknown> = {}) =>
  ({ id, name: `Doc ${id}`, mimeType: MIME.doc, modifiedTime: v, ownedByMe: true, ...extra });

describe("kinds", () => {
  it("names every Drive kind in plain words, as the producers' compute does", () => {
    expect(kindOf(MIME.doc)).toBe("doc");
    expect(kindOf(MIME.sheet)).toBe("sheet");
    expect(kindOf(MIME.slides)).toBe("slides");
    expect(kindOf(MIME.folder)).toBe("folder");
    expect(kindOf("application/pdf")).toBe("pdf");
    expect(kindOf("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("word");
    expect(kindOf("text/csv")).toBe("excel");
    expect(kindOf("image/png")).toBe("image");
    expect(kindOf("text/markdown")).toBe("text");
    expect(kindOf(undefined)).toBe("other");
  });

  it("reads Docs, Sheets, Slides, text and CSV, and refuses the rest by name", () => {
    for (const k of ["doc", "sheet", "slides", "text"] as const) expect(indexability(k).indexable).toBe(true);
    expect(indexability("excel", "text/csv").indexable).toBe(true);
    expect(indexability("pdf")).toEqual({ indexable: false, reason: "PDF text extraction is not available yet" });
    expect(indexability("folder").reason).toMatch(/index the files inside it/);
  });
});

describe("rendering", () => {
  it("exports a Doc as Markdown, falling back to plain text", async () => {
    const { ctx } = fakeCtx({}, {}, { "d1:text/plain": "plain body" });
    const r = await render(ctx, doc("d1"));
    expect(r.markdown).toBe("plain body");
  });

  it("renders each visible Sheet tab as its own section and table, escaping pipes", async () => {
    const { ctx } = fakeCtx({});
    const r = await render(ctx, { id: "s1", name: "Sales", mimeType: MIME.sheet });
    expect(r.markdown).toContain("# Sales");
    expect(r.markdown).toContain("## Q1");
    expect(r.markdown).toContain("## Q2");
    expect(r.markdown).not.toContain("Hidden");
    expect(r.markdown).toContain("| South | 7\\|8 |");
  });

  it("asks for each tab's values in a call of its own, quoting the tab's name", async () => {
    const { ctx, raw } = fakeCtx({});
    raw.sheets.spreadsheetsGet.mockResolvedValue({ sheets: [{ properties: { title: "Q1" } }, { properties: { title: "Tom's | EU" } }] });
    const r = await render(ctx, { id: "s1", name: "Sales", mimeType: MIME.sheet });
    expect(raw.sheets.spreadsheetsValuesBatchGet.mock.calls.map(([a]) => a.ranges)).toEqual(["'Q1'", "'Tom''s | EU'"]);
    expect(r.markdown).toBe("# Sales\n\n## Q1\n\n| Region | Sales |\n| --- | --- |\n| North | 10 |\n\n## Tom's | EU\n\n| Region | Sales |\n| --- | --- |\n| South | 7\\|8 |");
  });

  it("leaves out a chart on a tab of its own, which has no cells to ask for", async () => {
    const { ctx, raw } = fakeCtx({});
    raw.sheets.spreadsheetsGet.mockResolvedValue({ sheets: [{ properties: { title: "Q1", sheetType: "GRID" } }, { properties: { title: "Chart1", sheetType: "OBJECT" } }] } as never);
    const r = await render(ctx, { id: "s1", name: "Sales", mimeType: MIME.sheet });
    expect(raw.sheets.spreadsheetsGet).toHaveBeenCalledWith(expect.objectContaining({ fields: expect.stringContaining("sheetType") }));
    expect(raw.sheets.spreadsheetsValuesBatchGet.mock.calls.map(([a]) => a.ranges)).toEqual(["'Q1'"]);
    expect(r.markdown).not.toContain("Chart1");
  });

  it("downloads a text or CSV file as it is", async () => {
    const { ctx, raw } = fakeCtx({}, {}, { t1: "plain\r\ntext", c1: "a,b\n1,2" });
    expect((await render(ctx, { id: "t1", name: "n.txt", mimeType: "text/plain" })).markdown).toBe("plain\ntext");
    expect((await render(ctx, { id: "c1", name: "n.csv", mimeType: "text/csv" })).markdown).toBe("a,b\n1,2");
    expect(raw.drive.filesGet).toHaveBeenCalledWith(expect.objectContaining({ fileId: "c1", alt: "media" }));
  });

  it("refuses a PDF by name instead of indexing an export artefact", async () => {
    const { ctx } = fakeCtx({});
    await expect(render(ctx, { id: "p1", name: "Contract.pdf", mimeType: "application/pdf" })).rejects.toThrow(/'Contract.pdf' cannot be read as text: PDF/);
  });

  it("says what a capped tab and a capped file leave out", () => {
    const rows = [["h"], ...Array.from({ length: 2_100 }, (_, i) => [String(i)])];
    const tab = renderTab("Big", rows);
    expect(tab.truncated).toBe(true);
    expect(tab.text).toMatch(/101 more rows of 'Big' are not indexed/);
    const long = cap("x".repeat(MAX_CHARS + 5), "Long");
    expect(long.truncated).toBe(true);
    expect(long.markdown).toMatch(/5 more characters, is not indexed/);
  });

  it("drops empty rows so a sparse sheet does not index blank lines", () => {
    expect(renderTab("T", [["a"], [""], [null], ["b"]]).text).toBe("## T\n\n| a |\n| --- |\n| b |");
    expect(renderTab("T", [[""], []]).text).toBe("## T\n\n(empty tab)");
  });

  it("uses plain line ends and drops NUL characters", () => {
    expect(cap("a\r\nb\rc\n\u0000d\r\u0000\n", "T").markdown).toBe("a\nb\rc\nd\r\n");
  });
});

describe("indexing one file", () => {
  it("leaves a file alone when the store holds Drive's version", async () => {
    const { ctx, ingested, raw } = fakeCtx({ d1: doc("d1") }, { "drive://d1": "2026-12-01T10:00:00.000Z" });
    expect((await indexOne(ctx, "d1")).outcome).toBe("fresh");
    expect(ingested).toHaveLength(0);
    expect(raw.drive.filesExport).not.toHaveBeenCalled();
  });

  it("indexes a changed file under drive://<id>, tagged drive, with Drive's version", async () => {
    const { ctx, ingested } = fakeCtx({ d1: doc("d1", "2026-12-02T00:00:00.000Z") }, { "drive://d1": "2026-12-01T10:00:00.000Z" }, { "d1:text/markdown": "# Plan" });
    const out = await indexOne(ctx, "d1");
    expect(out).toMatchObject({ outcome: "indexed", uri: "drive://d1", version: "2026-12-02T00:00:00.000Z", chars: 6 });
    expect(ingested[0]).toEqual({
      content: "# Plan", uri: "drive://d1", title: "Doc d1", sourceKind: "drive",
      sourceModifiedAt: "2026-12-02T00:00:00.000Z", ownerEmail: undefined, tags: ["drive"],
    });
  });

  it("attributes a file shared with the person to its owner", async () => {
    const shared = doc("d2", undefined, { ownedByMe: false, owners: [{ emailAddress: "ana@acme.com" }] });
    const { ctx, ingested } = fakeCtx({ d2: shared }, {}, { "d2:text/markdown": "x" });
    await indexOne(ctx, "d2");
    expect(ingested[0]?.ownerEmail).toBe("ana@acme.com");
  });

  it("reports unreadable, trashed and failed files with the reason, never as success", async () => {
    const { ctx } = fakeCtx({
      p: { id: "p", name: "Scan.pdf", mimeType: "application/pdf", modifiedTime: "v" },
      t: doc("t", "v", { trashed: true }),
      e: doc("e"),
    });
    expect(await indexOne(ctx, "p")).toMatchObject({ outcome: "unreadable", reason: "PDF text extraction is not available yet" });
    expect(await indexOne(ctx, "t")).toMatchObject({ outcome: "trashed" });
    expect(await indexOne(ctx, "e")).toMatchObject({ outcome: "failed", reason: "export text/plain not supported" });
    expect(await indexOne(ctx, "missing")).toMatchObject({ outcome: "failed", reason: "File not found: missing" });
  });
});

describe("indexing many", () => {
  it("checks every file, exports only changed ones, and defers what the budget does not reach", async () => {
    const files = ["a", "b", "c", "d"].map((id) => doc(id));
    const exports = Object.fromEntries(files.map((f) => [`${f.id}:text/markdown`, `# ${f.id}`]));
    const { ctx, ingested } = fakeCtx({}, { "drive://a": "2026-12-01T10:00:00.000Z" }, exports);
    const pdf = { id: "p", name: "x.pdf", mimeType: "application/pdf", modifiedTime: "v" };
    const run = await indexMany(ctx, [...files, pdf], 2);
    expect(run).toMatchObject({ candidates: 5, fresh: 1, indexed: 2, unreadable: 1, deferred: 1, failed: 0 });
    expect(ingested.map((d) => d.uri)).toEqual(["drive://b", "drive://c"]);
  });
});

describe("the working set and the state rule", () => {
  it("asks Drive for readable files opened, changed or starred since the window began", () => {
    const q = workingSetQuery(7, new Date("2026-12-08T12:00:00.123Z"));
    expect(q).toContain("trashed = false");
    expect(q).toContain("modifiedTime > '2026-12-01T12:00:00Z' or viewedByMeTime > '2026-12-01T12:00:00Z' or starred = true");
    expect(q).toContain(`mimeType = '${MIME.doc}'`);
  });

  it("calls a file indexed only when the held version is Drive's", () => {
    expect(decideState({ mimeType: MIME.doc, modifiedTime: "v2" }, { exists: true, sourceModifiedAt: "v2" }).state).toBe("indexed");
    expect(decideState({ mimeType: MIME.doc, modifiedTime: "v2" }, { exists: true, sourceModifiedAt: "v1" }).state).toBe("stale");
    expect(decideState({ mimeType: MIME.doc, modifiedTime: "v2" }, { exists: false }).state).toBe("never");
    expect(decideState({ mimeType: "image/png", modifiedTime: "v" }, { exists: false }).state).toBe("unreadable");
  });
});
