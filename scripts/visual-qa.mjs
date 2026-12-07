import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const OUT = resolve(import.meta.dirname, '../.qa-shots')
mkdirSync(OUT, { recursive: true })

const backendEnv = readFileSync(resolve(import.meta.dirname, '../../pharmacy-backend-/.env'), 'utf8')
const env = Object.fromEntries(
  backendEnv
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const i = line.indexOf('=')
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()]
    }),
)
const adminPassword = env.SEED_ADMIN_PASSWORD || 'HeraAdmin!234'
const BASE = process.env.ADMIN_URL || 'http://127.0.0.1:5173'

const pages = [
  'overview',
  'orders',
  'payments',
  'riders',
  'reports',
  'customers',
  'medicines',
  'pharmacies',
  'messages',
  'settings',
]

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
]

async function measureOverflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const body = document.body
    const scrollWidth = Math.max(doc.scrollWidth, body.scrollWidth)
    const clientWidth = doc.clientWidth
    const offenders = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const rect = el.getBoundingClientRect()
      if (rect.width > clientWidth + 1 && rect.right > clientWidth + 2) {
        const cls = (el.className && String(el.className).slice(0, 80)) || el.tagName
        offenders.push({ cls, right: Math.round(rect.right), width: Math.round(rect.width) })
        if (offenders.length >= 8) break
      }
    }
    return {
      clientWidth,
      scrollWidth,
      hasHorizontalOverflow: scrollWidth > clientWidth + 1,
      offenders,
    }
  })
}

const findings = []

const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })

  // Sign in
  const email = page.locator('input[type="email"]')
  if (await email.count()) {
    await email.fill('ava@hera.care')
    await page.locator('input[type="password"]').fill(adminPassword)
    await page.getByRole('button', { name: /continue to admin|sign in|login/i }).click()
    await page.waitForTimeout(2500)
  }

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    for (const pageId of pages) {
      await page.evaluate((id) => {
        location.hash = id
      }, pageId)
      await page.waitForTimeout(900)

      // Open mobile drawer on small screens
      if (vp.width <= 1180) {
        const toggle = page.locator('.mobile-nav-toggle')
        if (await toggle.count()) {
          await toggle.first().click()
          await page.waitForTimeout(400)
          const drawerOpen = await page.locator('.mobile-nav-drawer.is-open').count()
          findings.push({
            viewport: vp.name,
            page: pageId,
            check: 'mobile_drawer_opens',
            ok: drawerOpen > 0,
          })
          // Prefer header close control; also verify dimmed area outside drawer is clickable.
          const closeBtn = page.locator('.mobile-nav-head .icon-btn')
          if (await closeBtn.count()) {
            await closeBtn.first().click()
          } else {
            await page.locator('.mobile-nav-backdrop').click({ position: { x: vp.width - 24, y: 40 } })
          }
          await page.waitForTimeout(250)
          const stillOpen = await page.locator('.mobile-nav-drawer.is-open').count()
          findings.push({
            viewport: vp.name,
            page: pageId,
            check: 'mobile_drawer_closes',
            ok: stillOpen === 0,
          })
        }
      }

      const overflow = await measureOverflow(page)
      const shot = `${vp.name}-${pageId}.png`
      await page.screenshot({ path: resolve(OUT, shot), fullPage: true })
      findings.push({
        viewport: vp.name,
        page: pageId,
        check: 'horizontal_overflow',
        ok: !overflow.hasHorizontalOverflow,
        ...overflow,
        screenshot: shot,
      })
    }

    // Rider board specifically
    await page.evaluate(() => {
      location.hash = 'riders'
    })
    await page.waitForTimeout(800)
    const boardTab = page.getByRole('tab', { name: /delivery board/i })
    if (await boardTab.count()) {
      await boardTab.click()
      await page.waitForTimeout(700)
      const overflow = await measureOverflow(page)
      const shot = `${vp.name}-riders-board.png`
      await page.screenshot({ path: resolve(OUT, shot), fullPage: true })
      findings.push({
        viewport: vp.name,
        page: 'riders-board',
        check: 'horizontal_overflow',
        ok: !overflow.hasHorizontalOverflow,
        ...overflow,
        screenshot: shot,
      })
    }

    // Orders detail modal if possible
    await page.evaluate(() => {
      location.hash = 'orders'
    })
    await page.waitForTimeout(800)
    const row = page.locator('tbody tr').first()
    if (await row.count()) {
      await row.click()
      await page.waitForTimeout(700)
      const modal = page.locator('.modal')
      const modalVisible = (await modal.count()) > 0
      const overflow = await measureOverflow(page)
      const shot = `${vp.name}-order-modal.png`
      await page.screenshot({ path: resolve(OUT, shot), fullPage: true })
      findings.push({
        viewport: vp.name,
        page: 'order-modal',
        check: 'modal_visible',
        ok: modalVisible,
        screenshot: shot,
      })
      findings.push({
        viewport: vp.name,
        page: 'order-modal',
        check: 'horizontal_overflow',
        ok: !overflow.hasHorizontalOverflow,
        ...overflow,
        screenshot: shot,
      })
      const close = page.locator('.modal button[aria-label="Close"], .modal .btn-ghost, .modal-head button').first()
      if (await close.count()) await close.click()
      await page.waitForTimeout(300)
    }
  }
} finally {
  await browser.close()
}

const summary = {
  total: findings.length,
  failed: findings.filter((f) => f.ok === false),
  passed: findings.filter((f) => f.ok === true).length,
}
writeFileSync(resolve(OUT, 'findings.json'), JSON.stringify({ summary, findings }, null, 2))
console.log(JSON.stringify(summary, null, 2))
for (const f of summary.failed) {
  console.log(JSON.stringify(f))
}
