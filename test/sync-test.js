// Simulation test for plugin.js with a fake Google Tasks API and a fake Super Productivity.
// Run from the repo root: node test/sync-test.js plugin.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const PLUGIN = process.argv[2];
const LIST = 'LIST_a_b'; // contains "_" on purpose
const PROJECT = 'proj1';

function makeEnv({ pushNewTasks = true, since = 1000 } = {}) {
  // ---------- fake Google ----------
  const google = { tasks: new Map(), nextId: 1, offline: false, calls: { POST: 0, DELETE: 0, PATCH: 0 } };
  const gAdd = (title, extra = {}) => {
    const id = `g_${google.nextId++}`; // contains "_" on purpose
    google.tasks.set(id, { id, title, status: 'needsAction', ...extra });
    return id;
  };
  const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  async function fetch(url, opts = {}) {
    const method = opts.method || 'GET';
    if (google.offline) throw new Error('network down');
    if (google.serverError) return resp(500, { error: { code: 500, message: 'backend error' } });
    const u = new URL(url);
    const m = u.pathname.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?$/);
    if (!m) return resp(404, { error: 'not found' });
    const [, list, id] = m;
    if (list !== LIST) return resp(404, {});
    if (method === 'GET') {
      const items = [...google.tasks.values()].filter(t => t.status !== 'completed' && !t.deleted);
      return resp(200, { items: items.map(t => ({ ...t })) });
    }
    if (method === 'POST') {
      google.calls.POST++;
      const body = JSON.parse(opts.body);
      const newId = gAdd(body.title, { notes: body.notes, due: body.due, parent: u.searchParams.get('parent') || undefined });
      return resp(200, { ...google.tasks.get(newId) });
    }
    if (method === 'PATCH') {
      google.calls.PATCH++;
      const t = google.tasks.get(id);
      if (!t) return resp(404, {});
      Object.assign(t, JSON.parse(opts.body));
      return resp(200, { ...t });
    }
    if (method === 'DELETE') {
      google.calls.DELETE++;
      if (!google.tasks.has(id)) return resp(404, {});
      google.tasks.delete(id);
      return resp(204, {});
    }
    return resp(400, {});
  }

  // ---------- fake Super Productivity ----------
  const sp = { tasks: new Map(), nextId: 1, failUpdate: false, now: 5000 };
  const spAdd = (data) => {
    const id = `sp${sp.nextId++}`;
    sp.tasks.set(id, { id, title: data.title, notes: data.notes || '', projectId: data.projectId ?? PROJECT,
      parentId: data.parentId || null, subTaskIds: [], isDone: false, created: data.created ?? sp.now++,
      dueDay: data.dueDay || null, deadlineDay: data.deadlineDay || null, plannedAt: data.plannedAt || null });
    return id;
  };
  const hooks = {};
  const PluginAPI = {
    Hooks: { TASK_COMPLETE: 'taskComplete', TASK_DELETE: 'taskDelete' },
    registerHook: (name, fn) => { hooks[name] = fn; },
    showSnack: () => {},
    getTasks: async () => [...sp.tasks.values()].map(t => ({ ...t })),
    getArchivedTasks: async () => [],
    addTask: async (data) => spAdd({ ...data, created: sp.now++ }),
    updateTask: async (id, changes) => {
      if (sp.failUpdate && changes.title) throw new Error('update failed');
      const t = sp.tasks.get(id); if (t) Object.assign(t, changes);
    },
  };

  const store = {
    google_tasks_sync_config: JSON.stringify({
      clientId: 'cid', clientSecret: 'sec', refreshToken: 'rt', accessToken: 'at', tokenExpiry: Date.now() + 3600e3,
      mappings: [{ googleListId: LIST, spProjectId: PROJECT }], dateSyncField: 'dueDay',
      pushNewTasks, pushNewTasksSince: since,
    }),
  };
  const localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
  };
  const ctx = vm.createContext({
    console: { log() {}, error() {}, warn() {} }, localStorage, fetch, PluginAPI, URLSearchParams, URL,
    window: { addEventListener() {} }, setInterval() {}, setTimeout, Date, JSON, Map, Set, Array, Object, String, Number, Promise, RegExp, Error,
  });
  vm.runInContext(fs.readFileSync(PLUGIN, 'utf8'), ctx);
  const sync = () => ctx.runSync();
  const spTitles = () => [...sp.tasks.values()].map(t => t.title.replace(/[​‌‍]/g, ''));
  const gTitles = () => [...google.tasks.values()].map(t => t.title);
  return { google, gAdd, sp, spAdd, hooks, sync, spTitles, gTitles, store };
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const count = (arr, x) => arr.filter(v => v === x).length;

test('Google task is imported once, repeated syncs make no duplicates', async () => {
  const e = makeEnv();
  e.gAdd('from google');
  for (let i = 0; i < 4; i++) await e.sync();
  assert.strictEqual(count(e.spTitles(), 'from google'), 1);
  assert.strictEqual(e.google.tasks.size, 1);
});

test('New SP task is sent once, repeated syncs make no duplicates either side', async () => {
  const e = makeEnv();
  e.spAdd({ title: 'from sp' });
  for (let i = 0; i < 4; i++) await e.sync();
  assert.strictEqual(count(e.gTitles(), 'from sp'), 1);
  assert.strictEqual(count(e.spTitles(), 'from sp'), 1);
  assert.strictEqual(e.google.calls.POST, 1);
});

test('Task sent this sync is not marked done in the same sync', async () => {
  const e = makeEnv();
  const id = e.spAdd({ title: 'fresh' });
  await e.sync();
  assert.strictEqual(e.sp.tasks.get(id).isDone, false);
  await e.sync();
  assert.strictEqual(e.sp.tasks.get(id).isDone, false);
});

test('Tasks created before the setting was turned on are not sent', async () => {
  const e = makeEnv({ since: 10_000 });
  e.spAdd({ title: 'old task', created: 500 });
  await e.sync();
  assert.strictEqual(e.google.tasks.size, 0);
});

test('Setting off: nothing is sent', async () => {
  const e = makeEnv({ pushNewTasks: false });
  e.spAdd({ title: 'x' });
  await e.sync();
  assert.strictEqual(e.google.tasks.size, 0);
});

test('Retyped title (hidden id lost): no duplicate, link restored', async () => {
  const e = makeEnv();
  const gid = e.gAdd('imported');
  await e.sync();
  const t = [...e.sp.tasks.values()][0];
  t.title = 'imported renamed'; // user retyped, zero-width id gone
  const id2 = e.spAdd({ title: 'sent' });
  await e.sync();
  e.sp.tasks.get(id2).title = 'sent renamed';
  for (let i = 0; i < 3; i++) await e.sync();
  assert.strictEqual(e.sp.tasks.size, 2, 'SP has no duplicates: ' + e.spTitles());
  assert.strictEqual(e.google.tasks.size, 2, 'Google has no duplicates: ' + e.gTitles());
  assert.ok(/[‌​]/.test(t.title), 'hidden id re-added to title');
  assert.ok(e.google.tasks.has(gid));
});

test('Google unreachable / error: nothing marked done, nothing imported', async () => {
  const e = makeEnv();
  e.gAdd('a'); e.gAdd('b');
  await e.sync();
  e.google.offline = true;
  await e.sync();
  e.google.offline = false;
  assert.ok([...e.sp.tasks.values()].every(t => !t.isDone));
  assert.strictEqual(e.sp.tasks.size, 2);
});

test('Google returns an HTTP error: nothing marked done, nothing imported', async () => {
  const e = makeEnv();
  e.gAdd('a'); e.gAdd('b');
  await e.sync();
  e.google.serverError = true;
  await e.sync();
  e.google.serverError = false;
  assert.ok([...e.sp.tasks.values()].every(t => !t.isDone), 'tasks wrongly marked done');
  assert.strictEqual(e.sp.tasks.size, 2);
});

test('Delete in SP deletes in Google and is never re-imported', async () => {
  const e = makeEnv();
  e.gAdd('to delete');
  await e.sync();
  const id = [...e.sp.tasks.keys()][0];
  e.sp.tasks.delete(id);
  await e.hooks.taskDelete({ taskId: id });
  assert.strictEqual(e.google.tasks.size, 0);
  for (let i = 0; i < 3; i++) await e.sync();
  assert.strictEqual(e.sp.tasks.size, 0);
});

test('Delete while offline: retried later, never re-imported meanwhile', async () => {
  const e = makeEnv();
  e.gAdd('offline delete');
  await e.sync();
  const id = [...e.sp.tasks.keys()][0];
  e.sp.tasks.delete(id);
  e.google.offline = true;
  await e.hooks.taskDelete({ taskIds: [id] });
  await e.sync();
  e.google.offline = false;
  await e.sync();
  assert.strictEqual(e.google.tasks.size, 0, 'deleted after reconnect');
  assert.strictEqual(e.sp.tasks.size, 0, 'not re-imported');
});

test('SP task deleted while plugin was not running: not re-imported', async () => {
  const e = makeEnv();
  e.gAdd('gone');
  await e.sync();
  e.sp.tasks.clear(); // deleted without the hook firing
  for (let i = 0; i < 2; i++) await e.sync();
  assert.strictEqual(e.sp.tasks.size, 0);
});

test('Linking fails after upload: next sync does not upload again', async () => {
  const e = makeEnv();
  e.spAdd({ title: 'flaky' });
  e.sp.failUpdate = true;
  await e.sync();
  e.sp.failUpdate = false;
  for (let i = 0; i < 3; i++) await e.sync();
  assert.strictEqual(e.google.calls.POST, 1);
  assert.strictEqual(e.google.tasks.size, 1);
  assert.strictEqual(e.sp.tasks.size, 1);
});

test('Subtask is created under its parent in Google', async () => {
  const e = makeEnv();
  const p = e.spAdd({ title: 'parent' });
  e.spAdd({ title: 'child', parentId: p });
  await e.sync(); await e.sync();
  const g = [...e.google.tasks.values()];
  const gp = g.find(t => t.title === 'parent');
  const gc = g.find(t => t.title === 'child');
  assert.ok(gp && gc);
  assert.strictEqual(gc.parent, gp.id);
  assert.strictEqual(e.google.tasks.size, 2);
  assert.strictEqual(e.sp.tasks.size, 2);
});

test('Complete in SP completes in Google; complete in Google completes in SP', async () => {
  const e = makeEnv();
  const g1 = e.gAdd('done in sp');
  const g2 = e.gAdd('done in google');
  await e.sync();
  const t1 = [...e.sp.tasks.values()].find(t => t.title.startsWith('done in sp'));
  t1.isDone = true;
  await e.hooks.taskComplete({ task: { ...t1 } });
  assert.strictEqual(e.google.tasks.get(g1).status, 'completed');
  e.google.tasks.get(g2).status = 'completed';
  await e.sync();
  const t2 = [...e.sp.tasks.values()].find(t => t.title.startsWith('done in google'));
  assert.strictEqual(t2.isDone, true);
  assert.strictEqual(e.sp.tasks.size, 2);
});

test('Complete in SP after title retyped still completes in Google', async () => {
  const e = makeEnv();
  const g = e.gAdd('rt');
  await e.sync();
  const t = [...e.sp.tasks.values()][0];
  t.title = 'retyped';
  t.isDone = true;
  await e.hooks.taskComplete({ task: { ...t } });
  assert.strictEqual(e.google.tasks.get(g).status, 'completed');
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try { await fn(); console.log('PASS', name); }
    catch (err) { failed++; console.log('FAIL', name, '\n    ', err.message); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
