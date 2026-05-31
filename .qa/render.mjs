import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const seed = JSON.stringify({
  scenarios: [
    { id: 's-1', name: 'เกษียณ 55', input: { currentAge: 30, retireAge: 55, lifeExpectancy: 85 } },
    { id: 's-2', name: 'เกษียณ 60', input: { currentAge: 30, retireAge: 60, lifeExpectancy: 85 } },
    { id: 's-3', name: 'ออมหนัก', input: { currentAge: 30, retireAge: 60, monthlySaving: 30000 } },
  ],
  activeId: 's-2',
})
globalThis.localStorage = {
  _d: { 'retirement-scenarios-v1': seed },
  getItem(k) { return this._d[k] ?? null },
  setItem(k, v) { this._d[k] = String(v) },
  removeItem(k) { delete this._d[k] },
}
globalThis.window = globalThis

const { default: App } = await import('./app-ssr.mjs')
const html = renderToStaticMarkup(React.createElement(App))
const checks = [
  ['render หน้าหลักได้', html.includes('วางแผนเกษียณ')],
  ['โหลด 3 แผนจาก storage', html.includes('เกษียณ 55') && html.includes('เกษียณ 60') && html.includes('ออมหนัก')],
  ['แถบ "กำลังแก้ไข" + แผน active', html.includes('กำลังแก้ไข') && html.includes('เกษียณ 60')],
  ['มีผลลัพธ์ (สินทรัพย์รวม)', html.includes('สินทรัพย์รวม')],
  ['ไม่มี NaN หลัง merge default', !html.includes('NaN')],
  ['มีปุ่มเทียบทุกแผน', html.includes('เทียบทุกแผน')],
  ['html ยาวสมเหตุผล', html.length > 3000],
]
let fail = 0
for (const [m, c] of checks) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++ }
console.log('\n' + (fail ? 'RESULT FAILURES ' + fail : 'RESULT ALL PASS (' + html.length + ' chars)'))
process.exit(fail ? 1 : 0)
