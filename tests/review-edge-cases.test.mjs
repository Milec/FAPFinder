import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDoc } from '../scripts/review/validate-reviews.mjs';

function checked(id) {
  const result = validateDoc(id);
  assert.equal(result.status, 'valid', result.errors.join('\n'));
  return result.review.criteria;
}

test('Cape Fear and Missouri Delta keep the last two schedule columns distinct', () => {
  const cape = checked('p-dcd1ac5a6c7aa5c1');
  assert.match(cape.uninsured_sliding_scale.percentage, /401.500%: 25%/);
  assert.equal(cape.uninsured_discount_in_fap.percentage, '40%');
  const delta = checked('p-357294f61afb9880');
  assert.match(delta.uninsured_sliding_scale.percentage, /200% FPG: \$20.\$40, above 200% FPG: \$50/);
  assert.equal(delta.uninsured_100pct_charity_care.yes_no, 'No');
});

test('coverage exceptions are independent of access to other assistance', () => {
  for (const [id, restriction] of [
    ['p-6def8a4309d942ea', 'excludes insured cost-sharing'],
    ['p-dbb1b12aed76f799', 'out-of-network / plan rules only'],
  ]) {
    const c = checked(id);
    assert.equal(c.insured_charity_care.yes_no, 'Yes');
    assert.equal(c.insured_opt_out_red_flag.percentage, restriction);
  }
  const kaweah = checked('p-b79500b005d916f1');
  assert.equal(kaweah.insured_high_medical_cost_hurdle.yes_no, 'No');
  assert.match(kaweah.default_payment_plan_cap.percentage, /after essential living expenses/);
});

test('documentation and discretionary exceptions alone do not establish eligibility', () => {
  const halifax = checked('p-f74cfa75e795760e');
  assert.equal(halifax.explicit_medicaid_noncovered_los.yes_no, 'No');
  assert.equal(halifax.uninsured_discount_in_fap.yes_no, 'No');
  assert.equal(halifax.excludes_cash_pay_special_pricing.yes_no, 'Yes');
  const emanuel = checked('p-c1825f4a29873e5d');
  assert.equal(emanuel.includes_international_patients.yes_no, 'No');
  assert.equal(emanuel.presumptive_eligibility.yes_no, 'No');
  const cascade = checked('p-54db359998a67e43');
  assert.equal(cascade.catastrophic_tier_above_fpg.yes_no, 'No');
  assert.equal(cascade.presumptive_eligibility.yes_no, 'Yes');
  const tmh = checked('p-bc6a48e6babd6211');
  assert.equal(tmh.uninsured_discount_in_fap.percentage, '30%');
  assert.equal(tmh.catastrophic_tier_above_fpg.yes_no, 'No');
  assert.equal(checked('h-1971006d79405eb2').insured_charity_care.percentage, '<300% FPG');
});

test('an insured path elsewhere in the policy rules out "excludes all insured"', () => {
  // Prime Healthcare and Tenet share these clauses across many policies.
  for (const id of [
    'p-1303ef6513443a23',
    'p-6f2ce5be5814d394',
    'p-5a3eae71085ee848',
    'p-f129e667ba3aed65',
    'p-053eb9595d243578',
  ]) {
    const c = checked(id);
    assert.equal(c.insured_charity_care.yes_no, 'Yes');
    assert.equal(c.insured_opt_out_red_flag.percentage, 'excludes insured from charity care only');
  }
});

test('describing a program as for uninsured patients is not an exclusion', () => {
  for (const id of ['h-6326c7ae017b970f', 'h-2cef37f1e5c7207b', 'p-ab65dc0af88561ae']) {
    assert.equal(checked(id).insured_opt_out_red_flag.yes_no, 'No');
  }
});

test('a discount limited to FAP-eligible patients is not a general uninsured discount', () => {
  for (const id of ['p-34b63647da99d949', 'p-439004d634ecf973', 'p-4e7607e64a9f0f35']) {
    assert.equal(checked(id).uninsured_discount_in_fap.yes_no, 'No');
  }
});

test('eliminated programs and visitor eligibility follow the current policy text', () => {
  // San Francisco lists its catastrophic program only to say it was eliminated.
  for (const id of ['p-aa554193e8550657', 'p-4df0149dc8e69d0e']) {
    assert.equal(checked(id).catastrophic_tier_above_fpg.yes_no, 'No');
  }
  assert.equal(checked('p-45a5839b48a1f29f').includes_international_patients.yes_no, 'Yes');
});

test('Trinity Health policies share one plan-rules exclusion and one answer', () => {
  for (const id of ['p-02aeb8b17de96fd1', 'p-066728510be00f27', 'p-2a8c62f922e49264', 'p-2d1baf7fdad681af', 'p-c5d28c34b47d50a0', 'p-e91a6e76da39347c', 'p-f9eb5e57891cf4c0']) {
    const c = checked(id);
    assert.equal(c.insured_charity_care.yes_no, 'Yes');
    assert.equal(c.insured_opt_out_red_flag.percentage, 'out-of-network / plan rules only');
  }
});
