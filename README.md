# realm-google

Google Drive as files you can search, read and index, plus Sheets and Docs through Google's own
APIs.

- **Drive files are Files.** A `GoogleDriveFile` carries `:File`, its path is `drive/<name>`, and it
  fills File's properties, so a question about "my files" reads Drive the way it reads a folder on
  disk. Found by name, kind, owner, folder, date, starred or content, with every filter sent to
  Drive as Drive's own search terms.
- **Indexed for search.** `driveIndex` puts the text of the files you choose into the world's
  documents store (`drive://<id>`, tag `drive`, Drive's modified time as the version), so they are
  found by meaning and by exact words, with the passage that matched, and an unchanged file is
  never exported twice.
- **An app.** `apps/drive.html`: one search box over the index and Drive's own search, recent,
  starred and folders, a reading pane, and the index's state. Opening it indexes the files you
  opened or changed in the last 30 days and those you starred, up to 500, at most every 12 hours
  from one browser.
- **Sheets and Docs** through vendored OpenAPI specs, and a guarded Docs editor (`docsEditor`).

## Why

Google's REST APIs are described by **Discovery Documents**, not
OpenAPI. The community-maintained APIs Guru repository converts the
discovery docs to OpenAPI 3 and publishes them at stable URLs. Those
JSON files are vendored into `apis/` so the pack is self-contained and
doesn't fetch over the network at startup.

The vendored specs have leading namespace prefixes stripped from
operationIds (`sheets.spreadsheets.values.batchUpdate` →
`spreadsheets.values.batchUpdate`) so gateway method names don't
double-prefix once they pass through `apis.yml`'s `name:` field.

`apis/*.json` is written by `scripts/trim-specs.py` from `specs/upstream/`, so change the script, not
its output. Worlds accepts only plain values as query and path parameters, and one file that breaks
this stops the approval of every API here; `tests/apis.test.ts` checks it. That is why `ranges`, which
Google lets a caller repeat, takes a single range: ask once per range.

## Namespace

Three independent gateways:

- `gateway.sheets.<method>(args)`
- `gateway.drive.<method>(args)`
- `gateway.docs.<method>(args)`

Methods are the spec operationId camelCased on dot boundaries
(`spreadsheets.values.batchUpdate` → `spreadsheetsValuesBatchUpdate`).
E.g.:

- `gateway.sheets.spreadsheetsValuesBatchUpdate({ spreadsheetId, body: { ... } })`
- `gateway.drive.filesList({ q: "name contains 'invoice'" })`
- `gateway.docs.documentsBatchUpdate({ documentId, body: { requests: [...] } })`

If a call returns `gateway.X.foo is not a workspace tool`, the error
lists every valid method — pick from it. Never re-send the same call.

See `prompts/examples.md` for usage patterns and the three bundled
skills (`google-sheets-workflows`, `google-drive-workflows`,
`google-docs-workflows`) for the deeper request grammar.

## Auth — OAuth2

End users **never** paste API tokens, never know about client IDs, and
never set environment variables. They click **Authorize** in
Settings → Connected Services. That's it.

This works because the assistant deployment has ONE registered Google
Cloud OAuth client (provider id: `google-workspace`). Every end user
connects their own Google account against that single app — same as
how "Sign in with Google" works on every website.

### Provider id: `google-workspace` (NOT `google`)

The assistant's in-code Gmail/Calendar integration currently uses the
legacy provider id `google`. Sharing the slot would let the two scope
sets (Gmail+Calendar read-only vs. Sheets+Drive+Docs full) clobber
each other in the CredentialStore. So this pack registers under
`google-workspace`. Once the in-code Gmail/Calendar services migrate
to read from this slot, the legacy `google` provider can be retired
(one-time re-consent for existing users).

### For end users

Sign in once: the Drive app offers **Sign in with Google**, and so does **Settings → Keys and
connections**. One consent covers Drive, Docs, Sheets, Gmail and Calendar. When Google later refuses the
sign-in, the app says so and offers **Sign in to Google again**.

### For whoever runs the server (once)

1. In Google Cloud, create an OAuth client (**Web application**). On Google Workspace, set the
   consent screen's user type to **Internal**: no verification, no user cap, no weekly sign-out.
2. Enable the Google Drive, Docs and Sheets APIs on that project.
3. Add this appliance's redirect URI, `<public origin>/api/v1/auth/oauth2/callback`
   (the console shows the exact value under Settings → Keys and connections).
4. Enter the client id and secret for `google-workspace`: for everyone, in the org vault
   (`PUT /api/v1/admin/org-vault/provider/google-workspace`), or for one person under Settings →
   Keys and connections → "Use my own OAuth app", which wins over the vault.

`oauth-apps.yml` files are retired and no longer read.

Token refresh is automatic. End users can disconnect from the same
Settings panel any time.

### Pare back the scopes for read-only deployments

Drop `documents` and replace `drive` with `drive.readonly` in
`apis/apis.yml`'s `scopes:` block (same in all three entries) and in
the Google Cloud OAuth consent screen. Removes write methods'
authorization without changing the pack code.

## Functions

The realm's own functions are TypeScript under `wasm/`, which the host builds to WebAssembly when the
realm is installed. There is no build to run here.

| Called as | Source |
|---|---|
| `gateway.docsEditor.*` | `wasm/docs-editor.ts` |
| `gateway.driveIndex.*` | `wasm/drive-index.ts` |
| the methods of a `GoogleDriveFile` | `wasm/google-drive-file.ts` |
| the methods of a `FileAgreement` | `wasm/file-agreement.ts` |

`wasm/handlers.ts` exports them all. A plain function takes its input first and then the call's
context, with the APIs under `ctx.gateway`; a method finds them under `this.gateway`. Besides files
under `wasm/`, the source imports only `@embabel/realm-types`, which the host provides
(`tests/realm-types.ts` stands in for it here), and the gateway's types from
`.embabel/gateway.d.ts`, which are used for type checking only. The realm's types are declared in
`types/`.

When a Google call fails inside a function, Worlds gives a short code, without Google's own message:
`api-status` when Google answered with an error (no such file or no access, for example), and
`api-network` or `api-call-deadline` when no answer came. A write that fails after it was sent is
`api-write-outcome-unknown`: read the document again before retrying, because Google may have applied it.

`dist/manifest.json` is written by hand and lists every function with the description and the schemas
a caller sees. To add one, write it, export it from `wasm/handlers.ts` and list it there:
`tests/manifest.test.ts` fails when the two differ.

    npm install    # TypeScript and vitest, for the tests only
    npm run typecheck
    npm test

## What's covered

| Service | Operations exposed | What it lets you do |
|---|---|---|
| `sheets` | `spreadsheets.create / get / batchUpdate`, `values.get / batchGet / update / batchUpdate / append / clear` | Create spreadsheets, read/write ranges, append rows, modify structure (sheets, formatting, formulas) |
| `drive` | `files.list / get / create / update / copy / export`, `permissions.list / create` | Find files by query, read/write contents, export Google-native to PDF/DOCX/XLSX, share |
| `docs` | `documents.create / get / batchUpdate` | Create docs, read structured content, batch-edit (insert/replace text, formatting, tables) |

Total: ~20 operations. Comments, revisions, change-watching, shared
drives, and developer metadata are out of scope for v1 — add them
when a concrete workflow needs them.

## What's NOT in this pack

- **Gmail / Calendar** — handled in-code by the assistant repo's
  `integration/google/` services (signal contributors depend on the
  structured shapes). Will eventually migrate to the
  `google-workspace` provider but stays in-code for now.
- **Drive `comments`, `revisions`, `changes`, `drives` (shared
  drives)** — out of scope for v1.
- **Sheets `developerMetadata`, `getByDataFilter`** — niche,
  out of scope for v1.
- **Slides, Forms, Apps Script, Admin SDK, Workspace Marketplace** —
  separate APIs, separate packs.
