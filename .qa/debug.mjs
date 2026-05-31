import puppeteer from 'puppeteer-core'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL = 'http://localhost:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', args: ['--no-sandbox'],
  defaultViewport: { width: 1680, height: 1050, deviceScaleFactor: 1 },
})
const page = await browser.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()) })
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))

await page.goto(URL, { waitUntil: 'networkidle0' })
await page.evaluate(() => localStorage.clear())
await page.goto(URL, { waitUntil: 'networkidle0' })
await sleep(800)

const clickByText = (t) => page.evaluate((t) => {
  const el = [...document.querySelectorAll('button')].find((e) => e.textContent.includes(t))
  if (el) { el.click(); return true }
  return false
}, t)

await clickByText('+ เพิ่มแผน'); await sleep(300)
await clickByText('+ เพิ่มแผน'); await sleep(300)
const clicked = await clickByText('เทียบทุกแผน')
await sleep(1000)

const info = await page.evaluate(() => {
  const comp = document.querySelector('.compare')
  const cards = document.querySelectorAll('.compare .card')
  return {
    hasCompare: !!comp,
    compareHeight: comp ? comp.getBoundingClientRect().height : 0,
    cardCount: cards.length,
    bodyText: document.body.innerText.slice(0, 200),
  }
})

console.log('clicked compare btn:', clicked)
console.log('info:', JSON.stringify(info, null, 2))
console.log('errors:', errors.length ? errors.join('\n') : 'none')
await browser.close()
