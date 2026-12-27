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

interface Parameter { name: string; in: string; required?: boolean; schema?: { type?: string; enum?: string[] } }
type PathItem = Record<string, { parameters: Parameter[] }>;

const spec = (file: string) =>
  JSON.parse(readFileSync(new URL(`../apis/${file}`, import.meta.url), "utf8")) as { paths: Record<string, PathItem> };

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
  /*
   * Worlds takes a parameter only when it is one plain query or path value, and one file that breaks
   * this stops the approval of every API in the realm. An API's file cannot be loaded here as Worlds
   * loads it, so this checks the rule on every operation.
   */
  it("describes only parameters Worlds accepts", () => {
    const files = [...apis.matchAll(/^- url: (\S+)/gm)].map(([, file]) => file!);
    expect(files).toEqual(["sheets-v4.json", "drive-v3.json", "docs-v1.json"]);
    const refused: string[] = [];
    for (const file of files) {
      for (const [path, item] of Object.entries(spec(file).paths)) {
        for (const [method, { parameters }] of Object.entries(item)) {
          const names = parameters.map((p) => p.name);
          const where = `${file} ${method} ${path}`;
          for (const p of parameters) {
            const plain = ["query", "path"].includes(p.in) && ["string", "integer", "number", "boolean"].includes(p.schema?.type ?? "")
              && (p.in === "query" ? /^[A-Za-z_][\w.-]{0,63}$/ : /^[A-Za-z_][\w-]{0,63}$/).test(p.name) && p.name !== "body";
            if (!plain) refused.push(`${where}: ${p.name}`);
          }
          if (names.length > 64 || new Set(names).size !== names.length) refused.push(`${where}: too many, or one twice`);
          const placeholders = [...path.matchAll(/\{([^{}]*)\}/g)].map(([, name]) => name!).sort();
          const required = parameters.filter((p) => p.in === "path" && p.required).map((p) => p.name).sort();
          if (String(placeholders) !== String(required)) refused.push(`${where}: path parameters`);
        }
      }
    }
    expect(refused).toEqual([]);
  });

  it("lets a file's own bytes be downloaded, which text and CSV files are read by", () => {
    const get = spec("drive-v3.json").paths["/files/{fileId}"]!.get!;
    expect(get.parameters.find((p) => p.name === "alt")!.schema!.enum).toEqual(["json", "media"]);
  });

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
