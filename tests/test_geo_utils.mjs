import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runGeoUtilsSuite } from "./geo-utils-suite.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gf7FixturePath = path.join(__dirname, "..", "samples", "gf7-extracted-buildings.geojson");

test("geo-utils height, ID, CRS, and GF-7 fixture regression suite", () => {
  const gf7Data = JSON.parse(fs.readFileSync(gf7FixturePath, "utf8"));
  const summary = runGeoUtilsSuite(gf7Data);
  assert.equal(summary.passed, summary.total);
  assert.ok(summary.total >= 10);
});
