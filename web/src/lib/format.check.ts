// Assert-based self-check for format.ts. Run with: npm run check (node src/lib/format.check.ts).
import {
  arrow,
  bn,
  fmtChange,
  fmtPct,
  fmtValue,
  metricLabel,
  money,
  perShare,
  pct,
  pts,
  segmentMetric,
  toNum,
} from './format.ts'
import type { Fact, Unit, Variance } from './types.ts'

const MINUS = '−'
let count = 0
const failures: string[] = []

function check(label: string, actual: unknown, expected: unknown): void {
  count++
  if (actual !== expected) {
    failures.push(`${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`)
  }
}

function fact(unit: Unit, value: string): Fact {
  return {
    metric: 'x', value, unit, period: 'Q3 FY2027', period_start: '2026-07-27', period_end: '2026-10-25',
    source: 'xbrl', xbrl_tag: null, accn: null, filing_url: null, formula: null, inputs: [], restated: false,
  }
}

function variance(unit: Unit, abs: string): Variance {
  return {
    metric: 'x', base: fact(unit, '0'), actual: fact(unit, '1'), abs_change: abs, pct_change: null,
    material: false, direction: 'up', driver_quote: null,
  }
}

// toNum
check('toNum string', toNum('46700'), 46700)
check('toNum number', toNum(3), 3)

// money
check('money 46.7B', money('46700000000'), '$46.7B')
check('money 842M', money('842000000'), '$842M')
check('money signed -100M', money('-100000000', { signed: true }), `${MINUS}$100M`)
check('money signed +6.7B', money('6700000000', { signed: true }), '+$6.7B')
check('money signed -0.1B', money('-100000000', { signed: true }).includes('-'), false)
check('money 999.6M rolls to B', money('999600000'), '$1.0B')
check('money zero', money('0'), '$0.0B')
check('money zero signed', money('0', { signed: true }), '$0.0B')
check('money tiny negative unsigned', money('-400000', { signed: true }), '$0.0B')
check('money negative billions', money('-1000000000', { signed: true }), `${MINUS}$1.0B`)

// bn
check('bn +6.0', bn('6000000000'), '+6.0')
check('bn -0.2', bn('-200000000'), `${MINUS}0.2`)
check('bn unsigned 46.7', bn('46700000000', false), '46.7')
check('bn zero', bn('0'), '0.0')
check('bn tiny negative is zero', bn('-40000000'), '0.0')

// pct / fmtPct
check('pct 74.6', pct('74.6'), '74.6%')
check('pct negative', pct('-3'), `${MINUS}3.0%`)
check('pct 73.44754', pct('73.44754'), '73.4%')
check('fmtPct +16.8', fmtPct('16.75'), '+16.8%')
check('fmtPct unsigned', fmtPct('16.75', false), '16.8%')
check('fmtPct -3.0', fmtPct('-3.0'), `${MINUS}3.0%`)
check('fmtPct null', fmtPct(null), '—')
check('fmtPct zero unsigned', fmtPct('0'), '0.0%')

// pts
check('pts +1.4', pts('1.44'), '+1.4 pts')
check('pts negative', pts('-0.4'), `${MINUS}0.4 pts`)
check('pts zero unsigned', pts('0'), '0.0 pts')

// perShare
check('perShare 0.96', perShare('0.96'), '$0.96')
check('perShare signed', perShare('0.16', true), '+$0.16')
check('perShare negative', perShare('-0.16'), `${MINUS}$0.16`)
check('perShare zero signed', perShare('0', true), '$0.00')

// fmtValue / fmtChange
check('fmtValue USD', fmtValue('46700000000', 'USD'), '$46.7B')
check('fmtValue pct', fmtValue('73.44754', 'pct'), '73.4%')
check('fmtValue share', fmtValue('0.96', 'USD/share'), '$0.96')
check('fmtChange USD', fmtChange(variance('USD', '6700000000')), '+$6.7B')
check('fmtChange pct', fmtChange(variance('pct', '1.44')), '+1.4 pts')
check('fmtChange share', fmtChange(variance('USD/share', '0.16000')), '+$0.16')

// arrow
check('arrow up', arrow('up'), '▲')
check('arrow down', arrow('down'), '▼')
check('arrow flat', arrow('flat'), '–')

// metricLabel / segmentMetric
check('label revenue', metricLabel('revenue'), 'Revenue')
check('label gross margin', metricLabel('gross_margin_pct'), 'Gross margin')
check('label operating income', metricLabel('operating_income'), 'Operating income')
check('label ebitda', metricLabel('ebitda'), 'EBITDA (computed)')
check('label net income', metricLabel('net_income'), 'Net income')
check('label eps', metricLabel('eps_diluted'), 'Diluted EPS')
check('label data center', metricLabel('data_center_revenue'), 'Data Center revenue')
check('label unknown', metricLabel('customer_churn'), 'Customer churn')
check('segment data center', segmentMetric('Data Center'), 'data_center_revenue')
check('segment pro viz', segmentMetric('Pro Visualization'), 'pro_visualization_revenue')
check('segment other', segmentMetric('Other'), 'other_revenue')

// Signed negatives never use ASCII hyphen-minus.
for (const out of [money('-5', { signed: true }), bn('-200000000'), pts('-0.4'), perShare('-0.16', true), fmtPct('-3')]) {
  check(`no ASCII minus in ${out}`, out.includes('-'), false)
}

if (failures.length > 0) {
  throw new Error(`format.check: ${failures.length}/${count} failed\n${failures.join('\n')}`)
}
console.log(`format.check: ${count}/${count} passed`)
