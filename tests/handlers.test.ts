/**
 * The realm's functions as the host calls them: a plain function with its input first and the gateway
 * under `ctx.gateway`, a type's method on an object with its fields set.
 */
import { describe, expect, it, vi } from "vitest";
import functions, { File_Agreement, Google_Drive_File } from "../wasm/handlers";
import { MIME } from "../wasm/lib/drive-text";
import { entityForTest } from "./realm-types";

const FILE = { id: "d1", name: "Plan", mimeType: MIME.doc, modifiedTime: "2026-12-01T10:00:00.000Z", ownedByMe: true };

function drive() {
  const raw = {
    drive: {
      filesGet: vi.fn(async () => FILE),
      filesExport: vi.fn(async () => "# Plan\n\nBody"),
      filesList: vi.fn(async () => ({ files: [FILE] })),
    },
    ingest: { document: vi.fn(async () => ({ status: "ingested" })), status: vi.fn(async () => ({ exists: false })) },
  };
  return { raw, ctx: { gateway: raw } as never };
}

describe("drive_index", () => {
  it("reads a file through ctx.gateway", async () => {
    const { ctx } = drive();
    expect(await functions.read({ fileId: "d1", maxChars: 6 }, ctx)).toEqual({
      fileId: "d1", title: "Plan", kind: "doc", version: FILE.modifiedTime, markdown: "# Plan", chars: 12, truncated: true,
    });
  });

  it("says whether a file is indexed, and indexes named files", async () => {
    const { ctx, raw } = drive();
    expect(await functions.status({ fileIds: ["d1", "d1"] }, ctx)).toMatchObject([{ fileId: "d1", state: "never" }]);
    expect(raw.ingest.document).not.toHaveBeenCalled();
    expect(await functions.indexFiles({ fileIds: ["d1"] }, ctx)).toMatchObject([{ outcome: "indexed", chars: 12 }]);
    expect(raw.ingest.document).toHaveBeenCalledTimes(1);
  });

  it("syncs with no input and with an empty one, over the last 30 days", async () => {
    for (const input of [undefined, {}]) {
      const { ctx, raw } = drive();
      expect(await functions.sync(input, ctx)).toMatchObject({ candidates: 1, indexed: 1 });
      expect(raw.drive.filesList).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 300 }));
    }
  });

  it("indexes a folder's files", async () => {
    const { ctx, raw } = drive();
    expect(await functions.indexFolder({ folderId: "it's" }, ctx)).toMatchObject({ candidates: 1, indexed: 1 });
    expect(raw.drive.filesList).toHaveBeenCalledWith(expect.objectContaining({ q: expect.stringContaining("'it\\'s' in parents") }));
  });
});

describe("a GoogleDriveFile", () => {
  const file = (gateway: object) => entityForTest(Google_Drive_File, { fileId: "d1", mimeType: MIME.doc }, gateway);

  it("reads, indexes and reports on itself", async () => {
    const { raw } = drive();
    expect(await file(raw).text()).toEqual({ title: "Plan", markdown: "# Plan\n\nBody", chars: 12, truncated: false });
    expect(await file(raw).indexState()).toMatchObject({ fileId: "d1", state: "never" });
    expect(await file(raw).index()).toMatchObject({ outcome: "indexed" });
    expect(await file(raw).readable()).toEqual({ readable: true, reason: undefined });
  });

  it("says so when the object is no Drive file", async () => {
    await expect(entityForTest(Google_Drive_File, {}, {}).text()).rejects.toThrow(/not a GoogleDriveFile/);
  });
});

describe("a FileAgreement", () => {
  const agreement = entityForTest(File_Agreement, {
    counterparty: "Tomas", title: "Deed", executed: "signed", effectiveDate: "2026-06-01", endDate: "2026-12-31",
    hasNonCompete: true, restraintMonths: 12, restraintTerritories: ["Australia"],
  }, {});

  it("answers from its own fields", async () => {
    expect(await agreement.restraint()).toMatchObject({ months: 12, territories: ["Australia"] });
    expect(await agreement.isExecuted()).toBe(true);
    expect(await agreement.isInForce({ on: "2026-07-01" })).toBe(true);
    expect(await agreement.isInForce({ on: "2027-01-01" })).toBe(false);
    expect(await agreement.compareRestraint({ other: { counterparty: "Priya", hasNonCompete: true, restraintMonths: 6 } }))
      .toMatchObject({ longer: "first", monthsDifference: 6 });
    await expect(agreement.compareRestraint({ other: { title: "Lease" } })).rejects.toThrow("Lease has no non-compete");
  });
});
