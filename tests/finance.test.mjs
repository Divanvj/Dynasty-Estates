// Audit item 2.3: one finance module, and transfer duty that matches the SARS
// table at every bracket edge. Run: node tests/finance.test.mjs
// (Node 24 strips the TypeScript types.)
import assert from "node:assert/strict";

import {
  conveyancingGuidelineFee,
  deedsBondFee,
  deedsTransferFee,
  describeDutyBracket,
  describeDutyRange,
  maxLoanForRepayment,
  monthlyRepayment,
  PRIME_RATE,
  PRIME_RATE_AS_AT,
  primeRateChoices,
  TRANSFER_DUTY_BRACKETS,
  TRANSFER_DUTY_THRESHOLD,
  transferDuty,
  transferDutyBracket,
  VAT_RATE,
} from "../src/lib/finance.ts";

// The SARS table "2026 (With effect from 1 April 2025)", unchanged for 2027
// (https://www.sars.gov.za/tax-rates/transfer-duty/, checked 25 Nov 2026).
const SARS = [
  // [value, duty]
  [1, 0],
  [1_210_000, 0],
  [1_210_001, 0], // 3% of R1 rounds to R0
  [1_663_800, 13_614],
  [1_663_801, 13_614],
  [2_329_300, 53_544],
  [2_329_301, 53_544],
  [2_994_800, 106_784],
  [2_994_801, 106_784],
  [13_310_000, 1_241_456],
  [13_310_001, 1_241_456],
  // Inside each bracket, worked by hand from the SARS wording.
  [1_500_000, 8_700], // 3% x 290 000
  [2_000_000, 33_786], // 13 614 + 6% x 336 200
  [2_500_000, 67_200], // 53 544 + 8% x 170 700
  [5_000_000, 327_356], // 106 784 + 11% x 2 005 200
  [20_000_000, 2_111_156], // 1 241 456 + 13% x 6 690 000
];
for (const [value, duty] of SARS) assert.equal(transferDuty(value), duty, `duty on R${value}`);

// Each bracket's fixed amount is exactly the duty at the top of the one below,
// so the table has no jumps (a typo in any number would break this).
for (let i = 1; i < TRANSFER_DUTY_BRACKETS.length; i += 1) {
  const below = TRANSFER_DUTY_BRACKETS[i - 1];
  const here = TRANSFER_DUTY_BRACKETS[i];
  assert.equal(here.from, below.to, `bracket ${i} starts where ${i - 1} ends`);
  assert.equal(below.base + (below.to - below.from) * below.rate, here.base, `bracket ${i} base`);
}
assert.equal(TRANSFER_DUTY_THRESHOLD, 1_210_000);
assert.equal(TRANSFER_DUTY_BRACKETS.at(-1).to, null);

// Nonsense in, no duty out.
for (const bad of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(transferDuty(bad), 0, String(bad));

// The wording the calculator shows.
assert.equal(describeDutyBracket(transferDutyBracket(1_000_000)), "0% (no duty up to R 1,210,000)");
assert.equal(describeDutyBracket(transferDutyBracket(1_500_000)), "3% of the value above R 1,210,000");
assert.equal(describeDutyBracket(transferDutyBracket(2_000_000)), "R 13,614 + 6% of the value above R 1,663,800");
assert.equal(describeDutyBracket(transferDutyBracket(50_000_000)), "R 1,241,456 + 13% of the value above R 13,310,000");
assert.equal(describeDutyRange(TRANSFER_DUTY_BRACKETS[0]), "R 0 – R 1,210,000");
assert.equal(describeDutyRange(TRANSFER_DUTY_BRACKETS[1]), "R 1,210,001 – R 1,663,800");
assert.equal(describeDutyRange(TRANSFER_DUTY_BRACKETS[5]), "R 13,310,001 and above");

// Home-loan repayments: R1 000 000 at 12% over 20 years is R11 010.86 a month.
assert.equal(monthlyRepayment(1_000_000, 12, 20), 11_011);
assert.equal(monthlyRepayment(0, 12, 20), 0);
assert.equal(monthlyRepayment(1_000_000, 0, 20), 4_167); // 0%: equal parts
assert.equal(monthlyRepayment(1_000_000, 12, 0), 0);
// The inverse gives the loan back.
assert.ok(Math.abs(maxLoanForRepayment(11_010.86, 12, 20) - 1_000_000) < 1);
assert.equal(maxLoanForRepayment(0, 12, 20), 0);
assert.equal(maxLoanForRepayment(1_000, 0, 10), 120_000);


// --- Conveyancing guideline fee (tracker 2.3): LSSA "Guideline of fees,
// Conveyancing: conventional deeds", schedule 2026, effective 1 July 2026,
// excluding VAT. One scale for transfers and bond registrations; "or part
// thereof" means a started step counts in full; each band's top is "up to and
// including".
assert.equal(conveyancingGuidelineFee(50_000), 6_875);
assert.equal(conveyancingGuidelineFee(100_000), 6_875);
assert.equal(conveyancingGuidelineFee(100_001), 6_875 + 1_100); // part of a R50 000 step
assert.equal(conveyancingGuidelineFee(150_000), 6_875 + 1_100);
assert.equal(conveyancingGuidelineFee(500_000), 15_675); // 6 875 + 8 x 1 100
assert.equal(conveyancingGuidelineFee(500_001), 15_675 + 2_120);
assert.equal(conveyancingGuidelineFee(1_000_000), 26_275); // 15 675 + 5 x 2 120
assert.equal(conveyancingGuidelineFee(1_000_001), 26_275 + 2_120);
assert.equal(conveyancingGuidelineFee(2_000_000), 36_875); // 26 275 + 5 x 2 120
assert.equal(conveyancingGuidelineFee(5_000_000), 68_675); // 26 275 + 20 x 2 120
assert.equal(conveyancingGuidelineFee(5_000_001), 68_675 + 5_340);
assert.equal(conveyancingGuidelineFee(12_000_000), 68_675 + 7 * 5_340);
for (const bad of [0, -1, Number.NaN]) assert.equal(conveyancingGuidelineFee(bad), 0, String(bad));

// --- Deeds Office fees (tracker 2.3): Deeds Registries Act schedule in force
// from 1 April 2026 (Government Gazette 54225, 27 Feb 2026).
assert.equal(deedsTransferFee(100_000), 50);
assert.equal(deedsTransferFee(100_001), 114);
assert.equal(deedsTransferFee(600_000), 956);
assert.equal(deedsTransferFee(1_000_000), 1_546);
assert.equal(deedsTransferFee(1_000_001), 1_738);
assert.equal(deedsTransferFee(2_000_000), 1_738);
assert.equal(deedsTransferFee(4_000_000), 2_408);
assert.equal(deedsTransferFee(6_500_000), 3_480);
assert.equal(deedsTransferFee(20_000_000), 5_818);
assert.equal(deedsTransferFee(20_000_001), 7_751);
assert.equal(deedsBondFee(0), 0, "no bond, no bond fee");
assert.equal(deedsBondFee(150_000), 561);
assert.equal(deedsBondFee(150_001), 727);
assert.equal(deedsBondFee(1_500_000), 1_738);
assert.equal(deedsBondFee(30_000_000), 6_781);
assert.equal(deedsBondFee(30_000_001), 9_690);

assert.equal(VAT_RATE, 0.15);

// --- Prime lending rate (tracker 2.24): repo 7.25% + 3.5, held by the
// Reserve Bank on 19 November 2026. Both calculators and /sell start here.
assert.equal(PRIME_RATE, 10.75);
assert.equal(PRIME_RATE_AS_AT, "19 Nov 2026");
assert.deepEqual(
  primeRateChoices().map((c) => [c.label, c.value]),
  [
    ["Prime - 1% (9.75%)", 9.75],
    ["Prime (10.75%)", 10.75],
    ["Prime + 1% (11.75%)", 11.75],
  ],
);
assert.equal(monthlyRepayment(4_850_000, PRIME_RATE, 20), 49_239);

console.log("finance: ok");
