// An agent's public phone (tracker 2.2, "Call and WhatsApp for agents"): a
// South African mobile or landline the agent chooses to show buyers. The
// certificate record's phone stays private. Pure rules, no Firebase.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  contactUpdate,
  formatSaPhone,
  parseSaPhone,
  phoneFieldError,
  SA_PHONE_PATTERN,
  shownPhone,
  telHref,
  whatsappHref,
} from "../src/lib/agent-phone.ts";

// --- Reading what people type. Stored as +27 and nine digits.
const mobile = { e164: "+27821234567", kind: "mobile" };
for (const typed of ["082 123 4567", "0821234567", "082-123-4567", "+27 82 123 4567", "+27821234567", "27821234567", "0027 82 123 4567", "+27 (0)82 123 4567", " (082) 123 4567 "]) {
  assert.deepEqual(parseSaPhone(typed), mobile, typed);
}
assert.deepEqual(parseSaPhone("011 123 4567"), { e164: "+27111234567", kind: "landline" }, "Johannesburg");
assert.deepEqual(parseSaPhone("021 123 4567"), { e164: "+27211234567", kind: "landline" }, "Cape Town");
assert.deepEqual(parseSaPhone("051 123 4567"), { e164: "+27511234567", kind: "landline" }, "Bloemfontein");
assert.deepEqual(parseSaPhone("087 123 4567"), { e164: "+27871234567", kind: "landline" }, "an office line on 087");
assert.deepEqual(parseSaPhone("060 123 4567"), { e164: "+27601234567", kind: "mobile" });
assert.deepEqual(parseSaPhone("072 123 4567"), { e164: "+27721234567", kind: "mobile" });
assert.deepEqual(parseSaPhone("084 123 4567"), { e164: "+27841234567", kind: "mobile" });

for (const bad of ["", "   ", "082 123 456", "082 123 45678", "82 123 4567", "0800 123 456", "0861 234 567", "090 123 4567", "+44 20 7946 0958", "+27 0 82 123 4567 9", "082 123 456a", "phone me", null, undefined, 821234567]) {
  assert.equal(parseSaPhone(bad), null, `refused: ${String(bad)}`);
}

// --- Shown the way South Africans write it.
assert.equal(formatSaPhone("+27821234567"), "082 123 4567");
assert.equal(formatSaPhone("+27111234567"), "011 123 4567");

// --- The field's message: plain words, nothing when it is fine.
assert.equal(phoneFieldError("082 123 4567"), "");
assert.match(phoneFieldError("0800 123 456"), /South African mobile or landline/);
assert.match(phoneFieldError("12345"), /South African mobile or landline/);
assert.match(phoneFieldError(""), /Enter/);

// --- What the settings form may save.
assert.deepEqual(contactUpdate({ phone: "082 123 4567", showPhone: true }), { phone: "+27821234567", showPhone: true });
assert.deepEqual(contactUpdate({ phone: "082 123 4567", showPhone: false }), { phone: "+27821234567", showPhone: false }, "kept for later, not shown");
assert.deepEqual(contactUpdate({ phone: "", showPhone: false }), { phone: "", showPhone: false }, "no number, nothing shown");
assert.deepEqual(contactUpdate({ phone: "  ", showPhone: false }), { phone: "", showPhone: false });
assert.ok("error" in contactUpdate({ phone: "", showPhone: true }), "showing needs a number");
assert.ok("error" in contactUpdate({ phone: "0800 123 456", showPhone: true }), "toll-free is refused");
assert.ok("error" in contactUpdate({ phone: "123", showPhone: false }), "a wrong number is refused even when hidden");
assert.ok("error" in contactUpdate({ phone: "082 123 4567", showPhone: "yes" }), "on or off, nothing else");
assert.ok("error" in contactUpdate({ phone: 821234567, showPhone: true }));
assert.ok("error" in contactUpdate(null));
assert.ok("error" in contactUpdate("082 123 4567"));

// --- What buyers may see: only a valid number the agent turned on.
assert.equal(shownPhone({ phone: "+27821234567", showPhone: true }), "+27821234567");
assert.equal(shownPhone({ phone: "+27821234567", showPhone: false }), null, "turned off");
assert.equal(shownPhone({ phone: "+27821234567" }), null, "never turned on");
assert.equal(shownPhone({ phone: "", showPhone: true }), null);
assert.equal(shownPhone({ phone: "0821234567", showPhone: true }), null, "only the stored form");
assert.equal(shownPhone({ phone: "+27800123456", showPhone: true }), null, "toll-free");
assert.equal(shownPhone({ phone: "+27821234567", showPhone: "true" }), null);
assert.equal(shownPhone(undefined), null);
assert.equal(shownPhone(null), null);

// --- Links. wa.me takes digits only; WhatsApp is for mobile numbers.
assert.equal(telHref("+27821234567"), "tel:+27821234567");
assert.equal(whatsappHref("+27821234567"), "https://wa.me/27821234567");
assert.equal(whatsappHref("+27821234567", "Hi Thandi, is it still available?"), "https://wa.me/27821234567?text=Hi%20Thandi%2C%20is%20it%20still%20available%3F");
assert.equal(whatsappHref("+27111234567"), null, "a landline has no WhatsApp");
assert.equal(whatsappHref("+27871234567"), null);

// --- The stored form.
const pattern = new RegExp(SA_PHONE_PATTERN);
assert.ok(pattern.test("+27821234567") && pattern.test("+27111234567") && pattern.test("+27871234567"));
assert.ok(!pattern.test("+27800123456") && !pattern.test("+27861234567") && !pattern.test("0821234567") && !pattern.test("+2782123456"));

// --- Only the server writes it: firestore.rules lets no browser write agent_contact.
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const block = rules.match(/match \/agent_contact\/\{uid\} \{([^}]*)\}/);
assert.ok(block, "firestore.rules has an agent_contact block");
assert.match(block[1], /allow write: if false;/);
assert.doesNotMatch(block[1], /allow (create|update|delete)/);

console.log("agent phone: all passed");
