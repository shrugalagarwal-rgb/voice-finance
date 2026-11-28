// Assert-based self-check for format.ts. Run with: npm run check (node src/lib/format.check.ts).
import { arrow, favLabel, money, pct, rowLabel, ruleLine } from './format.ts'
import type { RuleApplied } from './types.ts'

const MINUS = '−'
let count = 0
const failures: string[] = []

function check(label: string, actual: unknown, expected: unknown): void {
  count++
  if (actual !== expected) {
    failures.push(`${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`)
  }
}

const rule: RuleApplied = {
  rule_id: 'expense_variance_v1',
  name: 'Expense budget variance',
  applies_to: 'expense',
  formula: 'actual - budget',
  variance_percent_formula: '(actual - budget) / budget * 100',
  unfavourable_when: 'positive',
  materiality_amount: 10000,
  materiality_percent: 5.0,
  materiality_logic: 'all',
}

// money: engine values, CAD code, whole and cents
check('money CAD 398,000', money(398000, 'CAD'), 'CAD 398,000')
check('money cents', money(1234.5, 'CAD'), 'CAD 1,234.50')
check('money cents 2dp', money(1234.56, 'CAD'), 'CAD 1,234.56')
check('money currency from argument', money(350000, 'USD'), 'USD 350,000')
check('money signed +48,000', money(48000, 'CAD', { signed: true }), 'CAD +48,000')
check('money negative U+2212', money(-20000, 'CAD', { signed: true }), `CAD ${MINUS}20,000`)
check('money negative unsigned still minus', money(-20000, 'CAD'), `CAD ${MINUS}20,000`)
check('money positive unsigned has no plus', money(48000, 'CAD'), 'CAD 48,000')
check('money zero unsigned', money(0, 'CAD', { signed: true }), 'CAD 0')
check('money tiny rounds to zero, unsigned', money(-0.004, 'CAD', { signed: true }), 'CAD 0.00')
check('money tiny positive rounds to zero', money(0.001, 'CAD', { signed: true }), 'CAD 0.00')
check('money engine cents kept', money(35184372088832.02, 'CAD'), 'CAD 35,184,372,088,832.02')
check('money engine cents signed', money(-35184372088832.02, 'CAD', { signed: true }), `CAD ${MINUS}35,184,372,088,832.02`)
check('money no ASCII hyphen', money(-5, 'CAD').includes('-'), false)

// pct: 2 dp as given, null is an em dash, zero unsigned
check('pct +13.71', pct(13.71, { signed: true }), '+13.71%')
check('pct unsigned 13.71', pct(13.71), '13.71%')
check('pct -3.45 U+2212', pct(-3.45, { signed: true }), `${MINUS}3.45%`)
check('pct no re-round', pct(40.0), '40.00%')
check('pct 2dp kept', pct(-6.4), `${MINUS}6.40%`)
check('pct null', pct(null), '—')
check('pct null signed', pct(null, { signed: true }), '—')
check('pct zero unsigned', pct(0, { signed: true }), '0.00%')
check('pct tiny negative is zero', pct(-0.001, { signed: true }), '0.00%')

// arrow
check('arrow up', arrow(48000), '▲')
check('arrow down', arrow(-32000), '▼')
check('arrow zero', arrow(0), '–')
check('arrow null', arrow(null), '–')

// favourability label
check('fav favourable', favLabel('favourable'), 'Favourable')
check('fav unfavourable', favLabel('unfavourable'), 'Unfavourable')
check('fav on budget', favLabel('on_budget'), 'On budget')
check('fav null', favLabel(null), '—')

// row label
check('row label', rowLabel({ row_key: 'marketing|advertising', department: 'Marketing', category: 'Advertising' }), 'Marketing · Advertising')
check('row label fallback', rowLabel({ row_key: 'x|y', department: null, category: null }), 'x|y')

// rule line: AND for all, OR for any, thresholds as given
check('rule AND', ruleLine(rule, 'CAD'), '|variance| ≥ CAD 10,000 AND ≥ 5%')
check('rule OR', ruleLine({ ...rule, materiality_logic: 'any' }, 'CAD'), '|variance| ≥ CAD 10,000 OR ≥ 5%')

if (failures.length > 0) {
  throw new Error(`format.check: ${failures.length}/${count} failed\n${failures.join('\n')}`)
}
console.log(`format.check: ${count}/${count} passed`)
