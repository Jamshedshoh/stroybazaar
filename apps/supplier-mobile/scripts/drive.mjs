// Drives the app's web build in a headless Chromium browser (Edge or Chrome) over the
// DevTools protocol, for checking screens against the dev APIs:
//
//   node scripts/drive.mjs steps.json
//
// steps.json: { "url": "http://localhost:8082", "width": 412, "height": 900, "steps": [
//   { "type": { "label": "Phone number", "text": "+992..." } },
//   { "otpFromLog": { "label": "Code from SMS", "log": "path/to/api.log" } },  (add "email": true for emailed codes)
//   { "click": "Send code" }, { "wait": 2000 }, { "shot": "out.png" }, { "eval": "js" } ] }
//
// Browser: $BROWSER, else Edge's default Windows path. Prints console errors at the end.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const browser = process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9334;
const proc = spawn(browser, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${join(tmpdir(), `drive-${Date.now()}`)}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let target;
for (let i = 0; i < 60 && !target; i++) {
  await sleep(300);
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
  if (msg.method === 'Runtime.exceptionThrown') problems.push(`exception: ${msg.params.exceptionDetails.exception?.description}`);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
    problems.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`);
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.result.value;

// Finds the innermost visible element whose text is exactly `text`, clicks it.
const click = (text) =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll('body *')].reverse()
      .find((e) => e.offsetParent && (e.textContent.trim() === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)}));
    if (!el) return 'not found';
    el.click();
    return 'ok';
  })()`);
// Types into the input with this accessible label like a keyboard: focus, select all, insert.
const type = async (label, text) => {
  const found = await evaluate(`(() => {
    // An accessible label (React Native web), else a <label> wrapping its text and the input (websites).
    const el = document.querySelector('[aria-label=' + JSON.stringify(${JSON.stringify(label)}) + ']')
      ?? [...document.querySelectorAll('label')].find((l) => l.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)})?.querySelector('input, textarea');
    if (!el) return 'not found';
    el.focus();
    el.select?.();
    return 'ok';
  })()`);
  if (found !== 'ok') return found;
  await send('Input.insertText', { text });
  return 'ok';
};

await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: plan.width ?? 412, height: plan.height ?? 900, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: plan.url ?? 'http://localhost:8082' });
await sleep(plan.loadWait ?? 8000);

// The newest code the auth-api printed: `[sms] to <phone>: ... 123456` or `[email] to <address>: ...`.
const newestCode = (log, kind) => {
  try {
    return [...readFileSync(log, 'utf8').matchAll(new RegExp(`\\[${kind}\\][^\\n]*?\\b(\\d{6})\\b`, 'g'))].at(-1)?.[1];
  } catch {
    return undefined;
  }
};
// A code already in the log before this run is stale.
const otpLog = plan.steps.find((step) => step.otpFromLog)?.otpFromLog.log;
const lastCode = { sms: otpLog && newestCode(otpLog, 'sms'), email: otpLog && newestCode(otpLog, 'email') };

for (const step of plan.steps) {
  let result = 'ok';
  if (step.click) result = await click(step.click);
  else if (step.type) result = await type(step.type.label, step.type.text);
  else if (step.otpFromLog) {
    // Waits up to 10 s for a code newer than any seen before.
    const kind = step.otpFromLog.email ? 'email' : 'sms';
    let code;
    for (let i = 0; i < 20 && (!code || code === lastCode[kind]); i++) {
      code = newestCode(step.otpFromLog.log, kind);
      if (!code || code === lastCode[kind]) await sleep(500);
    }
    lastCode[kind] = code;
    result = code && code !== undefined ? await type(step.otpFromLog.label, code) : 'no code in log';
  } else if (step.eval) result = JSON.stringify(await evaluate(step.eval));
  else if (step.session) {
    // Start signed in: { token, phone, supplierId } from a file (e.g. a locally minted dev
    // token), written where the app persists its session, then reload.
    const session = JSON.parse(readFileSync(step.session.file, 'utf8'));
    const persisted = (state) => JSON.stringify(JSON.stringify({ state, version: 0 }));
    await evaluate(`localStorage.setItem('stroybazaar-supplier-session', ${persisted(session)});
      localStorage.setItem('stroybazaar-supplier-locale', ${persisted({ locale: step.session.locale ?? 'en' })});
      location.reload(); 'ok'`);
    await sleep(plan.loadWait ?? 8000);
  }
  else if (step.shot) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(step.shot, Buffer.from(shot.result.data, 'base64'));
  }
  // Typed values (phone numbers, codes) are never printed.
  const label = step.session ? 'session' : step.type ? `type ${step.type.label}` : step.otpFromLog ? 'otp' : step.shot ? `shot ${step.shot.split(/[\\/]/).at(-1)}` : JSON.stringify(step).slice(0, 80);
  console.log(label, '→', result);
  if (result === 'not found') problems.push(`step failed: ${label}`);
  await sleep(step.wait ?? (step.shot ? 0 : 1200));
}

console.log(problems.length ? problems.join('\n') : 'no console errors');
ws.close();
proc.kill();
process.exit(problems.some((p) => p.startsWith('step failed')) ? 1 : 0);
