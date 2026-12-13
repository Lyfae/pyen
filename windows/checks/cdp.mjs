// Drives a debug build of Lumina from Node.
// On Windows, debug builds expose WebView2's DevTools on 127.0.0.1:9223 and this is a
// minimal DevTools client. On macOS the same port is Lumina's own debug bridge
// (src/debug_bridge.rs).
// Release builds expose neither.
//
//   node checks/cdp.mjs targets
//   node checks/cdp.mjs eval <page> "<js expression>"
//   node checks/cdp.mjs shot <page> <file.png>
//
// <page> is a substring of the page URL, e.g. studio.html, wallpaper.html, widget.html.

import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PORT = process.env.LUMINA_CDP_PORT || 9223;

const MAC = process.platform === 'darwin';

async function bridge(path, body) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method: body == null ? 'GET' : 'POST',
    headers: { 'x-lumina-debug': '1' },
    body,
  });
  if (!res.ok) throw new Error(`debug bridge: ${res.status} for ${path}`);
  return /^\/(shot|window)\//.test(path) ? Buffer.from(await res.arrayBuffer()) : res.json();
}

const PAGES = { studio: 'studio.html', widget: 'widget.html' };

/// The bridge returns a value at once, so a promise is parked in the page and polled.
let evalId = 0;
async function bridgeEval(label, expression) {
  const slot = `${process.pid}_${++evalId}`;
  await bridge(`/eval/${label}`, `(() => {
    const box = ((window.__checks ||= {})[${JSON.stringify(slot)}] = {});
    (async () => (${expression}))().then(
      (value) => { box.done = { value }; },
      (error) => { box.done = { error: String(error?.message || error) }; });
    return 0;
  })()`);
  for (;;) {
    const done = await bridge(`/eval/${label}`, `(() => { const d = window.__checks[${JSON.stringify(slot)}].done; if (d) delete window.__checks[${JSON.stringify(slot)}]; return d ? JSON.stringify(d) : null; })()`);
    if (done) {
      const result = JSON.parse(done);
      if ('error' in result) throw new Error(result.error);
      return result.value;
    }
    await sleep(15);
  }
}

export async function targets() {
  if (MAC) {
    const labels = (await bridge('/windows')).sort();
    return labels.map((label) => ({ label, title: label, url: PAGES[label] || 'wallpaper.html' }));
  }
  const res = await fetch(`http://127.0.0.1:${PORT}/json`);
  return (await res.json()).filter((t) => t.type === 'page');
}

export async function connect(match, index = 0) {
  const list = (await targets()).filter((t) => t.url.includes(match));
  const target = list[index];
  if (!target) throw new Error(`no page matching "${match}" (have: ${(await targets()).map((t) => t.url).join(', ')})`);
  if (MAC) {
    return {
      target,
      close() {},
      eval: (expression) => bridgeEval(target.label, expression),
      async screenshot(file) {
        writeFileSync(file, await bridge(`/shot/${target.label}`));
        return file;
      },
      /// A PNG of the whole window, including video that macOS draws above the page.
      capture: () => bridge(`/window/${target.label}`),
    };
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('websocket failed'));
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return {
    target,
    send,
    close: () => ws.close(),
    /// Evaluates an expression (may be async) and returns its JSON value.
    async eval(expression) {
      const result = await send('Runtime.evaluate', {
        expression: `(async () => { return (${expression}); })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      }
      return result.result.value;
    },
    async screenshot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, page, arg] = process.argv.slice(2);
  if (cmd === 'targets') {
    for (const t of await targets()) console.log(t.url, '|', t.title);
  } else {
    const c = await connect(page);
    if (cmd === 'eval') console.log(JSON.stringify(await c.eval(arg), null, 2));
    if (cmd === 'shot') console.log(await c.screenshot(arg));
    c.close();
  }
}
