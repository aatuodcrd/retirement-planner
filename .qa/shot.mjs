import puppeteer from 'puppeteer-core'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL = 'http://localhost:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--hide-scrollbars', '--force-color-profile=srgb'],
  defaultViewport: { width: 1680, height: 1050, deviceScaleFactor: 2 },
})
const page = await browser.newPage()
const clickByText = (t) => page.evaluate((t) => {
  const el = [...document.querySelectorAll('button')].find((e) => e.textContent.includes(t))
  if (el) { el.click(); return true }
  return false
}, t)

// state สะอาด
await page.goto(URL, { waitUntil: 'networkidle0' })
await page.evaluate(() => localStorage.clear())
await page.goto(URL, { waitUntil: 'networkidle0' })
await sleep(1200)

// ภาพ 1: หน้าหลัก (ฟอร์มสีประจำแผน)
await page.screenshot({ path: 'docs/screenshot-main.png' })
console.log('saved docs/screenshot-main.png')

// สร้างแผนเพิ่ม + ปรับให้ต่างกัน
await clickByText('+ เพิ่มแผน'); await sleep(400)
await clickByText('+ เพิ่มแผน'); await sleep(400)
await page.evaluate(() => {
  const setVal = (label, val) => {
    const f = [...document.querySelectorAll('.field')].find((x) => x.textContent.includes(label))
    if (!f) return
    const input = f.querySelector('input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, String(val)); input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  setVal('ออมต่อเดือน', 25000)
  setVal('อายุที่อยากเกษียณ', 55)
})
await sleep(600)

// โหมดเทียบ — ถ่ายทั้งแบบ viewport (บนสุด) และ fullPage
await clickByText('เทียบทุกแผน')
await sleep(1600)
await page.evaluate(() => { const c = document.querySelector('.compare'); if (c) c.scrollTop = 0 })
await sleep(300)
await page.screenshot({ path: 'docs/screenshot-compare.png' })
console.log('saved docs/screenshot-compare.png')

// fullPage ของหน้าเทียบ (เก็บทั้งตาราง+กราฟ) — ขยาย viewport ให้สูงพอ
await page.setViewport({ width: 1680, height: 2200, deviceScaleFactor: 2 })
await sleep(1400)
await page.screenshot({ path: 'docs/screenshot-compare-full.png' })
console.log('saved docs/screenshot-compare-full.png')

const txt = await page.evaluate(() => document.querySelector('.compare')?.innerText.slice(0, 400) || 'EMPTY')
console.log('--- compare text ---\n' + txt)

await browser.close()
console.log('DONE')
