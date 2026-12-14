// Pure, zero-dependency spatial & attribute helpers shared by Three.js viewer and unit tests.

export const HEIGHT_KEYS = [
  "height_m",
  "building_height",
  "height",
  "HEIGHT",
  "Height",
  "h"
];

export const DECLARED_FLOOR_KEYS = [
  "floors",
  "FLOORS",
  "levels",
  "building:levels",
  "floor"
];

export const ESTIMATED_FLOOR_KEYS = ["floors_est"];

export function parsePositiveNumber(raw) {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function normalizeFeatures(data) {
  if (!data || typeof data !== "object") return [];
  if (data.type === "FeatureCollection") {
    return Array.isArray(data.features) ? data.features : [];
  }
  if (data.type === "Feature") {
    return [data];
  }
  if (data.type && data.coordinates) {
    return [{ type: "Feature", properties: {}, geometry: data }];
  }
  return [];
}

export function resolveFeatureId(feature, index = 0) {
  if (feature && feature.id !== null && feature.id !== undefined && String(feature.id).trim() !== "") {
    return String(feature.id).trim();
  }
  const props = (feature && feature.properties) || {};
  for (const key of ["id", "feature_id", "name"]) {
    const val = props[key];
    if (val !== null && val !== undefined && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return `feature_${index + 1}`;
}

export function resolveBuildingHeight(props, defaultHeight = 12, floorHeight = 3.2) {
  const safeDefault = parsePositiveNumber(defaultHeight) || 12;
  if (!props || typeof props !== "object") {
    return {
      height: safeDefault,
      source: "fallback",
      key: null,
      floors: null,
      floorsSource: null,
      isFallback: true,
      conflict: null
    };
  }

  const validHeights = [];
  for (const key of HEIGHT_KEYS) {
    if (!(key in props)) continue;
    const val = parsePositiveNumber(props[key]);
    if (val !== null) {
      validHeights.push({ key, value: val });
    }
  }

  let floors = null;
  let floorsKey = null;
  let floorsSource = null;
  for (const key of DECLARED_FLOOR_KEYS) {
    const val = parsePositiveNumber(props[key]);
    if (val !== null) {
      floors = val;
      floorsKey = key;
      floorsSource = "declared";
      break;
    }
  }
  if (floors === null) {
    for (const key of ESTIMATED_FLOOR_KEYS) {
      const val = parsePositiveNumber(props[key]);
      if (val !== null) {
        floors = val;
        floorsKey = key;
        floorsSource = "estimated";
        break;
      }
    }
  }

  if (validHeights.length > 0) {
    const primary = validHeights[0];
    const hasConflict = validHeights.slice(1).some((item) => Math.abs(item.value - primary.value) > 0.5);
    return {
      height: primary.value,
      source: "height",
      key: primary.key,
      floors,
      floorsSource,
      isFallback: false,
      conflict: hasConflict ? validHeights : null
    };
  }

  if (floors !== null) {
    return {
      height: Number((floors * floorHeight).toFixed(2)),
      source: floorsSource === "estimated" ? "floors_est" : "floors",
      key: floorsKey,
      floors,
      floorsSource,
      isFallback: false,
      conflict: null
    };
  }

  return {
    height: safeDefault,
    source: "fallback",
    key: null,
    floors: null,
    floorsSource: null,
    isFallback: true,
    conflict: null
  };
}

export function collectGeometryCoords(geometry, bucket) {
  if (!geometry || !geometry.coordinates) return;
  const t = geometry.type;
  const c = geometry.coordinates;
  if (t === "Point") {
    bucket.push(c);
  } else if (t === "LineString" || t === "MultiPoint") {
    c.forEach((pt) => bucket.push(pt));
  } else if (t === "Polygon" || t === "MultiLineString") {
    c.forEach((ring) => ring.forEach((pt) => bucket.push(pt)));
  } else if (t === "MultiPolygon") {
    c.forEach((poly) => poly.forEach((ring) => ring.forEach((pt) => bucket.push(pt))));
  }
}

export function detectGeoJsonCrs(data, overrideMode = "auto") {
  const features = normalizeFeatures(data);
  const allCoords = [];
  let maxFeatureSpan = 0;

  for (const feat of features) {
    const featCoords = [];
    collectGeometryCoords(feat && feat.geometry, featCoords);
    if (featCoords.length >= 2) {
      let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
      for (const [x, y] of featCoords) {
        if (x < fMinX) fMinX = x;
        if (x > fMaxX) fMaxX = x;
        if (y < fMinY) fMinY = y;
        if (y > fMaxY) fMaxY = y;
        allCoords.push([x, y]);
      }
      maxFeatureSpan = Math.max(maxFeatureSpan, fMaxX - fMinX, fMaxY - fMinY);
    } else {
      for (const pt of featCoords) allCoords.push(pt);
    }
  }

  if (allCoords.length === 0) {
    return { valid: false, isWgs84: false, label: "Unknown", cx: 0, cy: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of allCoords) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  let isWgs84;
  if (overrideMode === "wgs84") {
    isWgs84 = true;
  } else if (overrideMode === "planar") {
    isWgs84 = false;
  } else {
    isWgs84 =
      Math.abs(cx) <= 180 &&
      Math.abs(cy) <= 90 &&
      maxFeatureSpan < 0.5 &&
      (maxX - minX) < 5 &&
      (maxY - minY) < 5;
  }

  const label = isWgs84
    ? (overrideMode === "auto" ? "WGS84 (to meters)" : "WGS84 (forced)")
    : (overrideMode === "auto" ? "Planar (meters)" : "Planar (forced)");

  return { valid: true, isWgs84, label, cx, cy, minX, maxX, minY, maxY, maxFeatureSpan };
}

export function parseAuditIssuesMap(auditPayload) {
  const map = new Map();
  if (!auditPayload || typeof auditPayload !== "object") return map;
  const root = auditPayload.deterministic_qa || auditPayload;
  const issues = Array.isArray(root.issues) ? root.issues : [];
  const rank = { error: 0, warning: 1, info: 2 };

  for (const iss of issues) {
    if (!iss || !iss.feature_id) continue;
    const fid = String(iss.feature_id).trim();
    if (!map.has(fid)) {
      map.set(fid, { worstSeverity: iss.severity || "info", issues: [] });
    }
    const entry = map.get(fid);
    entry.issues.push(iss);
    if ((rank[iss.severity] ?? 3) < (rank[entry.worstSeverity] ?? 3)) {
      entry.worstSeverity = iss.severity;
    }
  }
  return map;
}

export function colorForBuilding(heightM, worstSeverity = null) {
  if (worstSeverity === "error") return 0xef4444;
  if (worstSeverity === "warning") return 0xf97316;
  if (heightM >= 60) return 0x38bdf8;
  if (heightM >= 36) return 0x60a5fa;
  if (heightM >= 20) return 0x818cf8;
  return 0x94a3b8;
}
