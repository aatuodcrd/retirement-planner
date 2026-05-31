// ============================================================
// Retirement Planning Calculation Engine
// เครื่องคำนวณวางแผนเกษียณ — ไม่มี DB, คำนวณฝั่ง client ล้วน
// ============================================================

// แปลง % เป็นทศนิยม (6 -> 0.06)
const pct = (v) => (Number(v) || 0) / 100

// ----- ค่าเริ่มต้น (default inputs) -----
export const defaultInput = {
  // 1) Timeline
  currentAge: 30,
  retireAge: 60,
  lifeExpectancy: 85,

  // 2) รายได้และการออม
  monthlySalary: 50000,
  salaryGrowth: 3,          // % ขึ้นเงินเดือนต่อปี
  monthlySaving: 10000,     // ออมต่อเดือน
  savingGrowth: 3,          // % เพิ่มเงินออมต่อปี (ปกติโตตามเงินเดือน)
  currentPrincipal: 200000, // เงินต้น/เงินลงทุนที่มีอยู่แล้ว
  returnPre: 7,             // % ผลตอบแทนก่อนเกษียณ
  returnPost: 4,            // % ผลตอบแทนหลังเกษียณ (จัดพอร์ตปลอดภัยขึ้น)

  // 3) ค่าใช้จ่าย
  monthlyExpense: 25000,    // ค่าใช้จ่ายส่วนตัวต่อเดือน (วันนี้)
  dependents: 2,            // จำนวนคนที่ต้องดูแล (เพิ่มเติมจากตัวเอง)
  expensePerDependent: 8000,// ค่าใช้จ่ายต่อคนที่ดูแล/เดือน
  healthcareYearly: 30000,  // ค่ารักษาสุขภาพ/ปี (วันนี้)
  healthInflation: 6,       // % เงินเฟ้อค่ารักษา (สูงกว่าปกติ)

  // หนี้สิน
  housePayment: 15000,      // ผ่อนบ้าน/เดือน
  houseYearsLeft: 20,       // เหลือผ่อนกี่ปี (นับจากวันนี้)
  carPayment: 8000,         // ผ่อนรถ/เดือน
  carYearsLeft: 5,          // เหลือผ่อนกี่ปี

  // 4) เงินเฟ้อทั่วไป
  inflation: 3,

  // 5) เป้าหมายปันผล (Passive income)
  desiredDividendMonthly: 30000, // อยากได้ปันผล/เดือน (มูลค่าวันนี้)
  dividendYield: 5,              // อัตราปันผล % ต่อปี

  // 6) ประกันสังคม (มาตรา 33 — บำนาญชราภาพ)
  includeSS: 1,             // 1 = รวม, 0 = ไม่รวม
  ssCurrentYears: 5,        // ปีที่ส่งเงินสมทบมาแล้ว

  // 7) กองทุนสำรองเลี้ยงชีพ (Provident Fund)
  includePVD: 1,            // 1 = รวม, 0 = ไม่รวม
  pvdCurrent: 100000,       // เงินใน PVD ปัจจุบัน
  pvdEmployeeRate: 5,       // % ที่ลูกจ้างสะสม
  pvdEmployerRate: 5,       // % ที่นายจ้างสมทบ
}

// ปีปฏิทิน (ค.ศ.) ที่ใช้คำนวณระยะเพดาน ปกส.
const CURRENT_YEAR = 2026

// เพดานค่าจ้าง ปกส. ตาม พรบ. ประกันสังคม (แก้ไข 2569) — 3 ระยะ
// ระยะ 1: 2569-2571 (2026-2028) = 17,500 บาท (+125/ด. จากเดิม 750 → 875 บาท)
// ระยะ 2: 2572-2574 (2029-2031) = 20,000 บาท
// ระยะ 3: 2575+   (2032+)      = 23,000 บาท
function getSSWageCap(year) {
  if (year >= 2032) return 23000
  if (year >= 2029) return 20000
  return 17500
}

// ค่าใช้จ่ายรวมต่อเดือนวันนี้ (ไม่รวมหนี้ที่จะหมด เพราะหนี้คิดแยกตามปี)
function baseMonthlyExpenseToday(i) {
  const dependentsCost = (Number(i.dependents) || 0) * (Number(i.expensePerDependent) || 0)
  return (Number(i.monthlyExpense) || 0) + dependentsCost
}

// ============================================================
// ส่วนที่ 1: สะสมเงินก่อนเกษียณ (Accumulation phase)
// รวมเงินออมส่วนตัว + กองทุนสำรองเลี้ยงชีพ (PVD)
// ============================================================
export function buildAccumulation(i) {
  const years = Math.max(0, Math.round(i.retireAge - i.currentAge))
  const rPre = pct(i.returnPre)
  const gSaving = pct(i.savingGrowth)
  const gSalary = pct(i.salaryGrowth)
  const usePVD = Number(i.includePVD) === 1
  const pvdRate = usePVD ? pct((Number(i.pvdEmployeeRate) || 0) + (Number(i.pvdEmployerRate) || 0)) : 0

  let personal = Number(i.currentPrincipal) || 0
  let pvd = usePVD ? (Number(i.pvdCurrent) || 0) : 0
  let annualSaving = (Number(i.monthlySaving) || 0) * 12
  let salary = Number(i.monthlySalary) || 0

  const rows = []
  for (let y = 1; y <= years; y++) {
    const age = i.currentAge + y
    const openingTotal = personal + pvd

    // เงินออมส่วนตัว — ผลตอบแทนคิดบนยอดต้นปี + ครึ่งหนึ่งของเงินออมปีนั้น (DCA)
    const pGrowth = personal * rPre + annualSaving * rPre * 0.5
    personal = personal + annualSaving + pGrowth

    // กองทุนสำรองเลี้ยงชีพ — สมทบ % ของเงินเดือน (ลูกจ้าง + นายจ้าง)
    const pvdContribAnnual = salary * 12 * pvdRate
    const pvdGrowth = pvd * rPre + pvdContribAnnual * rPre * 0.5
    pvd = pvd + pvdContribAnnual + pvdGrowth

    rows.push({
      age,
      year: y,
      opening: Math.round(openingTotal),
      contribution: Math.round(annualSaving + pvdContribAnnual),
      growth: Math.round(pGrowth + pvdGrowth),
      pvd: Math.round(pvd),
      balance: Math.round(personal + pvd),
      salary: Math.round(salary * 12),
    })

    annualSaving *= 1 + gSaving
    salary *= 1 + gSalary
  }

  return {
    years,
    rows,
    personalAtRetire: Math.round(personal),
    pvdAtRetire: Math.round(pvd),
    nestEggAtRetire: Math.round(personal + pvd),
  }
}

// ============================================================
// ส่วนที่ 1.5: ประกันสังคม (มาตรา 33 — กรณีชราภาพ)
// ส่งครบ 180 เดือน (15 ปี) ขึ้นไป => บำนาญรายเดือนตลอดชีพ
// ไม่ครบ => บำเหน็จ (เงินก้อนครั้งเดียว)
// ============================================================
export function buildSocialSecurity(i) {
  const salary = Number(i.monthlySalary) || 0
  const yearsToRetire = Math.max(0, Math.round(i.retireAge - i.currentAge))
  const retireYear = CURRENT_YEAR + yearsToRetire

  // เพดานที่ใช้คำนวณบำนาญ/บำเหน็จ = เพดานระยะปัจจุบัน (17,500) เป็นค่าคงที่
  // ไม่ project ไปถึง phase ในอนาคต เพื่อให้ตรงกับตารางอ้างอิงของ สปส.
  const currentCap = getSSWageCap(CURRENT_YEAR)
  const cappedWage = Math.min(currentCap, salary)
  const currentMonthlyContrib = Math.round(cappedWage * 0.05)

  if (Number(i.includeSS) !== 1) {
    return { enabled: false, isPension: false, monthlyPension: 0, lumpSum: 0, startAge: 0, totalYears: 0, phaseCap: currentCap, currentMonthlyContrib, retireYear }
  }

  const totalYears = (Number(i.ssCurrentYears) || 0) + yearsToRetire
  const startAge = Math.max(55, Math.round(i.retireAge))

  if (totalYears >= 15) {
    // 20% สำหรับ 15 ปีแรก + 1.5% ต่อทุกปีที่เกิน (สูตร สปส. ม.33)
    const rate = 0.2 + 0.015 * Math.max(0, totalYears - 15)
    return {
      enabled: true, isPension: true,
      monthlyPension: Math.round(cappedWage * rate),
      lumpSum: 0, startAge, totalYears, rate,
      phaseCap: currentCap, currentMonthlyContrib, retireYear,
    }
  }
  // บำเหน็จโดยประมาณ: เงินสมทบชราภาพ ลูกจ้าง 3% + นายจ้าง 3% = 6% ของค่าจ้าง(เพดาน)
  const lumpSum = Math.round(cappedWage * 0.06 * 12 * totalYears)
  return { enabled: true, isPension: false, monthlyPension: 0, lumpSum, startAge, totalYears, rate: 0, phaseCap: currentCap, currentMonthlyContrib, retireYear }
}

// ============================================================
// ส่วนที่ 2: เงินที่ "ต้องมี" ตอนเกษียณ (จากค่าใช้จ่าย)
// หักรายได้บำนาญประกันสังคมที่ได้รับในแต่ละปี
// ============================================================
export function buildRequirement(i, ss) {
  const yearsToRetire = Math.max(0, Math.round(i.retireAge - i.currentAge))
  const yearsInRetire = Math.max(0, Math.round(i.lifeExpectancy - i.retireAge))
  const inf = pct(i.inflation)
  const healthInf = pct(i.healthInflation)
  const rPost = pct(i.returnPost)

  const baseExpToday = baseMonthlyExpenseToday(i) * 12 // ต่อปี (วันนี้)

  // ค่าใช้จ่ายปีแรกหลังเกษียณ (เฟ้อจากวันนี้ถึงวันเกษียณ)
  const livingAtRetire = baseExpToday * Math.pow(1 + inf, yearsToRetire)
  const healthAtRetire = (Number(i.healthcareYearly) || 0) * Math.pow(1 + healthInf, yearsToRetire)

  let requiredFund = 0
  let grossFund = 0
  const rows = []
  for (let y = 1; y <= yearsInRetire; y++) {
    const age = i.retireAge + y
    const living = livingAtRetire * Math.pow(1 + inf, y - 1)
    const health = healthAtRetire * Math.pow(1 + healthInf, y - 1)

    // หนี้ที่ยังผ่อนต่อในช่วงเกษียณ (ถ้ามี)
    const yearsFromNow = yearsToRetire + (y - 1)
    const house = yearsFromNow < (Number(i.houseYearsLeft) || 0) ? (Number(i.housePayment) || 0) * 12 : 0
    const car = yearsFromNow < (Number(i.carYearsLeft) || 0) ? (Number(i.carPayment) || 0) * 12 : 0

    // บำนาญประกันสังคม (จำนวนคงที่ตามชื่อ ไม่ปรับเงินเฟ้อ) — ได้เมื่ออายุถึงเกณฑ์
    const pension = ss && ss.isPension && age >= ss.startAge ? ss.monthlyPension * 12 : 0

    const grossNeed = living + health + house + car
    const netNeed = Math.max(0, grossNeed - pension)
    const pv = netNeed / Math.pow(1 + rPost, y - 1)
    requiredFund += pv
    grossFund += grossNeed / Math.pow(1 + rPost, y - 1)

    rows.push({
      age,
      year: y,
      living: Math.round(living),
      health: Math.round(health),
      debt: Math.round(house + car),
      pension: Math.round(pension),
      total: Math.round(grossNeed),
      net: Math.round(netNeed),
    })
  }

  return {
    yearsInRetire,
    livingAtRetire: Math.round(livingAtRetire),
    healthAtRetire: Math.round(healthAtRetire),
    requiredFund: Math.round(requiredFund),
    grossFund: Math.round(grossFund),
    rows,
  }
}

// ============================================================
// ส่วนที่ 3: เป้าหมายปันผล -> เงินต้นที่ต้องมี
// ============================================================
export function buildDividend(i) {
  const inf = pct(i.inflation)
  const yearsToRetire = Math.max(0, Math.round(i.retireAge - i.currentAge))
  const dy = pct(i.dividendYield)

  const desiredYearlyToday = (Number(i.desiredDividendMonthly) || 0) * 12
  const desiredYearlyAtRetire = desiredYearlyToday * Math.pow(1 + inf, yearsToRetire)

  const principalToday = dy > 0 ? desiredYearlyToday / dy : 0
  const principalAtRetire = dy > 0 ? desiredYearlyAtRetire / dy : 0

  return {
    desiredYearlyToday: Math.round(desiredYearlyToday),
    desiredYearlyAtRetire: Math.round(desiredYearlyAtRetire),
    principalToday: Math.round(principalToday),
    principalAtRetire: Math.round(principalAtRetire),
  }
}

// ============================================================
// ส่วนที่ 4: วิเคราะห์ช่องว่าง + ต้องออมเพิ่มเท่าไหร่
// ============================================================
// คำนวณเงินออมส่วนตัวรายเดือนที่ต้องการ เพื่อให้ถึงเป้า target
// alreadyCoveredFV = มูลค่าอนาคตของสิ่งที่ครอบคลุมแล้ว (เงินต้น+PVD+บำเหน็จ ปกส.)
function requiredMonthlySaving(target, i, alreadyCoveredFV) {
  const years = Math.max(0, Math.round(i.retireAge - i.currentAge))
  if (years === 0) return 0
  const rPre = pct(i.returnPre)

  const remaining = Math.max(0, target - alreadyCoveredFV)

  // future value of annuity (ออมต้นปี)
  let factor
  if (rPre === 0) {
    factor = years
  } else {
    factor = ((Math.pow(1 + rPre, years) - 1) / rPre) * (1 + rPre)
  }
  const annual = remaining / factor
  return annual / 12
}

export function analyze(i) {
  const ss = buildSocialSecurity(i)
  const acc = buildAccumulation(i)
  const req = buildRequirement(i, ss)
  const div = buildDividend(i)

  // สินทรัพย์รวม ณ วันเกษียณ = เงินสะสม(ส่วนตัว+PVD) + บำเหน็จ ปกส.(ถ้ามี)
  const totalAssets = acc.nestEggAtRetire + (ss.isPension ? 0 : ss.lumpSum)

  // เป้าหมายหลัก = มากกว่าระหว่าง (เงินเลี้ยงชีพสุทธิ) กับ (เงินต้นเพื่อปันผล)
  const target = Math.max(req.requiredFund, div.principalAtRetire)
  const targetSource = req.requiredFund >= div.principalAtRetire ? 'expense' : 'dividend'

  const gap = totalAssets - target
  const onTrack = gap >= 0

  // มูลค่าอนาคตของสิ่งที่ครอบคลุมแล้ว (เพื่อหาว่าต้องออมส่วนตัวเพิ่มเท่าไหร่)
  const years = Math.max(0, Math.round(i.retireAge - i.currentAge))
  const fvPrincipal = (Number(i.currentPrincipal) || 0) * Math.pow(1 + pct(i.returnPre), years)
  const coveredFV = fvPrincipal + acc.pvdAtRetire + (ss.isPension ? 0 : ss.lumpSum)

  const needMonthlySaving = requiredMonthlySaving(target, i, coveredFV)
  const extraMonthly = Math.max(0, needMonthlySaving - (Number(i.monthlySaving) || 0))

  // รายได้/เดือนหลังเกษียณ จากก้อนที่จะมีจริง (กฎ 4% ปรับด้วย returnPost) + บำนาญ ปกส.
  const safeWithdrawRate = pct(i.returnPost) > 0 ? Math.min(pct(i.returnPost), 0.04) : 0.04
  const withdrawMonthly = Math.round((totalAssets * safeWithdrawRate) / 12)
  const monthlyIncomeFromNest = withdrawMonthly + (ss.isPension ? ss.monthlyPension : 0)

  return {
    input: i,
    ss,
    acc,
    req,
    div,
    totalAssets: Math.round(totalAssets),
    target: Math.round(target),
    targetSource,
    gap: Math.round(gap),
    onTrack,
    needMonthlySaving: Math.round(needMonthlySaving),
    extraMonthly: Math.round(extraMonthly),
    withdrawMonthly,
    monthlyIncomeFromNest: Math.round(monthlyIncomeFromNest),
  }
}

// ============================================================
// ส่วนที่ 5: คำแนะนำเฉพาะบุคคล
// ค้นหา action ที่เล็กที่สุดที่ทำให้แผนสำเร็จ (หรือ slack ที่ทำได้ถ้าดีอยู่แล้ว)
// ============================================================
export function buildSuggestions(i, result) {
  const retireAge = Number(i.retireAge)
  const currentAge = Number(i.currentAge)
  const curSaving = Number(i.monthlySaving) || 0
  const curExp = Number(i.monthlyExpense) || 0
  const curReturn = Number(i.returnPre) || 0

  if (result.onTrack) {
    // หาว่าเกษียณเร็วขึ้นได้กี่ปี
    let yearsEarlier = 0
    for (let y = 1; y <= 15; y++) {
      if (retireAge - y <= currentAge + 1) break
      if (!analyze({ ...i, retireAge: retireAge - y }).onTrack) break
      yearsEarlier = y
    }
    // หาว่าลดการออมได้เท่าไหร่ (ขั้น 500)
    let savingCut = 0
    for (let cut = 500; cut <= curSaving; cut += 500) {
      if (!analyze({ ...i, monthlySaving: curSaving - cut }).onTrack) break
      savingCut = cut
    }
    // หาว่าใช้จ่ายเพิ่มได้เท่าไหร่ (ขั้น 1000, สูงสุด 50,000)
    let expIncrease = 0
    for (let inc = 1000; inc <= 50000; inc += 1000) {
      if (!analyze({ ...i, monthlyExpense: curExp + inc }).onTrack) break
      expIncrease = inc
    }
    return {
      onTrack: true,
      yearsEarlier,
      earlierRetireAge: retireAge - yearsEarlier,
      savingCut,
      minSaving: curSaving - savingCut,
      expIncrease,
      maxExp: curExp + expIncrease,
    }
  }

  // off-track: หา action ที่เล็กที่สุดในแต่ละมิติ
  let yearsLater = 0
  for (let y = 1; y <= 15; y++) {
    if (analyze({ ...i, retireAge: retireAge + y }).onTrack) { yearsLater = y; break }
  }
  let returnInc = 0
  for (let r = 0.5; r <= 5; r += 0.5) {
    if (analyze({ ...i, returnPre: curReturn + r }).onTrack) { returnInc = r; break }
  }
  let expCut = 0
  for (let cut = 1000; cut <= curExp; cut += 1000) {
    if (analyze({ ...i, monthlyExpense: curExp - cut }).onTrack) { expCut = cut; break }
  }
  // SS tip: ถ้าสมทบยังไม่ครบ 15 ปี และอยู่ในช่วงที่ยังทำงาน
  const ssPensionYearsLeft =
    Number(i.includeSS) === 1 && !result.ss.isPension && result.ss.totalYears > 0
      ? Math.max(0, 15 - result.ss.totalYears)
      : 0

  return {
    onTrack: false,
    extraMonthly: result.extraMonthly,
    needMonthlySaving: result.needMonthlySaving,
    yearsLater,
    laterRetireAge: retireAge + yearsLater,
    returnInc,
    newReturn: curReturn + returnInc,
    expCut,
    newExpense: curExp - expCut,
    ssPensionYearsLeft,
  }
}

// ----- helper format -----
export const fmtBaht = (n) =>
  (Number(n) || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 })

export const fmtBahtShort = (n) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(2) + ' ล้าน'
  if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(0) + 'K'
  return v.toFixed(0)
}
