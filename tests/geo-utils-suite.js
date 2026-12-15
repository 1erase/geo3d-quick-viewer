import {
  colorForBuilding,
  detectGeoJsonCrs,
  parseAuditIssuesMap,
  resolveBuildingHeight,
  resolveFeatureId
} from "../assets/geo-utils.js";

function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertClose(actual, expected, tol, msg) {
  if (typeof actual !== "number" || Math.abs(actual - expected) > tol) {
    throw new Error(`${msg}: expected ${expected} (+/-${tol}), got ${actual}`);
  }
}

export function runGeoUtilsSuite(gf7SampleData = null) {
  const results = [];
  const check = (name, fn) => {
    fn();
    results.push({ name, status: "PASS" });
  };

  check("reads explicit height_m (36.5 m) without falling back to default 12 m", () => {
    const r = resolveBuildingHeight({ height_m: 36.5, floors_est: 12 }, 12);
    assertClose(r.height, 36.5, 1e-6, "height_m 36.5");
    assertEq(r.key, "height_m", "key");
    assertEq(r.isFallback, false, "isFallback");
    assertEq(r.floorsSource, "estimated", "floorsSource");
  });

  check("preserves legacy height attribute compatibility", () => {
    const r = resolveBuildingHeight({ height: 21 }, 12);
    assertEq(r.height, 21, "legacy height");
    assertEq(r.key, "height", "legacy key");
  });

  check("prioritizes height_m over conflicting legacy height and flags conflict", () => {
    const r = resolveBuildingHeight({ height: 14, height_m: 36.5 }, 12);
    assertEq(r.height, 36.5, "height_m priority");
    assertEq(r.key, "height_m", "priority key");
    assertEq(Array.isArray(r.conflict), true, "conflict detected");
  });

  check("falls through invalid or empty primary height_m to valid alias", () => {
    const r1 = resolveBuildingHeight({ height_m: "N/A", height: 24.5 }, 12);
    assertEq(r1.height, 24.5, "string N/A fallthrough");
    assertEq(r1.key, "height", "alias key");

    const r2 = resolveBuildingHeight({ height_m: -5, building_height: 19 }, 12);
    assertEq(r2.height, 19, "negative fallthrough");
    assertEq(r2.key, "building_height", "building_height key");
  });

  check("ignores absolute ground/roof elevation fields and falls back cleanly", () => {
    const r = resolveBuildingHeight({ elevation: 105.2, base_elev_m: 100.4, roof_elev_m: 136.9 }, 12);
    assertEq(r.height, 12, "fallback height");
    assertEq(r.isFallback, true, "isFallback");
  });

  check("distinguishes declared floors vs estimated floors_est when height is absent", () => {
    const rDecl = resolveBuildingHeight({ floors: 5 }, 12, 3.2);
    assertClose(rDecl.height, 16.0, 1e-6, "declared floors height");
    assertEq(rDecl.floorsSource, "declared", "declared source");

    const rEst = resolveBuildingHeight({ floors_est: 10 }, 12, 3.2);
    assertClose(rEst.height, 32.0, 1e-6, "estimated floors height");
    assertEq(rEst.floorsSource, "estimated", "estimated source");
  });

  check("resolves top-level Feature.id consistently with properties.id", () => {
    assertEq(resolveFeatureId({ type: "Feature", id: "BLDG_001", properties: { name: "Tower" } }, 0), "BLDG_001", "top-level id");
    assertEq(resolveFeatureId({ type: "Feature", properties: { id: "B0001", name: "Calib" } }, 0), "B0001", "properties.id");
    assertEq(resolveFeatureId({ type: "Feature", properties: {} }, 3), "feature_4", "fallback id");
  });

  check("does not misclassify small local meter footprints near origin as WGS84 degrees", () => {
    const smallPlanar = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: "SHED_1",
          properties: { height_m: 4.5 },
          geometry: { type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] }
        }
      ]
    };
    const crsPlanar = detectGeoJsonCrs(smallPlanar, "auto");
    assertEq(crsPlanar.isWgs84, false, "small planar meter tile");

    const wgs84Sample = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: "WGS_1",
          properties: { height_m: 28 },
          geometry: {
            type: "Polygon",
            coordinates: [[[-122.402, 37.788], [-122.401, 37.788], [-122.401, 37.789], [-122.402, 37.789], [-122.402, 37.788]]]
          }
        }
      ]
    };
    const crsWgs = detectGeoJsonCrs(wgs84Sample, "auto");
    assertEq(crsWgs.isWgs84, true, "true WGS84 footprint");
  });

  check("maps QA audit issues and highlights error/warning colors", () => {
    const auditMap = parseAuditIssuesMap({
      issues: [
        { feature_id: "B0002", severity: "warning", code: "HEIGHT_ALIAS_CONFLICT", message: "conflict" },
        { feature_id: "B0004", severity: "error", code: "UNCLOSED_RING", message: "unclosed" }
      ]
    });
    assertEq(auditMap.get("B0002").worstSeverity, "warning", "warning severity");
    assertEq(auditMap.get("B0004").worstSeverity, "error", "error severity");
    assertEq(colorForBuilding(36.5, "error"), 0xef4444, "error color");
    assertEq(colorForBuilding(36.5, "warning"), 0xf97316, "warning color");
    assertEq(colorForBuilding(36.5, null), 0xffb450, "36.5m normal tier color");
  });

  if (gf7SampleData) {
    check("verifies real synthetic DSM exported fixture B0001..B0004 end-to-end", () => {
      const crs = detectGeoJsonCrs(gf7SampleData, "auto");
      assertEq(crs.isWgs84, false, "synthetic DSM projected CRS");
      assertEq(gf7SampleData.features.length, 4, "4 extracted buildings");
      const b1 = gf7SampleData.features.find((f, idx) => resolveFeatureId(f, idx) === "B0001");
      if (!b1) throw new Error("B0001 missing from synthetic DSM fixture");
      const h1 = resolveBuildingHeight(b1.properties, 12);
      assertClose(h1.height, 36.5, 1e-6, "B0001 exact 36.5 m height");
      assertEq(h1.key, "height_m", "B0001 key");
      assertEq(h1.isFallback, false, "B0001 not fallback");
    });
  }

  return { total: results.length, passed: results.length, results };
}
