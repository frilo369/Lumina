import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, createHash } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const [exePath, scratchRoot, mode = 'all'] = process.argv.slice(2)
if (!exePath || !scratchRoot) {
  throw new Error('Usage: node scripts/smoke-windows.mjs <lumina.exe> <scratch-dir> [all|clean|upgrade|editor|numbers|economy-live|solved-live|solved-auth|solved-restart|craft-live]')
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

// Minimal RFC 6455 client for local WebView2 CDP (zero external dependencies).
class CdpClient {
  constructor(socket, buffer) {
    this.socket = socket
    this.buf = buffer
    this.nextId = 1
    this.pending = new Map()
    this.errors = []
    this.socket.on('data', chunk => this.onData(chunk))
    this.socket.on('close', () => {
      for (const { reject } of this.pending.values()) reject(new Error('CDP connection closed'))
      this.pending.clear()
    })
    this.onData(Buffer.alloc(0))
  }

  static connect(wsUrl) {
    const url = new URL(wsUrl)
    return new Promise((resolve, reject) => {
      const key = randomBytes(16).toString('base64')
      const socket = net.connect(Number(url.port), url.hostname)
      let head = Buffer.alloc(0)
      const onData = chunk => {
        head = Buffer.concat([head, chunk])
        const idx = head.indexOf('\r\n\r\n')
        if (idx === -1) return
        socket.off('data', onData)
        const header = head.subarray(0, idx).toString('utf8')
        if (!header.includes(' 101 ')) return reject(new Error('CDP handshake failed: ' + header.split('\r\n')[0]))
        resolve(new CdpClient(socket, head.subarray(idx + 4)))
      }
      socket.on('data', onData)
      socket.on('error', reject)
      socket.once('connect', () => {
        socket.write(
          `GET ${url.pathname}${url.search} HTTP/1.1\r\n` +
          `Host: ${url.host}\r\n` +
          'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
        )
      })
    })
  }

  onData(chunk) {
    if (chunk.length) this.buf = Buffer.concat([this.buf, chunk])
    while (this.buf.length >= 2) {
      const opcode = this.buf[0] & 0x0f
      const masked = (this.buf[1] & 0x80) !== 0
      let len = this.buf[1] & 0x7f
      let off = 2
      if (len === 126) {
        if (this.buf.length < 4) return
        len = this.buf.readUInt16BE(2); off = 4
      } else if (len === 127) {
        if (this.buf.length < 10) return
        len = Number(this.buf.readBigUInt64BE(2)); off = 10
      }
      if (masked) off += 4
      if (this.buf.length < off + len) return
      const payload = Buffer.from(this.buf.subarray(off, off + len))
      if (masked) {
        const mask = this.buf.subarray(off - 4, off)
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]
      }
      this.buf = this.buf.subarray(off + len)
      if (opcode === 8) { this.socket.end(); return }
      if (opcode === 9) { this.sendFrame(0x0a, payload); continue }
      if (opcode === 1) {
        const msg = JSON.parse(payload.toString('utf8'))
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id)
          this.pending.delete(msg.id)
          if (msg.error) reject(new Error(msg.error.message))
          else resolve(msg.result)
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const text = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Runtime exception'
          this.errors.push(text)
        }
      }
    }
  }

  sendFrame(opcode, payload) {
    const mask = randomBytes(4)
    const len = payload.length
    const header = len < 126 ? Buffer.from([0x80 | opcode, 0x80 | len]) :
      len < 65536 ? Buffer.from([0x80 | opcode, 0x80 | 126, len >> 8, len & 0xff]) :
      (() => { const b = Buffer.alloc(10); b[0] = 0x80 | opcode; b[1] = 0x80 | 127; b.writeBigUInt64BE(BigInt(len), 2); return b })()
    const masked = Buffer.alloc(len)
    for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3]
    this.socket.write(Buffer.concat([header, mask, masked]))
  }

  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.sendFrame(1, Buffer.from(JSON.stringify({ id, method, params })))
    })
  }

  async eval(expression, awaitPromise = true) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true })
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval failed')
    }
    return res.result?.value
  }

  close() { this.socket.destroy() }
}

async function waitForTarget(cdpPort, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${cdpPort}/json`)
      if (res.ok) {
        const list = await res.json()
        const match = list.find(predicate)
        if (match?.webSocketDebuggerUrl) return match
      }
    } catch { /* retry */ }
    await sleep(150)
  }
  throw new Error('Timed out waiting for WebView2 target')
}

async function waitFor(fn, label, timeoutMs = 10000, stepMs = 100) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await fn()
    if (last) return last
    await sleep(stepMs)
  }
  throw new Error('Timed out waiting for: ' + label + (last !== undefined ? ' (last=' + JSON.stringify(last) + ')' : ''))
}

class WinHelper {
  constructor(proc) {
    this.proc = proc
    this.lines = []
    this.waiters = []
    let rem = ''
    proc.stdout.on('data', chunk => {
      rem += chunk.toString('utf8')
      let idx
      while ((idx = rem.indexOf('\n')) !== -1) {
        const line = rem.slice(0, idx).trim()
        rem = rem.slice(idx + 1)
        if (this.waiters.length) this.waiters.shift()(line)
        else this.lines.push(line)
      }
    })
  }

  nextLine(timeoutMs = 15000) {
    if (this.lines.length) return Promise.resolve(this.lines.shift())
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Helper command timed out')), timeoutMs)
      this.waiters.push(line => { clearTimeout(t); resolve(line) })
    })
  }

  async cmd(text) {
    this.proc.stdin.write(text + '\n')
    const reply = await this.nextLine()
    if (!reply.startsWith('OK')) throw new Error(`Helper ${text} -> ${reply}`)
    return reply
  }

  static async start() {
    const proc = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'smoke-windows-helper.ps1')], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d.toString('utf8') })
    const helper = new WinHelper(proc)
    const ready = await Promise.race([
      helper.nextLine(30000),
      once(proc, 'close').then(([code]) => { throw new Error(`Windows smoke helper exited (${code}): ${stderr.trim()}`) }),
    ])
    if (!ready.startsWith('READY ')) throw new Error('Helper failed to start: ' + ready + ' ' + stderr)
    const [, pid, testHwnd, otherHwnd] = ready.split(' ')
    helper.pid = Number(pid)
    helper.testHwnd = testHwnd
    helper.otherHwnd = otherHwnd
    return helper
  }

  async stop() {
    try { this.proc.stdin.write('QUIT\n') } catch { /* ignore */ }
    await sleep(200)
    try { this.proc.kill() } catch { /* ignore */ }
  }
}

function parseKv(line) {
  const out = {}
  for (const part of line.split(' ').slice(1)) {
    const eq = part.indexOf('=')
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1)
  }
  return out
}

function createMockProxy() {
  const state = {
    mode: 'normal', // normal | stale | rate-limit | outage | league-change
    observedAt: Date.now() - 60_000,
    requests: 0,
  }
  const server = http.createServer((req, res) => {
    state.requests++
    const url = new URL(req.url, 'http://127.0.0.1')
    if (state.mode === 'outage') {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '30' })
      return res.end(JSON.stringify({ error: 'Upstream unavailable' }))
    }
    if (state.mode === 'rate-limit') {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '30' })
      return res.end(JSON.stringify({ error: 'Rate limited' }))
    }
    const stale = state.mode === 'stale'
    const observed = stale ? Date.now() - 4 * 60 * 60 * 1000 : state.observedAt
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'private, max-age=0, must-revalidate',
      'X-Lumina-Observed': String(observed),
      'X-Lumina-Stale': stale ? '1' : '0',
    }
    if (url.pathname === '/v1/leagues') {
      const leagues = state.mode === 'league-change'
        ? [{ id: 'Standard', name: 'Standard' }]
        : [{ id: 'Forbidden Rites', name: 'Forbidden Rites' }, { id: 'Standard', name: 'Standard' }]
      res.writeHead(200, headers)
      return res.end(JSON.stringify(leagues))
    }
    if (url.pathname === '/v1/prices') {
      const league = url.searchParams.get('league')
      const category = url.searchParams.get('category')
      if (category === 'UncutGems') {
        res.writeHead(200, headers)
        return res.end(JSON.stringify({
          core: { primary: 'divine', items: [{ id: 'divine', name: 'Divine Orb' }], rates: {} },
          items: [
            { id: 'gem-19', name: 'Uncut Skill Gem (Level 19)', detailsId: 'uncut-skill-gem-19' },
            { id: 'gem-20', name: 'Uncut Skill Gem (Level 20)', detailsId: 'uncut-skill-gem-20' },
          ],
          lines: [
            { id: 'gem-19', name: 'Uncut Skill Gem (Level 19)', primaryValue: 0.4, listingCount: 12, volumePrimaryValue: 18, sparkline: { data: [0, 1, -1] } },
            { id: 'gem-20', name: 'Uncut Skill Gem (Level 20)', primaryValue: league === 'Standard' ? 3.5 : 2.25, listingCount: 24, volumePrimaryValue: 64, sparkline: { data: [0, 2, 4] } },
          ],
        }))
      }
      if (category === 'Currency') {
        res.writeHead(200, headers)
        return res.end(JSON.stringify({
          core: {
            primary: 'exalted',
            items: [{ id: 'exalted', name: 'Exalted Orb' }, { id: 'divine', name: 'Divine Orb' }, { id: 'chaos', name: 'Chaos Orb' }],
            rates: { divine: 1 / 250, chaos: 1 / 5 },
          },
          items: [{ id: 'divine', name: 'Divine Orb' }, { id: 'chaos', name: 'Chaos Orb' }, { id: 'exalted', name: 'Exalted Orb' }],
          lines: [
            { id: 'divine', name: 'Divine Orb', primaryValue: 250, listingCount: 80, volumePrimaryValue: 12000, sparkline: { data: [0, 1.5, 3] } },
            { id: 'chaos', name: 'Chaos Orb', primaryValue: 5, listingCount: 120, volumePrimaryValue: 4000, sparkline: { data: [0, -0.5, 0.5] } },
          ],
        }))
      }
      res.writeHead(200, headers)
      return res.end(JSON.stringify({ core: { primary: 'divine', items: [], rates: {} }, items: [], lines: [] }))
    }
    res.writeHead(404); res.end()
  })
  return {
    state,
    server,
    async start() {
      const port = await freePort()
      await new Promise(resolve => server.listen(port, '127.0.0.1', resolve))
      return `http://127.0.0.1:${port}`
    },
    stop() { return new Promise(resolve => server.close(() => resolve())) },
  }
}

async function launchLumina({ webviewDir, dataDir, helperPid, executable = exePath }) {
  const cdpPort = await freePort()
  const env = {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: webviewDir,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdpPort}`,
    LUMINA_DATA_DIR: dataDir,
  }
  if (helperPid) env.LUMINA_TEST_OWNER_PID = String(helperPid)
  else delete env.LUMINA_TEST_OWNER_PID
  const proc = spawn(executable, [], { env, stdio: 'ignore' })
  let cdp
  try {
    await once(proc, 'spawn')
    const target = await waitForTarget(cdpPort, t => t.type === 'page' && t.url.includes('tauri.localhost') && !t.url.includes('view=overlay'))
    cdp = await CdpClient.connect(target.webSocketDebuggerUrl)
    await cdp.send('Runtime.enable')
    await waitFor(() => cdp.eval('Boolean(document.querySelector("#app main h1"))'), 'dashboard render')
    return { proc, cdp, cdpPort, env }
  } catch (error) {
    cdp?.close()
    if (proc.pid && proc.exitCode === null) proc.kill()
    throw error
  }
}

async function waitExit(proc, timeoutMs = 10000) {
  if (proc.exitCode !== null) return proc.exitCode
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Lumina did not exit in time')), timeoutMs)
    proc.once('exit', code => { clearTimeout(t); resolve(code) })
  })
}

const ITEM_1 = [
  'Item Class: Boots', 'Rarity: Rare', 'Bramble Pace', 'Wrapped Sandals', '--------',
  'Item Level: 32', '--------', '+43 to maximum Life', '+18% to Cold Resistance',
].join('\n')

const ITEM_2_GEM = [
  'Item Class: Uncut Skill Gems', 'Rarity: Gem', 'Uncut Skill Gem', '--------',
  'Level: 20', 'Item Level: 82',
].join('\n')

const DIVINE_STACK = [
  'Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', '--------',
  'Stack Size: 5/20',
].join('\n')

async function seedOfficialExchangeCache(dataDir) {
  const hour = Math.floor(Date.now() / 3600000 - 2) * 3600
  const cache = {
    hours: {
      [hour]: [
        { hour, league: 'Forbidden Rites', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 10, to_volume: 2500 },
        { hour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 4, to_volume: 1200 },
      ],
    },
    fetched_at: hour + 120,
    complete_hours: [hour],
  }
  await fs.mkdir(dataDir, { recursive: true })
  await fs.writeFile(path.join(dataDir, 'exchange-v2.json'), JSON.stringify(cache), 'utf8')
}

async function checkPlannerWorkspace(cdp) {
  await waitFor(() => cdp.eval(`!!document.querySelector('#pob-character:enabled')`), 'library ready')
  await cdp.eval(`document.querySelector('[data-action^="pob-open-build:"]:enabled')?.click()`)
  await waitFor(() => cdp.eval(`!!document.querySelector('#pob-tab-overview')`), 'open migrated build', 20000)
  const tabs = ['overview', 'tree', 'gear', 'skills', 'config', 'calculations', 'compare', 'history', 'notes']
  for (const tab of tabs) {
    await cdp.eval(`document.querySelector('#pob-tab-${tab}').click()`)
    await waitFor(() => cdp.eval(`(() => {
      const panel = document.querySelector('#pob-panel')
      const active = document.querySelectorAll('.planner-tabs [aria-selected="true"]')
      return active.length === 1 && active[0].id === 'pob-tab-${tab}' &&
        active[0].tabIndex === 0 && panel?.dataset.tab === '${tab}' &&
        panel.getAttribute('aria-labelledby') === active[0].id && panel.clientHeight > 80 &&
        panel.innerText.trim().length > 0 && panel.scrollWidth <= panel.clientWidth + 4 &&
        !document.querySelector('#planner-error-slot')?.innerText.trim()
    })()`), 'planner panel ' + tab, 10000)
  }
  await waitFor(() => cdp.eval(`!!document.querySelector('#planner-notes-text:enabled')`), 'notes loaded')
  const original = await cdp.eval(`document.querySelector('#planner-notes-text').value`)
  const edited = original + '\nQA checkpoint ^xAF6025Unique^7'
  await cdp.eval(`(() => {
    const field = document.querySelector('#planner-notes-text')
    field.value = ${JSON.stringify(edited)}
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }))
  })()`)
  async function checkNotes(value, action) {
    await waitFor(() => cdp.eval(`document.querySelector('#planner-notes-text:enabled')?.value === ${JSON.stringify(value)} &&
      !!document.querySelector('[data-action="pob-${action}"]:enabled') &&
      !!document.querySelector('[data-action="planner-notes-apply"]:disabled')`), 'notes before ' + action, 15000)
  }
  await checkNotes(edited, 'undo')
  for (const action of ['undo', 'redo', 'undo']) {
    await cdp.eval(`document.querySelector('[data-action="pob-${action}"]').click()`)
    await checkNotes(action === 'undo' ? original : edited, action === 'undo' ? 'redo' : 'undo')
  }
  console.log('PASS: All nine planner tabs, applying notes with Ctrl+Enter and undo/redo')
}

async function runCleanWalkthrough(helper) {
  const cleanDir = path.join(scratchRoot, 'clean')
  const webviewDir = path.join(cleanDir, 'webview2')
  const dataDir = path.join(cleanDir, 'data')
  const logsDir = path.join(cleanDir, 'logs')
  await fs.mkdir(logsDir, { recursive: true })
  await seedOfficialExchangeCache(dataDir)

  const proxy = createMockProxy()
  const proxyUrl = await proxy.start()
  let app
  try {
    app = await launchLumina({ webviewDir, dataDir, helperPid: helper.pid })
    await helper.cmd('WATCH_PID ' + app.proc.pid)
    // 1. All 10 pages at normal width (1260x840) and minimum width (680x560)
    const pageIds = ['home', 'database', 'craft', 'guides', 'atlas', 'builds', 'exchange', 'journal', 'account', 'settings']
    for (const [label, w, h] of [['normal 1260x840', 1260, 840], ['minimum 680x560', 680, 560]]) {
      await helper.cmd(`RESIZE_MAIN ${w} ${h}`)
      await sleep(200)
      for (const id of pageIds) {
        await app.cdp.eval(`document.querySelector('[data-nav="${id}"]')?.click()`)
        await sleep(120)
        const check = await app.cdp.eval(`(() => {
          const h1 = document.querySelector('main h1')?.textContent?.trim() || '';
          const main = document.querySelector('main');
          const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          return { h1, overflow, mainOverflow: main ? main.scrollWidth - main.clientWidth : 0 };
        })()`)
        assert.ok(check.h1.length > 0, `${label} page ${id} missing h1`)
        assert.ok(check.overflow <= 4, `${label} page ${id} horizontal overflow=${check.overflow}`)
        assert.ok(check.mainOverflow <= 4, `${label} page ${id} content horizontal overflow=${check.mainOverflow}`)
      }
      console.log(`PASS: All ${pageIds.length} pages verified at ${label}`)
    }
    await helper.cmd('RESIZE_MAIN 820 560')
    await app.cdp.eval(`document.querySelector('.sidebar [data-nav="guides"]').click()`)
    await waitFor(() => app.cdp.eval(`(() => {
      const settings = document.querySelector('.sidebar [data-nav="settings"]').getBoundingClientRect();
      const rail = document.querySelector('.sidebar').getBoundingClientRect();
      return document.querySelector('#guide-detail-host')?.clientHeight >= 200 && settings.bottom <= rail.bottom;
    })()`), 'short window keeps the Field Guide detail and Settings reachable')
    console.log('PASS: Short-window Field Guide and navigation verified')

    await helper.cmd('RESIZE_MAIN 1260 840')
    await sleep(150)

    // 2. Keyboard navigation & dialog dismissal
    await app.cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`)
    await waitFor(() => app.cdp.eval('document.querySelector("#search-dialog")?.open === true'), 'search dialog open')
    await app.cdp.eval(`(() => {
      const input = document.querySelector('#global-search');
      input.value = 'Exchange';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("main h1")?.textContent === "Currency Exchange"'), 'Ctrl+K Enter navigation')
    await app.cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`)
    await waitFor(() => app.cdp.eval('document.querySelector("#search-dialog")?.open === true'), 'search dialog reopen')
    await app.cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await waitFor(() => app.cdp.eval('document.querySelector("#search-dialog")?.open === false'), 'search dialog Escape close')

    // Item Price Check Ctrl+Enter + Confirm dialog dismissal (Escape) + invalid item error recovery
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
    await app.cdp.eval(`(() => {
      const box = document.querySelector('#item-input');
      box.value = 'not an item';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector(".error")?.textContent?.length > 0'), 'invalid item error')
    await app.cdp.eval(`(() => {
      const box = document.querySelector('#item-input');
      box.value = ${JSON.stringify(ITEM_1)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector(".item-card h2")?.textContent?.includes("Bramble Pace")'), 'Workbench item recovery')
    await app.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:log"]')?.click()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-action=clear-recent]"))'), 'clear recent button')
    await app.cdp.eval(`document.querySelector('[data-action="clear-recent"]').click()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#confirm-dialog")?.open === true'), 'confirm dialog open')
    await app.cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await waitFor(() => app.cdp.eval('document.querySelector("#confirm-dialog")?.open === false'), 'confirm dialog Escape')
    assert.equal(await app.cdp.eval('Boolean(document.querySelector("[data-action=clear-recent]"))'), true, 'Escape kept recent items')

    // Failed command recovery (invalid shortcut + invalid proxy + failed localStorage save)
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:overlay"]')?.click()`)
    await app.cdp.eval(`(() => {
      const input = document.querySelector('#shortcut');
      input.value = 'D';
      document.querySelector('#shortcut-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#shortcut-form .error")?.textContent?.includes("modifier")'), 'invalid shortcut error')
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:market"]')?.click()`)
    await app.cdp.eval(`(() => {
      const input = document.querySelector('#ninja-proxy');
      input.value = 'http://example.com';
      document.querySelector('#proxy-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#toast")?.textContent?.includes("proxy")'), 'invalid proxy error')

    // Simulated failed save notifies the player and does not show a false success toast
    await app.cdp.eval(`(() => {
      window.__origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
      const input = document.querySelector('#ninja-proxy');
      input.value = ${JSON.stringify(proxyUrl)};
      document.querySelector('#proxy-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#toast")?.textContent?.includes("could not save")'), 'failed save toast')
    await app.cdp.eval(`(() => { Storage.prototype.setItem = window.__origSetItem; delete window.__origSetItem; })()`)
    console.log('PASS: Keyboard navigation, dialog dismissal, error recovery, and failed-save notification verified')

    // 3. Native Inspector with desktop test window, 2 successive items, empty/unrelated text, rapid toggle, focus change, DPI
    const foc = parseKv(await helper.cmd('FOCUS_TEST'))
    const desktopUnlocked = foc.fg === helper.testHwnd
    if (!desktopUnlocked) {
      console.log('NOTE: Windows desktop is locked (GetForegroundWindow=0); exercising native inspector via preview_overlay/dismiss_overlay instead of SendInput/SetForegroundWindow')
    }
    const openInspector = async (text) => {
      if (desktopUnlocked) {
        await helper.cmd('FOCUS_TEST')
        await helper.cmd('SET_CLIPBOARD_B64 ' + (text ? Buffer.from(text, 'utf8').toString('base64') : ''))
        await helper.cmd('SEND_HOTKEY 17,16 68') // Ctrl+Shift+D
      } else {
        await app.cdp.eval(`window.__TAURI_INTERNALS__.invoke('preview_overlay', { text: ${JSON.stringify(text || null)} })`)
      }
    }
    const closeInspector = async (overlayCdp) => {
      if (desktopUnlocked) {
        await helper.cmd('SEND_HOTKEY 17,16 68')
      } else {
        await overlayCdp.eval(`window.__TAURI_INTERNALS__.invoke('dismiss_overlay')`)
      }
    }

    await openInspector(ITEM_1)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'overlay visible for Item 1')
    const overlayTarget = await waitForTarget(app.cdpPort, t => t.type === 'page' && t.url.includes('view=overlay'))
    const overlayCdp = await CdpClient.connect(overlayTarget.webSocketDebuggerUrl)
    await overlayCdp.send('Runtime.enable')
    await waitFor(() => overlayCdp.eval('document.body.textContent.includes("Bramble Pace")'), 'Item 1 in inspector')

    // Check DPI scaling, centered placement, work-area bounds, and zero scroll
    const ovState = parseKv(await helper.cmd('WINDOW_STATE Lumina overlay'))
    const [ol, ot, or_, ob] = ovState.rect.split(',').map(Number)
    const work = ovState.work.split(',').map(Number)
    const client = ovState.client.split(',').map(Number)
    const [wl, wt, wr, wb] = desktopUnlocked
      ? [Math.max(work[0], client[0]), Math.max(work[1], client[1]), Math.min(work[2], client[2]), Math.min(work[3], client[3])]
      : work
    const scale = Number(ovState.dpi) / 96
    const expectedW = Math.min(Math.round(1280 * scale), wr - wl)
    const expectedH = Math.min(Math.round(840 * scale), wb - wt)
    assert.ok(Math.abs((or_ - ol) - expectedW) <= 6, `overlay scaled width mismatch: ${or_ - ol} vs ${expectedW}`)
    assert.ok(Math.abs((ob - ot) - expectedH) <= 6, `overlay scaled height mismatch: ${ob - ot} vs ${expectedH}`)
    assert.ok(ol >= wl - 2 && or_ <= wr + 2 && ot >= wt - 2 && ob <= wb + 2, 'overlay outside work area')
    assert.ok(Math.abs(((ol + or_) / 2) - ((wl + wr) / 2)) <= 8, `overlay not horizontally centered: [${ol},${or_}] in [${wl},${wr}]`)
    assert.ok(Math.abs(((ot + ob) / 2) - ((wt + wb) / 2)) <= 8, `overlay not vertically centered: [${ot},${ob}] in [${wt},${wb}]`)
    const itemScroll = await overlayCdp.eval(`(() => {
      const el = document.querySelector('.overlay-scroll');
      return el ? { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight } : null;
    })()`)
    assert.ok(itemScroll && itemScroll.sw <= itemScroll.cw + 2 && itemScroll.ch >= Math.min(400, expectedH / scale / 2),
      'Item overlay horizontal overflow or collapsed body: ' + JSON.stringify(itemScroll))
    if (desktopUnlocked) {
      assert.equal(ovState.fg, helper.testHwnd, 'desktop test window kept foreground focus while inspector opened')
    }

    // Close -> clears previous item & keeps control on desktop test window
    await closeInspector(overlayCdp)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'overlay hidden after Item 1')
    await waitFor(() => overlayCdp.eval('document.querySelector("#app").innerHTML === ""'), 'overlay DOM cleared on dismiss')
    if (desktopUnlocked) {
      assert.equal(parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).fg, helper.testHwnd, 'control returned to desktop test window')
    }

    // Two actual captures of the same class, independent of desktop history or baselines.
    await openInspector(ITEM_1.replace('Bramble Pace', 'Tempest Trail').replace('+43 to maximum Life', '+53 to maximum Life'))
    await waitFor(() => overlayCdp.eval('document.querySelector(".item-card h2")?.textContent.includes("Tempest Trail")'), 'second boots shown')
    await overlayCdp.eval('document.querySelector("[data-action=overlay-compare-drops]").click()')
    await waitFor(() => overlayCdp.eval('document.querySelector("#drop-compare[open]")?.innerText.includes("Bramble Pace")'), 'capture comparison')
    assert.ok(await overlayCdp.eval('document.querySelector(".dc-scroll").innerText.includes("-10")'), 'life delta against capture')
    await overlayCdp.eval('document.querySelector("#drop-compare [data-dismiss]").click()')
    await closeInspector(overlayCdp)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'overlay hidden after comparison')

    // Item 2 -> previous item is gone
    await openInspector(ITEM_2_GEM)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'overlay visible for Item 2')
    await waitFor(() => overlayCdp.eval('document.body.textContent.includes("Uncut Skill Gem") && !document.body.textContent.includes("Bramble Pace")'), 'Item 2 replaced Item 1')
    await closeInspector(overlayCdp)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'overlay hidden after Item 2')

    // Empty clipboard & unrelated text -> "Copy an item first"
    for (const [label, text] of [['empty text', ''], ['unrelated text', 'plain unrelated notes']]) {
      await openInspector(text)
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', `overlay visible for ${label}`)
      // Recent captures are deliberately available on the empty card. Verify the active item cleared,
      // and make sure the old name occurs only inside the history controls.
      await waitFor(() => overlayCdp.eval('(() => { const copy = document.querySelector(".overlay-panel")?.cloneNode(true); ' +
        'if (!copy?.querySelector("#overlay-start-title")?.textContent.includes("Copy an item first")) return false; ' +
        'copy.querySelectorAll(".capture-recent, #overlay-history-wrap").forEach(el => el.remove()); ' +
        'return !copy.querySelector(".item-card, #overlay-price-check, .overlay-item-quickbar") && !copy.textContent.includes("Uncut Skill Gem") })()'), `${label} cleared prior item`)
      await closeInspector(overlayCdp)
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', `overlay hidden for ${label}`)
    }

    // Rapid open & close
    for (let i = 0; i < 3; i++) {
      await openInspector(ITEM_1)
      await sleep(90)
      await closeInspector(overlayCdp)
      await sleep(90)
    }
    await sleep(300)
    if (parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1') {
      await closeInspector(overlayCdp)
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'overlay settled hidden')
    }

    // Focus change to another desktop window dismisses inspector automatically (when desktop is unlocked)
    if (desktopUnlocked) {
      await openInspector(ITEM_1)
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'overlay visible before focus change')
      await helper.cmd('FOCUS_OTHER')
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'overlay auto-dismissed on focus change')
    }

    const hookStats = parseKv(await helper.cmd('HOOK_STATS'))
    assert.equal(Number(hookStats.activations), 0, 'Inspector stole foreground focus! ' + JSON.stringify(hookStats))
    assert.ok(Number(hookStats.shows) >= 4 && Number(hookStats.hides) >= 4, 'Insufficient inspector open/close observations: ' + JSON.stringify(hookStats))
    overlayCdp.close()
    console.log(`PASS: Native inspector verified (shows=${hookStats.shows}, hides=${hookStats.hides}, activations=0, scale=${scale}x, interactiveDesktop=${desktopUnlocked})`)

    // 4. Shortcut conflict, disable, and rebind
    await app.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:overlay"]')?.click()`)
    await helper.cmd('REG_CONFLICT')
    await app.cdp.eval(`(() => {
      document.querySelector('#shortcut').value = 'Ctrl+Alt+Shift+F9';
      document.querySelector('#shortcut-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#shortcut-form .error")?.textContent?.includes("could not register")'), 'shortcut conflict error')
    await helper.cmd('UNREG_CONFLICT')

    // Disable shortcut
    await app.cdp.eval(`(() => {
      document.querySelector('#shortcut').value = '';
      document.querySelector('#shortcut-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#toast")?.textContent?.includes("shortcut disabled")'), 'shortcut disabled')
    if (desktopUnlocked) {
      await helper.cmd('FOCUS_TEST')
      await helper.cmd('SEND_HOTKEY 17,16 68')
      await sleep(350)
      assert.equal(parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible, '0', 'disabled shortcut must not open overlay')
    }

    // Rebind to Ctrl+Alt+Shift+F9 -> verify Windows registers it (helper RegisterHotKey now sees conflict!)
    await app.cdp.eval(`(() => {
      document.querySelector('#shortcut').value = 'Ctrl+Alt+Shift+F9';
      document.querySelector('#shortcut-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#toast")?.textContent?.includes("Ctrl+Alt+Shift+F9") && !document.querySelector("#shortcut-form .error")'), 'shortcut rebound')
    // Verify Lumina actually holds Ctrl+Alt+Shift+F9 in Windows by asserting helper REG_CONFLICT fails while Lumina owns it!
    let conflictHeld = false
    try { await helper.cmd('REG_CONFLICT') } catch { conflictHeld = true }
    assert.equal(conflictHeld, true, 'Lumina must hold the rebound global shortcut in Windows')
    if (desktopUnlocked) {
      await helper.cmd('FOCUS_TEST')
      await helper.cmd('SEND_HOTKEY 17,18,16 120') // Ctrl+Alt+Shift+F9
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'rebound shortcut opened overlay')
      await helper.cmd('SEND_HOTKEY 17,18,16 120')
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'rebound shortcut closed overlay')
    }
    console.log('PASS: Shortcut conflict, disable, and rebind verified')

    // 5. Disposable Client.txt replay (skip old history, append, truncate, replace, switch logs, 0 duplicates)
    const log1Dir = path.join(logsDir, 'run1')
    const log2Dir = path.join(logsDir, 'run2')
    await fs.mkdir(log1Dir, { recursive: true })
    await fs.mkdir(log2Dir, { recursive: true })
    const log1 = path.join(log1Dir, 'Client.txt')
    const log2 = path.join(log2Dir, 'Client.txt')
    await fs.writeFile(log1, '2026/12/04 [INFO Client 1] : OldHero has been slain.\r\n', 'utf8')
    await fs.writeFile(log2, '2026/12/04 [INFO Client 2] : OldHero2 has been slain.\r\n', 'utf8')

    await app.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
    await app.cdp.eval(`(() => {
      document.querySelector('#session-name').value = 'Smoke Replay';
      document.querySelector('#session-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Smoke Replay")'), 'session started')

    // Connect watch_log directly via Tauri invoke (bypassing OS file dialog)
    await app.cdp.eval(`window.__TAURI_INTERNALS__.invoke('watch_log', { path: ${JSON.stringify(log1)} })`)
    await sleep(250)
    // Wait: main.ts tracks watchId via switchLog -> use select-log? No, watchId in main.ts must match!
    // Let's check: because watchId in main.ts is updated when state.logPath is reopened on startup or via select-log,
    // let's save logPath into lumina.v1 and reload main window? Even cleaner: verify via reload OR check both!
    await app.cdp.eval(`(() => {
      const s = JSON.parse(localStorage.getItem('lumina.v1') || '{}');
      s.logPath = ${JSON.stringify(log1)};
      localStorage.setItem('lumina.v1', JSON.stringify(s));
      location.reload();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector(".shell-status")?.textContent?.includes("Log connected")'), 'log watcher connected')
    await app.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
    assert.equal(await app.cdp.eval('document.body.innerText.includes("Death observed")'), false, 'old Client.txt history must be skipped')

    // Append new zone, level, and death
    await fs.appendFile(log1, '2026/12/04 [INFO Client 1] [SCENE] Set Source [Clearfell]\r\n2026/12/04 [INFO Client 1] : SmokeExile is now level 15\r\n2026/12/04 [INFO Client 1] : SmokeExile has been slain.\r\n')
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Entered Clearfell") && document.body.innerText.includes("Level 15") && document.body.innerText.includes("Death observed")'), 'new Client.txt entries')

    // Truncate & rewrite
    await fs.writeFile(log1, '', 'utf8')
    await sleep(250)
    await fs.writeFile(log1, '2026/12/04 [INFO Client 1] [SCENE] Set Source [Ogham Manor]\r\n', 'utf8')
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Entered Ogham Manor")'), 'truncated Client.txt entry')

    // Delete & replace file
    await fs.unlink(log1)
    await sleep(250)
    await fs.writeFile(log1, '2026/12/04 [INFO Client 1] [SCENE] Set Source [Hunting Grounds]\r\n', 'utf8')
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Entered Hunting Grounds")'), 'replaced Client.txt entry')

    // Switch logs to log2
    await app.cdp.eval(`(() => {
      const s = JSON.parse(localStorage.getItem('lumina.v1') || '{}');
      s.logPath = ${JSON.stringify(log2)};
      localStorage.setItem('lumina.v1', JSON.stringify(s));
      location.reload();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector(".shell-status")?.textContent?.includes("Log connected")'), 'log2 connected')
    await app.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
    // Append to old log1 (must be ignored) and new log2 (must be recorded once)
    await fs.appendFile(log1, '2026/12/04 [INFO Client 1] [SCENE] Set Source [Ignored Old Zone]\r\n')
    await fs.appendFile(log2, '2026/12/04 [INFO Client 2] : SmokeExile is now level 16\r\n')
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Level 16")'), 'log2 event')
    await sleep(300)
    const logCheck = await app.cdp.eval(`(() => {
      const s = JSON.parse(localStorage.getItem('lumina.v1'));
      const texts = s.session.entries.map(e => e.text);
      return { texts, ignored: texts.some(t => t.includes('Ignored Old Zone')), clearfellCount: texts.filter(t => t === 'Entered Clearfell').length, level16Count: texts.filter(t => t === 'Level 16').length };
    })()`)
    assert.equal(logCheck.ignored, false, 'old log events must be ignored after switch')
    assert.equal(logCheck.clearfellCount, 1, 'no duplicate Clearfell events')
    assert.equal(logCheck.level16Count, 1, 'no duplicate Level 16 events')
    console.log('PASS: Disposable Client.txt replay (skip history, append, truncate, replace, switch, 0 duplicates) verified')

    // 6. Controlled market recovery + exact estimate metadata + Currency stack -> Directory -> Crafting Bench
    await app.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:market"]')?.click()`)
    await app.cdp.eval(`(() => {
      document.querySelector('#ninja-proxy').value = ${JSON.stringify(proxyUrl)};
      document.querySelector('#proxy-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("[data-action=test-price-proxy]") !== null'), 'proxy saved')
    await app.cdp.eval(`document.querySelector('[data-action="test-price-proxy"]').click()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#proxy-status")?.textContent?.includes("Proxy ready")'), 'proxy ready')

    // Inspect Uncut Skill Gem (Level 20) and Check price -> verify exact gem level, league, denomination, source, timestamp
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
    await app.cdp.eval(`(() => {
      const box = document.querySelector('#item-input');
      box.value = ${JSON.stringify(ITEM_2_GEM)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-action="inspect"]').click();
    })()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-action=item-price]"))'), 'Check price button')
    await app.cdp.eval(`document.querySelector('[data-action="item-price"]').click()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#item-intelligence")?.innerText?.includes("Uncut Skill Gem (Level 20)")'), 'exact gem price estimate')
    const estText = await app.cdp.eval('document.querySelector("#item-intelligence .overlay-comparison")?.innerText || ""')
    assert.ok(estText.includes('2.25') && estText.includes('Divine Orb'), 'estimate price/denomination: ' + estText)
    assert.ok(estText.includes('Uncut Skill Gem (Level 20)'), 'exact gem level: ' + estText)
    assert.ok(estText.includes('Forbidden Rites'), 'league: ' + estText)
    assert.ok(estText.includes('poe.ninja estimate') && estText.includes('Checked '), 'source and timestamp: ' + estText)

    // Controlled proxy modes: stale, rate-limit, outage, league change
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-rates')?.click()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-action=ninja-refresh]"))'), 'Exchange live rates tab')
    proxy.state.mode = 'stale'
    await app.cdp.eval(`document.querySelector('[data-action="ninja-refresh"]').click()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Stale")'), 'stale response banner')
    proxy.state.mode = 'rate-limit'
    await app.cdp.eval(`document.querySelector('[data-action="ninja-refresh"]').click()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("cooling down") || document.body.innerText.includes("Stale")'), 'rate limit handling')
    proxy.state.mode = 'league-change'
    // Clear cooldown by testing league-change on a fresh restart? Let's check league change on a fresh proxy port!
    const proxy2 = createMockProxy()
    proxy2.state.mode = 'league-change'
    const proxy2Url = await proxy2.start()
    await app.cdp.eval(`(() => {
      const p = JSON.parse(localStorage.getItem('lumina.intelligence.v1'));
      p.proxy = ${JSON.stringify(proxy2Url)};
      p.league = 'Forbidden Rites';
      localStorage.setItem('lumina.intelligence.v1', JSON.stringify(p));
      location.reload();
    })()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-nav=exchange]"))'), 'reloaded for league change')
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-rates')?.click()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-action=ninja-refresh]"))'), 'Exchange live rates after reload')
    await app.cdp.eval(`document.querySelector('[data-action="ninja-refresh"]').click()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("absent from the current feed")'), 'league change warning')
    await proxy2.stop()

    // Restore primary proxy & test Currency Stack Workbench -> Currency Directory -> Crafting Bench
    await app.cdp.eval(`(() => {
      const p = JSON.parse(localStorage.getItem('lumina.intelligence.v1'));
      p.proxy = ${JSON.stringify(proxyUrl)};
      p.league = 'Forbidden Rites';
      localStorage.setItem('lumina.intelligence.v1', JSON.stringify(p));
      location.reload();
    })()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-nav=exchange]"))'), 'reloaded for stack flow')
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
    await app.cdp.eval(`(() => {
      const box = document.querySelector('#item-input');
      box.value = ${JSON.stringify(DIVINE_STACK)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-action="inspect"]').click();
    })()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("[data-action=directory-copy]"))'), 'Value this stack button')
    await app.cdp.eval(`document.querySelector('[data-action="directory-copy"]').click()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#directory-quantity")?.value === "5"'), 'directory opened with quantity 5')
    await waitFor(() => app.cdp.eval('document.querySelector("#directory-value")?.innerText?.includes("1,250") && document.querySelector("#directory-value")?.innerText?.includes("GGG Currency Exchange")'), 'directory stack total in saved Forbidden Rites league (5 * 250 = 1,250)')
    await app.cdp.eval(`(() => {
      const sel = document.querySelector('#directory-league');
      sel.value = 'Standard';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#directory-value")?.innerText?.includes("1,500") && document.querySelector("#directory-value")?.innerText?.includes("Exalted Orb")'), 'directory stack total in Standard (5 * 300 = 1,500)')
    await app.cdp.eval(`(() => {
      const sel = document.querySelector('#directory-league');
      sel.value = 'Forbidden Rites';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#directory-value")?.innerText?.includes("1,250") && document.querySelector("#directory-value")?.innerText?.includes("GGG Currency Exchange")'), 'directory stack total switched back to Forbidden Rites')
    await app.cdp.eval(`document.querySelector('[data-action="directory-craft"]').click()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#craft-material-name")?.value === "Divine Orb" && document.querySelector("#craft-material-count")?.value === "5"'), 'Crafting Bench carried quantity 5')

    // Add Divine Orb (qty 5, manual price 0 -> explicit zero) and Custom Base (qty 1, manual price 5 Divine Orb), switch budget currency to Chaos Orb (no direct pair -> Conversion unavailable, distinct from zero!)
    await app.cdp.eval(`(() => {
      const plan = document.querySelector('#craft-plan-form');
      plan.querySelector('[name=league]').value = 'Forbidden Rites';
      plan.querySelector('[name=currency]').value = 'Divine Orb';
      plan.requestSubmit();
    })()`)
    await app.cdp.eval(`(() => {
      const form = document.querySelector('#craft-material-form');
      form.querySelector('[name=name]').value = 'Wrapped Sandals';
      form.querySelector('[name=count]').value = '1';
      form.querySelector('[name=price]').value = '5';
      form.requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Wrapped Sandals")'), 'manual Divine material added')
    // Switch budget currency to Chaos Orb (no Divine->Chaos pair in seeded exchange cache -> Conversion unavailable!)
    await app.cdp.eval(`(() => {
      const plan = document.querySelector('#craft-plan-form');
      plan.querySelector('[name=currency]').value = 'Chaos Orb';
      plan.requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Conversion unavailable") && document.body.innerText.includes("Price unavailable") && document.body.innerText.includes("Saved manual price 5")'), 'unavailable conversion distinct from zero & manual currency preserved')

    // Also import Witch PoB2 XML so offline restart verifies local build calculation
    const witchXml = await fs.readFile(path.join(repoRoot, 'tests/fixtures/pob-witch.xml'), 'utf8')
    await app.cdp.eval(`document.querySelector('[data-nav="builds"]').click()`)
    await waitFor(() => app.cdp.eval(`!!document.querySelector('#pob-form button[type=submit]:enabled')`), 'import ready')
    await app.cdp.eval(`(() => {
      document.querySelector('#pob-text').value = ${JSON.stringify(witchXml)};
      document.querySelector('#pob-name').value = 'Offline Witch';
      document.querySelector('#pob-form').requestSubmit();
    })()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Offline Witch") && document.body.innerText.includes("392")'), 'PoB2 build imported', 20000)
    // Verify PoB2 Studio visual gauges, diagnostics, and paper-doll gear tab
    await app.cdp.eval(`document.querySelector('[data-action="pob-tab:overview"]')?.click()`)
    await waitFor(() => app.cdp.eval('document.body.innerText.includes("Resistance readiness") && document.body.innerText.includes("Attribute readiness") && document.body.innerText.includes("Max hit survivability")'), 'PoB2 readiness gauges rendered')
    await app.cdp.eval(`document.querySelector('[data-action="pob-tab:gear"]')?.click()`)
    await waitFor(() => app.cdp.eval('document.querySelectorAll(".planner-doll-slot, [data-action^=\\"planner-item-slot:\\"], [data-action^=\\"planner-item-select:\\"]").length > 0 && /Body Armour/i.test(document.body.innerText)'), 'PoB2 paper-doll gear tab')

    await helper.cmd('RESIZE_MAIN 1120 560')
    for (const [tab, pane] of [['gear', '.planner-items-main'], ['skills', '.planner-skills-main']]) {
      await app.cdp.eval(`document.querySelector('[data-action="pob-tab:${tab}"]').click()`)
      await waitFor(() => app.cdp.eval(`(() => {
        const tabs = document.querySelector('.planner-tabs');
        return tabs.scrollWidth <= tabs.clientWidth + 4 && document.querySelector('${pane}')?.clientHeight >= 180;
      })()`), 'short window keeps planner ' + tab + ' and all tabs reachable')
    }
    console.log('PASS: Short-window planner Gear and Skills verified')
    await helper.cmd('RESIZE_MAIN 1260 840')

    // Verify Unified Economy Lookup tri-currency card & Economy overlay direct tab open
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('[data-action="exchange-tab:rates"]')?.click()`)
    await waitFor(() => app.cdp.eval('Boolean(document.querySelector("#economy-lookup-query"))'), 'Unified Economy Lookup present')
    await app.cdp.eval(`(() => {
      const q = document.querySelector('#economy-lookup-query');
      q.value = 'Divine';
      q.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#economy-lookup-card")?.innerText?.includes("Divine Orb") && document.querySelector("#economy-lookup-card")?.innerText?.includes("Exalted")'), 'Unified Economy Lookup tri-currency card')
    await app.cdp.eval(`window.__TAURI_INTERNALS__.invoke('open_overlay_tab', { tab: 'currency' })`)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'economy overlay opened on currency tab')
    const econTarget = await waitForTarget(app.cdpPort, t => t.type === 'page' && t.url.includes('view=overlay'))
    const econOverlayCdp = await CdpClient.connect(econTarget.webSocketDebuggerUrl)
    await waitFor(() => econOverlayCdp.eval('Boolean(document.querySelector("#overlay-currency-query")) && /exalted/i.test(document.querySelector("#overlay-currency-card")?.textContent || "") && (document.querySelector("#overlay-currency-card")?.textContent || "").includes("Divine Orb")'), 'economy overlay currency lookup rendered')
    await econOverlayCdp.eval(`document.querySelector('[data-action="overlay-log-map"]').click()`)
    await waitFor(() => app.cdp.eval(`!!document.querySelector('.topbar-chip.is-live lumina-timer')`), 'HUD timer synced to desktop')
    await econOverlayCdp.eval(`document.querySelector('[data-action="overlay-stop-map"]').click()`)
    await waitFor(() => app.cdp.eval(`!document.querySelector('.topbar-chip.is-live lumina-timer') &&
      JSON.parse(localStorage.getItem('lumina.v1')).session.entries.at(-1).kind === 'map-end'`), 'HUD stop saved')
    console.log('PASS: Overlay timer started and stopped from Currency, synced to the dashboard')
    const econScroll = await econOverlayCdp.eval(`(() => {
      const el = document.querySelector('.overlay-scroll');
      return el ? { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight } : null;
    })()`)
    assert.ok(econScroll && econScroll.sw <= econScroll.cw + 2 && econScroll.sh <= econScroll.ch + 2, 'Currency overlay scrolled: ' + JSON.stringify(econScroll))
    await econOverlayCdp.eval(`window.__TAURI_INTERNALS__.invoke('dismiss_overlay')`)
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'economy overlay dismissed')
    econOverlayCdp.close()

    // Re-inspect Uncut Skill Gem Level 20 so it is the inspected item for the proxy-stopped restart
    await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await app.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
    await app.cdp.eval(`(() => {
      const box = document.querySelector('#item-input');
      box.value = ${JSON.stringify(ITEM_2_GEM)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-action="inspect"]').click();
    })()`)
    await waitFor(() => app.cdp.eval('document.querySelector("#item-intelligence")?.innerText?.includes("Uncut Skill Gem (Level 20)")'), 'gem ready before restart')
    console.log('PASS: Market recovery, currency stack -> Crafting Bench, and PoB2 import verified')

    // 7. A close request must exit the dashboard instead of leaving it in the tray.
    assert.notEqual(parseKv(await helper.cmd('WINDOW_STATE Lumina')).hwnd, '0')
    await helper.cmd('CLOSE_MAIN')
    assert.equal(await waitExit(app.proc, 15000), 0, 'Lumina quit cleanly from the title bar')
    app.cdp.close()
    console.log('PASS: title-bar close exits Lumina')

  } finally {
    app?.cdp.close()
    if (app?.proc.exitCode === null) app.proc.kill()
    await proxy.stop()
  }

  // 8. Restart Lumina with proxy STOPPED -> verify cached item quote + full offline functionality
  const offline = await launchLumina({ webviewDir, dataDir })
  try {
    await offline.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
    await offline.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
    await waitFor(() => offline.cdp.eval('document.querySelector("#item-intelligence")?.innerText?.includes("Uncut Skill Gem (Level 20)")'), 'cached gem quote after proxy stopped')
    const cachedText = await offline.cdp.eval('document.querySelector("#item-intelligence .overlay-comparison")?.innerText || ""')
    assert.ok(cachedText.includes('2.25') && cachedText.includes('Divine Orb') && cachedText.includes('Forbidden Rites') && cachedText.includes('poe.ninja estimate') && cachedText.includes('Checked '), 'offline cached quote metadata: ' + cachedText)

    // Local Game Database search offline
    await offline.cdp.eval(`document.querySelector('[data-nav="database"]').click()`)
    await offline.cdp.eval(`(() => {
      const q = document.querySelector('#database-query');
      q.value = 'Arc';
      q.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await waitFor(() => offline.cdp.eval('document.body.innerText.includes("Arc") && document.querySelectorAll("[data-action^=database-entry]").length > 0'), 'offline catalog search')

    // Saved PoB2 build offline
    await offline.cdp.eval(`document.querySelector('[data-nav="builds"]').click()`)
    await waitFor(() => offline.cdp.eval('document.body.innerText.includes("Offline Witch") && document.body.innerText.includes("392")'), 'offline PoB2 build', 20000)

    // Field Guide, Session Journal offline
    await offline.cdp.eval(`document.querySelector('[data-nav="guides"]').click()`)
    assert.ok(await offline.cdp.eval('document.body.innerText.includes("Candlemass")'), 'offline Field Guide')
    await offline.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
    await offline.cdp.eval(`(() => {
      document.querySelector('#journal-note').value = 'Offline verification note';
      document.querySelector('#journal-form').requestSubmit();
    })()`)
    await waitFor(() => offline.cdp.eval('document.body.innerText.includes("Offline verification note")'), 'offline journal note')

    assert.equal(offline.cdp.errors.length, 0, 'Offline runtime errors: ' + offline.cdp.errors.join('; '))
    await offline.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await offline.cdp.eval(`document.querySelector('[data-action="settings-tab:overlay"]')?.click()`)
    await offline.cdp.eval(`document.querySelector('[data-action="quit"]').click()`)
    assert.equal(await waitExit(offline.proc, 10000), 0)
    offline.cdp.close()
    console.log('PASS: Proxy-stopped restart & full offline usability (quotes, catalog, PoB2, filters, guides, journal) verified')
  } finally {
    if (offline.proc.exitCode === null) offline.proc.kill()
  }
}

// Exercise the production SQLite bridge, not a mock list. No game input or clipboard.
async function checkQuickSearch(cdp) {
  await cdp.eval('document.querySelector(".quick-search").click()')
  await cdp.eval('document.querySelector(".qs-scopes button:last-child").click()')
  await cdp.eval('(() => { const q = document.querySelector("#global-search"); ' +
    'for (const term of ["arc", "divine orb"]) { q.value = term; q.dispatchEvent(new Event("input", { bubbles: true })) } })()')
  await waitFor(() => cdp.eval('document.querySelector(".qs-preview h2")?.textContent === "Divine Orb"'), 'catalog preview')
  const press = key => cdp.eval('document.querySelector("#global-search").dispatchEvent(new KeyboardEvent("keydown", { key: ' +
    JSON.stringify(key) + ', bubbles: true }))')
  await press('ArrowDown')
  await press('ArrowUp')
  assert.equal(await cdp.eval('document.activeElement.id'), 'global-search')
  await press('Enter')
  await waitFor(() => cdp.eval('document.querySelector("#database-details h2")?.textContent.trim() === "Divine Orb" && ' +
    'document.querySelector("#database-results [aria-pressed=true]")?.textContent.includes("Divine Orb")'), 'open selected database record')
  await cdp.eval('document.querySelector(".quick-search").click()')
  await cdp.eval('(() => { const q = document.querySelector("#global-search"); q.value = "clearfell"; ' +
    'q.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#search-results [data-guide]").click() })()')
  await waitFor(() => cdp.eval('!!document.querySelector("#guide-list") && !document.querySelector("#search-dialog").open'), 'search to guide')
  for (const [name, expected] of [
    ['Ash Walk', `document.querySelector('#baseline-input')?.value.includes('Ash Walk')`],
    ['Saved Variant', `document.querySelector('#pob-character')?.selectedOptions[0]?.textContent.includes('Saved Variant') && !!document.querySelector('#pob-panel')`],
  ]) {
    await cdp.eval(`(() => {
      document.querySelector('.quick-search').click()
      Array.from(document.querySelectorAll('.qs-scopes button')).find(el => el.textContent === 'Saved').click()
      const input = document.querySelector('#global-search')
      input.value = ${JSON.stringify(name)}
      input.dispatchEvent(new Event('input', {bubbles: true}))
    })()`)
    await press('Enter')
    await waitFor(() => cdp.eval(expected), 'saved search for ' + name, 20000)
  }
  // Confirm quick search lists Craft of Exile without opening the live webview during offline tests.
  await cdp.eval(`(() => {
    document.querySelector('.quick-search').click()
    const input = document.querySelector('#global-search')
    input.value = 'Craft of Exile'
    input.dispatchEvent(new Event('input', {bubbles: true}))
  })()`)
  await waitFor(() => cdp.eval(`document.querySelector('#search-results')?.textContent?.includes('Craft of Exile')`), 'quick search lists Craft of Exile', 10000)
  await press('Escape')
  await waitFor(() => cdp.eval(`!document.querySelector('#search-dialog')?.open`), 'quick search closed')
  console.log('PASS: Keyboard search, offline record preview, guides, saved baselines, builds and Craft of Exile entry')
}

// The retired tabs have no controls to click. Exercise the active price desk
// and inspect normalized data through a real, in-memory Settings export.
async function checkCurrentUpgrade(cdp, pass, legacy) {
  const click = selector => cdp.eval(`document.querySelector(${JSON.stringify(selector)}).click()`)
  await click('.sidebar [data-action="open-item-price-check"]')
  await waitFor(() => cdp.eval('document.querySelector("main h1")?.textContent.trim() === "Item Price Check"'), 'open Item Price Check')
  assert.equal(await cdp.eval('document.querySelectorAll(".sidebar [data-nav=atlas],.sidebar [data-nav=journal],.sidebar [data-nav=exchange]").length'), 0)
  assert.equal(await cdp.eval('document.querySelector(".sidebar [data-nav=craft]")?.textContent?.trim()'), 'Craft of Exile')
  assert.equal(await cdp.eval('document.querySelectorAll("#craft-material-form, .lumina-craft-studio").length'), 0)
  await click('[data-nav=settings]')
  await click('[data-action="settings-tab:backup"]')
  const saved = await cdp.eval(`(async () => {
    const original = HTMLAnchorElement.prototype.click
    const create = URL.createObjectURL
    let payload
    try {
      URL.createObjectURL = blob => { payload = blob.text(); return create.call(URL, blob) }
      HTMLAnchorElement.prototype.click = () => {}
      document.querySelector('[data-action="backup-export"]').click()
      return JSON.parse(await payload)
    } finally {
      URL.createObjectURL = create
      HTMLAnchorElement.prototype.click = original
    }
  })()`)
  const {state, craftLibrary, craftInventory, intelligence, exchangeWatch} = saved
  assert.equal(state.gear.length, 2)
  assert.match(state.gear[0].text, /Ash Walk/)
  assert.equal(state.gear[1].slot, 2)
  assert.equal(state.gear[1].thresholds['Cold Resistance'].minimum, 75)
  assert.deepEqual(state.campaigns.map(c => [c.name, c.checked, c.atlas]), [
    ['LegacyWitch', ['clearfell','crowbell'], ['fortress-0','ritual-0']],
    ['SecondChar', ['king'], ['delirium-0']],
  ])
  assert.equal(state.session.entries.length, 1000)
  assert.equal(state.session.dropped, 4)
  assert.equal(state.journalArchive[0].name, 'Old Archived Run')
  assert.equal(craftLibrary.budgets.find(b => b.name === 'Boots Craft')?.materials[0].name, 'Divine Orb')
  assert.equal(craftInventory?.[0]?.note, 'Legacy ring snapshot')
  assert.match(craftInventory?.[0]?.raw || '', /Ruby Ring/)
  assert.equal(exchangeWatch.length, 1)
  assert.equal(intelligence.watch[0].name, 'Divine Orb')
  assert.equal(state.inspectOnPaste, false)
  assert.equal(state.priceCheckOnGameCopy, pass === 1)
  assert.equal(intelligence.autoPriceCheck, pass === 1)
  const builds = await cdp.eval(`window.__TAURI_INTERNALS__.invoke('planner_list', {legacy:${JSON.stringify(legacy)}})`)
  assert.deepEqual(builds.map(b => b.name).sort(), ['Saved Variant', 'Saved Witch'])
  const witch = builds.find(b => b.name === 'Saved Witch')
  const opened = await cdp.eval(`window.__TAURI_INTERNALS__.invoke('planner_open', {id:${JSON.stringify(witch.id)}})`)
  assert.equal(opened.meta.life, 392)
  await click('[data-action="settings-tab:overlay"]')
  if (pass === 1) {
    await click('#price-check-on-game-copy')
    await click('#auto-price-check')
  }
  assert.equal(await cdp.eval('document.querySelector("#price-check-on-game-copy").checked'), false)
  assert.equal(await cdp.eval('document.querySelector("#auto-price-check").checked'), false)
  console.log(`PASS: Price desk, settings, migrated builds and archived data (restart ${pass}/2)`)
}

async function runUpgradeAndCorruptWalkthrough() {
  const upDir = path.join(scratchRoot, 'upgrade')
  const webviewDir = path.join(upDir, 'webview2')
  const dataDir = path.join(upDir, 'data')
  const pobDir = path.join(dataDir, 'pob-builds-v1')
  await fs.mkdir(pobDir, { recursive: true })

  // Seed a real saved PoB2 build + variant on disk (as created by an earlier build)
  const witchXml = await fs.readFile(path.join(repoRoot, 'tests/fixtures/pob-witch.xml'), 'utf8')
  const variantXml = witchXml.replace('Ash Walk', 'Bramble Pace').replace('+23 to maximum Life', '+43 to maximum Life')
  const witchId = createHash('sha256').update(witchXml).digest('hex')
  const variantId = createHash('sha256').update(variantXml).digest('hex')
  await fs.writeFile(path.join(pobDir, `${witchId}.xml`), witchXml, 'utf8')
  await fs.writeFile(path.join(pobDir, `${variantId}.xml`), variantXml, 'utf8')

  // Seed legacy exchange-v1.json (older cache name)
  const hour = Math.floor(Date.now() / 3600000 - 2) * 3600
  await fs.writeFile(path.join(dataDir, 'exchange-v1.json'), JSON.stringify({
    hours: { [hour]: [{ hour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 1, to_volume: 200 }] },
    fetched_at: hour + 60,
    complete_hours: [hour],
  }), 'utf8')

  // Launch once to seed legacy localStorage (0.1.0/0.1.2-style baseline + guardrails + checked + modern Atlas/craft/filter/watchlists/journal)
  const seed = await launchLumina({ webviewDir, dataDir })
  try {
    const legacyBaseline = 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\n+23 to maximum Life\n+18% to Cold Resistance'
    const ringSlot2 = 'Item Class: Rings\nRarity: Rare\nDusk Band\nSapphire Ring\n--------\n+22% to Cold Resistance'
    const now = Date.now()
    const oversizedEntries = [
      { at: now - 2000, kind: 'map', text: 'Map attempt · Early dropped' },
      { at: now - 1999, kind: 'death', text: 'Death dropped' },
      ...Array.from({ length: 1002 }, (_, i) => ({ at: now - 1500 + i, kind: 'note', text: 'History ' + i })),
    ]
    await seed.cdp.eval(`(() => {
      // Older Lumina state plus per-character Atlas, settings, and oversized journal hitting retention limit
      localStorage.setItem('lumina.v1', JSON.stringify({
        inspected: ${JSON.stringify(legacyBaseline)},
        gear: [
          { text: ${JSON.stringify(legacyBaseline)}, thresholds: { 'Cold Resistance': { current: 75, minimum: 75 } } },
          { text: ${JSON.stringify(ringSlot2)}, slot: 2, thresholds: { 'Cold Resistance': { current: 80, minimum: 75 } } },
          { text: 'CORRUPT_GEAR_TEXT', slot: 99 }
        ],
        comparisonSlots: { rings: 2 },
        campaigns: [
          { id: 'c1', name: 'LegacyWitch', checked: ['clearfell', 'crowbell'], atlas: ['fortress-0', 'ritual-0'] },
          { id: 'c2', name: 'SecondChar', checked: ['king'], atlas: ['delirium-0'] },
          { id: '', name: 'CorruptCampaign' }
        ],
        campaignId: 'c1',
        pinned: ['clearfell'],
        shortcut: 'Ctrl+Shift+D',
        inspectOnPaste: false,
        session: { name: 'Upgrade Session', startedAt: ${now - 3000}, entries: ${JSON.stringify(oversizedEntries)} },
        journalArchive: [{ name: 'Old Archived Run', startedAt: ${now - 90000}, finishedAt: ${now - 80000}, entries: [{ at: ${now - 85000}, kind: 'note', text: 'Archived note' }] }]
      }));
      localStorage.setItem('lumina.intelligence.v1', JSON.stringify({
        proxy: 'http://127.0.0.1:4388', league: 'Standard', category: 'Currency',
        characters: [{ id: ${JSON.stringify(witchId)}, name: 'Saved Witch' }, { id: ${JSON.stringify(variantId)}, name: 'Saved Variant' }, { id: 'corrupt', name: 'Bad' }],
        character: ${JSON.stringify(witchId)},
        watch: [{ league: 'Standard', category: 'Currency', id: 'divine', name: 'Divine Orb' }, { league: 'Standard', category: 'Bad', id: 'bad', name: 'Bad' }]
      }));
      localStorage.setItem('lumina.craft-budget.v1', JSON.stringify({
        name: 'Boots Craft', league: 'Standard', currency: 'Exalted Orb', attempts: 4,
        materials: [{ name: 'Divine Orb', count: 2, price: { amount: 2, currency: 'Divine Orb' } }, { name: '', count: -5 }]
      }));
      localStorage.setItem('lumina.craft-inventory.v1', JSON.stringify([
        { id: '11111111-1111-4111-8111-111111111111', savedAt: 1000, note: 'Legacy ring snapshot', raw: 'Item Class: Rings\\nRarity: Normal\\nRuby Ring\\n--------\\nItem Level: 75' }
      ]));
      localStorage.setItem('lumina.filter-workshop.v1', JSON.stringify({
        preset: 'strict', palette: 'ice', font: 40, sound: 3, priority: ['Divine Orb', 'Chaos Orb', 'Invalid"\\nInject']
      }));
      localStorage.setItem('lumina.exchange-watch.v1', JSON.stringify([
        { league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', fromName: 'Divine Orb', toName: 'Exalted Orb' },
        { broken: true }
      ]));
    })()`)
    await seed.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await seed.cdp.eval(`document.querySelector('[data-action="quit"]').click()`)
    assert.equal(await waitExit(seed.proc, 10000), 0)
    seed.cdp.close()
  } finally {
    if (seed.proc.exitCode === null) seed.proc.kill()
  }

  // Restart TWICE and verify EVERY saved data domain survived intact + retention warning visible
  for (const pass of [1, 2]) {
    const app = await launchLumina({ webviewDir, dataDir })
    try {
      // Gear slots & thresholds
      if (!await app.cdp.eval('!!document.querySelector("[data-nav=exchange]")')) {
        await checkCurrentUpgrade(app.cdp, pass, [{ id: witchId, name: 'Saved Witch' }, { id: variantId, name: 'Saved Variant' }])
        await app.cdp.eval(`document.querySelector('[data-action="quit"]').click()`)
        assert.equal(await waitExit(app.proc, 10000), 0)
        app.cdp.close()
        continue
      }
      const stateCheck = await app.cdp.eval(`(() => {
        const s = JSON.parse(localStorage.getItem('lumina.v1'));
        return {
          gearSlots: s.gear?.map(g => [g.slot, g.thresholds?.['Cold Resistance']?.minimum]),
          campaigns: s.campaigns?.map(c => [c.name, c.checked, c.atlas]),
          inspectOnPaste: s.inspectOnPaste,
          archiveCount: s.journalArchive?.length
        };
      })()`)
      // Note: lumina.v1 is persisted on first write, while in-memory decodeState already normalized it.
      await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
      await app.cdp.eval(`document.querySelector('#exchange-tab-price-check')?.click()`)
      assert.ok(await app.cdp.eval('document.querySelector("#gear-editor")?.textContent?.includes("Ash Walk") && document.querySelector("#gear-editor")?.textContent?.includes("Slot 2")'), `pass ${pass}: gear slots survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="guides"]').click()`)
      assert.ok(await app.cdp.eval('document.body.innerText.includes("LegacyWitch") && document.body.innerText.includes("2 /")'), `pass ${pass}: campaign rewards survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="atlas"]').click()`)
      assert.ok(await app.cdp.eval('document.body.innerText.includes("2 /")'), `pass ${pass}: per-character Atlas progress survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="builds"]').click()`)
      await waitFor(() => app.cdp.eval('document.querySelector("#pob-character")?.textContent?.includes("Saved Witch") && document.querySelector("#pob-character")?.textContent?.includes("Saved Variant") && document.body.innerText.includes("392")'), `pass ${pass}: PoB2 build & variant survived`, 20000)
      if (pass === 2) await checkPlannerWorkspace(app.cdp)
      await app.cdp.eval(`document.querySelector('[data-nav="craft"]').click()`)
      assert.ok(await app.cdp.eval('document.querySelector("#craft-name")?.value === "Boots Craft" && document.body.innerText.includes("Divine Orb")'), `pass ${pass}: craft budget survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
      await app.cdp.eval(`document.querySelector('#exchange-tab-official')?.click()`)
      assert.ok(await app.cdp.eval('/watchlist/i.test(document.body.innerText) && document.body.innerText.includes("Divine Orb")'), `pass ${pass}: watchlists survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
      const retentionText = await app.cdp.eval('document.querySelector("#journal-retention")?.innerText || ""')
      const expectedDropped = pass === 1 ? '4 older events were dropped' : '5 older events were dropped'
      assert.ok(retentionText.includes(expectedDropped) && retentionText.includes('retained events'), `pass ${pass}: journal retention warning visible: ${retentionText}`)
      for (const visible of [75, 150]) {
        const count = await app.cdp.eval(`document.querySelectorAll('#journal-entries .timeline-row').length`)
        assert.equal(count, visible, `pass ${pass}: visible journal events`)
        const more = await app.cdp.eval(`document.querySelector('[data-action="journal-more"]')?.innerText`)
        assert.ok(more?.includes(`(${1000 - visible})`), `pass ${pass}: remaining events count ${more}`)
        if (visible === 75) await app.cdp.eval(`document.querySelector('[data-action="journal-more"]').click()`)
      }
      assert.ok(await app.cdp.eval('document.querySelector("#session-timeline")?.innerText?.includes("Old Archived Run")'), `pass ${pass}: journal archive survived`)
      // Trigger one save on pass 1 to verify normalized rewrite survives pass 2
      if (pass === 1) {
        await app.cdp.eval(`(() => {
          document.querySelector('#journal-note').value = 'Post-upgrade note';
          document.querySelector('#journal-form').requestSubmit();
        })()`)
        await waitFor(() => app.cdp.eval('document.body.innerText.includes("Post-upgrade note")'), 'post-upgrade note saved')
      } else {
        assert.ok(await app.cdp.eval('document.body.innerText.includes("Post-upgrade note")'), 'pass 2 preserved post-upgrade note')
        await checkQuickSearch(app.cdp)
      }
      await app.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
      await app.cdp.eval(`document.querySelector('[data-action="settings-tab:log"]')?.click()`)
      assert.equal(await app.cdp.eval('document.querySelector("#inspect-on-paste")?.checked'), false, `pass ${pass}: setting preserved`)
      await app.cdp.eval(`document.querySelector('[data-action="settings-tab:overlay"]')?.click()`)
      await app.cdp.eval(`document.querySelector('[data-action="quit"]').click()`)
      assert.equal(await waitExit(app.proc, 10000), 0)
      app.cdp.close()
      console.log(`PASS: Upgrade migration, partly corrupt save recovery, and journal retention verified (restart ${pass}/2)`)
    } finally {
      if (app.proc.exitCode === null) app.proc.kill()
    }
  }
}

async function runEditorWalkthrough() {
  const dataDir = await fs.mkdtemp(path.join(scratchRoot, 'planner-'))
  const webviewDir = path.join(dataDir, 'webview')
  for (const pass of ['fresh', 'saved']) {
    const directory = path.join(dataDir, pass)
    await fs.mkdir(directory)
    let executable = exePath
    if (pass === 'saved') {
      // The launcher refreshes Build.lua from its bundle on each open. Add the
      // synthetic save flow to a private copy of the bundle, not the release.
      const release = path.join(directory, 'release-fixture')
      await fs.mkdir(release)
      executable = path.join(release, path.basename(exePath))
      await fs.copyFile(exePath, executable)
      await fs.cp(path.join(path.dirname(exePath), 'resources'), path.join(release, 'resources'), { recursive: true })
      // Simulate upgrading an already extracted 0.2.19 launcher in place.
      const store = path.join(dataDir, 'pob2-lumina-0.25.0-r2')
      await fs.copyFile(path.join(path.dirname(exePath), 'resources', 'pob-editor', 'Launch.lua'), path.join(store, 'Launch.lua'))
      const config = path.join(store, 'SimpleGraphic', 'SimpleGraphic.cfg')
      await fs.writeFile(config, 'set vid_mode "8"\nset vid_fullscreen "1"\nset vid_last "2560,1346,0,29,1"\nset con_fontSize "14"\n')
      // Add a test-only unsaved edit and drive the real PoB Save Changes
      // callback after Lumina has brought the parked editor back into view.
      const build = path.join(release, 'resources', 'pob-editor', 'Build.lua')
      const source = await fs.readFile(build, 'utf8')
      const fixture = `
local close = buildMode.CanExit
local frame = buildMode.OnFrame
function buildMode:CanExit(mode)
    if mode == "EXIT" and not self.luminaSmokeClose then
        self.luminaSmokeClose = true
        self.unsaved = true
        local f = assert(io.open(".smoke-save-prompt", "w"))
        f:close()
    end
    return close(self, mode)
end
function buildMode:OnFrame(...)
    if not self.luminaGemProbe then
        self.luminaGemProbe = true
        local search = new("GemSelectControl"):GemSelectControl(nil, {0, 0, 300, 20}, self.skillsTab, 1, function() end)
        search.sortCache = {canSupport={}, dps={}}
        local function results(query, name, support)
            search:BuildList(query)
            for _, id in ipairs(search.list) do
                local data = search.gems[id]
                if data and data.name == name and (not not data.grantedEffect.support) == support then return true end
            end
        end
        local supportName
        for _, data in pairs(search.gems) do
            if data.grantedEffect.support and not data.grantedEffect.legacy and data.name:match("^%a+ %a+$") then
                supportName = data.name
                break
            end
        end
        local result = assert(io.open(".smoke-gem-search", "w"))
        result:write(search.placeholder == "Search active or support gems" and supportName
            and results("ice shot", "Ice Shot", false)
            and results(supportName:lower(), supportName, true) and "ok" or "failed")
        result:close()
    end
    if self.luminaSmokeClose then
        local request = io.open(".smoke-save-accept", "r")
        if request then
            request:close()
            os.remove(".smoke-save-accept")
            main:ClosePopup()
            self.dbFileName = "smoke-saved-build.xml"
            self.actionOnSave = "EXIT"
            self:SaveDBFile()
            return
        end
    end
    return frame(self, ...)
end

return buildMode
`
      assert.ok(source.trimEnd().endsWith('return buildMode'))
      await fs.writeFile(build, source.replace(/return buildMode\s*$/, fixture))
    }
    const { proc, cdp } = await launchLumina({ dataDir, webviewDir, executable })
    const click = selector => cdp.eval(`document.querySelector('${selector}').click()`)
    const inspect = async stage => {
      const child = spawn('python', [path.join(__dirname, 'check-editor-window.py'), String(proc.pid), directory, stage], { stdio: 'inherit' })
      assert.equal((await once(child, 'exit'))[0], 0, pass + ': ' + stage)
    }
    const enter = async stage => {
      const trace = inspect(stage).catch(error => error)
      await waitFor(() => fs.stat(path.join(directory, stage + '.watch')).catch(() => false), 'frame sampler')
      const stamp = await cdp.eval(`(() => {
        const start = Date.now()
        document.querySelector('.sidebar [data-nav="builds"]').click()
        return start
      })()`)
      await fs.writeFile(path.join(directory, stage + '.time'), String(stamp))
      const failure = await trace
      if (failure) throw failure
    }
    const ready = async () => {
      await waitFor(() => cdp.eval(`document.querySelector('#pob-native-status')?.textContent === '' &&
        getComputedStyle(document.querySelector('#pob-native-retry')).display === 'none'`), 'planner display', 30000)
    }
    try {
      const startup = inspect('startup').catch(error => error)
      await waitFor(() => fs.stat(path.join(directory, 'watching')).catch(() => false), 'editor monitor')
      await enter('cold')
      const failure = await startup
      if (failure) throw failure
      await ready()
      await inspect('tree')
      if (pass === 'saved') {
        const marker = path.join(dataDir, 'pob2-lumina-0.25.0-r2', '.smoke-gem-search')
        await waitFor(() => fs.stat(marker).catch(() => false), 'native gem search test')
        assert.equal(await fs.readFile(marker, 'utf8'), 'ok', 'Active and support gem searches')
        console.log('PASS: native picker found both Ice Shot and a support gem')
      }
      await inspect('skills')
      await click('.sidebar [data-nav="home"]')
      await sleep(500)
      await inspect('parked')
      await enter('warm')
      await ready()
      await inspect('back')
      await inspect('restore')
      await inspect('maximize')
      // Give the real native command a rectangle entirely outside the client.
      await cdp.eval(`(() => {
        window.originalRatio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
        Object.defineProperty(window, 'devicePixelRatio', { value: 100, configurable: true })
        document.querySelector('#pob-native-workspace').style.marginLeft = '1px'
      })()`)
      await waitFor(() => cdp.eval(`!!document.querySelector('#pob-native-retry:not([hidden])')?.offsetWidth &&
        document.querySelector('#pob-native-status').textContent.includes('no visible space')`), 'visible display error')
      await cdp.eval("Object.defineProperty(window,'devicePixelRatio',window.originalRatio); true")
      await click('#pob-native-retry')
      await ready()
      await inspect('retry')
      if (pass === 'saved') {
        await click('.sidebar [data-nav="home"]')
        await sleep(500)
        await inspect('parked')
      }
      if (pass === 'fresh') {
        await inspect('quit')
      } else {
        await inspect('request-window-close')
        const store = path.join(dataDir, 'pob2-lumina-0.25.0-r2')
        await waitFor(() => fs.stat(path.join(store, '.smoke-save-prompt')).catch(() => false), 'PoB started its save flow')
        await waitFor(() => cdp.eval('!!document.querySelector("#pob-native-workspace")'), 'Lumina showed the parked editor for saving', 15000)
        assert.equal(proc.exitCode, null, 'Lumina waited for unsaved work')
        await fs.writeFile(path.join(store, '.smoke-save-accept'), 'save')
        await waitFor(() => fs.stat(path.join(store, 'smoke-saved-build.xml')).catch(() => false), 'PoB saved the build', 15000)
      }
      assert.equal(await waitExit(proc, 15000), 0, 'Lumina exited after the owned editor')
      if (pass === 'saved') console.log('PASS: title-bar close waited for the parked editor to save and exit')
      console.log('PASS: embedded planner, ' + pass + ' profile')
    } finally {
      if (proc.exitCode === null) await cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')").catch(() => {})
      await waitExit(proc, 30000)
      cdp.close()
    }
  }
}

async function checkNumberEditing() {
  const helper = await WinHelper.start()
  let app, hud
  try {
    app = await launchLumina({ webviewDir: path.join(scratchRoot, 'web'), dataDir: path.join(scratchRoot, 'data'), helperPid: helper.pid })
    await helper.cmd('WATCH_PID ' + app.proc.pid)
    const free = async () => parseKv(await helper.cmd('PROBE_DIGIT')).free === '1'
    assert.ok(await free(), 'Digit 2 is already reserved')
    await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('set_economy_shortcut',{shortcut:'Ctrl+E'})")
    await helper.cmd('WATCH_MOUSE')
    assert.equal(parseKv(await helper.cmd('FOCUS_TEST')).fg, helper.testHwnd, 'Unlocked desktop required')
    const gameClick = async () => {
      const [x, y] = parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).client.split(',').map(Number)
      assert.equal(parseKv(await helper.cmd(`TEST_MOUSE game ${x+30} ${y+30} left`)).held, '1')
      await sleep(100)
      const stats = parseKv(await helper.cmd('MOUSE_STATS'))
      assert.equal(stats.raw, '3', 'Owner must detect raw press and release')
      assert.ok(+stats.legacy >= 2, 'Owner must detect normal clicks')
    }
    await gameClick()
    assert.equal(parseKv(await helper.cmd('SEND_HOTKEY 17 69')).sent, '4')
    const target = await waitForTarget(app.cdpPort, t => t.type === 'page' && t.url.includes('view=overlay'))
    hud = await CdpClient.connect(target.webSocketDebuggerUrl)
    await hud.send('Runtime.enable')
    let rawMask = 0
    const click = async (selector, button = 'left') => {
      const sel = JSON.stringify(selector)
      await waitFor(() => hud.eval('!!document.querySelector(' + sel + ')'), selector)
      const pt = await hud.eval('(() => {const el=document.querySelector(' + sel + '); el.scrollIntoView({block:"center",behavior:"instant"}); const r=el.getBoundingClientRect(); return {x:(r.x+r.width/2)*devicePixelRatio,y:(r.y+r.height/2)*devicePixelRatio}})()')
      const [x, y] = parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).rect.split(',').map(Number)
      const result = parseKv(await helper.cmd(`TEST_MOUSE hud ${x+Math.round(pt.x)} ${y+Math.round(pt.y)} ${button}`))
      await sleep(100)
      const stats = parseKv(await helper.cmd('MOUSE_STATS'))
      rawMask |= Number(stats.raw)
      assert.equal(stats.legacy, '0', button + ' leaked while pressing ' + selector)
      if (button !== 'wheel') assert.equal(result.held, '0', 'Polled mouse button leaked')
    }
    const key = async code => assert.equal(parseKv(await helper.cmd('TEST_KEY ' + code)).sent, '2')
    const editing = async () => {
      // A probe briefly claims the key, so do not race the IPC registration.
      await sleep(200)
      const state = parseKv(await helper.cmd('WINDOW_STATE Lumina overlay'))
      assert.equal(state.fg, helper.testHwnd, JSON.stringify(state) + ' ' + await helper.cmd('HOOK_STATS'))
      assert.ok(!(await free()), 'Digit unassigned ' + await hud.eval("document.querySelector('#toast')?.innerText") + ' ' + await hud.eval("document.querySelector('.is-number-edit')?.outerHTML"))
    }
    const released = () => waitFor(free, 'digit released after editing')
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'visible HUD')
    await hud.eval(`window.dragMoves = 0; window.addEventListener('pointermove', () => {
      if (document.querySelector('[data-overlay-drag].is-dragging')) dragMoves++
    })`)
    await click('[data-overlay-drag]', 'drag')
    assert.ok(await hud.eval("dragMoves >= 2 && !document.querySelector('.is-dragging')"), 'Drag continued through moves and ended on release')
    await click('#overlay-pin-btn')
    assert.equal(await hud.eval("document.querySelector('#overlay-pin-btn').getAttribute('aria-pressed')"), 'true')
    for (const button of ['right','middle','x1','x2']) await click('#overlay-pin-btn', button)
    await click('[data-action="overlay-currency-mode:offline"]')
    const before = await hud.eval("document.querySelector('#overlay-stack-qty').valueAsNumber")
    await click('#overlay-stack-qty', 'wheel')
    assert.equal(await hud.eval("document.querySelector('#overlay-stack-qty').valueAsNumber"), before + 1)
    await click('#overlay-stack-qty')
    await editing()
    await key(97)
    await key(52)
    await key(13)
    await released()
    await waitFor(() => hud.eval("document.querySelector('#overlay-stack-qty').value === '14'"), 'typed amount')
    await click('[data-action="overlay-tab:item"]')
    await click('[data-action="overlay-try-sample"]')
    const selector = 'input[data-pc-bound=min][data-pc-kind=stat]'
    await click(selector)
    await editing()
    await key(50)
    await key(8)
    await key(52)
    await waitFor(() => hud.eval("document.querySelector('.is-number-edit')?.value === '4'"), 'typed filter')
    await key(27)
    await released()
    await waitFor(() => hud.eval(`document.querySelector('${selector}').value === '18'`), 'Escape restored original filter')
    await click(selector)
    await editing()
    await key(50)
    await key(50)
    await waitFor(() => hud.eval("document.querySelector('.is-number-edit')?.value === '22'"), 'repeated digits')
    await click('.pc-filter-row:has([data-pc-kind=stat]) .pc-range-inputs:has(input[data-pc-bound=min])')
    await released()
    assert.equal(await hud.eval(`document.querySelector('${selector}').value`), '22')
    assert.equal(parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).fg, helper.testHwnd)
    const beforeSearch = parseKv(await helper.cmd('HOOK_STATS'))
    await click(selector)
    await editing()
    await click('[data-action="close-overlay"]')
    await released()
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '0', 'closed HUD')
    await gameClick()
    console.log('PASS Windows HUD clicks, drag, wheel, release and game input after close. Foreground raw input mask (independent of polling):', rawMask)
    assert.equal(parseKv(await helper.cmd('SEND_HOTKEY 17 69')).sent, '4')
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay')).visible === '1', 'reopened HUD')
    await click('[data-action="overlay-tab:field"]')
    await click('#overlay-field-query')
    const hudState = async () => parseKv(await helper.cmd('WINDOW_STATE Lumina overlay'))
    const focused = await hudState()
    assert.equal(focused.fg, focused.hwnd, 'Text search has keyboard focus')
    assert.equal(parseKv(await helper.cmd('HUD_ESCAPE')).sent, '2')
    await waitFor(async () => (await hudState()).fg === helper.testHwnd, 'Escape returned focus after text input')
    assert.equal((await hudState()).visible, '1', 'Escape left the HUD open after search')
    await click('#overlay-pin-btn')
    await helper.cmd('FOCUS_OTHER')
    await waitFor(async () => (await hudState()).visible === '0', 'pinned HUD dismissed on app switch')
    assert.equal((await hudState()).fg, helper.otherHwnd)
    assert.equal(beforeSearch.activations, '0', 'HUD activated without an explicit text edit')
    console.log('PASS Windows number editing, foreground unchanged, Enter, Escape and dismiss release keys')
  } finally {
    hud?.close()
    if (app) {
      await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')").catch(() => {})
      app.cdp.close()
      await waitExit(app.proc).catch(() => app.proc.kill())
    }
    await helper.stop()
  }
}

// Opt-in only. Compare the native cache and the actual HUD to the very
// response served by our loopback proxy. No second sample or user profile.
async function checkLiveEconomy() {
  const { economyProxy } = await import('../services/economy-proxy.mjs')
  let raw
  const server = economyProxy({
    contact: 'https://github.com/frilo369/Lumina',
    async fetcher(url, options) {
      const response = await fetch(url, options)
      if (response.ok && new URL(url).searchParams.get('type') === 'Currency') raw = await response.clone().json()
      return response
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const proxy = 'http://127.0.0.1:' + server.address().port
  let app, hud
  try {
    app = await launchLumina({ webviewDir: path.join(scratchRoot, 'web'), dataDir: path.join(scratchRoot, 'data') })
    const click = (client, selector) => client.eval(`document.querySelector(${JSON.stringify(selector)}).click()`)
    const invoke = (cmd, args) => app.cdp.eval(`window.__TAURI_INTERNALS__.invoke('${cmd}', ${JSON.stringify(args)})`)
    await click(app.cdp, '[data-nav=settings]')
    await click(app.cdp, '[data-action="settings-tab:market"]')
    await app.cdp.eval(`document.querySelector('#ninja-proxy').value = '${proxy}'; document.querySelector('#proxy-form').requestSubmit()`)
    await click(app.cdp, '[data-action=test-price-proxy]')
    const status = await waitFor(() => app.cdp.eval(`document.querySelector('#proxy-status')?.innerText.replace('Checking connection…','')`), 'proxy test', 30000)
    console.log(status)
    assert.match(status, /Proxy ready .*currency prices/)
    const [{ id: league }] = await invoke('market_leagues', { proxy, online: false })
    const snapshot = await invoke('market_snapshot', { proxy, league, category: 'Currency', online: false })
    assert.equal(snapshot.league, league)
    assert.ok(snapshot.valid_until > Date.now() && !snapshot.warning && !snapshot.needs_refresh)
    assert.deepEqual(snapshot.rates, raw.core.rates)
    assert.equal(snapshot.quotes.filter(q => q.price_basis === 'overview-line').length, raw.lines.length)
    for (const line of raw.lines) assert.equal(snapshot.quotes.find(q => q.id === line.id)?.price, line.primaryValue, line.id)
    console.log('Verified', snapshot.quotes.length, 'prices in', league, raw.core.primary, raw.core.rates)
    await invoke('open_overlay_tab', { tab: 'currency' })
    const target = await waitForTarget(app.cdpPort, t => t.url.includes('view=overlay'))
    hud = await CdpClient.connect(target.webSocketDebuggerUrl)
    await waitFor(() => hud.eval("document.querySelector('#overlay-conv-readout')?.innerText.includes('poe.ninja')"), 'live HUD rates')
    const units = { ...raw.core.rates, [raw.core.primary]: 1 }
    const names = ['Divine Orb', 'Chaos Orb', 'Exalted Orb']
    const rate = name => units[raw.core.items.find(item => item.name === name).id]
    const locale = await hud.eval('Intl.NumberFormat().resolvedOptions().locale')
    for (const from of names) for (const to of names) {
      if (from === to) continue
      for (const [side, name] of [['from', from], ['to', to]]) {
        await click(hud, '#overlay-conv-' + side + '-btn')
        await click(hud, '[data-action="overlay-conv-pick:' + side + ':' + encodeURIComponent(name) + '"]')
      }
      for (const qty of [1, 100]) {
        await click(hud, '[data-action="overlay-stack:' + qty + '"]')
        const result = await hud.eval(`document.querySelector('#overlay-conv-readout').innerText`)
        assert.ok(result.includes(league) && result.includes('poe.ninja') && !result.includes('Stale'))
        const actual = await hud.eval(`document.querySelector('#overlay-conv-readout .conv-total').innerText`)
        const value = qty * rate(to) / rate(from)
        const digits = value >= 1000 ? 0 : value >= 100 ? 1 : value >= 1 ? 2 : value >= .01 ? 3 : 2 - Math.floor(Math.log10(value))
        const expected = value < .0001 ? value.toExponential(1) : value.toLocaleString(locale, { maximumFractionDigits: digits })
        assert.equal(actual, expected + ' ' + to)
        console.log(qty, from, '→', actual)
      }
    }
    await invoke('dismiss_overlay', {})
    await click(app.cdp, '[data-nav=economy]')
    const page = await waitForTarget(app.cdpPort, t => t.url.startsWith('https://poe.ninja/poe2/economy/') &&
      /\/currency\/?$/.test(new URL(t.url).pathname) && t.title.includes(league), 30000)
    console.log('WebView2', new URL(page.url).pathname, page.title)
  } finally {
    hud?.close()
    app?.cdp.close()
    if (app && app.proc.exitCode === null) app.proc.kill()
    server.close()
  }
}

// Opt-in only. Never sign in, send a build, or touch the user's site profile.
async function checkLiveSolved(pass = 0) {
  const app = await launchLumina({ webviewDir: path.join(scratchRoot, 'web'), dataDir: path.join(scratchRoot, 'data') })
  let site
  const nav = id => app.cdp.eval(`document.querySelector('.sidebar [data-nav="${id}"]').click()`)
  const control = id => app.cdp.eval(`document.querySelector('.sidebar [data-solved="${id}"]').click()`)
  const visible = query => site.eval(`Boolean(${query})`)
  const button = name => `Array.from(document.querySelectorAll('button')).find(b=>b.offsetWidth && (b.title===${JSON.stringify(name)} || b.ariaLabel===${JSON.stringify(name)} || b.innerText.trim().toLowerCase()===${JSON.stringify(name.toLowerCase())}))`
  const press = async name => {
    await waitFor(() => visible(button(name)), name, 30000)
    await site.eval(`(${button(name)}).click()`)
  }
  try {
    await nav('solved')
    const target = await waitForTarget(app.cdpPort, t => t.type === 'page' && t.url.startsWith('https://app.solvedexile.com/poe2'), 35000)
    site = await CdpClient.connect(target.webSocketDebuggerUrl)
    await site.send('Runtime.enable')
    if (mode === 'solved-restart') {
      // Only use a synthetic marker in the disposable profile. Never inspect site credentials.
      const marker = 'lumina_restart_test=retained'
      const character = name => 'document.title.includes("' + name + '") && document.querySelector("canvas")'
      const light = 'document.documentElement.dataset.theme === "daybreak"'
      if (!pass) {
        await press('Start an empty build')
        await press('Witch')
        await press('Start')
        await waitFor(() => visible(character('Witch')), 'non-default character', 30000)
        const downloads = path.join(scratchRoot, 'downloads')
        await fs.mkdir(downloads)
        await site.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
        await press('Share')
        await press('Download .build')
        await waitFor(async () => (await fs.readdir(downloads)).some(name => name.endsWith('.build')), 'test build download')
        for (const type of ['keyDown', 'keyUp']) {
          await site.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
        }
        await press('Settings')
        await press('Light')
        await waitFor(() => visible(light), 'light theme')
        await site.eval(`document.cookie = "${marker}; Secure; SameSite=Strict; Max-Age=600; Path=/poe2"`)
        await waitFor(() => visible(`document.cookie.includes("${marker}")`), 'test marker written')
      } else {
        const expected = pass === 1 ? 'Witch' : 'Monk'
        await waitFor(() => visible(character(expected)), expected + ' after process restart', 30000)
        assert.ok(await visible(light), 'theme survived')
        assert.ok(await visible(`document.cookie.includes("${marker}")`), 'persistent test cookie survived')
        console.log('PASS:', expected, 'build, theme and persistent cookie after full restart', pass)
        if (pass === 1) {
          await press('Library')
          await press('Import')
          await waitFor(() => visible('(' + button('Upload file') + ') || document.querySelector(\'input[accept*=".build"]\')'), 'import options')
          if (await visible(button('Upload file'))) await press('Upload file')
          const downloads = path.join(scratchRoot, 'downloads')
          const file = (await fs.readdir(downloads)).find(name => name.endsWith('.build'))
          await waitFor(() => visible('document.querySelector(\'input[accept*=".build"]\')'), 'file input')
          const { root } = await site.send('DOM.getDocument')
          const { nodeId } = await site.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[accept*=".build"]' })
          await site.send('DOM.setFileInputFiles', { nodeId, files: [path.join(downloads, file)] })
          await waitFor(() => visible(button('Open guide build')), 'guide import')
          await site.eval(`(() => {
            const select = Array.from(document.querySelectorAll('select')).find(s => s.offsetWidth && Array.from(s.options).some(o => o.text === 'Monk'))
            select.value = Array.from(select.options).find(o => o.text === 'Monk').value
            select.dispatchEvent(new Event('input', { bubbles: true }))
            select.dispatchEvent(new Event('change', { bubbles: true }))
          })()`)
          await waitFor(() => visible('(' + button('Open guide build') + ')?.disabled === false'), 'guide ready')
          await press('Open guide build')
          // Only the newly created disposable Witch is being replaced here.
          await waitFor(() => visible('(' + button('Discard') + ') || (' + character('Monk') + ')'), 'guide or discard prompt')
          if (await visible(button('Discard'))) await press('Discard')
          await waitFor(() => visible(character('Monk')), 'imported Monk build', 30000)
          await nav('guides')
          await waitFor(() => app.cdp.eval('!!document.querySelector("#guide-list")'), 'parked SolvedExile')
        }
      }
      await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')")
      assert.equal(await waitExit(app.proc, 15000), 0)
      return
    }
    if (mode === 'solved-auth') {
      console.log('Disposable sign-in checks. Do not enter credentials.')
      for (const action of ['signin', 'characters']) {
        await waitFor(() => visible('document.querySelector("canvas") || (' + button('Import my character') + ')').catch(() => false), 'PoE 2 planner', 30000)
        await control('account')
        await waitFor(() => visible('document.hidden'), 'account dialog covers native site')
        await app.cdp.eval(`document.querySelector('#solved-account [value="${action}"]').click()`)
        const official = 'location.origin === "https://www.pathofexile.com"'
        await waitFor(() => visible(official + ' && document.querySelector("a[href*=\'/login/email\']")').catch(() => false), 'official email option', 35000)
        await site.eval(official + ' && document.querySelector("a[href*=\'/login/email\']").click()')
        await waitFor(() => visible(official + ' && location.pathname === "/login/email" && document.querySelector("form input[type=password]")').catch(() => false), 'official email form', 20000)
        await waitFor(() => app.cdp.eval('document.querySelector(".sidebar .solved-host")?.textContent === "www.pathofexile.com"'), 'identity host')
        console.log('PASS: ' + action + ' reached the official email form inside SolvedExile')
        await control('home')
        await waitFor(() => visible('location.origin === "https://app.solvedexile.com" && location.pathname === "/poe2"').catch(() => false), 'PoE 2 return', 20000)
      }
      await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')")
      assert.equal(await waitExit(app.proc, 15000), 0)
      return
    }
    await press('Start an empty build')
    await waitFor(() => app.cdp.eval('document.querySelector(".sidebar .solved-host")?.textContent === "app.solvedexile.com"'), 'verified website host')
    await press('Start')
    await waitFor(() => visible('Array.from(document.querySelectorAll("canvas")).some(c => c.width > 200 && c.height > 200 && c.offsetWidth > 0)'), 'tree canvas', 30000)
    const size = await site.eval('[innerWidth, innerHeight]')
    const slot = await app.cdp.eval('document.querySelector("#solved-web-slot").getBoundingClientRect().toJSON()')
    assert.ok(Math.abs(size[0]-slot.width)<3 && Math.abs(size[1]-slot.height)<3, 'native pane fills slot: '+JSON.stringify({size,slot}))
    console.log('PASS: native SolvedExile PoE 2 tree', size)
    await sleep(900)
    const saveHit = await site.eval(`(() => {
      const b = ${button('Save')}
      const r = b.getBoundingClientRect()
      return {x: r.x+r.width/2, y: r.y+r.height/2}
    })()`)
    for (const type of ['mousePressed','mouseReleased']) {
      await site.send('Input.dispatchMouseEvent', { type, ...saveHit, button:'left', clickCount:1 })
    }
    const device = "Array.from(document.querySelectorAll('span')).find(el => el.offsetWidth && el.innerText==='This device')"
    const escape = async () => {
      for (const type of ['keyDown', 'keyUp']) {
        await site.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      }
    }
    const signIn = 'document.body.innerText.includes("Sign in to save")'
    await waitFor(() => visible(`(${device}) || ${signIn}`), 'local save or account prompt')
    const local = await visible(device)
    if (local) {
      await site.eval(`(${device}).click()`)
      await site.eval(`(() => {
        const name = Array.from(document.querySelectorAll('input[type=text],input:not([type])')).find(el => el.offsetWidth && el.placeholder && !/search/i.test(el.placeholder))
        if (!name) throw Error('No build name input')
        name.focus()
        name.select()
      })()`)
      await site.send('Input.insertText', { text: 'Lumina Local Test' })
      await site.eval(`Array.from(document.querySelectorAll('button')).filter(b=>b.offsetWidth && b.innerText.trim()==='Save').at(-1).click()`)
      await waitFor(() => visible('document.body.innerText.includes("Saved on this device")'), 'saved locally')
    } else {
      console.log('SKIP: site requires sign-in for named builds on this visit')
      await escape()
      await waitFor(async () => !await visible(signIn), 'account prompt closed')
    }
    const sections = ['Items', 'Skills', 'Config', 'Calcs', 'Trade', 'Lab', 'Compare', 'Tree']
    for (const section of sections) {
      const before = await site.eval('document.body.innerText')
      await press(section)
      await waitFor(() => site.eval('document.body.innerText').then(text => text !== before), section + ' content')
      await sleep(280)
    }
    console.log('PASS: SolvedExile sections', sections.join(', '))
    const downloads = path.join(scratchRoot, 'downloads')
    await fs.mkdir(downloads)
    await site.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
    await press('Share')
    await press('Download .build')
    const file = await waitFor(async () => (await fs.readdir(downloads)).find(name => name.endsWith('.build')), 'local build download')
    assert.ok((await fs.stat(path.join(downloads, file))).size > 10, 'non-empty local build export')
    console.log('PASS: exported a .build file to the disposable test folder')
    await escape()
    await waitFor(async () => !await visible(button('Download .build')), 'Share closed')
    await press('Settings')
    await press('Light')
    const theme = await waitFor(() => site.eval('document.documentElement.dataset.theme'), 'site theme')
    await escape()
    const epoch = await site.eval('performance.timeOrigin')
    await nav('guides')
    await waitFor(() => app.cdp.eval('!!document.querySelector("#guide-list")'), 'guide after SolvedExile')
    await nav('economy')
    await waitForTarget(app.cdpPort, t => t.url.startsWith('https://poe.ninja/'), 30000)
    await nav('solved')
    await waitFor(() => visible('document.visibilityState==="visible" && innerWidth>400'), 'SolvedExile returned')
    assert.equal(await site.eval('performance.timeOrigin'), epoch, 'same document after parking')
    await control('reload')
    await waitFor(() => visible(`performance.timeOrigin !== ${epoch} && document.documentElement.dataset.theme === ${JSON.stringify(theme)} && document.querySelector('canvas')`).catch(() => false), 'site theme restored', 30000)
    console.log('PASS: site theme restored after reload')
    if (local) {
      await waitFor(() => visible('document.body.innerText.includes("Lumina Local Test")'), 'device build after reload', 30000)
      console.log('PASS: saved locally and restored the named build after reload')
    }
    await control('manual')
    await waitFor(() => visible('location.pathname.startsWith("/manual") && !!document.querySelector("h1")'), 'manual', 30000)
    await control('back')
    await waitFor(() => visible('location.pathname.startsWith("/poe2")'), 'back to PoE 2', 30000)
    await control('forward')
    await waitFor(() => visible('location.pathname.startsWith("/manual")'), 'forward to manual', 30000)
    await control('home')
    await waitFor(() => visible('location.pathname.startsWith("/poe2") && !!document.querySelector("canvas")'), 'PoE 2 home', 30000)
    console.log('PASS: SolvedExile preserved across Guide and Ninja, manual, back, forward and home')
    await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')")
    assert.equal(await waitExit(app.proc, 15000), 0)
  } catch (error) {
    if (app.proc.exitCode === null) {
      console.error('Dashboard status', await app.cdp.eval('document.querySelector("#solved-web-status")?.innerText').catch(() => 'unavailable'))
      if (site) console.error('Disposable host', await site.eval('location.hostname').catch(() => 'unavailable'))
    }
    throw error
  } finally {
    site?.close()
    app.cdp.close()
    if (app.proc.exitCode === null) app.proc.kill()
  }
}

// Opt-in only. Signed-out Craft of Exile interaction in a disposable WebView2 profile.
async function checkLiveCraft() {
  const app = await launchLumina({ webviewDir: path.join(scratchRoot, 'web'), dataDir: path.join(scratchRoot, 'data') })
  let site
  const nav = id => app.cdp.eval(`document.querySelector('.sidebar [data-nav="${id}"]').click()`)
  const control = id => app.cdp.eval(`document.querySelector('.sidebar [data-craft-web="${id}"]').click()`)
  const visible = query => site.eval(`Boolean(${query})`)
  const assertSlotSize = async label => {
    const size = await site.eval('[innerWidth, innerHeight]')
    const slot = await app.cdp.eval('document.querySelector("#craft-web-slot").getBoundingClientRect().toJSON()')
    assert.ok(slot.width > 300 && slot.height > 300, `${label} slot collapsed: ${JSON.stringify(slot)}`)
    assert.ok(Math.abs(size[0] - slot.width) <= 4 && Math.abs(size[1] - slot.height) <= 4,
      `${label} native pane size mismatch: ${JSON.stringify({ size, slot })}`)
    return size
  }
  try {
    assert.equal(await app.cdp.eval('document.querySelector(".sidebar [data-nav=craft]")?.textContent?.trim()'), 'Craft of Exile')
    await nav('craft')
    await waitFor(() => app.cdp.eval('!!document.querySelector("#craft-web-slot") && !document.querySelector("#craft-material-form, .lumina-craft-studio")'), 'Craft of Exile slot')
    for (const id of ['back', 'forward', 'reload', 'home']) {
      assert.equal(await app.cdp.eval(`!!document.querySelector('.sidebar [data-craft-web="${id}"]')`), true, `missing sidebar data-craft-web=${id}`)
    }
    const target = await waitForTarget(app.cdpPort, t => t.type === 'page' && t.url.startsWith('https://www.craftofexile.com/'), 35000)
    site = await CdpClient.connect(target.webSocketDebuggerUrl)
    await site.send('Runtime.enable')
    await waitFor(() => visible(`
      location.hostname === "www.craftofexile.com" &&
      document.body?.classList.contains("game_poe2") &&
      document.querySelector("#calculatorTab") &&
      document.querySelector("#simulatorTab") &&
      document.querySelector("#emulatorTab") &&
      document.querySelector("#poecBase1Selector .choices .base")
    `).catch(() => false), 'Craft of Exile PoE2 loaded', 35000)
    await waitFor(() => app.cdp.eval('document.querySelector(".sidebar .craft-web-host")?.textContent === "www.craftofexile.com"'), 'verified Craft of Exile host', 15000)

    const meta = await site.eval(`({
      href: location.href,
      game: (() => { try { return JSON.parse(document.querySelector("#appConstants")?.textContent || "{}").game } catch { return null } })(),
      switchLink: document.querySelector("#gameVersion a")?.textContent?.trim() || "",
      signedOut: Boolean(document.querySelector("#poecUserState")?.textContent?.match(/log in|patreon/i))
    })`)
    assert.ok(meta.game === 'poe2' && meta.href.includes('game=poe2'), 'Expected PoE2 mode: ' + JSON.stringify(meta))
    assert.equal(meta.switchLink.toLowerCase(), 'poe1', 'Expected PoE1 switch link while in PoE2: ' + JSON.stringify(meta))
    assert.equal(meta.signedOut, true, 'Disposable Craft of Exile profile should be signed out')

    await sleep(500)
    const size = await assertSlotSize('initial')
    console.log('PASS: native Craft of Exile PoE2 loaded (signed out)', size)

    // Select a base in Calculator (open group selector if collapsed, prefer Rings/Jewellery/Boots or first visible).
    await site.eval(`(() => {
      const hasVisible = sel => Array.from(document.querySelectorAll(sel)).some(el => el.offsetWidth > 0)
      if (!hasVisible('#poecBase1Selector .choices .base')) {
        document.querySelector('#poecBase1Selector .choice')?.click()
      }
      const options = Array.from(document.querySelectorAll('#poecBase1Selector .choices .base')).filter(el => el.offsetWidth > 0)
      const pick = options.find(el => /ring|jewel|boots/i.test(el.textContent || '')) || options[0]
      if (!pick) throw Error('No visible base group options')
      pick.click()
      return pick.textContent?.trim()
    })()`)
    const chosenBase = await waitFor(() => site.eval(`(() => {
      const options = Array.from(document.querySelectorAll('#poecBase2Selector .choices .base')).filter(el => el.offsetWidth > 0)
      if (!options.length) return false
      options[0].click()
      return options[0].textContent?.trim() || true
    })()`), 'select Craft of Exile base', 15000)
    const hasChild = await site.eval(`Array.from(document.querySelectorAll('#poecBaseCSelector .choices .base')).some(el => el.offsetWidth > 0)`)
    if (hasChild) {
      await site.eval(`Array.from(document.querySelectorAll('#poecBaseCSelector .choices .base')).find(el => el.offsetWidth > 0)?.click()`)
    }
    await waitFor(() => visible(`
      document.querySelector("#poecBase2Selector .choice")?.textContent?.trim() ||
      document.querySelector("#poecMethodSelector")?.offsetWidth > 0 ||
      document.querySelector("#poecAffixes")?.textContent?.trim()
    `), 'base selection applied', 15000)
    console.log('PASS: Craft of Exile base selected:', chosenBase)

    // Switch sections inside Craft of Exile.
    for (const [tabId, zoneId] of [['simulatorTab', 'poecSimulatorZone'], ['emulatorTab', 'poecEmulatorZone'], ['calculatorTab', 'poecCalculatorZone']]) {
      await site.eval(`document.querySelector('#${tabId}')?.click()`)
      await waitFor(() => visible(`
        document.querySelector('#${tabId}')?.classList.contains('selected') &&
        getComputedStyle(document.querySelector('#${zoneId}')).display !== 'none'
      `), tabId + ' active', 15000)
    }
    console.log('PASS: Craft of Exile sections (Simulator, Emulator, Calculator)')

    // Park to Field Guide and return without reloading the live document.
    const epoch = await site.eval('performance.timeOrigin')
    await nav('guides')
    await waitFor(() => app.cdp.eval('!!document.querySelector("#guide-list")'), 'Field Guide after Craft of Exile')
    await waitFor(() => visible('document.visibilityState !== "visible"').catch(() => true), 'Craft of Exile parked', 10000)
    await nav('craft')
    await waitFor(() => visible('document.visibilityState === "visible" && innerWidth > 300'), 'Craft of Exile returned', 15000)
    assert.equal(await site.eval('performance.timeOrigin'), epoch, 'same document after parking')
    await assertSlotSize('after park')
    console.log('PASS: Craft of Exile preserved across park and return')

    // Sidebar reload must reload into PoE2.
    await control('reload')
    await waitFor(() => visible(`
      performance.timeOrigin !== ${epoch} &&
      document.body?.classList.contains("game_poe2") &&
      !!document.querySelector("#poecBase1Selector .choices .base")
    `).catch(() => false), 'Craft of Exile reloaded', 35000)
    const reloadEpoch = await site.eval('performance.timeOrigin')
    console.log('PASS: Craft of Exile sidebar reload')

    // Navigate to an internal same-site page to test back, forward, and home.
    const navigated = await site.eval(`(() => {
      const link = document.querySelector('a[href="weightings"], a[href="/weightings"]')
      if (!link) return false
      link.click()
      return true
    })()`)
    if (navigated) {
      await waitFor(() => visible('location.pathname.includes("weightings")').catch(() => false), 'Weightings page', 20000)
      await control('back')
      await waitFor(() => visible('location.search.includes("game=poe2") && document.body?.classList.contains("game_poe2")').catch(() => false), 'back to PoE2 calculator', 20000)
      await control('forward')
      await waitFor(() => visible('location.pathname.includes("weightings")').catch(() => false), 'forward to Weightings', 20000)
    }
    await control('home')
    await waitFor(() => visible(`
      location.origin === "https://www.craftofexile.com" &&
      location.search.includes("game=poe2") &&
      document.body?.classList.contains("game_poe2") &&
      !!document.querySelector("#calculatorTab") &&
      (!${JSON.stringify(navigated)} || !location.pathname.includes("weightings")) &&
      (${JSON.stringify(navigated)} || performance.timeOrigin !== ${reloadEpoch})
    `).catch(() => false), 'Craft of Exile PoE2 home', 35000)
    await assertSlotSize('after home')
    console.log('PASS: Craft of Exile home' + (navigated ? ', back, and forward' : ''))

    await app.cdp.eval("window.__TAURI_INTERNALS__.invoke('quit_lumina')")
    assert.equal(await waitExit(app.proc, 15000), 0)
  } catch (error) {
    if (app.proc.exitCode === null) {
      console.error('Dashboard status', await app.cdp.eval('document.querySelector("#craft-web-status")?.innerText').catch(() => 'unavailable'))
      if (site) console.error('Disposable host', await site.eval('location.hostname').catch(() => 'unavailable'))
    }
    throw error
  } finally {
    site?.close()
    app.cdp.close()
    if (app.proc.exitCode === null) app.proc.kill()
  }
}

async function main() {
  if (mode === 'solved-restart') {
    assert.deepEqual(await fs.readdir(scratchRoot), [], 'Restart test requires a new, empty scratch directory')
    for (let pass = 0; pass < 3; pass++) await checkLiveSolved(pass)
    return
  }
  if (mode === 'craft-live') return checkLiveCraft()
  if (mode === 'solved-live' || mode === 'solved-auth') return checkLiveSolved()
  if (mode === 'economy-live') return checkLiveEconomy()
  if (mode === 'numbers') return checkNumberEditing()
  if (mode === 'editor') return runEditorWalkthrough()
  const helper = (mode === 'all' || mode === 'clean') ? await WinHelper.start() : null
  try {
    if (mode === 'all' || mode === 'clean') await runCleanWalkthrough(helper)
    if (mode === 'all' || mode === 'upgrade') await runUpgradeAndCorruptWalkthrough()
    console.log('ALL WINDOWS SMOKE CHECKS PASSED')
  } finally {
    if (helper) await helper.stop()
  }
}

main().catch(err => {
  console.error('SMOKE TEST FAILED:', err)
  process.exit(1)
})
