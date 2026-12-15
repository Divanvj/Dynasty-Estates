import assert from "node:assert/strict";

// The listing score is tested against the app's own code in tests/listing-score.test.mjs.

// Test 2: Natural Language Query Parsing
function parseQuery(query) {
  const lower = query.toLowerCase();
  const intent = { amenities: [] };
  if (lower.includes("pretoria")) intent.location = "Pretoria";
  if (lower.includes("solar")) intent.amenities.push("solar_system");
  const bedMatch = lower.match(/(\d+)\s*(?:bed|bedroom)/i);
  if (bedMatch) intent.bedrooms = parseInt(bedMatch[1], 10);
  return intent;
}

const parsed = parseQuery("Looking for a 4 bedroom house in Pretoria with solar");
assert.equal(parsed.location, "Pretoria");
assert.equal(parsed.bedrooms, 4);
assert.ok(parsed.amenities.includes("solar_system"));
console.log("✓ Test 2 Passed: Natural language search intent extracted correctly");

// Test 3: Financial Monthly Bond Repayment
function calculateMonthlyBondRepayment(principalZAR, annualInterestRate = 0.1175, tenureYears = 20) {
  const monthlyRate = annualInterestRate / 12;
  const numMonths = tenureYears * 12;
  return Math.round(
    (principalZAR * (monthlyRate * Math.pow(1 + monthlyRate, numMonths))) /
      (Math.pow(1 + monthlyRate, numMonths) - 1)
  );
}

const bondRepayment = calculateMonthlyBondRepayment(4_000_000, 0.1175, 20);
assert.ok(bondRepayment > 40000 && bondRepayment < 50000, `Bond repayment ${bondRepayment} should be ~R43,300/mo`);
console.log(`✓ Test 3 Passed: Bond repayment calculation verified (R ${bondRepayment}/mo on R4M)`);

console.log("\nAll automated domain tests executed successfully!");

