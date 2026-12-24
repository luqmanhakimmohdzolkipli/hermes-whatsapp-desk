import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {next,approve} from './planner.mjs';import {settings,defaults,week} from './schedule.mjs';
test('no named account preference, unknown contacts remain blocked',()=>{const src=readFileSync(new URL('ui.jsx',import.meta.url),'utf8');assert.ok(src.includes('const agent = choices.length === 1 ? choices[0] : "";'));assert.ok(src.includes('unknown: "Blocked"'));});
test('unpaired controller in public sources',()=>assert.ok(readFileSync(new URL('runtime.mjs',import.meta.url),'utf8').includes('const controller = "DESK_UNPAIRED_V1"')));
test('schedule needs owner review, keeps independent weekday and weekend hours',async()=>{const changes={windows:[{days:[1,2,3,4,5],from:'19:00',until:'23:00'},{days:[0,6],from:'09:00',until:'22:00'}],duration:240,buffer:60,deposit:20};const rt={d:{account:'example',connection:{policy:{agent:'coach'}}},agents:['coach'],transport:'@desk',ask:async()=>({changes})};const v=await next(rt,[],'Example hours');assert.equal(rt.d.schedule,undefined);assert.throws(()=>approve(rt,v,false));const cfg=approve(rt,v,true);assert.equal(week(cfg)[0].ranges[0].from,'19:00');assert.equal(week(cfg)[6].ranges[0].from,'09:00');assert.equal(settings(defaults).enabled,false)});

import { runInNewContext } from "node:vm";
import { session, replyAgents } from "./runtime.mjs";

// Exercise the actual plain JS context factory without loading React or Desktop.
test("Desk routes only to the pinned companion, never the focused REST gateway", async () => {
  const source = readFileSync(new URL("ui.jsx", import.meta.url), "utf8");
  const factory = source.slice(source.indexOf("function deskContext("), source.indexOf("function App({ ctx })"));
  const window = {}, calls = [], ambient = [];
  const deskContext = runInNewContext(`${factory}
deskContext`, { window, host: {}, owner: () => ({}) });
  const ctx = { rest: (...args) => ambient.push(args) };
  const options = { body: { lease: "private" }, timeoutMs: 500 };
  for (const desktop of [undefined, {}, { api: async () => { throw Error("offline"); } }]) {
    window.hermesDesktop = desktop;
    await assert.rejects(async () => deskContext(ctx).rest("/desk/send", options));
    assert.equal(ambient.length, 0);
  }
  window.hermesDesktop = { api: async req => { calls.push(req); return { deskVersion: 41 }; } };
  await deskContext({}).rest("/desk/send", options);
  assert.deepEqual(structuredClone(calls), [{ connectionId: "local", profile: "default",
    method: "POST", path: "/api/plugins/whatsapp-desk/desk/v41", timeoutMs: 500,
    body: { version: 41, op: "send", payload: options.body } }]);
  assert.equal(ambient.length, 0);
});

const config = (profile = "line", route = "whatsapp") => ({
  profile, route, policy: { agent: "helper", unknown: "Blocked", contacts: [] },
});
function fixture(t) {
  const records = new Map(), calls = [], retained = [];
  const storage = {
    get: (key, fallback) => structuredClone(records.get(key) ?? fallback),
    set: (key, value) => records.set(key, structuredClone(value)),
    remove: key => records.delete(key),
  };
  const host = {
    profileRoutes: async () => ["default", "line", "helper"].map(targetProfile =>
      ({ mode: "local", connectionId: "local", targetProfile })),
    retainProfile: async route => { retained.push(route.targetProfile); throw Error("intercepted"); },
  };
  const ctx = {
    storage, background: true,
    async rest(path, { body }) {
      calls.push(path);
      return { account: body.account, ready: true, auto: body.auto === true, events: [] };
    },
  };
  function open() {
    const rt = session(ctx, host, "business", () => {});
    t.after(() => rt.stop());
    return rt;
  }
  return { open, records, calls, retained, host, ctx };
}

test("saved job and reviewer targets cannot dispatch to default or the transport", async t => {
  const { open, retained } = fixture(t);
  const initial = open();
  initial.d.connection = config();
  initial.d.jobs.push({ agent: "default", manager: "line" });
  initial.save();
  initial.stop();
  const rt = open();
  await rt.start();
  assert.deepEqual(replyAgents(rt), ["helper"]);
  const { agent, manager } = rt.d.jobs[0];
  for (const target of [agent, manager]) {
    await assert.rejects(rt.ask(target, "private"), /Choose an available agent/);
    assert.deepEqual(retained, []);
  }
  await assert.rejects(rt.ask("helper", "private"), /intercepted/);
  assert.deepEqual(retained, ["helper"]);
});

const stay = "stay-business";
for (const cfg of [config("@desk"), config(), config("line", "whatsapp_cloud")]) {
  const route = `${cfg.profile}/${cfg.route}`;
  test(`${route}: reconnect defaults off, including after enabling Auto`, async t => {
    const { open, records, calls } = fixture(t);
    const rt = open();
    await rt.connect(cfg);
    assert.equal(rt.native, true);
    await rt.selectReplyMode("Auto");
    assert.equal(rt.active, true);
    assert.notEqual(records.get(stay)?.on, true);
    rt.stop();
    calls.length = 0;
    await open().start();
    assert.deepEqual(calls, []);
  });
  test(`${route}: reconnect requires opt-in and Disconnect revokes it`, async t => {
    const { open, records, calls } = fixture(t);
    const rt = open();
    await rt.connect(cfg, { reconnect: true });
    assert.equal(records.get(stay).consent, true);
    rt.stop();
    calls.length = 0;
    const resumed = open();
    await resumed.start();
    assert.deepEqual(calls, ["/desk/connect"]);
    assert.equal(resumed.active, false);
    await resumed.disconnect();
    calls.length = 0;
    await open().start();
    assert.deepEqual(calls, []);
  });
}

test("legacy intent cannot restore a listener or Auto without explicit consent", async t => {
  const { open, records, calls } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  await rt.selectReplyMode("Auto");
  rt.stop();
  delete records.get(stay).consent;
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

test("session-only connection invalidates even a replayed stale opt-in", async t => {
  const { open, records, calls } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  const prior = records.get(stay);
  rt.stop();
  const once = open();
  await once.connect(config(), { reconnect: false });
  assert.equal(records.get(stay).on, false);
  once.stop();
  records.set(stay, prior);
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

test("consent revoked during route discovery prevents reconnect dispatch", async t => {
  const { open, records, calls, host } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  rt.stop();
  const routes = host.profileRoutes;
  host.profileRoutes = () => {
    records.get(stay).consent = false;
    return routes();
  };
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

test("turning reconnect off leaves session Auto running but prevents retries and restart", async t => {
  const { open, records, calls, ctx } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  await rt.selectReplyMode("Auto");
  assert.equal(rt.savedMode(), "Auto");
  rt.forget();
  assert.equal(rt.reconnectEnabled, false);
  assert.equal(records.get(stay).on, false);
  const original = ctx.rest;
  let ready = true;
  ctx.rest = async (path, options) => ({ ...await original(path, options), ready, auto: true });
  await rt.poll();
  assert.equal(rt.active, true);
  ready = false;
  await rt.poll();
  assert.equal(rt.native, false);
  assert.equal(rt.reconnecting, false);
  rt.stop();
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

test("a failed session-only attempt also revokes previous reconnect permission", async t => {
  const { open, records, calls } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  rt.stop();
  const once = open();
  const invalid = config();
  invalid.policy.agent = "default";
  await assert.rejects(once.connect(invalid), /Choose available local agents/);
  assert.equal(records.get(stay).on, false);
  once.stop();
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

test("only a matching opted-in policy can resume previously enabled Auto", async t => {
  const { open, calls, records } = fixture(t);
  const rt = open();
  await rt.connect(config(), { reconnect: true });
  await rt.selectReplyMode("Auto");
  rt.stop();
  calls.length = 0;
  const resumed = open();
  await resumed.start();
  assert.deepEqual(calls, ["/desk/connect", "/desk/arm"]);
  assert.equal(resumed.active, true);
  resumed.stop();
  records.get("desk-v1-business").connection.policy.unknown = "Regular";
  calls.length = 0;
  await open().start();
  assert.deepEqual(calls, []);
});

// The test exercises the same staging path used by a local file-enabled agent.
test('Windows upload receipt: spaces, Unicode, drive roots and unrelated paths', async () => {
  const {stagePDF} = await import('./gateway.mjs');
  const base = 'C:\\Users\\Sample User\\café';
  const file = {name:'draft.pdf', data:'data:application/pdf;base64,JVBERi0='};
  const info = {terminal_backend:'local', tools:{files:['read_file','terminal']}};
  const stage = (cwd, path, profile_id) => stagePDF(async (_, {name}) => ({attached:true, uploaded:true, name, path:path+name}), 'test', {...info,cwd,profile_id},file);
  for (const [cwd,path] of [[base,base+'\\.hermes\\attachments\\'],['C:\\','C:\\.hermes\\attachments\\'],[base,base.replaceAll('\\','/')+'/.hermes/attachments/'],['/opt/demo','/opt/demo/.hermes/attachments/']]) {
    const result = await stage(cwd,path);
    assert.match(result.pdf,/^\.hermes\/attachments\/workflow-[a-f0-9-]+\.pdf$/);
    assert.equal(JSON.stringify(result).includes('Sample User'),false);
  }
  const profile = await stage(undefined,base+'\\attachments\\',base);
  assert.match(profile.pdf,/^\$HERMES_HOME\/attachments\//);
  for (const bad of ['D:\\wrong\\',base+'\\..\\.hermes\\attachments\\',base+'\\.hermes\\attachments\\oops',base+'\\.hermes\\attachments\\..\\attachments\\','\\\\other\\folder\\']) await assert.rejects(stage(base,bad), /verify/);
});
