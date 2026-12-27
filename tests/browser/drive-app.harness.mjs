/*
 * The Drive app in a real browser, against a stubbed world: every view and gateway call the page
 * makes is answered here from fixtures shaped like the live responses, so each feature is driven
 * through its own controls and its rendering asserted. Run against the app as a running appliance
 * serves it (the runtime scripts come from there); only the data calls are stubbed.
 *
 *   APP=http://127.0.0.1:8042/apps/google/drive.html TOKEN=<bearer> node tests/browser/drive-app.harness.mjs
 *
 * Needs Playwright (npm i -D playwright, or point PLAYWRIGHT at an install).
 */
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');

const APP = process.env.APP || 'http://127.0.0.1:8042/apps/google/drive.html';
const FOLDER = 'application/vnd.google-apps.folder';
const DOC = 'application/vnd.google-apps.document';
const SHEET = 'application/vnd.google-apps.spreadsheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/* A small Drive: My Drive > Legal > contracts > executed, with agreements and a duplicate pair. */
const folders = {
  root: { mimeType: FOLDER, id: 'root', name: 'My Drive', parents: [] },
  legal: { mimeType: FOLDER, id: 'legal', name: 'Legal', parents: ['root'] },
  contracts: { mimeType: FOLDER, id: 'contracts', name: 'contracts', parents: ['legal'] },
  executed: { mimeType: FOLDER, id: 'executed', name: 'executed', parents: ['contracts'] },
};
const files = {
  tomasA: { id: 'tomasA', name: 'Tomas Varga Advisor Contract 20260512.docx', mimeType: DOCX, modifiedTime: '2026-05-12T10:00:00Z', size: '48211', parents: ['contracts'], owners: [{ displayName: 'Casey Holt', emailAddress: 'casey@larkspur.example' }], ownedByMe: false, md5Checksum: 'aaa' },
  tomasC: { id: 'tomasC', name: 'Tomas Contractor Services Agreement_01June2026.docx', mimeType: DOCX, modifiedTime: '2026-06-01T10:00:00Z', size: '51000', parents: ['executed'], owners: [{ displayName: 'Casey Holt', emailAddress: 'casey@larkspur.example' }], ownedByMe: false, md5Checksum: 'bbb' },
  plan: { id: 'plan', name: 'Pricing plan', mimeType: DOC, modifiedTime: '2026-12-01T10:00:00Z', parents: ['root'], owners: [{ displayName: 'Morgan Reyes' }], ownedByMe: true },
  sales: { id: 'sales', name: 'Sales', mimeType: SHEET, modifiedTime: '2026-12-02T10:00:00Z', parents: ['root'], owners: [{ displayName: 'Morgan Reyes' }], ownedByMe: true },
  todo: { id: 'todo', name: 'Todo.txt', mimeType: 'text/plain', modifiedTime: '2026-12-03T10:00:00Z', parents: ['root'], owners: [{ displayName: 'Morgan Reyes' }], ownedByMe: true },
  dup1: { id: 'dup1', name: 'scan.pdf', mimeType: 'application/pdf', modifiedTime: '2026-01-01T00:00:00Z', size: '2000000', quotaBytesUsed: '2000000', parents: ['root'], owners: [{ displayName: 'Morgan Reyes' }], ownedByMe: true, md5Checksum: 'zzz' },
  jamesA: { id: 'jamesA', name: 'Board pack.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-01T00:00:00Z', size: '1000', parents: ['root'], owners: [{ displayName: 'James', emailAddress: 'james@acme.example' }], ownedByMe: false, md5Checksum: 'j1' },
  jamesB: { id: 'jamesB', name: 'Roadmap.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-02T00:00:00Z', size: '1000', parents: ['root'], owners: [{ displayName: 'James', emailAddress: 'james.k@beta.example' }], ownedByMe: false, md5Checksum: 'j2' },
  dup2: { id: 'dup2', name: 'scan (1).pdf', mimeType: 'application/pdf', modifiedTime: '2026-01-02T00:00:00Z', size: '2000000', quotaBytesUsed: '2000000', parents: ['legal'], owners: [{ displayName: 'Morgan Reyes' }], ownedByMe: true, md5Checksum: 'zzz' },
};
const byId = { ...folders, ...files };

/* A file the index finds only because it is the nearest to anything: a neighbour, not a match. Its
   passage is stored with a heading made of its own first words, as a file without headings is. */
const GARDEN = { uri: 'folder://samples/notes/Garden plan.txt', store: 'folder', path: 'samples/notes/Garden plan.txt', title: 'Garden plan.txt',
  snippet: 'Plant tomatoes in October. Compost\nPlant tomatoes in October. Compost the beds.', score: 0.55, rank: 3 };

/* "documents with igor": the index holds no file about Igor, so by meaning it offers its nearest
   neighbours, other people's deeds, a little above where it offers nothing at all; Drive finds
   Igor's own agreement by its name. */
const IGOR_NEIGHBOURS = [
  { uri: 'drive://tomasA', store: 'drive', fileId: 'tomasA', title: files.tomasA.name, snippet: 'Advisory Services Agreement dated 12 May 2026', score: 0.66, rank: 1 },
  { uri: 'folder://samples/contracts/Dana.docx', store: 'folder', path: 'samples/contracts/Dana.docx', title: 'Dana.docx', snippet: 'Contractor Services Agreement made on 10 January 2026', score: 0.63, rank: 2 },
];
const IGOR = { uri: 'drive://igor', store: 'drive', fileId: 'igor', title: 'Igor Contractor Services Agreement_01June2026.docx', kind: 'word', mimeType: DOCX, owner: 'Casey Holt', mine: false, modifiedAt: '2026-06-01T10:00:00Z', parentId: 'executed', rank: 1 };
/* Found only by meaning, and faintly, with every word of the search in its name. */
const BUDGET = { uri: 'folder://samples/notes/R&D amp budget.txt', store: 'folder', path: 'samples/notes/R&D amp budget.txt', title: 'R&D amp budget.txt', snippet: 'R&D spends on amp ratings', score: 0.55, rank: 1 };
/* A Mac names a file with a letter and its accent apart. */
const RESUME = { uri: 'folder://samples/notes/resume.txt', store: 'folder', path: 'samples/notes/resume.txt', title: 'R\u00e9sum\u00e9.txt'.normalize('NFD'), snippet: 'Work history', score: 0.55, rank: 1 };
const AUTH_EXPIRED = "PRODUCER_ERROR: A required data source refused the connection. Unavailable: producer 'driveFiles' (fileslist) failed: AUTH_EXPIRED.";
/* The same refusal as Worlds words it when it fails the whole view. */
const VIEW_REFUSED = "A required data source refused the connection, so this could not be answered. Reconnect the integration, then ask again. Unavailable: producer 'driveFiles' (fileslist) failed: AUTH_EXPIRED.";
const viewArgs = [];

const views = {
  FileSearch: (a) => (/igor/.test(a.q || '') ? IGOR_NEIGHBOURS : /expired/.test(a.q || '') ? [] : /amp budget/.test(a.q || '') ? [BUDGET] : /r\u00e9sum\u00e9/.test(a.q || '') ? [RESUME] : /indexdown/.test(a.q || '') ? { error: { code: 'FAILED', message: 'the index is down' } } : /context layer/.test(a.q || '') ? [GARDEN] : [
    { uri: 'drive://tomasA', store: 'drive', fileId: 'tomasA', title: files.tomasA.name, snippet: 'The Advisor shall not compete with the Company for 12 months', score: 0.82, rank: 1 },
    { uri: 'folder://samples/contracts/Dana.docx', store: 'folder', path: 'samples/contracts/Dana.docx', title: 'Dana.docx', snippet: 'will not work for a direct competitor for 6 months', score: 0.7, rank: 2 },
    GARDEN,
  ]),
  FileSearchWords: () => [],
  FileSearchLive: (a) => (a.q === 'igor' ? [IGOR] : /expired/.test(a.q || '') ? { rows: [], warnings: [AUTH_EXPIRED] } : /revoked/.test(a.q || '') ? { error: { code: 'SOURCE_UNAVAILABLE', message: VIEW_REFUSED } } : /context layer|amp budget|r\u00e9sum\u00e9/.test(a.q || '') ? [] : [
    { uri: 'drive://plan', store: 'drive', fileId: 'plan', title: 'Pricing plan', kind: 'doc', mimeType: DOC, owner: 'Morgan Reyes', mine: true, modifiedAt: files.plan.modifiedTime, parentId: 'root', rank: 1 },
    { uri: 'drive://tomasC', store: 'drive', fileId: 'tomasC', title: files.tomasC.name, kind: 'word', mimeType: DOCX, owner: 'Casey Holt', mine: false, modifiedAt: files.tomasC.modifiedTime, sizeBytes: 51000, parentId: 'executed', rank: 2 },
    { uri: 'folder://samples/notes/Pricing thoughts.md', store: 'folder', path: 'samples/notes/Pricing thoughts.md', title: 'Pricing thoughts.md', ext: 'md', lines: 'We think USD 500 per server per month', rank: 3 },
  ]),
  FilesUnder: () => [{ uri: 'folder://samples/contracts/Dana.docx', path: 'samples/contracts/Dana.docx', title: 'Dana.docx', ext: 'docx', sizeBytes: 36000, modifiedAt: '2026-01-10T00:00:00Z' }],
  LocalFolders: () => [{ path: 'samples', title: 'samples', depth: 0, files: 0 }, { path: 'samples/contracts', title: 'contracts', depth: 1, files: 1 }],
  FileClauses: () => [{ category: 'Non-Compete', section: '4', answer: '6 months', text: 'For 6 months after the engagement the Contractor will not work for a direct competitor.' }],
  DriveFolders: () => [{ fileId: 'contracts', title: 'contracts', owner: 'Casey Holt' }],
  DriveFolder: () => [
    { fileId: 'executed', title: 'executed', kind: 'folder' },
    { fileId: 'tomasA', title: files.tomasA.name, kind: 'word', sizeBytes: 48211, modifiedAt: files.tomasA.modifiedTime },
  ],
  DriveRecent: () => [{ fileId: 'plan', title: 'Pricing plan', kind: 'doc', modifiedAt: files.plan.modifiedTime }],
  DriveStarred: () => [],
  Agreements: () => [
    { fileId: 'tomasC', title: files.tomasC.name, kind: 'contractor', counterparty: 'Tomas Varga', governingLaw: 'New South Wales', effectiveDate: '2026-06-01', executed: 'signed', hasNonCompete: true, url: 'https://drive.google.com/open?id=tomasC' },
    { fileId: 'tomasA', title: files.tomasA.name, kind: 'advisor', counterparty: 'Tomas Varga', governingLaw: 'New South Wales', effectiveDate: '2026-05-12', executed: 'unsigned', hasNonCompete: false, url: 'https://drive.google.com/open?id=tomasA' },
  ],
  NonCompetes: () => [{ fileId: 'tomasC', title: files.tomasC.name, counterparty: 'Tomas Varga', nonCompete: '12 months, competing AI agent platforms, worldwide', executed: 'signed', url: 'https://drive.google.com/open?id=tomasC' }],
  ExecutedAgreementsByCounterparty: () => [{ counterparty: 'Tomas Varga', signed: 1, total: 2, latest: '2026-06-01' }],
};

function driveList(q, fields) {
  const all = Object.values(byId).filter((f) => f.id !== 'root');
  let out = all;
  const parent = /'([\w-]+)' in parents/.exec(q || '');
  if (parent) {
    const ids = [...(q.matchAll(/'([\w-]+)' in parents/g))].map((m) => m[1]);
    out = out.filter((f) => (f.parents || []).some((p) => ids.includes(p)));
  }
  if (/mimeType = 'application\/vnd.google-apps.folder'/.test(q) && !/mimeType !=/.test(q)) out = out.filter((f) => f.mimeType === FOLDER);
  if (/mimeType != 'application\/vnd.google-apps.folder'/.test(q)) out = out.filter((f) => f.mimeType !== FOLDER);
  if (/'me' in owners/.test(q)) out = out.filter((f) => f.ownedByMe);
  if (/sharedWithMe = true/.test(q)) out = out.filter((f) => !f.ownedByMe && f.owners).map((f) => ({ ...f, sharingUser: f.owners[0], sharedWithMeTime: f.modifiedTime }));
  const text = /fullText contains '([^']+)'/.exec(q || '');
  if (text) out = out.filter((f) => /tomas/i.test(text[1]) ? /tomas/i.test(f.name) : false);
  return { files: out.map((f) => ({ ...f, mimeType: f.mimeType || FOLDER })) };
}

const askAnswer = { rows: [{ title: files.tomasC.name, counterparty: 'Tomas Varga', effectiveDate: '2026-06-01' }], warnings: [], cypher: 'MATCH (a:DriveAgreement) …' };
const tools = {
  drive_files_get: (a) => {
    if (driveRefused) throw new Error('HTTP 401 from GET https://www.googleapis.com/drive/v3/files/' + a.fileId + ': Invalid Credentials');
    if (a.alt === 'media' && a.fileId === 'todo') return 'Buy stamps';
    if (a.alt === 'media') return { contentType: 'application/pdf', bytes: 3, encoding: 'base64', base64: 'JVBE' };
    const f = byId[a.fileId];
    if (!f) throw new Error('not found');
    return { ...f, mimeType: f.mimeType || FOLDER, webViewLink: 'https://drive.google.com/open?id=' + f.id };
  },
  drive_files_list: (a) => {
    if (disconnected) throw new Error("authorization_required: the 'google-workspace' service isn't connected, so this call can't run.");
    if (driveRefused) throw new Error('HTTP 401 from GET https://www.googleapis.com/drive/v3/files: Invalid Credentials');
    if (emptyDrive) return { files: [] };
    return driveList(a.q, a.fields);
  },
  sheets_spreadsheets_get: () => ({ sheets: [{ properties: { title: 'Q1' } }, { properties: { title: 'Old', hidden: true } }, { properties: { title: 'Chart1', sheetType: 'OBJECT' } }, { properties: { title: "Tom's" } }] }),
  /* A list for `ranges` reaches Google as one value it cannot read. */
  sheets_spreadsheets_values_batchGet: (a) => {
    const rows = { "'Q1'": [['Region', 'Sales'], ['North', '10']], "'Tom''s'": [['Region', 'Sales'], ['South', '7']] }[a.ranges];
    if (!rows) throw new Error('HTTP 400: Unable to parse range: ' + JSON.stringify(a.ranges));
    return { valueRanges: [{ values: rows }] };
  },
  drive_files_export: (a) => (a.fileId === 'plan' ? 'Intro.\nThe pricing plan sets the price at 500 dollars per unit per month.\nMore.' : 'text'),
  ingest_status: (a) => (a.uri === 'folder://samples/contracts/Dana.docx' ? { exists: true, sourceModifiedAt: '2026-01-10T00:00:00Z' } : { exists: false }),
  ingest_document: () => ({ status: 'ingested', text: 'x'.repeat(10) }),
  kg_ask: () => { if (driveRefused) throw new Error('SOURCE_UNAVAILABLE: this could not be answered, because a source it reads did not answer (' + AUTH_EXPIRED.split('Unavailable: ')[1] + ')'); return askAnswer; },
  ai_complete: () => ({ text: 'The most recent contract with Tomas Varga is the Contractor Services Agreement of 1 June 2026.', truncated: false }),
  ai_classify: (a) => [{ index: 0, category: /notes/.test(a.items[0]) ? 'topic' : 'question', reason: 'stub' }],
  repository_create_entry: () => ({ id: 'e1' }),
};

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, extraHTTPHeaders: process.env.TOKEN ? { Authorization: 'Bearer ' + process.env.TOKEN } : {} });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
const calls = [];
const toolArgs = [];
let slowIngest = false;
let slowViews = false;
let driveRefused = false;
let sessionEnded = false;
let disconnected = false;
let emptyDrive = false;
/* Calls to a tool wait while it is held, so two runs can be made to overlap. */
const holds = {};
function hold(name) {
  let free;
  holds[name] = new Promise((res) => { free = res; });
  return () => { delete holds[name]; free(); };
}

await page.route('**/api/v1/auth/oauth2/providers', (r) => r.fulfill({ json: [{ name: 'google-workspace', status: 'connected', accounts: [{ accountId: '1', displayName: 'morgan@larkspur.example' }] }] }));
await page.route('**/api/v1/documents?tag=file', (r) => r.fulfill({ json: { documents: [{ uri: 'drive://tomasA', title: files.tomasA.name, sourceModifiedAt: files.tomasA.modifiedTime, ingestedAt: '2026-12-05T00:00:00Z', chunks: 9 }], totalChunks: 9 } }));
await page.route(/\/api\/v1\/views\/([^/]+)\/invoke/, async (r) => {
  const name = decodeURIComponent(/\/views\/([^/]+)\/invoke/.exec(r.request().url())[1]);
  calls.push('view:' + name);
  const f = views[name];
  const envelope = (extra) => ({ executionId: 'exec_stub', operationId: name, contractVersion: '1', outputType: 'rows', warnings: [], error: null,
    columnSources: {}, metrics: { durationMs: 1, externalCalls: 0, semanticCalls: 0, cacheHit: false }, ...extra });
  if (!f) return r.fulfill({ json: envelope({ status: 'FAILED', outcome: 'FAILED', data: [], error: { code: 'NO_STUB', message: 'no stub for ' + name } }) });
  const body = JSON.parse(r.request().postData() || '{}');
  viewArgs.push({ name, args: body.args || body.params || {} });
  if (slowViews) await new Promise((res) => setTimeout(res, 600));
  const out = f(body.args || body.params || {});
  if (out.error) return r.fulfill({ json: envelope({ status: 'FAILED', outcome: 'SOURCE_UNAVAILABLE', data: null, error: out.error }) });
  const data = Array.isArray(out) ? out : out.rows;
  return r.fulfill({ json: envelope({ status: 'SUCCEEDED', outcome: data.length ? 'OK' : 'EMPTY', data, warnings: Array.isArray(out) ? [] : out.warnings }) });
});
await page.route(/\/api\/v1\/tools\/([^/?]+)$/, async (r) => {
  const name = /\/tools\/([^/?]+)$/.exec(r.request().url())[1];
  calls.push('tool:' + name);
  toolArgs.push({ name, args: JSON.parse(r.request().postData() || '{}') });
  const f = tools[name];
  if (!f) return r.fulfill({ status: 404, body: 'no stub for ' + name });
  if ((name === 'ingest_document' || name === 'ingest_status') && slowIngest) await new Promise((res) => setTimeout(res, 1500));
  await holds[name];
  if (sessionEnded) return r.fulfill({ status: 401, body: '' });
  try { return r.fulfill({ json: { result: f(JSON.parse(r.request().postData() || '{}')) } }); } catch (e) { return r.fulfill({ status: 500, body: e.message }); }
});

/* The index's own reading of a local file, section by section, for its preview. */
await page.route(/\/api\/v1\/documents\/outline/, (r) => r.fulfill({ json: { uri: 'folder://samples/contracts/Dana.docx', title: 'Dana.docx', sections: [
  { id: 's0', title: 'Contractor Services Agreement', ordinal: 0, depth: 1, hasText: true }, { id: 's1', title: 'Restraint', ordinal: 1, depth: 2, hasText: true }], message: null } }));
await page.route(/\/api\/v1\/documents\/sections/, (r) => {
  const ordinal = new URL(r.request().url()).searchParams.get('ordinal');
  return r.fulfill({ json: { uri: 'folder://samples/contracts/Dana.docx', section: {}, text: ordinal === '0' ? 'Made on 10 January 2026 between Larkspur Systems Pty Ltd and Dana Whitlock.' : 'For 6 months after the engagement the Contractor will not work for a direct competitor.' } });
});

await page.goto(APP);
await page.waitForSelector('#q', { timeout: 20000 });

/* Search: merged hits, a path on each, a passage from the index and an extract from the live file */
await page.fill('#q', 'pricing tomas');
await page.press('#q', 'Enter');
await page.waitForFunction(() => document.querySelectorAll('#resultList .row').length >= 3, null, { timeout: 15000 }).catch(async () => {
  console.log('DEBUG0 main:', (await page.locator('main').innerText()).slice(0, 800));
  console.log('DEBUG0 calls:', calls.join(' '));
  console.log('DEBUG0 errors:', errors.join(' | '));
});
await page.waitForFunction(() => document.querySelectorAll('#resultList .path').length >= 3, null, { timeout: 15000 }).catch(async () => {
  console.log('DEBUG list:', await page.locator('#resultList').innerHTML().then((h) => h.slice(0, 1500)));
  console.log('DEBUG calls:', calls.join(' '));
  console.log('DEBUG errors:', errors.join(' | '));
});
const titles = await page.locator('#resultList .row .title').allTextContents();
check('search merges every store\'s lanes, one row per file', titles.length === 6 && new Set(titles).size === 6, titles.join(' | '));
const listTags = await page.locator('#resultList').innerText();
check('each hit says where it lives', /your folders/.test(listTags) && /Drive/.test(listTags));
check('a local file shows its folder path', /samples\s*›\s*contracts/.test(listTags));
check('a live local hit shows its matching lines', /500 per server/.test(listTags));
check('each hit says why it is there', /similar in meaning 0\.82/.test(listTags) && /Drive search/.test(listTags), listTags.slice(0, 400));
check('the search box asks no model', !calls.includes('tool:ai_classify') && !calls.includes('tool:kg_ask'), calls.filter((c) => /ai_|kg_/.test(c)).join(' '));
const paths = await page.locator('#resultList .path').allTextContents();
check('every hit shows its folder path', paths.some((p) => /My Drive\s*›\s*Legal\s*›\s*contracts\s*›\s*executed/.test(p)), paths.join(' / '));
await page.waitForFunction(() => /from the file/.test(document.getElementById('resultList').textContent), null, { timeout: 15000 }).catch(() => {});
const listText = await page.locator('#resultList').innerText();
check('an indexed hit shows the passage that matched', /shall not compete/.test(listText));
check('a live Doc hit gets an extract from the file, words highlighted', /500 dollars per unit/.test(listText) && (await page.locator('#resultList .snippet mark').count()) > 0);

/* Sort and filter */
await page.selectOption('#tkind', 'word');
const wordOnly = await page.locator('#resultList .row .title').allTextContents();
check('filtering by kind keeps only that kind', wordOnly.length >= 2 && wordOnly.every((t) => /docx/.test(t)), wordOnly.join(' | '));
await page.selectOption('#tkind', '');
await page.selectOption('#tsort', 'newest');
const newest = await page.locator('#resultList .row .title').first().textContent();
check('sorting newest first puts the latest change first', /Pricing plan/.test(newest), newest);

/* The heading over files alike only in meaning claims nothing about files filtered out, or never searched. */
const liveSearch = views.FileSearchLive;
for (const [why, live] of [['a filter hides the files that have the words', (q) => liveSearch(q).slice(0, 1)], ['Google refused the search', () => ({ rows: [], warnings: [AUTH_EXPIRED] })]]) {
  views.FileSearchLive = live;
  await page.fill('#q', 'non compete'); await page.press('#q', 'Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('#tkind option')].some((o) => o.value === 'word') && /non compete|0\.82/.test(document.getElementById('resultList').textContent), null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.selectOption('#tkind', 'word');
  const shown = await page.locator('#results').innerText();
  check(`no claim that no file has the words when ${why}`, /Similar in meaning, from the index/.test(shown) && /Advisor/.test(shown) && !/Pricing plan/.test(shown) && !/No file has the words/.test(shown), shown.slice(0, 400));
}
views.FileSearchLive = liveSearch;
await page.fill('#q', 'pricing tomas'); await page.press('#q', 'Enter');
await page.waitForFunction(() => document.querySelectorAll('#resultList .path').length >= 3, null, { timeout: 15000 }).catch(() => {});

/* Saved search */
await page.click('#saveSearch');
check('a search can be saved and shows as a chip', (await page.locator('#saved button.chip').count()) === 1);

/* A path link opens the folder here */
await page.locator('#resultList .path a', { hasText: 'contracts' }).first().click();
await page.waitForSelector('#inq', { timeout: 10000 });
const crumbs = await page.locator('.crumbs').innerText();
check('a folder in a path opens that folder, with the trail above it', /Legal/.test(crumbs) && /contracts/.test(crumbs), crumbs);
await page.waitForFunction(() => /directly inside/.test(document.getElementById('fsize').textContent), null, { timeout: 10000 });
check('a folder says how much is directly inside it', /1 file and 1 folder/.test(await page.locator('#fsize').textContent()), await page.locator('#fsize').textContent());

/* Search inside a folder and its subfolders */
await page.fill('#inq', 'tomas');
await page.press('#inq', 'Enter');
await page.waitForFunction(() => /contain/.test(document.getElementById('lanes').textContent), null, { timeout: 15000 });
const under = await page.locator('#list .row .title').allTextContents();
check('searching a folder finds files in its subfolders too', under.some((t) => /Contractor Services/.test(t)) && under.some((t) => /Advisor/.test(t)), under.join(' | '));

/* Storage: largest files and duplicates */
await page.click('nav button[data-view="storage"]');
await page.waitForFunction(() => /largest take/.test(document.getElementById('large').textContent), null, { timeout: 10000 });
check('storage lists the largest files with their size', /1\.9 MB/.test(await page.locator('#large').innerText()));
await page.click('#findDupes');
await page.waitForFunction(() => /sets of identical files/.test(document.getElementById('dupe').textContent), null, { timeout: 10000 });
check('duplicates are found by checksum and the wasted space said', /1 sets of identical files/.test(await page.locator('#dupe').innerText()) && /1\.9 MB/.test(await page.locator('#dupe').innerText()));

/* People */
await page.click('nav button[data-view="people"]');
await page.waitForSelector('[data-who]', { timeout: 10000 });
const people = await page.locator('[data-who]').allTextContents();
check('shared-with-me is grouped by who shared it', people.some((p) => /Casey Holt\s*2/.test(p)), people.join(' | '));
check('two people with one name stay two people, told apart by email',
  people.some((p) => /James \(james@acme\.example\)\s*1/.test(p)) && people.some((p) => /James \(james\.k@beta\.example\)\s*1/.test(p)), people.join(' | '));

/* Agreements */
await page.click('nav button[data-view="agreements"]');
await page.waitForFunction(() => /Tomas Varga/.test(document.getElementById('acounter').textContent), null, { timeout: 10000 });
check('agreements show who we signed with, the non-competes and the list',
  /1 signed of 2/.test(await page.locator('#acounter').innerText()) && /12 months/.test(await page.locator('#anc').innerText()) && (await page.locator('#aall .row').count()) === 2);

/* A question is typed into the Ask box, under its warning; the answer shows its rows and query */
await page.click('nav button[data-view="search"]');
await page.fill('#q', 'what is the most recent contract with tomas varga?');
await page.press('#q', 'Enter');
await page.waitForTimeout(800);
check('a question typed into search is searched, not answered', !calls.includes('tool:kg_ask') && (await page.locator('#answer').innerText()).trim() === '');
await page.click('#askBox summary');
check('the Ask box warns that answers may not be right, and names Claude', /may not be right/.test(await page.locator('#askBox').innerText()) && /Claude/.test(await page.locator('#askBox').innerText())
  && /\/mcp$/.test(await page.locator('#mcpUrl').innerText()));
await page.fill('#ask', 'what is the most recent contract with tomas varga?');
await page.press('#ask', 'Enter');
await page.waitForFunction(() => /Contractor Services Agreement of 1 June/.test(document.getElementById('answer').textContent), null, { timeout: 15000 });
check('an asked question is answered in words, with rows and the query beside it', (await page.locator('#answer table.ans tr').count()) === 2 && (await page.locator('#answer details pre').count()) === 1);

/* A local file's preview: its index state and its clauses */
await page.fill('#q', 'competitor'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /Dana/.test(document.getElementById('resultList').textContent), null, { timeout: 15000 });
await page.locator('#resultList .row', { hasText: 'Dana' }).first().click();
await page.waitForFunction(() => /indexed|not indexed/.test(document.getElementById('pstate').textContent), null, { timeout: 15000 });
check('a local file previews with its path and index state', /samples\/contracts\/Dana.docx/.test(await page.locator('#preview').innerText()));
await page.waitForFunction(() => /direct competitor/.test(document.getElementById('pdoc').textContent) && /Made on 10 January/.test(document.getElementById('pdoc').textContent), null, { timeout: 10000 }).catch(() => {});
const pdoc = await page.locator('#pdoc').innerText();
check('an indexed local file is read in the preview, section by section', /Made on 10 January 2026/.test(pdoc) && /Restraint/.test(pdoc), pdoc.slice(0, 160));
check("a local file offers its location to copy, since a page cannot open it", (await page.locator('#copyPath').count()) === 1);

/* Scores, and neighbours that are not matches */
await page.fill('#q', 'competitor'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /Dana/.test(document.getElementById('resultList').textContent), null, { timeout: 15000 });
const tags = await page.locator('#resultList .row:not(.weakrow) .tag.meaning').allTextContents();
check('a meaning hit shows its score', tags.some((t) => /0\.82/.test(t)) && tags.some((t) => /0\.70/.test(t)), tags.join(' | '));
check('a faint meaning-only hit is folded away, with a way to show it',
  !(await page.locator('#resultList .row.weakrow').first().isVisible()) && /Show 1 weaker match/.test(await page.locator('.weaktoggle').innerText()));
await page.click('.weaktoggle');
check('the weaker match shows on request, with its score and its passage read once',
  await page.locator('#resultList .row.weakrow').first().isVisible() && /0\.55/.test(await page.locator('#resultList .row.weakrow').first().innerText())
  && (await page.locator('#resultList .row.weakrow .snippet').innerText()).split('Plant tomatoes').length === 2,
  await page.locator('#resultList .row.weakrow').first().innerText());
await page.fill('#q', 'context layer'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /Nothing closely matches/.test(document.getElementById('results').textContent), null, { timeout: 15000 }).catch(() => {});
check('a search with only neighbours says nothing closely matches', /Nothing closely matches “context layer”/.test(await page.locator('#results').innerText()));

/* Typed the way people talk: the framing words are not searched for, and the file named for the
   words leads; meaning-only neighbours beside it are folded away. */
viewArgs.length = 0;
await page.fill('#q', 'documents with igor'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /Igor Contractor/.test(document.getElementById('resultList')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
const sent = (n) => viewArgs.filter((v) => v.name === n).map((v) => v.args.q);
check('the words lanes look for "igor", not the framing words', sent('FileSearchLive').includes('igor') && sent('FileSearchWords').includes('igor') && sent('FileSearch').includes('documents with igor'),
  JSON.stringify(viewArgs));
const igorTitles = await page.locator('#resultList .row:not(.weakrow) .title').allTextContents();
check('the file named for the words comes first, and the neighbours are folded', igorTitles.length === 1 && /Igor Contractor/.test(igorTitles[0])
  && /Show 2 weaker matches/.test(await page.locator('.weaktoggle').innerText()), igorTitles.join(' | '));
check('the page says which words it looked for', /Looking for the words igor/.test(await page.locator('#results').innerText()));

/** Searches for `q` and gives the words the words lanes were asked for. */
async function wordsFor(q) {
  viewArgs.length = 0;
  await page.fill('#q', q); await page.press('#q', 'Enter');
  await page.waitForFunction((n) => document.getElementById('resultList') && document.getElementById('results').textContent && n, true, { timeout: 15000 });
  await page.waitForTimeout(600);
  return sent('FileSearchWords').at(-1);
}
const asked = {};
for (const q of ['"documents with igor"', '“documents with igor”', 'files about "with igor"', 'documents with', '""', 'Verträge mit igor', '契約書']) asked[q] = await wordsFor(q);
check('a quoted phrase is searched whole, without its quotes, and a search of framing words only as typed', JSON.stringify(Object.values(asked)) ===
  JSON.stringify(['documents with igor', 'documents with igor', 'with igor', 'documents with', '""', 'Verträge mit igor', '契約書']), JSON.stringify(asked));
await wordsFor('documents about the pricing');
await page.waitForFunction(() => /from the file/.test(document.getElementById('resultList').textContent), null, { timeout: 15000 }).catch(() => {});
const marked = await page.locator('#resultList mark').allTextContents();
check('only the words searched for are marked in a passage', marked.length > 0 && marked.every((t) => /^pricing$/i.test(t)), marked.join(' | '));
await wordsFor('amp budget');
const budget = await page.locator('#resultList .row').allInnerTexts();
check('a file named for the words is listed once, not folded, when only its meaning was found', budget.length === 1 && /name matches/.test(budget[0]) && (await page.locator('.weaktoggle').count()) === 0, budget.join(' || '));
check('marking a word leaves an "&" in the passage whole', /R&D spends on amp ratings/.test(budget[0]), budget[0]);

await wordsFor('r\u00e9sum\u00e9');
check('an accented name matches however its accents are stored', /name matches/.test(await page.locator('#resultList').innerText()), await page.locator('#resultList').innerText());

/* Left before its answer came: the search before it is still there on return, with no failure made of the leaving. */
await wordsFor('igor');
slowViews = true;
await page.fill('#q', 'pricing tomas'); await page.press('#q', 'Enter');
await page.click('nav button[data-view="index"]');
await page.waitForTimeout(1000);
slowViews = false;
await page.click('nav button[data-view="search"]');
check('leaving during a search keeps the results before it', /Igor Contractor/.test(await page.locator('#results').innerText()) && !/Not every lane/.test(await page.locator('#results').innerText()), (await page.locator('#results').innerText()).slice(0, 200));

/* Cleared before its answer came: the late answer is not painted under an empty box. */
slowViews = true;
await page.fill('#q', 'pricing tomas'); await page.press('#q', 'Enter');
await page.fill('#q', ''); await page.press('#q', 'Enter');
await page.waitForTimeout(1500);
slowViews = false;
check('clearing the box drops a search still running', (await page.locator('#results').innerText()).trim() === '', (await page.locator('#results').innerText()).slice(0, 120));

/* Google refused the token: the search says so and offers the sign-in, rather than an empty list. */
await page.fill('#q', 'expired lease'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /sign in again/.test(document.getElementById('results')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
const reauth = page.locator('#results .reauth');
check('a refused Drive token offers the sign-in', (await reauth.count()) === 1 && /Sign in to Google again/.test(await reauth.innerText()),
  (await page.locator('#results').innerText()).slice(0, 300));

const refusedText = await page.locator('#results').innerText();
check('a search Drive did not take part in does not say Drive found nothing', /No file matches “expired lease” in what was searched/.test(refusedText), refusedText.slice(0, 300));

await page.fill('#q', 'revoked lease'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /revoked lease/.test(document.getElementById('results')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
check('a view that failed for it offers the sign-in, beside what the index found', (await page.locator('#results .reauth').count()) === 1 && (await page.locator('#resultList .row').count()) > 0,
  (await page.locator('#results').innerText()).slice(0, 300));

await page.fill('#q', 'indexdown revoked'); await page.press('#q', 'Enter');
await page.waitForFunction(() => /indexdown/.test(document.getElementById('results')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
const bothText = await page.locator('#results').innerText();
check('an index failure is said even when Google refused too', /sign in again/.test(bothText) && /Not every lane answered/.test(bothText) && /the index is down/.test(bothText) && !/AUTH_EXPIRED/.test(bothText), bothText.slice(0, 300));

/* Opening the app indexed the recent working set on its own. */
check('the recent Drive is indexed without asking', toolArgs.some((t) => t.name === 'drive_files_list' && /viewedByMeTime/.test(t.args.q || '')),
  toolArgs.filter((t) => t.name === 'drive_files_list').map((t) => t.args.q).join(' || ').slice(0, 300));

/* Your folders: listed on the Index page, one opens with its files and an index button */
await page.click('nav button[data-view="index"]');
await page.waitForSelector('#localFolders [data-lp]', { timeout: 10000 });
await page.locator('#localFolders [data-lp="samples/contracts"]').click();
await page.waitForSelector('#indexLocal', { timeout: 10000 });
await page.waitForFunction(() => /in this folder and below/.test(document.getElementById('lanes').textContent), null, { timeout: 10000 }).catch(() => {});
check('a local folder lists its files and offers to index them', (await page.locator('#list .row').count()) === 1, await page.locator('#lanes').innerText());

/* Indexing progress follows the person: started on a folder page, seen from Search, reopened on Index */
slowIngest = true;
await page.click('#indexLocal');
await page.click('nav button[data-view="search"]');
await page.waitForFunction(() => /Indexing…/.test(document.getElementById('runbar').textContent), null, { timeout: 5000 }).catch(() => {});
check('a run in progress shows under the menu on another page', await page.locator('#runbar').isVisible() && /Indexing…/.test(await page.locator('#runbar').innerText()) && /of 1/.test(await page.locator('#runbar').innerText()),
  await page.locator('#runbar').innerText());
await page.waitForFunction(() => /Indexing done/.test(document.getElementById('runbar').textContent), null, { timeout: 15000 }).catch(() => {});
slowIngest = false;
check('the strip says when the run is done', /Indexing done/.test(await page.locator('#runbar').innerText()) && /1 of 1/.test(await page.locator('#runbar').innerText()), await page.locator('#runbar').innerText());
await page.click('#runbar');
await page.waitForSelector('#prog', { timeout: 5000 }).catch(() => {});
check('the strip opens the run, with its log, on the Index page', (await page.locator('#prog').count()) === 1 && /(indexed|current)\s+Dana\.docx/.test(await page.locator('#plog').innerText()),
  (await page.locator('#prog').count()) ? await page.locator('#prog').innerText() : 'no panel');
await page.waitForFunction(() => /Drive files you used/.test(document.getElementById('coverage').textContent), null, { timeout: 10000 }).catch(() => {});
check('the Index page says how much of the recent Drive is indexed', /of \d+\s*Drive files you used in the last 30 days are indexed/.test(await page.locator('#coverage').innerText()), await page.locator('#coverage').innerText());

/* A Sheet is read a tab at a time: each visible tab lands as a table of its own. */
const sheetStored = toolArgs.find((t) => t.name === 'ingest_document' && t.args.uri === 'drive://sales');
check('a Sheet is indexed with every visible tab', sheetStored?.args.content === "# Sales\n\n## Q1\n\n| Region | Sales |\n| --- | --- |\n| North | 10 |\n\n## Tom's\n\n| Region | Sales |\n| --- | --- |\n| South | 7 |",
  JSON.stringify(sheetStored?.args.content));

const todoStored = toolArgs.find((t) => t.name === 'ingest_document' && t.args.uri === 'drive://todo');
check('a text file is downloaded as it is, from a shared drive too', todoStored?.args.content === 'Buy stamps'
  && toolArgs.some((t) => t.name === 'drive_files_get' && t.args.fileId === 'todo' && t.args.alt === 'media' && t.args.supportsAllDrives === true), JSON.stringify(todoStored?.args));

/* The run on opening: once in 12 hours from this browser, and again soon when Google refused it. */
const HOUR = 3600 * 1000;
const syncedAt = () => page.evaluate(() => Number(localStorage.getItem('drive.autoSyncAt')));
/** Opens the app again, the last sync set `hoursAgo` when given, and says whether it listed the recent files. */
async function reopened(hoursAgo) {
  if (hoursAgo !== undefined) await page.evaluate((at) => localStorage.setItem('drive.autoSyncAt', String(at)), Date.now() - hoursAgo * HOUR);
  toolArgs.length = 0;
  await page.goto(APP);
  await page.waitForSelector('#q', { timeout: 20000 });
  await page.waitForTimeout(1000);
  return toolArgs.some((t) => t.name === 'drive_files_list' && /viewedByMeTime/.test(t.args.q || ''));
}
check('opening the app again soon does not sync again', !(await reopened()) && !(await reopened(11.9)));
check('opening it more than 12 hours later does', (await reopened(12.1)) && Date.now() - (await syncedAt()) < HOUR);
check('a time kept from a clock since set back does not stop it', await reopened(-48));
slowIngest = true;
await reopened(13);
await page.goto('about:blank');
slowIngest = false;
await page.goto(APP);
await page.waitForSelector('#q', { timeout: 20000 });
toolArgs.length = 0;
await page.waitForTimeout(1000);
check('a sync cut short by closing the page runs again at the next visit', toolArgs.length > 0, String(await syncedAt()));

emptyDrive = true;
await reopened(13);
const emptyStrip = await page.locator('#runbar').innerText();
check('a sync that found nothing to index says so', /Indexing done/.test(emptyStrip) && /No files to index/.test(emptyStrip) && !/…/.test(emptyStrip), emptyStrip);
emptyDrive = false;

/* Two runs at once: the later one has the strip, and the run on opening it replaced is made up for at the next visit. */
const stripText = () => page.locator('#runbar').innerText();
const stripSays = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('runbar').textContent), re.source, { timeout: 10000 }).catch(() => {});
let release = hold('ingest_status');
await reopened(13);
await page.click('#runbar');
await page.click('#stopRun');
release();
await stripSays(/Indexing stopped/);
check('a sync the person stopped waits its 12 hours', /Indexing stopped/.test(await stripText()) && (await syncedAt()) > 0, await stripText());
release = hold('ingest_status');
await reopened(13);
await page.click('#runbar');
await page.click('#sync');
release();
await stripSays(/Indexing done/);
await page.waitForTimeout(300);
const after = await page.locator('#prog').innerText();
check('a sync by hand takes over from the one on opening', /Indexing done/.test(await stripText()) && !/started on its own/.test(after) && /Done:/.test(after) && (await syncedAt()) === 0, after.slice(0, 200));
const releaseList = hold('drive_files_list');
await reopened(13);
await page.click('nav button[data-view="index"]');
await page.locator('#localFolders [data-lp="samples/contracts"]').click();
release = hold('ingest_status');
await page.click('#indexLocal');
driveRefused = true;
releaseList();
await page.waitForFunction(() => !localStorage.getItem('drive.autoSyncAt'), null, { timeout: 5000 }).catch(() => {});
check('a sync refused after another run began leaves that run on the strip', /Indexing…/.test(await stripText()) && /of 1/.test(await stripText()) && (await syncedAt()) === 0, await stripText());
driveRefused = false;
await page.click('#runbar');
await page.waitForFunction(() => /Drive files you used/.test(document.getElementById('coverage').textContent), null, { timeout: 5000 }).catch(() => {});
check('and that run still counts as going', /Drive files you used/.test(await page.locator('#coverage').innerText()) && !/Sync reads the rest/.test(await page.locator('#coverage').innerText()), await page.locator('#coverage').innerText());
driveRefused = true;
release();
await stripSays(/Indexing done/);
check('and that run finishes', /Indexing done/.test(await stripText()) && /1 of 1/.test(await stripText()), await stripText());
const triedRefused = await reopened(13);
const strip = await page.locator('#runbar').innerText();
check('a sync Google refused is not called done', /Nothing was indexed/.test(strip) && /sign in again/.test(strip) && !/done|0 of/i.test(strip), strip);
await page.click('#runbar');
await page.waitForSelector('#prog', { timeout: 5000 }).catch(() => {});
check('the Index page says why, with the sign-in', (await page.locator('#prog .reauth').count()) === 1 && /nothing was indexed/.test(await page.locator('#prog').innerText()), await page.locator('#prog').innerText());
await page.waitForFunction(() => /did not list/.test(document.getElementById('coverage').textContent), null, { timeout: 5000 }).catch(() => {});
check('the Index page counts say it in words, not as an HTTP error', /sign in again/.test(await page.locator('#coverage').innerText()) && !/HTTP/.test(await page.locator('#coverage').innerText()), await page.locator('#coverage').innerText());
await page.locator('#list .row').first().click();
await page.waitForSelector('#preview .reauth', { timeout: 5000 }).catch(() => {});
check('a file Google refuses to give offers the sign-in in its preview', (await page.locator('#preview .reauth').count()) === 1, await page.locator('#preview').innerText());
await page.click('nav button[data-view="people"]');
await page.waitForSelector('main .reauth', { timeout: 5000 }).catch(() => {});
check('the People page offers the sign-in too', (await page.locator('main .reauth').count()) === 1, await page.locator('main').innerText());

/* Indexing one file, refused: the sign-in and the button both stay, and the file opened meanwhile is left alone. */
driveRefused = false;
await page.click('nav button[data-view="recent"]');
await page.locator('#list .row', { hasText: 'Pricing plan' }).click();
await page.waitForSelector('#indexOne', { timeout: 5000 });
driveRefused = true;
const exported = tools.drive_files_export;
tools.drive_files_export = () => { throw new Error('HTTP 401 from GET https://www.googleapis.com/drive/v3/files/plan/export: Invalid Credentials'); };
await page.click('#indexOne');
await page.waitForFunction(() => /not indexed\.|Not indexed/.test(document.getElementById('pstate').textContent), null, { timeout: 5000 }).catch(() => {});
const refusedIndex = await page.locator('#pstate').innerText();
check('indexing a file Google refuses offers the sign-in, and can be pressed again', (await page.locator('#pstate .reauth').count()) === 1 && (await page.locator('#indexOne:enabled').count()) === 1 && !/HTTP/.test(refusedIndex), refusedIndex);
tools.drive_files_export = exported;
driveRefused = false;
for (const [how, fails] of [['done', false], ['failed', true]]) {
  await page.locator('#list .row', { hasText: 'Pricing plan' }).click();
  await page.waitForSelector('#indexOne', { timeout: 5000 });
  release = hold('ingest_document');
  const store = tools.ingest_document;
  if (fails) tools.ingest_document = () => { throw new Error('the store is full'); };
  await page.click('#indexOne');
  await page.click('nav button[data-view="agreements"]');
  await page.locator('#aall .row', { hasText: 'Advisor' }).click();
  await page.waitForFunction(() => /indexed/.test(document.getElementById('pstate')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  const [state, asked] = [await page.locator('#pstate').innerText(), viewArgs.length];
  release();
  await page.waitForTimeout(500);
  check(`a file opened while another is indexed keeps its own state and clauses (${how})`, (await page.locator('#pstate').innerText()) === state && viewArgs.length === asked && (await page.locator('#pclauses .clause').count()) === 0, await page.locator('#preview').innerText());
  tools.ingest_document = store;
  await page.click('nav button[data-view="recent"]');
}
driveRefused = true;
await page.click('nav button[data-view="search"]');
if (!(await page.locator('#ask').isVisible())) await page.click('#askBox summary');
await page.fill('#ask', 'which leases end this year?'); await page.press('#ask', 'Enter');
await page.waitForSelector('#answer .notice.bad', { timeout: 5000 }).catch(() => {});
check('a question Google was refused for offers the sign-in', (await page.locator('#answer .reauth').count()) === 1 && /not a "no"/.test(await page.locator('#answer').innerText()), await page.locator('#answer').innerText());
driveRefused = false;
/* Left within a moment of typing: the search still waiting to start is dropped, and the page opened next still loads. */
for (const [from, box] of [['search', '#q'], ['folders', '#fq']]) {
  await page.click(`nav button[data-view="${from}"]`);
  await page.waitForSelector(box);
  slowViews = true;
  await page.fill(box, 'contracts');
  await page.click('nav button[data-view="recent"]');
  await page.waitForTimeout(1200);
  slowViews = false;
  check(`leaving ${from} right after typing does not stop the next page loading`, /^Pricing plan$/.test((await page.locator('#list .row .title').allInnerTexts()).join()), await page.locator('main').innerText());
}
driveRefused = true;

/* This world's own session ended: signing in to Google would not help. */
sessionEnded = true;
await page.evaluate(() => sessionStorage.setItem('embabel.gateway.reauth', String(Date.now())));
await page.click('nav button[data-view="storage"]');
await page.waitForSelector('#large .notice', { timeout: 5000 }).catch(() => {});
check('an ended Worlds session is not called a Google sign-in', (await page.locator('main .reauth').count()) === 0 && /session expired/.test(await page.locator('#large').innerText()), await page.locator('#large').innerText());
sessionEnded = false;
await page.click('nav button[data-view="search"]');
await page.click('nav button[data-view="storage"]');
await page.waitForSelector('main .reauth', { timeout: 10000 }).catch(() => {});
check('a page Google answers with 401 offers the sign-in too', (await page.locator('main .reauth').count()) >= 1, (await page.locator('main').innerText()).slice(0, 200));
driveRefused = false; disconnected = true;
await page.click('nav button[data-view="search"]');
await page.click('nav button[data-view="storage"]');
await page.waitForSelector('#large .notice', { timeout: 10000 }).catch(() => {});
check('an account disconnected in Settings offers the sign-in', (await page.locator('main .reauth').count()) === 1, await page.locator('#large').innerText());
disconnected = false; driveRefused = true;
let signIn = '';
/* A press that leads nowhere leaves the page as Back from Google does. */
let presses = 0;
const nowhere = (r) => { presses++; return r.fulfill({ status: 204 }); };
await page.route('**/api/v1/auth/oauth2/authorize/**', nowhere);
for (const n of [1, 2]) { await page.locator('main .reauth').first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300); }
check('the sign-in can be pressed again after coming back without it', presses === 2, String(presses));
await page.unroute('**/api/v1/auth/oauth2/authorize/**', nowhere);
await page.route('**/api/v1/auth/oauth2/authorize/**', (r) => { signIn = r.request().url(); return r.fulfill({ contentType: 'text/html', body: 'Google' }); });
await page.locator('main .reauth').first().click();
await page.waitForURL('**/authorize/**', { timeout: 10000 }).catch(() => {});
check('the sign-in comes back to this page', signIn.endsWith('/authorize/google-workspace?returnTo=' + encodeURIComponent(new URL(APP).pathname)), signIn);

/* Framed, as a window of the Worlds desktop shows it: Google opens in a tab, never in the frame. */
await page.route('**/framed', (r) => r.fulfill({ contentType: 'text/html', body: `<iframe src="${new URL(APP).pathname}" style="width:1300px;height:800px"></iframe>` }));
await page.context().route('**/api/v1/auth/oauth2/authorize/**', (r) => r.fulfill({ contentType: 'text/html', body: 'Google' }));
await page.goto(new URL('/framed', APP).href);
const frame = page.frameLocator('iframe');
await frame.locator('nav button[data-view="storage"]').click();
const inFrame = page.frames().find((f) => f.url().endsWith(new URL(APP).pathname));
await inFrame.evaluate(() => { window.realOpen = window.open; window.open = () => null; });
await frame.locator('main .reauth').click();
await frame.locator('main .reauth').click();
check('with no tab to see (a blocked pop-up, or the desktop opening its own browser) both ways on are said once, and the sign-in stays',
  (await frame.locator('main .reauth').innerText()) === 'Sign in to Google again' && (await frame.locator('#large').innerText()).split('in your browser').length === 2 && /allow pop-ups/.test(await frame.locator('#large').innerText()), await frame.locator('#large').innerText());
await inFrame.evaluate(() => { window.open = window.realOpen; });
const popup = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
await frame.locator('main .reauth').click();
const tab = await popup;
check('in a frame the sign-in opens in a tab, and the page stays', /\/authorize\/google-workspace$/.test(tab?.url() || '') && /in your browser/.test(await frame.locator('#large').innerText()), tab?.url());
await tab?.close();
/* Signed in elsewhere, the page was never loaded again: what Google refused before is asked for again. */
const framedSearch = async () => {
  await frame.locator('nav button[data-view="search"]').click();
  await frame.locator('#q').fill('igor'); await frame.locator('#q').press('Enter');
  await page.waitForTimeout(1200);
  return frame.locator('#resultList').innerText();
};
const whileRefused = await framedSearch();
driveRefused = false;
const signedInAgain = await framedSearch();
driveRefused = true;
check('after signing in elsewhere, a search finds the folders Google had refused', !/executed/.test(whileRefused) && /Legal\s*›\s*contracts\s*›\s*executed/.test(signedInAgain), signedInAgain.slice(0, 200));
const notYet = (r) => r.fulfill({ json: [{ name: 'google-workspace', status: 'ready', accounts: [] }] });
await page.route('**/api/v1/auth/oauth2/providers', notYet);
await page.goto(new URL('/framed', APP).href);
const firstPopup = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
await frame.locator('#signin').click();
const firstTab = await firstPopup;
await firstTab?.waitForLoadState().catch(() => {});
check('the first sign-in in a frame opens the same address', /\/authorize\/google-workspace$/.test(firstTab?.url() || ''), firstTab?.url());
await firstTab?.close();
const waitText = await frame.locator('#signwait').innerText();
check('the first sign-in says how to go on, whether or not a tab opened', /in your browser/.test(waitText) && /allow pop-ups/.test(waitText), waitText);
/* Pressed again, as the page suggests, and answered slowly: the app still opens once. */
const again = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
await frame.locator('#signin').click();
await (await again)?.close();
let polls = 0;
const slowlyConnected = async (r) => { const n = ++polls; await new Promise((res) => setTimeout(res, n === 1 ? 5000 : 6000)); return r.fulfill({ json: [{ name: 'google-workspace', status: 'connected', accounts: [] }] }).catch(() => {}); };
await page.route('**/api/v1/auth/oauth2/providers', slowlyConnected);
await frame.locator('#q').waitFor({ timeout: 15000 }).catch(() => {});
await frame.locator('#q').evaluate((el) => { el.dataset.first = '1'; });
await page.waitForTimeout(6000);
check('the app opens once after the first sign-in, however often it was pressed', (await frame.locator('#q[data-first]').count()) === 1 && polls > 1, String(polls));
await page.unroute('**/api/v1/auth/oauth2/providers', slowlyConnected);
await page.unroute('**/api/v1/auth/oauth2/providers', notYet);
driveRefused = false;
check('a sync Google refused is tried again after the sign-in', triedRefused && (await reopened()));
/* Refused only once the files were listed: every file fails, and the run is as unfinished as one refused at the start. */
const media = tools.drive_files_get;
const refuse = () => { throw new Error('HTTP 401 from GET https://www.googleapis.com/drive/v3/files/plan/export: Invalid Credentials'); };
tools.drive_files_get = refuse; tools.drive_files_export = refuse;
await reopened(13);
await page.waitForFunction(() => /Indexing done/.test(document.getElementById('runbar').textContent), null, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(300);
check('a sync refused partway is tried again at the next visit', /failed/.test(await page.locator('#runbar').innerText()) && (await syncedAt()) === 0, await page.locator('#runbar').innerText());
tools.drive_files_get = media; tools.drive_files_export = exported;

/* A window of the desktop is closed by taking its frame away. */
release = hold('ingest_status');
await page.evaluate(() => localStorage.removeItem('drive.autoSyncAt'));
await page.goto(new URL('/framed', APP).href);
await frame.locator('#runbar .rmeta').waitFor({ timeout: 10000 }).catch(() => {});
const syncing = await syncedAt();
await page.evaluate(() => document.querySelector('iframe').remove());
check('closing its window during a sync leaves it for the next visit', syncing > 0 && (await syncedAt()) === 0, String(syncing));
release();
await reopened();

/* Badge, errors */
const badge = await page.locator('#embabel-badge').boundingBox();
check('the Embabel badge is visible', !!badge && badge.y < 900 && (await page.locator('#embabel-badge a').getAttribute('href')) === 'https://worlds.embabel.com');
check('no console errors', errors.length === 0, errors.join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
