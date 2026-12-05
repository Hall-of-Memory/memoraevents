import assert from 'node:assert/strict';
import { launchBrowserWithStartupRetry, stopBrowser } from './visual-browser-startup.mjs';

const site = new URL(process.env.MEMORA_LIVE_ORIGIN ?? 'https://memoraevents.de/');
assert.equal(site.protocol, 'https:', 'only HTTPS public sites may be tested');
assert.equal(site.pathname, '/');
assert.ok(!site.username && !site.password && !site.search && !site.hash);
const executable = process.env.BROWSER_EXECUTABLE;
assert.ok(executable, 'BROWSER_EXECUTABLE must name a local Chrome/Chromium');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let counter = 0;
  const pending = new Map();
  const nonReadRequests = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method === 'Network.requestWillBeSent') {
      const request = message.params?.request;
      if (request && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        nonReadRequests.push(request.method + ' ' + request.url);
      }
    }
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    clearTimeout(waiter.timer);
    if (message.error) waiter.reject(new Error(waiter.method + ': ' + message.error.message));
    else waiter.resolve(message.result ?? {});
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++counter;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('CDP timeout: ' + method));
    }, 15000);
    pending.set(id, { timer, method, resolve, reject });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { socket, send, nonReadRequests };
}

async function evaluate(cdp, sessionId, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  }, sessionId);
  if (result.exceptionDetails) throw new Error('Browser JavaScript error: ' + result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(cdp, sessionId, expression, label) {
  for (let n = 0; n < 140; n += 1) {
    if (await evaluate(cdp, sessionId, expression)) return;
    await sleep(80);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function navigate(cdp, sessionId, path) {
  await cdp.send('Page.navigate', { url: site.origin + path }, sessionId);
  const route = JSON.stringify(new URL(path, site).pathname);
  await waitFor(cdp, sessionId, 'document.readyState==="complete" && location.pathname===' + route, path);
}

function stageOneSafe(state, path, width) {
  assert.equal(state.robots, 'noindex,nofollow', path + ' must not be indexed');
  assert.ok(state.csp?.includes("form-action 'none'"), path + ' must forbid form posting');
  assert.ok(state.width <= state.client + 1, path + ' horizontally overflows at ' + width + 'px');
  assert.equal(state.enabledSubmit, false, path + ' has an enabled submit');
  assert.equal(state.forms, 0, path + ' stage-one preview must not expose any contact form');
}

const domState = '(() => ({robots:document.querySelector("meta[name=robots]")?.content,'
  + 'csp:document.querySelector("meta[http-equiv=Content-Security-Policy]")?.content,'
  + 'width:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,'
  + 'forms:document.querySelectorAll("form").length,'
  + 'enabledSubmit:[...document.querySelectorAll("button[type=submit]")].some(b=>!b.disabled)}))()';

async function run() {
  const root = await fetch(site.origin + '/', { redirect: 'manual' });
  assert.equal(root.status, 200, 'canonical public root must respond directly');
  assert.equal(root.headers.get('location'), null, 'QR root must not redirect to demo');
  let browser;
  let cdp;
  const checks = [];
  try {
    browser = await launchBrowserWithStartupRetry(executable);
    cdp = await connect(browser.websocketUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Network.enable', {}, sessionId);
    // Fail before any write-capable browser API can transmit customer information.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: [
      '(() => {',
      'const originalFetch=window.fetch;',
      'window.fetch=(input,init={})=>{const method=String(init.method||input?.method||"GET").toUpperCase();',
      'if(!["GET","HEAD"].includes(method))throw new Error("Stage-1 smoke: fetch blocked");return originalFetch(input,init);};',
      'const originalOpen=XMLHttpRequest.prototype.open;',
      'XMLHttpRequest.prototype.open=function(method,...args){if(!["GET","HEAD"].includes(String(method).toUpperCase()))',
      'throw new Error("Stage-1 smoke: XHR blocked");return originalOpen.call(this,method,...args);};',
      'navigator.sendBeacon=()=>false;',
      'HTMLFormElement.prototype.submit=()=>{throw new Error("Stage-1 smoke: submit blocked");};',
      'HTMLFormElement.prototype.requestSubmit=()=>{throw new Error("Stage-1 smoke: requestSubmit blocked");};',
      '})();',
    ].join('\n') }, sessionId);

    for (const width of [1440, 1024, 834, 390]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height: width === 390 ? 844 : 1000, deviceScaleFactor: 1, mobile: false,
      }, sessionId);
      for (const path of ['/', '/demo/', '/demo/konfigurator/', '/anfrage/']) {
        await navigate(cdp, sessionId, path);
        const state = await evaluate(cdp, sessionId, domState);
        stageOneSafe(state, path, width);
        if (path === '/') {
          assert.equal(await evaluate(cdp, sessionId, 'document.querySelectorAll(".demo-preview-bar").length'), 0);
          assert.equal(await evaluate(cdp, sessionId, 'document.querySelectorAll("[data-demo-inquiry-disabled]").length'), 0);
          assert.equal(await evaluate(cdp, sessionId, 'document.querySelectorAll("main > section").length'), 6);
          assert.match(await evaluate(cdp, sessionId, 'document.querySelector("h1").innerText'), /Fotobox & Fotospiegel/);
          assert.equal(await evaluate(cdp, sessionId, 'document.querySelector("#memora-navigation .nav-cta").getAttribute("href")'), '#kontakt');
          assert.equal(await evaluate(cdp, sessionId, 'Array.from(document.links).filter(a=>a.href.startsWith("mailto:")||a.href.includes("wa.me/")).length'), 0);
          assert.match(await evaluate(cdp, sessionId, 'document.querySelector(".demo-contact-card").innerText'), /Anfragefunktion befindet sich in der Vorschau/);
        }
        checks.push(width + ' ' + path + ' sendefrei');
      }
      for (const offer of ['fotobox', 'fotospiegel']) {
        await navigate(cdp, sessionId, '/');
        const clicked = await evaluate(cdp, sessionId, '(() => {'
          + 'const a=document.querySelector("#angebot-' + offer + ' .hom-product-actions a");'
          + 'if(!a||!a.innerText.includes("Anfragevorschau"))return false;a.click();return true;})()');
        assert.equal(clicked, true, 'homepage product CTA missing: ' + offer);
        await waitFor(cdp, sessionId,
          'location.pathname==="/anfrage/" && document.querySelector("select[name=offerId]")?.value==="' + offer + '"',
          offer + ' clicked homepage CTA and preselected wizard');
        stageOneSafe(await evaluate(cdp, sessionId, domState), '/anfrage/', width);
        checks.push(width + ' homepage ' + offer + ' CTA');
      }
      for (const offer of ['fotobox', 'fotospiegel']) {
        const path = '/produkte/' + offer + '/';
        await navigate(cdp, sessionId, path);
        const activated = await evaluate(cdp, sessionId, '(() => {'
          + 'const link=[...document.querySelectorAll("a[href*=anfrage]")]'
          + '.find(a=>a.href.includes("produkt=' + offer + '"));'
          + 'if(!link)return false;link.click();return true;})()');
        assert.equal(activated, true, 'missing product hero CTA for ' + offer);
        await waitFor(cdp, sessionId,
          'location.pathname==="/anfrage/" && document.querySelector("select[name=offerId]")?.value==="' + offer + '"',
          offer + ' wizard navigation');
        assert.equal(await evaluate(cdp, sessionId,
          'document.querySelector("select[name=offerId]")?.value'), offer,
        offer + ' must be preselected');
        stageOneSafe(await evaluate(cdp, sessionId, domState), '/anfrage/', width);
        checks.push(width + ' ' + offer + ' clicked and preselected');
      }
      for (const path of ['/','/demo/','/preise/','/produkte/fotobox/','/produkte/fotospiegel/','/demo/konfigurator/?produkt=fotobox&paket=fotobox-classic','/anfrage/?produkt=magazinbox']) {
        await navigate(cdp,sessionId,path);
        const state=await evaluate(cdp,sessionId,'(()=>({price:/[0-9]+\\s*€/.test(document.body.innerText),packageFields:document.querySelectorAll("[name=packageId],[name=wizardPackage],[data-package-price-label]").length,packageLinks:[...document.querySelectorAll("a")].filter(a=>(a.getAttribute("href")||"").includes("paket=")).length,offer:document.querySelector("select[name=offerId]")?.value}))()');
        assert.equal(state.price,false,path+' leaked archived price');
        assert.equal(state.packageFields,0,path+' leaked package fields');
        assert.equal(state.packageLinks,0,path+' leaked package links');
        if(path.includes('produkt=magazinbox'))assert.equal(state.offer,'','coming-soon product must not preselect');
        stageOneSafe(await evaluate(cdp,sessionId,domState),path,width);
      }
      checks.push(width+' no public prices or packages, legacy routes safe');
      for (const path of ['/impressum/', '/datenschutz/']) {
        await navigate(cdp, sessionId, path);
        assert.equal(await evaluate(cdp, sessionId,
          'document.querySelector("meta[name=robots]")?.content'), 'noindex,nofollow');
      }
      checks.push(width + ' legal drafts remain unindexed');
    }
    assert.deepEqual(cdp.nonReadRequests, [], 'browser attempted a network write');
    console.log(JSON.stringify({ status: 'PASS', origin: site.origin, checks,
      networkWrites: 0, customerSubmission: false, responsiveWidths: [1440,1024,834,390] }, null, 2));
    await cdp.send('Target.closeTarget', { targetId });
  } finally {
    cdp?.socket?.close();
    if (browser) await stopBrowser(browser);
  }
}

run().catch((error) => {
  console.error('smoke-live-stage-one FAIL: ' + (error.stack || error.message));
  process.exitCode = 1;
});
