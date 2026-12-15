import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runGeoUtilsSuite } from "./geo-utils-suite.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gf7FixturePath = path.join(__dirname, "..", "samples", "gf7-extracted-buildings.geojson");

test("geo-utils height, ID, CRS, and synthetic DSM fixture regression suite", () => {
  const gf7Data = JSON.parse(fs.readFileSync(gf7FixturePath, "utf8"));
  const summary = runGeoUtilsSuite(gf7Data);
  assert.equal(summary.passed, summary.total);
  assert.ok(summary.total >= 10);
});

test("synthetic blocks contain exactly one declared QA conflict", () => {
  for (const key of ["A", "B", "C"]) {
    const file = path.join(__dirname, "..", "samples", "synthetic-" + key + ".geojson");
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(data.features.length, key === "B" ? 16 : 25);
    const conflicts = data.features.filter(({properties: p}) => p.height_m / p.floors > 6.5);
    const ids = conflicts.map(f => f.id);
    assert.deepEqual(ids, key === "A" ? ["A14"] : []);
    assert.deepEqual((data.offlineAudit?.issues || []).map(i => i.feature_id), ids);
  }
});
