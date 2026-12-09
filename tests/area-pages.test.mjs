// Which for-sale and to-rent area pages exist (tracker 2.23).
// Run: node tests/area-pages.test.mjs
import assert from "node:assert/strict";

import { areaRobots, areaSlug, areaVerdict, knownCityName, pathSlug } from "../src/lib/area-pages.ts";

// Names compare however they were written in the address.
assert.equal(areaSlug("Gqeberha (Port Elizabeth)"), "gqeberha-port-elizabeth");
assert.equal(areaSlug("gqeberha-(port-elizabeth)"), "gqeberha-port-elizabeth");
assert.equal(areaSlug("  Cape  Town "), "cape-town");
assert.equal(areaSlug("KwaZulu-Natal"), "kwazulu-natal");
assert.equal(areaSlug("Mbombela (Nelspruit)"), "mbombela-nelspruit");
assert.equal(areaSlug("Paarl é"), "paarl-e", "accents are dropped");
assert.equal(areaSlug("---"), "");

// The site's own links keep their old form, so existing addresses don't change.
assert.equal(pathSlug("Cape Town"), "cape-town");
assert.equal(pathSlug("Gqeberha (Port Elizabeth)"), "gqeberha-(port-elizabeth)");

const cities = ["Cape Town", "Gqeberha (Port Elizabeth)", "Stellenbosch"];
assert.equal(knownCityName("cape-town", cities), "Cape Town");
assert.equal(knownCityName("gqeberha-(port-elizabeth)", cities), "Gqeberha (Port Elizabeth)");
assert.equal(knownCityName("gqeberha-port-elizabeth", cities), "Gqeberha (Port Elizabeth)");
assert.equal(knownCityName("cape", cities), null, "a fragment is not a city");
assert.equal(knownCityName("nowhere", cities), null);
assert.equal(knownCityName("", cities), null);

// A made-up province never has a page.
assert.equal(areaVerdict({ provinceKnown: false, homes: 0 }), "not-found");
assert.equal(areaVerdict({ provinceKnown: false, cityKnown: true, homes: 3 }), "not-found");
// A real province: indexed with homes, shown but not indexed without.
assert.equal(areaVerdict({ provinceKnown: true, homes: 2 }), "index");
assert.equal(areaVerdict({ provinceKnown: true, homes: 0 }), "noindex");
// A city we know: the same.
assert.equal(areaVerdict({ provinceKnown: true, cityKnown: true, homes: 1 }), "index");
assert.equal(areaVerdict({ provinceKnown: true, cityKnown: true, homes: 0 }), "noindex");
// A city we don't know: a page only while homes are listed there.
assert.equal(areaVerdict({ provinceKnown: true, cityKnown: false, homes: 1 }), "index");
assert.equal(areaVerdict({ provinceKnown: true, cityKnown: false, homes: 0 }), "not-found");

assert.deepEqual(areaRobots("noindex"), { index: false, follow: true });
assert.equal(areaRobots("index"), undefined);

console.log("area-pages: ok");
