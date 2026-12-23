// Kleiner Fernsteuer-Helfer für ein unsichtbares Edge-Fenster (DevTools-Protokoll, ohne Zusatzpakete).
// Für Bilder und Prüfungen, gehört nicht zur App.
// import { open } from './browser.mjs'
// const page = await open({ w: 402, h: 874, dpr: 2, reduced: false, touch: true })
// await page.goto('http://localhost:5173/'); await page.wait(500)
// await page.eval('document.title')           // Ausdruck oder async-Code mit await
// await page.click('css selector' | 'text=Training starten')
// await page.shot('datei.png', { full: false, clip: {x,y,width,height} })
// page.errors                                  // Konsolenfehler und Ausnahmen
// await page.close()                           // IMMER aufrufen (try/finally)
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

const CORE = 'C:/Program Files (x86)/Microsoft/EdgeCore'
const exe = readdirSync(CORE).filter((d) => /^\d/.test(d)).sort().reverse().map((d) => `${CORE}/${d}/msedge.exe`).find(existsSync)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function open({ w = 402, h = 874, dpr = 2, reduced = false, touch = true, gpu = true, safe = null } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'edge-labor-'))
  const child = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(gpu ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    `--window-size=${w},${h}`, 'about:blank',
  ], { stdio: 'ignore' })
  let port = 0
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100)
    try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]) } catch {}
  }
  if (!port) { child.kill(); throw new Error('Edge startet nicht') }
  let target
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {}
    if (!target) await sleep(100)
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  let id = 0
  const waiting = new Map(), errors = [], logs = [], events = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id) { const p = waiting.get(d.id); waiting.delete(d.id); d.error ? p.no(new Error(d.error.message)) : p.ok(d.result); return }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
    if (d.method === 'Runtime.consoleAPICalled') {
      const text = d.params.args.map((a) => a.value ?? a.description).join(' ')
      logs.push(`${d.params.type}: ${text}`); if (d.params.type === 'error') errors.push(text)
    }
    for (const f of events.get(d.method) ?? []) f(d.params)
  }
  const send = (method, params = {}) => new Promise((ok, no) => { const i = ++id; waiting.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method, params })) })
  const once = (method, ms = 15000) => new Promise((ok) => {
    const list = events.get(method) ?? []; events.set(method, list)
    const f = (p) => { clearTimeout(t); list.splice(list.indexOf(f), 1); ok(p) }
    const t = setTimeout(() => f(null), ms); list.push(f)
  })
  await send('Page.enable'); await send('Runtime.enable')
  const size = (nw, nh, nd = dpr) => send('Emulation.setDeviceMetricsOverride', { width: nw, height: nh, deviceScaleFactor: nd, mobile: true })
  await size(w, h)
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  if (safe) await send('Emulation.setSafeAreaInsetsOverride', { insets: safe }).catch(() => {})
  if (reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const page = {
    errors, logs, send, size, wait: sleep,
    async goto(url) { const l = once('Page.loadEventFired'); await send('Page.navigate', { url }); await l },
    async eval(code) {
      const body = /\breturn\b|;|\n/.test(code) ? `(async()=>{${code}})()` : `(async()=>(${code}))()`
      const r = await send('Runtime.evaluate', { expression: body, awaitPromise: true, returnByValue: true, userGesture: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    },
    async box(sel) {
      return page.eval(`const s=${JSON.stringify(sel)}; const vis=(e)=>e.getClientRects().length>0&&!e.closest('[inert]');
        const e = s.startsWith('text=') ? [...document.querySelectorAll('button,a,[role=button],label,input,summary')].filter(vis).find(x=>(x.textContent.trim()+' '+(x.getAttribute('aria-label')||'')).includes(s.slice(5))) : [...document.querySelectorAll(s)].find(vis);
        if(!e) return null; e.scrollIntoView({block:'nearest'}); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}`)
    },
    async click(sel) {
      const b = await page.box(sel); if (!b) throw new Error('nicht gefunden: ' + sel)
      const x = b.x + b.width / 2, y = b.y + b.height / 2
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    },
    async shot(file, { full = false, clip } = {}) {
      let c = clip && { ...clip, scale: clip.scale ?? 1 }
      if (full) { const m = await page.eval('({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight})'); c = { x: 0, y: 0, width: m.w, height: m.h, scale: 1 } }
      const r = await send('Page.captureScreenshot', { format: file.endsWith('.jpg') ? 'jpeg' : 'png', ...(c ? { clip: c, captureBeyondViewport: true } : {}) })
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(r.data, 'base64')); return file
    },
    async close() {
      try { await Promise.race([send('Browser.close'), sleep(1500)]) } catch {}
      child.kill(); await sleep(300)
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {}
    },
  }
  return page
}
