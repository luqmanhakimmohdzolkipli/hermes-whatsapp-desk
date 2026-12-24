// Offline Desktop SDK harness for the published ESM entry, with all outgoing requests blocked.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const modules = (process.env.NODE_PATH || "").split(path.delimiter).filter(Boolean);
const sdk = `export const SIDEBAR_NAV_AREA='sidebar',ROUTES_AREA='routes',PALETTE_AREA='palette';
export const host={notify(){},status:async()=>({gateway_running:false,gateway_platforms:{}}),
 profileRoutes:async()=>[],requestProfile:async()=>{window.attempts++;throw Error('Unexpected agent call')}};`;
const entry = `import plugin from './desktop/plugin.js';import {createRoot} from 'react-dom/client';
window.attempts=0;
const entries=[]; const store=new Map();
import * as x from './src/desk.mjs';
const d=x.desk('sample');d.business={kind:'Car sales',smart:true,items:[{ref:'BLUE',title:'Blue SUV',price:'80000',offer:'Sale',area:'West',status:'Available',attrs:{},fileIds:[]}]};
import {defaults} from './src/schedule.mjs';
d.schedule={...defaults,enabled:true,days:[0,1,2,3,4,5,6],from:'09:00',until:'17:00',duration:30,notice:0,horizon:7,staff:['Ali']};
const c=x.inbound(d,{account:'sample',peer:'buyer',at:Date.now()-5000,text:'Blue SUV please',name:'Demo buyer',key:'1'});c.owner='Ali';
x.save({get:(k,f)=>store.get(k)??f,set:(k,v)=>store.set(k,v)},d);
window.checkBuyer=()=>x.load({get:(k,f)=>store.get(k)??f},'sample').chats[0];
window.checkDeal=()=>x.load({get:(k,f)=>store.get(k)??f},'sample').chats[0].deal;
plugin.register({storage:{get:(k,d)=>store.has(k)?store.get(k):d,set:(k,v)=>store.set(k,v)},
 register:x=>entries.push(x),onDispose:()=>{},rest:()=>{window.attempts++;throw Error('Unexpected REST')}});
const view=entries.find(x=>x.area==='routes');
if(!entries.some(x=>x.area==='sidebar' && x.data.path===view.data.path))throw Error('Missing navigation');
createRoot(document.getElementById('root')).render(view.render());`;
(async () => {
  const result = await require("esbuild").build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: "js" },
    bundle: true,
    write: false,
    format: "iife",
    nodePaths: modules,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "sdk",
        setup(b) {
          b.onResolve({ filter: /^@hermes\/plugin-sdk$/ }, () => ({
            path: "sdk",
            namespace: "test",
          }));
          b.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: sdk }));
        },
      },
    ],
  });
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1320, height: 890 } });
    p.setDefaultTimeout(6000);
    if (process.env.TEST_WINDOWS)
      await p.addInitScript(() => Object.defineProperty(navigator, "platform", { value: "Win32" }));
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    await p.route("**/*", (r) =>
      r.request().url() === "http://localhost:34567/"
        ? r.fulfill({
            contentType: "text/html",
            body: '<!doctype html><meta charset=utf-8><body style="margin:0"><div id="root" style="height:100vh"></div></body>',
          })
        : r.abort(),
    );
    await p.goto("http://localhost:34567/");
    await p.addScriptTag({ content: result.outputFiles[0].text });
    const button = (name) => p.getByRole("button", { name, exact: true }).first(),
      click = (name) => button(name).click(),
      see = (text) => p.getByText(text, { exact: true }).first().waitFor();
    const field = (name) => p.getByLabel(name, { exact: true }).first();
    await click("Try sample inbox");
    await click("Bookings");
    await field("Choose customer").selectOption("buyer");
    await field("Test drive vehicle").selectOption("BLUE");
    await click("Find times");
    await field("Available times").selectOption({ index: 1 });
    await click("Hold slot");
    await field("Package total (RM)").fill("0");
    p.once("dialog", async (dialog) => {
      assert.match(dialog.message(), /Free test drive/);
      await dialog.accept();
    });
    await click("Confirm free test drive");
    await p.waitForFunction(() => window.checkBuyer()?.bookings?.[0]?.sync === "Verified");
    const customer = await p.evaluate(() => window.checkBuyer());
    assert.equal(customer.bookings[0].unit, "BLUE");
    assert(!customer.sales?.length);
    await click("Pipeline");
    await see("Car sales");
    await click("Demo buyer");
    await click("Vehicle deal");
    await field("Vehicle listing").selectOption("BLUE");
    await field("Purchase method").selectOption("Finance");
    const confirm = async (name) => {
      await field("I verified this step").check();
      await click(name);
    };
    await confirm("Save approved quote");
    await field("Income evidence").waitFor();
    const deal = () => p.evaluate(() => window.checkDeal());
    assert.equal((await deal()).method, "Finance");
    for (const name of ["Identity check", "Income evidence", "Application form"]) {
      for (const status of ["Received", "Verified"]) {
        await field(name).selectOption(status);
        await confirm("Save document status");
      }
    }
    assert((await deal()).docs.every((r) => r.status === "Verified"));
    await field("Lender").fill("Lender One");
    await field("Internal reference").fill("CONSENT-1");
    await confirm("Record permission");
    await field("Internal reference").fill("FILE-1");
    await confirm("Record submission");
    await field("Internal reference").fill("YES-1");
    await confirm("Record approval");
    await field("Stock unit").fill("UNIT-5");
    await confirm("Create vehicle order");
    await see("Record vehicle payment");
    await field("Cleared amount (RM)").fill("80000");
    await field("Payment reference").fill("SALE-8");
    await confirm("Record vehicle payment");
    await confirm("Mark settled");
    await field("Internal reference").fill("REG-7");
    await confirm("Record registration");
    await field("Internal reference").fill("SIGN-2");
    await confirm("Record handover");
    await confirm("Open support ticket");
    assert.equal((await deal()).ticket.status, "Open");
    await confirm("Resolve ticket");
    assert.equal((await deal()).ticket.status, "Closed");
    for (const width of [390, 740, 1260]) {
      await p.setViewportSize({ width, height: 850 });
      await p.waitForTimeout(120);
      assert(await p.locator(".wd-deal").evaluate((el) => el.scrollWidth <= el.clientWidth + 2));
    }
    assert.equal(await p.evaluate(() => window.attempts), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS local dealership UI: quote, documents, permission, decision, order, payment, delivery and aftercare; no transport",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
