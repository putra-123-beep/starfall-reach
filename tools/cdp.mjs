// Shared headless-Chrome driver for the Starfall Reach tools: launches
// chromium_headless_shell, talks CDP over the built-in Node WebSocket,
// and serves game/ from this repo's own serve.ts. No dependencies.

import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const DEBUG_PORT = 9223;
const GAME_PORT = 8080;

export async function waitForHttp(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Not up yet.
    }
    await sleep(250);
  }
  throw new Error(`never came up: ${url}`);
}

export function startServer(repoRoot) {
  const server = spawn('node', ['serve.ts', '--port', String(GAME_PORT)], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', () => {});
  return server;
}

export function startChrome() {
  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,720',
    '--no-sandbox',
    '--disable-gpu',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  chrome.stdout.on('data', () => {});
  chrome.stderr.on('data', () => {});
  return chrome;
}

export async function connectPage() {
  await waitForHttp(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  const targets = await res.json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target from headless chrome');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg.method, msg.params ?? {});
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return {
    ws,
    send,
    onEvent: (fn) => listeners.push(fn),
    close: () => ws.close(),
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (result.exceptionDetails) {
        throw new Error(`page eval failed: ${JSON.stringify(result.exceptionDetails)}`);
      }
      return result.result.value;
    },
    async navigate(url) {
      await send('Page.navigate', { url });
      for (let i = 0; i < 60; i++) {
        await sleep(250);
        try {
          const ready = await this.evaluate(`window.__starfall !== undefined`);
          if (ready) return;
        } catch {
          // Page still loading.
        }
      }
      throw new Error(`game never booted at ${url}`);
    },
    async key(code, key, vk, type) {
      await send('Input.dispatchKeyEvent', {
        type,
        code,
        key,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      });
    },
    async tap(code, key, vk) {
      await this.key(code, key, vk, 'keyDown');
      await sleep(60);
      await this.key(code, key, vk, 'keyUp');
    },
    async screenshot(path) {
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      const { writeFileSync } = await import('node:fs');
      writeFileSync(path, Buffer.from(shot.data, 'base64'));
    },
  };
}
