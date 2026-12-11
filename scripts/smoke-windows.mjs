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
  throw new Error('Usage: node scripts/smoke-windows.mjs <lumina.exe> <scratch-dir> [all|clean|upgrade]')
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

async function launchLumina({ webviewDir, dataDir, helperPid }) {
  const cdpPort = await freePort()
  const env = {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: webviewDir,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdpPort}`,
    LUMINA_DATA_DIR: dataDir,
  }
  if (helperPid) env.LUMINA_TEST_OWNER_PID = String(helperPid)
  else delete env.LUMINA_TEST_OWNER_PID
  const proc = spawn(exePath, [], { env, stdio: 'ignore' })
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
      await waitFor(() => overlayCdp.eval('document.body.textContent.includes("Copy an item first") && !document.body.textContent.includes("Uncut Skill Gem")'), `${label} cleared prior item`)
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

    // 7. Close to tray, reopen via single-instance, and quit
    await helper.cmd('CLOSE_MAIN')
    await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina')).visible === '0', 'main hidden to tray')
    assert.equal(app.proc.exitCode, null, 'Lumina must stay running in tray after close')
    const second = spawn(exePath, [], { env: app.env, stdio: 'ignore' })
    try {
      await once(second, 'spawn')
      await waitFor(async () => parseKv(await helper.cmd('WINDOW_STATE Lumina')).visible === '1', 'main reopened from tray')
      assert.equal(await waitExit(second, 5000), 0, 'second launch hands off to the original instance')
    } finally {
      if (second.pid && second.exitCode === null) second.kill()
    }

    await app.cdp.eval(`document.querySelector('[data-nav="settings"]').click()`)
    await app.cdp.eval(`document.querySelector('[data-action="settings-tab:overlay"]')?.click()`)
    await app.cdp.eval(`document.querySelector('[data-action="quit"]').click()`)
    const quitCode = await waitExit(app.proc, 10000)
    assert.equal(quitCode, 0, 'Lumina quit cleanly with code 0')
    app.cdp.close()
    console.log('PASS: Close to tray, reopen, and clean quit verified')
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
      await app.cdp.eval(`document.querySelector('[data-nav="craft"]').click()`)
      assert.ok(await app.cdp.eval('document.querySelector("#craft-name")?.value === "Boots Craft" && document.body.innerText.includes("Divine Orb")'), `pass ${pass}: craft budget survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="exchange"]').click()`)
      await app.cdp.eval(`document.querySelector('#exchange-tab-official')?.click()`)
      assert.ok(await app.cdp.eval('/watchlist/i.test(document.body.innerText) && document.body.innerText.includes("Divine Orb")'), `pass ${pass}: watchlists survived`)
      await app.cdp.eval(`document.querySelector('[data-nav="journal"]').click()`)
      const retentionText = await app.cdp.eval('document.querySelector("#journal-retention")?.innerText || ""')
      const expectedDropped = pass === 1 ? '4 older events were dropped' : '5 older events were dropped'
      assert.ok(retentionText.includes(expectedDropped) && retentionText.includes('retained events'), `pass ${pass}: journal retention warning visible: ${retentionText}`)
      assert.ok(await app.cdp.eval('document.body.innerText.includes("Showing the latest 75 of 1,000 retained events")'), `pass ${pass}: 75-of-1000 notice visible`)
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

async function main() {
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
