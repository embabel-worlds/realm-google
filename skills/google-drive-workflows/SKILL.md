---
name: google-drive-workflows
description: Google Drive — finding files by meaning, by their words or by name, kind, owner, folder and date; reading a file's text; keeping Drive indexed for search; and, when nothing higher-level fits, the raw Drive API (query language, export, copy, share). Activate this skill BEFORE any Drive question or call.
---

# Google Drive Workflows

## Start here: Drive is files in the graph, and an index

Most Drive questions are answered without a raw API call. Reach for these first, in this order.

| The question | Use |
|---|---|
| "Find my docs ABOUT X", "where did I write about Y" | view `DriveSearch {q}`: indexed files by meaning, with the passage (`snippet`) |
| "Which files MENTION <name / number / phrase>" | view `DriveSearchWords {q}` (indexed), and `DriveSearchLive {q}` (all of Drive, Drive's own search, no passage) |
| "What changed this week", "what did I open lately" | view `DriveRecent {since}`; `since` is an ISO date-time you compute |
| Starred, folders, what is in a folder | views `DriveStarred`, `DriveFolders {name}`, `DriveFolder {folderId}` |
| Anything by name, kind, owner, date, sharing | Cypher on `(me:AssistantUser)-[:HAS_DRIVE_FILE]->(f:GoogleDriveFile)` with a filter Drive can apply: `toLower(f.name) CONTAINS`, `f.kind = 'doc'`, `f.modifiedAt > '<ISO literal>'`, `f.starred`, `f.ownedByMe` |
| What a file says | `gateway.driveIndex.read({fileId})`, or `f.text()` on a GoogleDriveFile: Markdown, a Sheet one table per tab |
| Make files searchable by meaning | `gateway.driveIndex.indexFiles({fileIds})`, `indexFolder({folderId})`, or `sync({days})` for what the person opened, changed or starred lately |
| Is the answer current | `gateway.driveIndex.status({fileIds})`: indexed, stale (changed in Drive since), never, unreadable |

Rules that keep answers right:

- **A GoogleDriveFile is a File.** It carries `:File`, its `path` is `'drive/<name>'`, and it fills
  File's properties (`name`, `ext`, `url`, `sizeBytes`, `modifiedAt`, `createdAt`). `f.kind` is the
  plain word for its type: doc, sheet, slides, folder, pdf, word, excel, powerpoint, image, text.
- **Never list the whole Drive.** The `HAS_DRIVE_FILE` door refuses a query with no filter Drive can
  apply. Name, kind, dates compared with a string literal, starred and ownership all go to Drive.
- **Meaning search covers indexed files only.** When `DriveSearch` is empty and `DriveSearchLive`
  is not, the files exist but are not indexed: say so and offer to index them, do not answer
  "nothing found". An indexed Document has uri `drive://<fileId>` and tag `drive`.
- **PDF, Word, Excel and PowerPoint text is not read yet.** Drive's own search still finds them;
  say that their content was not read rather than summarising a name.
- **Stale is not wrong, but say it.** If `status` says stale, the index holds an older version:
  index it again before quoting it, or say the quote is from the version of `heldVersion`.
- **`api-status` is not an explanation.** When a Google call fails inside `driveIndex` or a file's
  methods, the error or `reason` is a short code: `api-status` means Google answered with an error
  (no such file or no access, for example), `api-network` or `api-call-deadline` that no answer came.
  Say the file could not be read; do not guess why.

### Every store, one vocabulary

Drive files and the files in the person's own folders are both `File`s (`LocalFile`,
`GoogleDriveFile`): `(me)-[:HAS_FILE]->(f:File)` and `(:Concept)-[:RELEVANT_TO {via:'keyword'}]->(f:File)`
are answered by every store. Each store has the same two layers:

- **live**: metadata, filters and word search, asked of the store now (`FileSearchLive`);
- **indexed**: meaning and exact-word search with passages (`FileSearch`, `FileSearchWords`), over
  Documents tagged `file`, uri `drive://<id>` or `folder://<path>`. Index a local file with
  `gateway.ingest.document({folderPath, uri: 'folder://' + path, tags: ['file','folder'], …})`.

### Agreements and clauses

What a contract says is read once when it is indexed:

- `FileAgreement` holds the document-level facts: parties, counterparty, signed or draft, governing
  law, dates, emails, and the non-compete as fields (`restraintMonths`, `restraintTerritories`,
  `restraintActivity`).
- realm-legal's `Clause` holds each clause verbatim, by its CUAD category (`FileClauses`).

Answer with the views: `NonCompetes`, `AgreementsByLaw {law}`, `AgreementsWith {party}`,
`ExecutedAgreementsByCounterparty`, `AgreementContacts`, `CompareNonCompetes {a, b}`. On a
`FileAgreement` object, `a.restraint()` and `a.compareRestraint({other: b})` give the comparison as
facts with reasons. **When you use `kg.ask` for a file or agreement question, pass
`scope: 'files'`**; without it a word like "documents" routes the question away from the agreements.

The raw API below is for what none of this covers: sharing, copying, export to PDF or Office,
uploads, and moves.

## Namespace

Calls go through `gateway.drive.<method>(args)` from inside
`execute_javascript` or `execute_python`.

| Need | Method |
|---|---|
| Search / list files | `filesList` |
| Get a single file's metadata or content | `filesGet` |
| Create a new file (upload or empty) | `filesCreate` |
| Update metadata or replace content | `filesUpdate` |
| Make a copy | `filesCopy` |
| Convert Google-native file → PDF/DOCX/XLSX/CSV | `filesExport` |
| List sharing on a file | `permissionsList` |
| Add a sharer | `permissionsCreate` |

If a call returns `gateway.drive.foo is not a workspace tool`, the
error lists every valid method — pick from it. Never re-send the same
call.

## Cardinal rules

1. **Search uses the `q` parameter, not flags.** `q` is a string in
   Drive's own query language: `name contains 'invoice' and trashed=false`.
   See the query-language section below.
2. **`fields` controls what comes back.** Default is a sparse subset
   (id, name, mimeType). For anything else — `modifiedTime`, `owners`,
   `webViewLink`, `parents` — pass `fields: "files(id,name,modifiedTime,owners(emailAddress))"`.
   The same applies to single-file `filesGet` (`fields: "id,name,..."`,
   no `files(...)` wrapper).
3. **Google-native files need `filesExport`, not `filesGet`.** Asking
   `filesGet` for the contents of a Google Doc returns metadata, not
   the document body. Use `filesExport` with a target mime type.
4. **`mimeType` on create = the type you want it to be.** To make a
   Google Sheet, pass `mimeType: "application/vnd.google-apps.spreadsheet"`
   on `filesCreate`. To upload a CSV that gets imported as a Sheet,
   create with `mimeType: "application/vnd.google-apps.spreadsheet"`
   and source body `text/csv`.
5. **Permissions are additive.** `permissionsCreate` adds a sharer;
   it doesn't replace existing ones. Repeated calls with the same email
   produce duplicate permission rows.
6. **For analytical questions about a Google Sheet, switch to
   `gateway.sheets.*`, not `filesExport`.** "Average of column B,"
   "count of rows where X," "sum total" — those need structured rows,
   not a CSV blob. `filesExport` is for *delivering* a file (download,
   share, convert). Reading a Sheet to compute over it is a Sheets job;
   exporting to CSV and parsing it is the slow, error-prone path.

## Drive search query language (the `q` parameter)

The most powerful — and most underused — parameter on `filesList`.

| Predicate | Example |
|---|---|
| Name | `name = 'Q2 Forecast'`  /  `name contains 'invoice'` |
| MIME type | `mimeType = 'application/vnd.google-apps.spreadsheet'` |
| Folder membership | `'<folder-id>' in parents` |
| Ownership | `'alice@acme.com' in owners` |
| Sharing | `'bob@acme.com' in writers`  /  `'bob@acme.com' in readers` |
| Trash | `trashed = false` (almost always include this) |
| Time | `modifiedTime > '2026-01-01T00:00:00'`  /  `createdTime` |
| Full-text | `fullText contains 'pricing'` |
| Starred | `starred = true` |
| Combined | `mimeType='...sheet' and 'alice@acme.com' in owners and trashed=false` |

Common Google MIME types:

| Type | mimeType |
|---|---|
| Google Sheet | `application/vnd.google-apps.spreadsheet` |
| Google Doc | `application/vnd.google-apps.document` |
| Google Slides | `application/vnd.google-apps.presentation` |
| Folder | `application/vnd.google-apps.folder` |
| Form | `application/vnd.google-apps.form` |
| Shortcut | `application/vnd.google-apps.shortcut` |

```javascript
const r = await gateway.drive.filesList({
  q: "mimeType='application/vnd.google-apps.spreadsheet' and name contains 'Q2' and trashed=false",
  fields: "files(id, name, modifiedTime, owners(emailAddress), webViewLink), nextPageToken",
  pageSize: 50,
  orderBy: "modifiedTime desc",
});
for (const f of r.files) console.log(f.modifiedTime, f.name, f.webViewLink);
```

## Pagination

```javascript
let pageToken, all = [];
for (let p = 0; p < 5; p++) {                 // hard cap
  const r = await gateway.drive.filesList({
    q: "trashed=false and 'me' in owners",
    fields: "files(id, name, mimeType, modifiedTime), nextPageToken",
    pageSize: 100,
    pageToken,
  });
  all.push(...r.files);
  pageToken = r.nextPageToken;
  if (!pageToken) break;
}
```

## Get file metadata or content

```javascript
const meta = await gateway.drive.filesGet({
  fileId: "abc123",
  fields: "id, name, mimeType, size, owners(emailAddress), webViewLink, parents",
});
```

For **non-Google files** (PDFs, images, plain text uploaded to Drive),
fetch the body with `alt: "media"`:

```javascript
const bytes = await gateway.drive.filesGet({
  fileId: "pdf-id",
  alt: "media",
});
// bytes is the binary body (or text for text/* mime types)
```

For **Google-native files**, use `filesExport` instead.

## Export Google-native files

`filesExport` is for **delivering** a file (download, share, attach,
convert) — not for reading one to compute over. If the user wants an
average / count / sum / lookup from a Google Sheet, switch to
`google-sheets-workflows` and use `gateway.sheets.spreadsheetsValuesGet`
on a range. The Sheets API returns structured rows; CSV export returns
a blob you have to parse, which goes wrong on quoted fields, headerless
sheets, and trailing blanks. Same for Docs: if the user wants you to
*answer questions about* a Doc body, prefer `text/plain` export (cheap),
but if they want to *edit* it, switch to the Docs API.

```javascript
// Doc → PDF (deliverable)
const pdf = await gateway.drive.filesExport({
  fileId: "doc-id",
  mimeType: "application/pdf",
});

// Doc → plain text (for reading the body in-script — small docs only)
const txt = await gateway.drive.filesExport({
  fileId: "doc-id",
  mimeType: "text/plain",
});

// Sheet → XLSX (deliverable; multi-tab unlike CSV which is first tab only)
const xlsx = await gateway.drive.filesExport({
  fileId: "sheet-id",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
});

// Slides → PDF (deliverable)
const slidesPdf = await gateway.drive.filesExport({
  fileId: "slides-id",
  mimeType: "application/pdf",
});
```

For non-text exports the result is binary bytes — pass it on to
`scratch_run` or another binary-aware sink, don't `console.log` it.

## Create files

**Empty Google Sheet inside a specific folder:**

```javascript
const f = await gateway.drive.filesCreate({
  body: {
    name: "Q3 Forecast",
    mimeType: "application/vnd.google-apps.spreadsheet",
    parents: ["folder-id"],
  },
});
console.log(`Created sheet ${f.id}`);
```

**Upload a CSV and convert to Sheet on import:**

```javascript
const csv = "Date,Account,Amount\n2026-05-06,Acme,25000\n";
const f = await gateway.drive.filesCreate({
  body: {
    name: "Imported Forecast",
    mimeType: "application/vnd.google-apps.spreadsheet",       // the desired type
    parents: ["folder-id"],
  },
  // Source mime type (what we're sending) is set on the upload, not the metadata.
  // The OpenAPI shape is split: metadata via `body`, content via `media`/`uploadType`.
  // For text uploads pass content as a string; for binary, base64-encode.
  media: { mimeType: "text/csv", body: csv },
  uploadType: "multipart",
});
```

## Copy and rename

```javascript
const f = await gateway.drive.filesCopy({
  fileId: "template-id",
  body: { name: "Q3 — copy of template", parents: ["folder-id"] },
});
```

## Move (= update parents)

```javascript
await gateway.drive.filesUpdate({
  fileId: "abc123",
  addParents: "new-folder-id",
  removeParents: "old-folder-id",
});
```

## Sharing — list and add

```javascript
const r = await gateway.drive.permissionsList({
  fileId: "abc123",
  fields: "permissions(id, emailAddress, role, type)",
});
for (const p of r.permissions) console.log(p.emailAddress, p.role);

await gateway.drive.permissionsCreate({
  fileId: "abc123",
  sendNotificationEmail: false,                 // true sends Gmail notification with optional message
  body: {
    type: "user",                               // "user" | "group" | "domain" | "anyone"
    role: "writer",                             // "owner" | "writer" | "commenter" | "reader"
    emailAddress: "alice@acme.com",
  },
});
```

For **link sharing**, type=`anyone`:

```javascript
await gateway.drive.permissionsCreate({
  fileId: "abc123",
  body: { type: "anyone", role: "reader" },
});
```

To **transfer ownership**, role=`owner` plus `transferOwnership: true`
(only works inside the same Workspace domain).

## Pitfalls

- **Default `fields` is sparse.** If your script reads `f.modifiedTime`
  and gets `undefined`, you forgot to ask for it.
- **`q` strings need escaping.** Single quote inside a value:
  `q: \`name = '${name.replace(/'/g, \"\\\\'\")}'\``. Don't
  string-interpolate untrusted values without escaping.
- **`'me' in owners` is the literal string `'me'`** — Drive's reserved
  word for the authenticated user. Same for `'me' in writers`,
  `'me' in readers`.
- **Trash is sneaky.** Drive never auto-deletes; "deleted" files sit
  in trash forever unless permanently removed. Always include
  `trashed = false` in queries unless you're explicitly looking in
  trash.
- **`filesExport` only works on Google-native files.** PDFs, images,
  and uploaded Office files use `filesGet` with `alt: "media"`.
- **Permissions don't deduplicate.** Calling `permissionsCreate`
  twice for the same email creates two permission rows. Check via
  `permissionsList` before adding.
- **Rate limits:** ~10,000 queries per 100 sec per user (per
  project). Reasonable, but tight loops over 1k+ files will hit
  it — page in 100s and use `fields` to keep responses small.
