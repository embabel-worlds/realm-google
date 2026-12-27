/*
 * The host lets a function call only the operations apis/apis.yml lists, so one it calls and the list
 * leaves out would fail there while every other test here still passed. A write stays listed as one.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import functions from "../wasm/handlers";
import { MIME } from "../wasm/lib/drive-text";
import { buildDoc } from "./fixtures";

const apis = readFileSync(new URL("../apis/apis.yml", import.meta.url), "utf8");

/** The operations one list of an API in apis/apis.yml names, spelled as the gateway spells them. */
function listed(api: string, key: "operation-ids" | "write-operation-ids"): string[] {
  const entry = apis.split(/^- /m).find((text) => text.includes(`\n  name: ${api}\n`)) ?? "";
  const ids = new RegExp(`^  ${key}:\\n((?:    - .*\\n?)+)`, "m").exec(entry)?.[1] ?? "";
  return [...ids.matchAll(/^    - (\S+)/gm)].map(([, id]) => id!.replace(/\.(\w)/g, (_, letter: string) => letter.toUpperCase()));
}

/** Every operation the functions call, as `api.operation`, on a Drive with one Doc, one Sheet and one text file. */
async function called(): Promise<string[]> {
  const kinds: Record<string, string> = { d: MIME.doc, s: MIME.sheet, t: "text/plain" };
  const calls = new Set<string>();
  const answers: Record<string, (args: { fileId: string; alt?: string }) => unknown> = {
    filesList: () => ({ files: [] }),
    filesGet: ({ fileId, alt }) => (alt === "media" ? "text" : { id: fileId, mimeType: kinds[fileId] }),
    filesExport: () => "text",
    spreadsheetsGet: () => ({ sheets: [{ properties: { title: "Q1" } }] }),
    documentsGet: () => buildDoc([{ style: "HEADING_1", text: "Only" }]),
  };
  const api = (name: string) => new Proxy({}, {
    get: (_target, operation) => async (args: { fileId: string }) => {
      calls.add(`${name}.${String(operation)}`);
      return answers[String(operation)]?.(args) ?? {};
    },
  });
  const ctx = { gateway: { docs: api("docs"), drive: api("drive"), sheets: api("sheets") } } as never;
  await functions.sync({}, ctx);
  for (const fileId of Object.keys(kinds)) await functions.read({ fileId }, ctx);
  const plan = await functions.proposeEdits({ documentId: "a", edits: [{ kind: "DeleteSpan", anchor: "idx:1", reason: "drop" }] }, ctx);
  await functions.applyEdits({ documentId: "a", plan, acceptedEditIds: ["e1"] }, ctx);
  return [...calls].sort();
}

describe("apis/apis.yml", () => {
  it("lists every operation the functions call, and the one that writes as a write", async () => {
    const names = ["docs", "drive", "sheets"];
    const reads = names.flatMap((api) => listed(api, "operation-ids").map((id) => `${api}.${id}`));
    const writes = names.flatMap((api) => listed(api, "write-operation-ids").map((id) => `${api}.${id}`));
    const calls = await called();
    expect(calls.filter((call) => writes.includes(call))).toEqual(["docs.documentsBatchUpdate"]);
    expect(calls.filter((call) => !writes.includes(call) && !reads.includes(call))).toEqual([]);
    expect(calls).toHaveLength(7);
  });
});
