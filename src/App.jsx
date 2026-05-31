import React, { useEffect, useMemo, useState } from 'react'
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { defaultInput, analyze, fmtBaht, fmtBahtShort } from './calc.js'

const COLORS = ['#4f8cff', '#ff9f43', '#2ecc71', '#ee5253', '#a55eea', '#26d0ce']
const STORAGE_KEY = 'retirement-scenarios-v1'

// ---------- โหลด/บันทึก scenarios ลง localStorage ----------
function loadScenarios() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const data = JSON.parse(raw)
      if (Array.isArray(data.scenarios) && data.scenarios.length) {
        // merge กับ default เผื่อมีฟิลด์ใหม่
        return {
          scenarios: data.scenarios.map((s) => ({
            ...s,
            input: { ...defaultInput, ...s.input },
          })),
          activeId: data.activeId || data.scenarios[0].id,
        }
      }
    }
  } catch (e) { /* ignore */ }
  const id = 's-' + Date.now()
  return { scenarios: [{ id, name: 'แผนหลัก', input: defaultInput }], activeId: id }
}

// ---------- input field ----------
function Field({ label, name, value, onChange, suffix, hint, step }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="field-input">
        <input
          type="number"
          name={name}
          value={value}
          step={step || 'any'}
          onChange={(e) => onChange(name, e.target.value)}
        />
        {suffix && <span className="suffix">{suffix}</span>}
      </div>
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

function Toggle({ label, name, value, onChange }) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={Number(value) === 1}
        onChange={(e) => onChange(name, e.target.checked ? 1 : 0)}
      />
      <span>{label}</span>
    </label>
  )
}

function Section({ title, icon, children, extra }) {
  return (
    <div className="section">
      <h3 className="section-title">{icon} {title} {extra}</h3>
      <div className="grid">{children}</div>
    </div>
  )
}

function Stat({ label, value, sub, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export default function App() {
  const [boot] = useState(loadScenarios) // lazy: เรียกครั้งเดียวตอน mount
  const [scenarios, setScenarios] = useState(boot.scenarios)
  const [activeId, setActiveId] = useState(boot.activeId)
  const [compare, setCompare] = useState(false)

  // persist
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scenarios, activeId }))
  }, [scenarios, activeId])

  const activeIdx = Math.max(0, scenarios.findIndex((s) => s.id === activeId))
  const active = scenarios[activeIdx] || scenarios[0]
  const input = active.input
  const activeColor = COLORS[activeIdx % COLORS.length]

  const onChange = (name, value) => {
    setScenarios((prev) =>
      prev.map((s) =>
        s.id === activeId
          ? { ...s, input: { ...s.input, [name]: value === '' ? '' : Number(value) } }
          : s
      )
    )
  }

  // ---------- scenario actions ----------
  const addScenario = () => {
    const id = 's-' + Date.now()
    const n = scenarios.length + 1
    setScenarios((prev) => [...prev, { id, name: 'แผนที่ ' + n, input: { ...input } }])
    setActiveId(id)
  }
  const renameScenario = (id) => {
    const cur = scenarios.find((s) => s.id === id)
    const name = window.prompt('ตั้งชื่อแผน', cur?.name || '')
    if (name && name.trim()) {
      setScenarios((prev) => prev.map((s) => (s.id === id ? { ...s, name: name.trim() } : s)))
    }
  }
  const deleteScenario = (id) => {
    if (scenarios.length <= 1) return
    const next = scenarios.filter((s) => s.id !== id)
    setScenarios(next)
    if (activeId === id) setActiveId(next[0].id)
  }
  const resetActive = () => {
    if (!window.confirm('รีเซ็ตแผนนี้กลับค่าเริ่มต้น?')) return
    setScenarios((prev) =>
      prev.map((s) => (s.id === activeId ? { ...s, input: { ...defaultInput } } : s))
    )
  }

  const result = useMemo(() => analyze(input), [input])
  const { acc, req, div, ss } = result

  // ผลของทุกแผน (สำหรับหน้าเทียบ)
  const allResults = useMemo(
    () => scenarios.map((s) => ({ ...s, r: analyze(s.input) })),
    [scenarios]
  )

  // กราฟสะสมเงิน (แผนเดียว)
  const accChart = useMemo(() => {
    const arr = [{ age: input.currentAge, balance: Number(input.currentPrincipal) || 0 }]
    acc.rows.forEach((r) => arr.push({ age: r.age, balance: r.balance }))
    return arr.map((p) => ({ ...p, target: result.target }))
  }, [acc, result.target, input.currentAge, input.currentPrincipal])

  const expChart = req.rows.map((r) => ({
    age: r.age,
    'ค่าครองชีพ': r.living,
    'ค่ารักษา': r.health,
    'หนี้สิน': r.debt,
  }))

  // ---------- ข้อมูลกราฟเทียบหลายแผน ----------
  const compareLineData = useMemo(() => {
    const byAge = new Map()
    allResults.forEach((s) => {
      const start = s.input.currentAge
      byAge.set(start, { ...(byAge.get(start) || { age: start }), [s.id]: Number(s.input.currentPrincipal) || 0 })
      s.r.acc.rows.forEach((row) => {
        byAge.set(row.age, { ...(byAge.get(row.age) || { age: row.age }), [s.id]: row.balance })
      })
    })
    return Array.from(byAge.values()).sort((a, b) => a.age - b.age)
  }, [allResults])

  return (
    <div className="app">
      <header className="hero">
        <h1>🪙 โปรแกรมวางแผนเกษียณ</h1>
        <p>วางแผนเกษียณแบบละเอียด รวมประกันสังคม &amp; กองทุนสำรองเลี้ยงชีพ — เทียบได้หลายแผน คำนวณบนเครื่องคุณล้วน ไม่มีฐานข้อมูล</p>
      </header>

      {/* ===== แถบจัดการแผน (scenarios) ===== */}
      <div className="scenario-bar">
        <div className="scenario-tabs">
          {scenarios.map((s, idx) => (
            <button
              key={s.id}
              className={`tab ${s.id === activeId ? 'active' : ''}`}
              style={{ '--c': COLORS[idx % COLORS.length] }}
              onClick={() => { setActiveId(s.id); setCompare(false) }}
              onDoubleClick={() => renameScenario(s.id)}
              title="ดับเบิลคลิกเพื่อเปลี่ยนชื่อ"
            >
              <span className="dot" />
              {s.name}
              {scenarios.length > 1 && (
                <span className="x" onClick={(e) => { e.stopPropagation(); deleteScenario(s.id) }}>×</span>
              )}
            </button>
          ))}
          <button className="tab add" onClick={addScenario}>+ เพิ่มแผน</button>
        </div>
        <div className="scenario-actions">
          <button className="btn ghost" onClick={() => renameScenario(activeId)}>✎ เปลี่ยนชื่อ</button>
          <button className="btn ghost" onClick={resetActive}>↺ รีเซ็ต</button>
          <button className={`btn ${compare ? 'primary' : ''}`} onClick={() => setCompare((v) => !v)}>
            ⚖️ {compare ? 'กลับไปแก้แผน' : 'เทียบทุกแผน'}
          </button>
        </div>
      </div>

      {compare ? (
        <CompareView allResults={allResults} compareLineData={compareLineData} />
      ) : (
        <div className="layout">
          {/* ========== ฟอร์มอินพุต (scroll อิสระ) ========== */}
          <div className="inputs scroll-col" style={{ '--active': activeColor }}>
            <div className="editing-banner">
              <span className="dot" />
              <span>กำลังแก้ไข: <b>{active.name}</b></span>
            </div>
            <Section title="ช่วงเวลา" icon="📅">
              <Field label="อายุปัจจุบัน" name="currentAge" value={input.currentAge} onChange={onChange} suffix="ปี" />
              <Field label="อายุที่อยากเกษียณ" name="retireAge" value={input.retireAge} onChange={onChange} suffix="ปี" />
              <Field label="อายุคาดหวัง" name="lifeExpectancy" value={input.lifeExpectancy} onChange={onChange} suffix="ปี" hint="ใช้เงินกี่ปีหลังเกษียณ" />
            </Section>

            <Section title="รายได้ &amp; การออม" icon="💼">
              <Field label="เงินเดือน" name="monthlySalary" value={input.monthlySalary} onChange={onChange} suffix="บาท/ด." />
              <Field label="ขึ้นเงินเดือน/ปี" name="salaryGrowth" value={input.salaryGrowth} onChange={onChange} suffix="%" />
              <Field label="ออมต่อเดือน" name="monthlySaving" value={input.monthlySaving} onChange={onChange} suffix="บาท/ด." />
              <Field label="เพิ่มเงินออม/ปี" name="savingGrowth" value={input.savingGrowth} onChange={onChange} suffix="%" />
              <Field label="เงินต้นที่มีอยู่" name="currentPrincipal" value={input.currentPrincipal} onChange={onChange} suffix="บาท" hint="เงินลงทุน/เงินเก็บปัจจุบัน" />
              <Field label="ผลตอบแทนก่อนเกษียณ" name="returnPre" value={input.returnPre} onChange={onChange} suffix="%" hint="หุ้น/กองทุน ~7%" />
              <Field label="ผลตอบแทนหลังเกษียณ" name="returnPost" value={input.returnPost} onChange={onChange} suffix="%" hint="พอร์ตปลอดภัย ~4%" />
            </Section>

            <Section title="ประกันสังคม (ม.33)" icon="🛡️" extra={<Toggle label="รวม" name="includeSS" value={input.includeSS} onChange={onChange} />}>
              {Number(input.includeSS) === 1 && (
                <>
                  <Field label="ปีที่ส่งสมทบแล้ว" name="ssCurrentYears" value={input.ssCurrentYears} onChange={onChange} suffix="ปี" hint="ครบ 15 ปี = ได้บำนาญตลอดชีพ" />
                  <div className="info-mini">
                    {ss.isPension
                      ? `คาดได้บำนาญ ~${fmtBaht(ss.monthlyPension)} บาท/เดือน (เมื่ออายุ ${ss.startAge}+, สมทบรวม ${ss.totalYears} ปี)`
                      : `สมทบ ${ss.totalYears} ปี (<15) ได้บำเหน็จก้อนเดียว ~${fmtBaht(ss.lumpSum)} บาท`}
                  </div>
                </>
              )}
            </Section>

            <Section title="กองทุนสำรองเลี้ยงชีพ" icon="🏦" extra={<Toggle label="รวม" name="includePVD" value={input.includePVD} onChange={onChange} />}>
              {Number(input.includePVD) === 1 && (
                <>
                  <Field label="เงินใน PVD ปัจจุบัน" name="pvdCurrent" value={input.pvdCurrent} onChange={onChange} suffix="บาท" />
                  <Field label="ลูกจ้างสะสม" name="pvdEmployeeRate" value={input.pvdEmployeeRate} onChange={onChange} suffix="%" />
                  <Field label="นายจ้างสมทบ" name="pvdEmployerRate" value={input.pvdEmployerRate} onChange={onChange} suffix="%" />
                  <div className="info-mini">คาดมูลค่า PVD ณ เกษียณ ~{fmtBaht(acc.pvdAtRetire)} บาท</div>
                </>
              )}
            </Section>

            <Section title="ค่าใช้จ่าย &amp; ครอบครัว" icon="🏠">
              <Field label="ค่าใช้จ่ายตัวเอง" name="monthlyExpense" value={input.monthlyExpense} onChange={onChange} suffix="บาท/ด." />
              <Field label="จำนวนคนที่ดูแล" name="dependents" value={input.dependents} onChange={onChange} suffix="คน" />
              <Field label="ค่าใช้จ่าย/คนที่ดูแล" name="expensePerDependent" value={input.expensePerDependent} onChange={onChange} suffix="บาท/ด." />
              <Field label="ค่ารักษาสุขภาพ" name="healthcareYearly" value={input.healthcareYearly} onChange={onChange} suffix="บาท/ปี" />
              <Field label="เงินเฟ้อค่ารักษา" name="healthInflation" value={input.healthInflation} onChange={onChange} suffix="%" hint="มักสูงกว่าเงินเฟ้อทั่วไป" />
            </Section>

            <Section title="หนี้สิน" icon="💳">
              <Field label="ผ่อนบ้าน" name="housePayment" value={input.housePayment} onChange={onChange} suffix="บาท/ด." />
              <Field label="เหลือผ่อนบ้าน" name="houseYearsLeft" value={input.houseYearsLeft} onChange={onChange} suffix="ปี" />
              <Field label="ผ่อนรถ" name="carPayment" value={input.carPayment} onChange={onChange} suffix="บาท/ด." />
              <Field label="เหลือผ่อนรถ" name="carYearsLeft" value={input.carYearsLeft} onChange={onChange} suffix="ปี" />
            </Section>

            <Section title="เงินเฟ้อ &amp; เป้าหมายปันผล" icon="📈">
              <Field label="เงินเฟ้อทั่วไป" name="inflation" value={input.inflation} onChange={onChange} suffix="%" hint="ไทยเฉลี่ย ~3%" />
              <Field label="อยากได้ปันผล" name="desiredDividendMonthly" value={input.desiredDividendMonthly} onChange={onChange} suffix="บาท/ด." hint="มูลค่าเงินวันนี้" />
              <Field label="อัตราปันผล" name="dividendYield" value={input.dividendYield} onChange={onChange} suffix="%/ปี" hint="REIT/หุ้นปันผล ~4-6%" />
            </Section>
          </div>

          {/* ========== ผลลัพธ์ (scroll อิสระ) ========== */}
          <div className="results scroll-col">
            <div className={`verdict ${result.onTrack ? 'good' : 'bad'}`}>
              <div className="verdict-icon">{result.onTrack ? '✅' : '⚠️'}</div>
              <div>
                <div className="verdict-title">
                  {result.onTrack ? 'ยินดีด้วย! แผนของคุณมีโอกาสสำเร็จ' : 'ยังขาดอยู่ ต้องปรับแผน'}
                </div>
                <div className="verdict-sub">
                  {result.onTrack
                    ? `คุณจะมีเงินเกินเป้า ${fmtBaht(result.gap)} บาท ณ วันเกษียณ`
                    : `ยังขาดอีก ${fmtBaht(Math.abs(result.gap))} บาท — ควรออมเพิ่มเป็น ${fmtBaht(result.needMonthlySaving)} บาท/เดือน (เพิ่มอีก ${fmtBaht(result.extraMonthly)} บาท/เดือน)`}
                </div>
              </div>
            </div>

            <div className="stats">
              <Stat label="สินทรัพย์รวม ณ เกษียณ" value={fmtBaht(result.totalAssets)} sub={`สะสม ${acc.years} ปี`} tone="primary" />
              <Stat label="เงินที่ต้องมีจริง" value={fmtBaht(result.target)} sub={result.targetSource === 'expense' ? 'อิงค่าใช้จ่าย' : 'อิงเป้าปันผล'} />
              <Stat label={result.onTrack ? 'เงินเหลือ' : 'เงินที่ขาด'} value={fmtBaht(Math.abs(result.gap))} tone={result.onTrack ? 'good' : 'bad'} />
              <Stat label="ควรออมต่อเดือน" value={fmtBaht(result.needMonthlySaving)} sub={`ตอนนี้ออม ${fmtBaht(input.monthlySaving)}`} />
              <Stat label="รายได้/เดือน หลังเกษียณ" value={fmtBaht(result.monthlyIncomeFromNest)} sub={ss.isPension ? `รวมบำนาญ ปกส. ${fmtBaht(ss.monthlyPension)}` : 'จากเงินก้อน'} />
              <Stat label="ใช้เงินหลังเกษียณ" value={`${req.yearsInRetire} ปี`} sub={`อายุ ${input.retireAge}-${input.lifeExpectancy}`} />
            </div>

            {/* องค์ประกอบสินทรัพย์ */}
            <div className="card">
              <h3>🧩 องค์ประกอบเงินก้อน ณ วันเกษียณ</h3>
              <div className="dividend-grid">
                <div><div className="dv-label">เงินออมส่วนตัว</div><div className="dv-value">{fmtBaht(acc.personalAtRetire)}</div></div>
                <div><div className="dv-label">กองทุนสำรองเลี้ยงชีพ</div><div className="dv-value">{fmtBaht(acc.pvdAtRetire)}</div></div>
                <div>
                  <div className="dv-label">ประกันสังคม</div>
                  <div className="dv-value">{ss.isPension ? `${fmtBaht(ss.monthlyPension)}/ด.` : fmtBaht(ss.lumpSum)}</div>
                  <div className="dv-sub">{ss.enabled ? (ss.isPension ? 'บำนาญตลอดชีพ' : 'บำเหน็จก้อนเดียว') : 'ไม่ได้รวม'}</div>
                </div>
              </div>
            </div>

            {/* การ์ดปันผล */}
            <div className="card dividend-card">
              <h3>💵 เป้าหมายปันผล (Passive Income)</h3>
              <div className="dividend-grid">
                <div>
                  <div className="dv-label">อยากได้ปันผล</div>
                  <div className="dv-value">{fmtBaht(input.desiredDividendMonthly)} <small>บาท/เดือน</small></div>
                  <div className="dv-sub">= {fmtBaht(div.desiredYearlyToday)} บาท/ปี (วันนี้)</div>
                </div>
                <div>
                  <div className="dv-label">เงินต้นที่ต้องใช้ (วันนี้)</div>
                  <div className="dv-value highlight">{fmtBaht(div.principalToday)} <small>บาท</small></div>
                  <div className="dv-sub">ที่อัตราปันผล {input.dividendYield}%/ปี</div>
                </div>
                <div>
                  <div className="dv-label">เงินต้นที่ต้องใช้ (ณ เกษียณ)</div>
                  <div className="dv-value highlight">{fmtBaht(div.principalAtRetire)} <small>บาท</small></div>
                  <div className="dv-sub">ปรับเงินเฟ้อแล้ว</div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3>📊 การเติบโตของเงินลงทุน vs เป้าหมาย</h3>
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={accChart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f8cff" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="#4f8cff" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a3147" />
                  <XAxis dataKey="age" stroke="#8b95ad" tick={{ fontSize: 12 }} />
                  <YAxis stroke="#8b95ad" tick={{ fontSize: 12 }} tickFormatter={fmtBahtShort} width={55} />
                  <Tooltip formatter={(v) => fmtBaht(v) + ' บาท'} labelFormatter={(l) => `อายุ ${l} ปี`} contentStyle={{ background: '#1a1f2e', border: '1px solid #2a3147', borderRadius: 8 }} />
                  <Legend />
                  <Area type="monotone" dataKey="balance" name="เงินสะสม" stroke="#4f8cff" fill="url(#g1)" strokeWidth={2} />
                  <Line type="monotone" dataKey="target" name="เป้าหมาย" stroke="#ff6b6b" strokeWidth={2} dot={false} strokeDasharray="6 4" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="card">
              <h3>🧾 ค่าใช้จ่ายรายปีหลังเกษียณ (รวมเงินเฟ้อ)</h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={expChart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a3147" />
                  <XAxis dataKey="age" stroke="#8b95ad" tick={{ fontSize: 12 }} />
                  <YAxis stroke="#8b95ad" tick={{ fontSize: 12 }} tickFormatter={fmtBahtShort} width={55} />
                  <Tooltip formatter={(v) => fmtBaht(v) + ' บาท'} labelFormatter={(l) => `อายุ ${l} ปี`} contentStyle={{ background: '#1a1f2e', border: '1px solid #2a3147', borderRadius: 8 }} />
                  <Legend />
                  <Bar dataKey="ค่าครองชีพ" stackId="a" fill="#4f8cff" />
                  <Bar dataKey="ค่ารักษา" stackId="a" fill="#ff9f43" />
                  <Bar dataKey="หนี้สิน" stackId="a" fill="#ee5253" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="card">
              <h3>📋 ตารางสะสมเงินรายปี (ก่อนเกษียณ)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>อายุ</th><th>ยอดต้นปี</th><th>เงินเข้าปีนี้</th><th>ผลตอบแทน</th><th>PVD</th><th>ยอดสิ้นปี</th></tr>
                  </thead>
                  <tbody>
                    {acc.rows.map((r) => (
                      <tr key={r.age}>
                        <td>{r.age}</td>
                        <td>{fmtBaht(r.opening)}</td>
                        <td className="pos">+{fmtBaht(r.contribution)}</td>
                        <td className="pos">+{fmtBaht(r.growth)}</td>
                        <td>{fmtBaht(r.pvd)}</td>
                        <td className="bold">{fmtBaht(r.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <footer className="foot">
              ⚠️ ตัวเลขเป็นการประมาณการเพื่อวางแผนเบื้องต้น ไม่ใช่คำแนะนำการลงทุน · บำนาญ ปกส. คำนวณตามสูตร ม.33 (เพดานค่าจ้าง 15,000)
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
// หน้าเทียบหลายแผน
// ============================================================
function CompareView({ allResults, compareLineData }) {
  const rows = [
    { label: 'อายุเกษียณ', get: (r, s) => `${s.input.retireAge} ปี` },
    { label: 'สินทรัพย์รวม ณ เกษียณ', get: (r) => fmtBaht(r.totalAssets), strong: true },
    { label: 'เงินที่ต้องมีจริง', get: (r) => fmtBaht(r.target) },
    { label: 'ส่วนเกิน / ขาด', get: (r) => (r.onTrack ? '+' : '−') + fmtBaht(Math.abs(r.gap)), tone: (r) => (r.onTrack ? 'pos' : 'neg') },
    { label: 'สถานะ', get: (r) => (r.onTrack ? '✅ ถึงเป้า' : '⚠️ ยังขาด'), tone: (r) => (r.onTrack ? 'pos' : 'neg') },
    { label: 'ควรออม/เดือน', get: (r) => fmtBaht(r.needMonthlySaving) },
    { label: 'ออมจริง/เดือน', get: (r, s) => fmtBaht(s.input.monthlySaving) },
    { label: 'รายได้/เดือน หลังเกษียณ', get: (r) => fmtBaht(r.monthlyIncomeFromNest) },
    { label: 'เงินออมส่วนตัว', get: (r) => fmtBaht(r.acc.personalAtRetire) },
    { label: 'กองทุนสำรองฯ (PVD)', get: (r) => fmtBaht(r.acc.pvdAtRetire) },
    { label: 'ประกันสังคม', get: (r) => (r.ss.enabled ? (r.ss.isPension ? `${fmtBaht(r.ss.monthlyPension)}/ด.` : fmtBaht(r.ss.lumpSum)) : '—') },
  ]

  const barData = allResults.map((s, idx) => ({
    name: s.name,
    'สินทรัพย์': s.r.totalAssets,
    'เป้าหมาย': s.r.target,
    color: COLORS[idx % COLORS.length],
  }))

  return (
    <div className="compare scroll-col">
      <div className="card">
        <h3>⚖️ เปรียบเทียบทุกแผน</h3>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th className="rowhead">รายการ</th>
                {allResults.map((s, idx) => (
                  <th key={s.id} style={{ color: COLORS[idx % COLORS.length] }}>{s.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className={row.strong ? 'strong-row' : ''}>
                  <td className="rowhead">{row.label}</td>
                  {allResults.map((s) => (
                    <td key={s.id} className={row.tone ? row.tone(s.r) : ''}>{row.get(s.r, s)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>📈 เส้นการเติบโตของเงิน (ทุกแผน)</h3>
        <ResponsiveContainer width="100%" height={340}>
          <LineChart data={compareLineData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3147" />
            <XAxis dataKey="age" stroke="#8b95ad" tick={{ fontSize: 12 }} />
            <YAxis stroke="#8b95ad" tick={{ fontSize: 12 }} tickFormatter={fmtBahtShort} width={55} />
            <Tooltip formatter={(v) => fmtBaht(v) + ' บาท'} labelFormatter={(l) => `อายุ ${l} ปี`} contentStyle={{ background: '#1a1f2e', border: '1px solid #2a3147', borderRadius: 8 }} />
            <Legend />
            {allResults.map((s, idx) => (
              <Line key={s.id} type="monotone" dataKey={s.id} name={s.name} stroke={COLORS[idx % COLORS.length]} strokeWidth={2} dot={false} connectNulls />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="card">
        <h3>🎯 สินทรัพย์ที่จะมี vs เป้าหมาย (แต่ละแผน)</h3>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={barData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3147" />
            <XAxis dataKey="name" stroke="#8b95ad" tick={{ fontSize: 12 }} />
            <YAxis stroke="#8b95ad" tick={{ fontSize: 12 }} tickFormatter={fmtBahtShort} width={55} />
            <Tooltip formatter={(v) => fmtBaht(v) + ' บาท'} contentStyle={{ background: '#1a1f2e', border: '1px solid #2a3147', borderRadius: 8 }} />
            <Legend />
            <Bar dataKey="สินทรัพย์" fill="#4f8cff" />
            <Bar dataKey="เป้าหมาย" fill="#ff6b6b" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <footer className="foot">💡 เคล็ดลับ: กด “+ เพิ่มแผน” เพื่อก๊อปแผนปัจจุบัน แล้วลองปรับอายุเกษียณ/เงินออม/ผลตอบแทน เพื่อเทียบสถานการณ์</footer>
    </div>
  )
}
