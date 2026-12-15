import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import {
  colorForBuilding,
  detectGeoJsonCrs,
  normalizeFeatures,
  parseAuditIssuesMap,
  resolveBuildingHeight,
  resolveFeatureId
} from "./geo-utils.js";

const $ = (id) => document.getElementById(id);

const canvas = $("canvas-3d");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f172a);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100000);
camera.position.set(120, 95, 130);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;

const hemiLight = new THREE.HemisphereLight(0xe7f2ff, 0x334155, 1.0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.45);
dirLight.position.set(-86, 174, 105); dirLight.shadow.normalBias=.09; dirLight.shadow.bias=-.00025;
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.5);
fillLight.position.set(-100, 60, -80);
scene.add(fillLight);

let gridHelper = new THREE.GridHelper(300, 30, 0x38bdf8, 0x1e293b);
scene.add(gridHelper);

let axesHelper = new THREE.AxesHelper(40);
axesHelper.visible=false; scene.add(axesHelper);


const platform = new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x3a5169,roughness:.95}));
platform.receiveShadow=true;
platform.position.y=-.52;
scene.add(platform);
let contentGroup = new THREE.Group();
scene.add(contentGroup);

let wireframeEnabled = false;
let currentGeoJsonData = null;
let currentGeoJsonName = "";
let currentAuditIssues = new Map();
let featureMeshesById = new Map();
let selectedMesh = null;
let selectedOrigColor = null;
let toastTimer = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function applyLighting(preset) {
  if (preset === "daylight") {
    scene.background = new THREE.Color(0xdce8f7);
    hemiLight.color.setHex(0xffffff);
    hemiLight.groundColor.setHex(0x94a3b8);
    hemiLight.intensity = 1.1;
    dirLight.color.setHex(0xfff4d6);
    dirLight.intensity = 1.65;
    fillLight.intensity = 0.35;
  } else if (preset === "night") {
    scene.background = new THREE.Color(0x060a14);
    hemiLight.color.setHex(0x38bdf8);
    hemiLight.groundColor.setHex(0x0f172a);
    hemiLight.intensity = 0.65;
    dirLight.color.setHex(0x93c5fd);
    dirLight.intensity = 1.25;
    fillLight.intensity = 0.7;
  } else {
    scene.background = new THREE.Color(0x0f172a);
    hemiLight.color.setHex(0xe7f2ff);
    hemiLight.groundColor.setHex(0x334155);
    hemiLight.intensity = 1.32;
    dirLight.color.setHex(0xffffff);
    dirLight.intensity = 2.0;
    fillLight.intensity = 0.5;
  }
}

function clearSceneContent() {
  selectedMesh = null;
  selectedOrigColor = null;
  featureMeshesById = new Map();
  contentGroup.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
  scene.remove(contentGroup);
  contentGroup = new THREE.Group();
  scene.add(contentGroup);
  renderFeatureInspector(null);
}

function setWireframe(flag) {
  wireframeEnabled = flag;
  $("btn-wireframe").classList.toggle("active", flag);
  contentGroup.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if ("wireframe" in m) m.wireframe = flag;
      });
    }
  });
}

function fitCameraAndStats(typeLabel, crsLabel = "Local Cartesian (3D)") {
  const box = new THREE.Box3().setFromObject(contentGroup);
  if (box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  contentGroup.position.x -= center.x;
  contentGroup.position.z -= center.z;
  contentGroup.position.y -= box.min.y;

  const updatedBox = new THREE.Box3().setFromObject(contentGroup);
  const updatedCenter = new THREE.Vector3();
  updatedBox.getCenter(updatedCenter);

  const maxDim = Math.max(size.x, size.y, size.z, 1);

  const sample = activeSample !== null && currentGeoJsonData === activeSample;
  platform.visible = sample;
  platform.scale.set(size.x+9,1,size.z+9);
  const r = Math.max(90,maxDim);
  Object.assign(dirLight.shadow.camera,{left:-r,right:r,top:r,bottom:-r,far:600});
  dirLight.shadow.camera.updateProjectionMatrix();
  const dist = maxDim * (sample ? 1.47 : 1.65)*Math.max(1,1.34/camera.aspect);

  if (sample) updatedCenter.y *= 0.62;
  camera.near = Math.max(0.05, maxDim / 2000);
  camera.far = Math.max(5000, maxDim * 80);
  camera.updateProjectionMatrix();
  camera.position.set(updatedCenter.x + dist * 0.62, updatedCenter.y + dist * 0.82, updatedCenter.z + dist * 0.82);
  controls.target.copy(updatedCenter);
  controls.update();

  const gridSize = Math.max(20, Math.ceil((maxDim * 2.4) / 10) * 10);
  const gridVisible = gridHelper.visible;
  scene.remove(gridHelper);
  gridHelper.dispose();
  gridHelper = new THREE.GridHelper(gridSize, 24, 0x334155, 0x1e293b);
  gridHelper.visible = gridVisible;gridHelper.position.y=-1.08;
  scene.add(gridHelper);

  const axesVisible = axesHelper.visible;
  scene.remove(axesHelper);
  axesHelper.dispose();
  axesHelper = new THREE.AxesHelper(Math.max(4, maxDim * 0.35));
  axesHelper.visible = axesVisible;
  scene.add(axesHelper);

  let meshCount = 0;
  let vertCount = 0;
  let triCount = 0;
  contentGroup.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      meshCount++;
      const pos = obj.geometry.attributes.position;
      if (pos) {
        vertCount += pos.count;
        if (obj.geometry.index) {
          triCount += obj.geometry.index.count / 3;
        } else {
          triCount += pos.count / 3;
        }
      }
    }
  });

  $("stat-type").textContent = typeLabel;
  $("stat-meshes").textContent = meshCount.toLocaleString();
  $("stat-verts").textContent = vertCount.toLocaleString();
  $("stat-tris").textContent = Math.round(triCount).toLocaleString();
  $("stat-size-x").textContent = size.x.toFixed(2);
  $("stat-size-y").textContent = size.y.toFixed(2);
  $("stat-size-z").textContent = size.z.toFixed(2);
  $("stat-crs").textContent = crsLabel;
}

function loadGeoJson(data, filename) {
  for (const key of blockKeys) {
    $("block-" + key).setAttribute("aria-pressed", String(data === activeSample && filename.startsWith("Block " + key + " ")));
  }
  $("demo-alert").hidden = !(data === activeSample && currentAuditIssues.get("A14")?.issues.some(issue => issue.code === "HEIGHT_FLOOR_MISMATCH"));
  currentGeoJsonData = data;
  currentGeoJsonName = filename;
  clearSceneContent();

  const crsOverride = $("select-crs") ? $("select-crs").value : "auto";
  const crsInfo = detectGeoJsonCrs(data, crsOverride);
  if (!crsInfo.valid) {
    showToast("No valid coordinates found in GeoJSON.");
    return;
  }

  const { isWgs84, cx, cy, label: crsLabel } = crsInfo;
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((cy * Math.PI) / 180);

  const project = ([x, y]) => {
    if (isWgs84) {
      return [(x - cx) * metersPerDegLon, (y - cy) * metersPerDegLat];
    }
    return [x - cx, y - cy];
  };

  const extrudeScale = parseFloat($("range-extrude").value) || 1;
  const defaultH = parseFloat($("input-default-height").value) || 12;
  const features = normalizeFeatures(data);

  const addPolygonRings = (rings, featureMeta) => {
    if (!rings || rings.length === 0 || rings[0].length < 3) return;
    const outer = rings[0].map(project);
    const shape = new THREE.Shape();
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);

    for (let hIdx = 1; hIdx < rings.length; hIdx++) {
      const holePts = rings[hIdx].map(project);
      if (holePts.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(holePts[0][0], holePts[0][1]);
      for (let i = 1; i < holePts.length; i++) hole.lineTo(holePts[i][0], holePts[i][1]);
      shape.holes.push(hole);
    }

    const baseH = featureMeta.heightInfo.height;
    const h = Math.max(0.5, baseH * extrudeScale);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);

    const qaEntry = currentAuditIssues.get(featureMeta.featureId);
    const worstSeverity = qaEntry ? qaEntry.worstSeverity : null;
    const mat = new THREE.MeshStandardMaterial({
      color: colorForBuilding(baseH, worstSeverity),
      roughness: 0.55,
      metalness: 0.02,
      wireframe: wireframeEnabled
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      featureId: featureMeta.featureId,
      properties: featureMeta.properties,
      computedHeight: baseH,
      extrudedHeight: h,
      heightInfo: featureMeta.heightInfo,
      qaIssues: qaEntry ? qaEntry.issues : []
    };
    contentGroup.add(mesh);

    if (!featureMeshesById.has(featureMeta.featureId)) {
      featureMeshesById.set(featureMeta.featureId, mesh);
    }

    const edges = new THREE.EdgesGeometry(geo, 28);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.21 }));
    mesh.add(line);
  };

  features.forEach((feat, idx) => {
    const g = feat && feat.geometry;
    if (!g) return;
    const props = (feat && feat.properties) || {};
    const featureId = resolveFeatureId(feat, idx);
    const heightInfo = resolveBuildingHeight(props, defaultH, 3.2);
    const featureMeta = { featureId, properties: props, heightInfo };

    if (g.type === "Polygon") {
      addPolygonRings(g.coordinates, featureMeta);
    } else if (g.type === "MultiPolygon") {
      g.coordinates.forEach((poly) => addPolygonRings(poly, featureMeta));
    } else if (g.type === "LineString" || g.type === "MultiLineString") {
      const lines = g.type === "LineString" ? [g.coordinates] : g.coordinates;
      lines.forEach((pts) => {
        const vecs = pts.map((c) => {
          const [px, py] = project(c);
          return new THREE.Vector3(px, 0.4, -py);
        });
        const lineGeo = new THREE.BufferGeometry().setFromPoints(vecs);
        const lineObj = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf59e0b }));
        contentGroup.add(lineObj);
      });
    } else if (g.type === "Point") {
      const [px, py] = project(g.coordinates);
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1.8, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.4 })
      );
      sphere.position.set(px, 2, -py);
      sphere.userData = { featureId, properties: props, computedHeight: 0, heightInfo, qaIssues: [] };
      contentGroup.add(sphere);
    }
  });

  $("hud-filename").textContent = filename;
  fitCameraAndStats("GeoJSON LOD1", crsLabel);
}

function selectMeshObject(mesh, focusCamera = false) {
  if (selectedMesh && selectedOrigColor !== null) {
    selectedMesh.material.color.setHex(selectedOrigColor);
    selectedMesh = null;
    selectedOrigColor = null;
  }
  if (!mesh || !mesh.userData) {
    renderFeatureInspector(null);
    return;
  }
  selectedMesh = mesh;
  selectedOrigColor = selectedMesh.material.color.getHex();
  selectedMesh.material.color.setHex(0xfacc15);
  renderFeatureInspector(selectedMesh.userData);

  if (focusCamera) {
    const box = new THREE.Box3().setFromObject(selectedMesh);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      const span = Math.max(size.x, size.y, size.z, 12);
      camera.position.set(center.x + span * 1.5, center.y + span * 1.2, center.z + span * 1.6);
      controls.target.copy(center);
      controls.update();
    }
  }
}

function locateBuildingById(query) {
  const q = (query || "").trim();
  if (!q) {
    showToast("Enter a building ID to locate.");
    return false;
  }
  let target = featureMeshesById.get(q);
  if (!target) {
    const lower = q.toLowerCase();
    for (const [id, mesh] of featureMeshesById.entries()) {
      if (id.toLowerCase() === lower) {
        target = mesh;
        break;
      }
    }
  }
  if (!target) {
    showToast(`Building ID "${q}" not found in active scene.`);
    return false;
  }
  selectMeshObject(target, true);
  showToast(`Located building ${target.userData.featureId}`);
  return true;
}

function buildSampleMesh() {
  clearBlocks();
  currentGeoJsonData = null;
  clearSceneContent();

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.32, wireframe: wireframeEnabled });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.55, roughness: 0.25, wireframe: wireframeEnabled });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.22, wireframe: wireframeEnabled });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 4, 48), baseMat);
  base.position.y = 2;
  contentGroup.add(base);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 14, 32), accentMat);
  core.position.y = 11;
  contentGroup.add(core);

  const torus = new THREE.Mesh(new THREE.TorusGeometry(11.5, 1.4, 24, 64), ringMat);
  torus.rotation.x = Math.PI / 2;
  torus.position.y = 12;
  contentGroup.add(torus);

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 10, 2.2), baseMat);
    pillar.position.set(Math.cos(angle) * 13, 9, Math.sin(angle) * 13);
    pillar.rotation.y = -angle;
    contentGroup.add(pillar);
  }

  const topDome = new THREE.Mesh(new THREE.IcosahedronGeometry(6.5, 2), accentMat);
  topDome.position.y = 22;
  contentGroup.add(topDome);

  $("hud-filename").textContent = "Sample: Procedural CAD Assembly";
  fitCameraAndStats("3D Mesh", "Local Cartesian (3D)");
  showToast("Loaded sample CAD assembly");
}

async function loadSampleGf7() {
  clearBlocks();
  const request = requestNumber;
  try {
    const res = await fetch("samples/gf7-extracted-buildings.geojson");
    if (!res.ok) throw new Error("fetch failed");
    const data = await res.json();
    if (request !== requestNumber) return;
    currentAuditIssues = new Map();
    loadGeoJson(data, "Synthetic DSM benchmark");
  } catch {
    if (request === requestNumber) loadSampleGeoJson();
  }
}

async function loadSampleGeoJson() {
  clearBlocks();
  const request = requestNumber;
  try {
    const res = await fetch("samples/campus-buildings.geojson");
    if (!res.ok) throw new Error("fetch failed");
    const data = await res.json();
    if (request !== requestNumber) return;
    currentAuditIssues = new Map();
    loadGeoJson(data, "Sample: campus-buildings.geojson");
  } catch {
    if (request !== requestNumber) return;
    const fallback = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", id: "B01", properties: { name: "Tower A1", floors: 18, height_m: 64, usage: "R&D Office" }, geometry: { type: "Polygon", coordinates: [[[-122.4010, 37.7890], [-122.4003, 37.7890], [-122.4003, 37.7895], [-122.4010, 37.7895], [-122.4010, 37.7890]]] } }
      ]
    };
    loadGeoJson(fallback, "Sample: Campus GeoJSON LOD1 Massing");
  }
}

async function handleAuditFile(file) {
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    currentAuditIssues = parseAuditIssuesMap(payload);
    if (currentGeoJsonData) {
      loadGeoJson(currentGeoJsonData, currentGeoJsonName);
    }
    showToast(`Applied QA overlay (${currentAuditIssues.size} anomalous building(s))`);
  } catch (err) {
    console.error(err);
    showToast("Invalid QA audit JSON file.");
  }
}

async function handleFile(file) {
  const name = file.name;
  const ext = name.split(".").pop().toLowerCase();

  try {
    if (ext === "geojson" || ext === "json") {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data && (Array.isArray(data.issues) || data.deterministic_qa)) {
        currentAuditIssues = parseAuditIssuesMap(data);
        if (currentGeoJsonData) loadGeoJson(currentGeoJsonData, currentGeoJsonName);
        showToast(`Applied QA overlay (${currentAuditIssues.size} anomalous building(s))`);
        return;
      }
      clearBlocks();
      currentAuditIssues = new Map();
      loadGeoJson(data, name);
      showToast(`Loaded GeoJSON: ${name}`);
      return;
    }

    clearBlocks();
    currentGeoJsonData = null;
    clearSceneContent();

    if (ext === "glb" || ext === "gltf") {
      const buffer = await file.arrayBuffer();
      const loader = new GLTFLoader();
      loader.parse(buffer, "", (gltf) => {
        contentGroup.add(gltf.scene);
        setWireframe(wireframeEnabled);
        $("hud-filename").textContent = name;
        fitCameraAndStats(`${ext.toUpperCase()} Mesh`);
        showToast(`Loaded 3D model: ${name}`);
      }, () => showToast("Failed to parse GLB/GLTF file."));
    } else if (ext === "obj") {
      const text = await file.text();
      const obj = new OBJLoader().parse(text);
      const defaultMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.2 });
      obj.traverse((child) => {
        if (child.isMesh && !child.material) child.material = defaultMat;
      });
      contentGroup.add(obj);
      setWireframe(wireframeEnabled);
      $("hud-filename").textContent = name;
      fitCameraAndStats("OBJ Mesh");
      showToast(`Loaded 3D model: ${name}`);
    } else if (ext === "stl") {
      const buffer = await file.arrayBuffer();
      const geo = new STLLoader().parse(buffer);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.45, metalness: 0.35 })
      );
      contentGroup.add(mesh);
      setWireframe(wireframeEnabled);
      $("hud-filename").textContent = name;
      fitCameraAndStats("STL Mesh");
      showToast(`Loaded 3D model: ${name}`);
    } else {
      showToast("Unsupported format. Use .glb, .gltf, .obj, .stl, or .geojson");
    }
  } catch (err) {
    console.error(err);
    showToast("Failed to read or parse file.");
  }
}

function renderFeatureInspector(userData) {
  const container = $("feature-props");
  const badge = $("picked-badge");
  if (!userData) {
    badge.textContent = "Click to pick";
    container.innerHTML = '<p class="muted">Click any extruded GeoJSON building block or search by ID above to inspect resolved height, provenance, and QA status.</p>';
    return;
  }

  const props = userData.properties || {};
  const hInfo = userData.heightInfo || {};
  badge.textContent = userData.featureId || props.name || "Selected Feature";

  const summaryRows = [
    ["Resolved ID", userData.featureId || "-"],
    ["Resolved Height (m)", `${userData.computedHeight ?? "-"} m`],
    [
      "Height Source",
      hInfo.isFallback
        ? "Fallback default"
        : `${hInfo.key} (${hInfo.source}${hInfo.floorsSource ? `, ${hInfo.floorsSource}` : ""})`
    ]
  ];
  if (hInfo.conflict) {
    summaryRows.push([
      "Alias Conflict",
      hInfo.conflict.map((c) => `${c.key}=${c.value}m`).join(" vs ")
    ]);
  }
  if (Array.isArray(userData.qaIssues) && userData.qaIssues.length > 0) {
    summaryRows.unshift([
      "QA Alerts",
      userData.qaIssues.map((i) => `[${String(i.severity).toUpperCase()}] ${i.code}: ${i.message}`).join(" | ")
    ]);
  }

  const propEntries = Object.entries(props);
  const allRows = [...summaryRows, ...propEntries];
  const rowsHtml = allRows
    .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`)
    .join("");
  container.innerHTML = `<table class="props-table"><tbody>${rowsHtml}</tbody></table>`;
}

function escapeHtml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function handlePick(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(contentGroup.children, false);

  if (hits.length > 0 && hits[0].object.userData && hits[0].object.userData.featureId) {
    selectMeshObject(hits[0].object, false);
  } else {
    selectMeshObject(null, false);
  }
}

function resize() {
  const wrap = $("drop-zone");
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  if (w === 0 || h === 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

$("file-input").addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
  e.target.value = "";
});

$("audit-input").addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) handleAuditFile(e.target.files[0]);
  e.target.value = "";
});

$("btn-sample-gf7").addEventListener("click", loadSampleGf7);
$("btn-sample-geo").addEventListener("click", loadSampleGeoJson);
$("btn-sample-mesh").addEventListener("click", buildSampleMesh);

$("btn-locate-id").addEventListener("click", () => locateBuildingById($("input-locate-id").value));
$("input-locate-id").addEventListener("keydown", (e) => {
  if (e.key === "Enter") locateBuildingById($("input-locate-id").value);
});

$("select-crs").addEventListener("change", () => {
  if (currentGeoJsonData) loadGeoJson(currentGeoJsonData, currentGeoJsonName);
});

$("btn-screenshot").addEventListener("click", () => {
  renderer.render(scene, camera);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `geo3d-capture-${Date.now()}.png`;
  a.click();
  showToast("Exported viewport PNG screenshot");
});

$("btn-reset-cam").addEventListener("click", () => {
  fitCameraAndStats($("stat-type").textContent, $("stat-crs").textContent);
});

$("btn-wireframe").addEventListener("click", () => setWireframe(!wireframeEnabled));
$("btn-grid").addEventListener("click", () => {
  gridHelper.visible = !gridHelper.visible;
  $("btn-grid").classList.toggle("active", gridHelper.visible);
});
$("btn-axes").addEventListener("click", () => {
  axesHelper.visible = !axesHelper.visible;
  $("btn-axes").classList.toggle("active", axesHelper.visible);
});
$("btn-autorotate").addEventListener("click", () => {
  controls.autoRotate = !controls.autoRotate;
  controls.autoRotateSpeed = 1.6;
  $("btn-autorotate").classList.toggle("active", controls.autoRotate);
});

$("select-lighting").addEventListener("change", (e) => applyLighting(e.target.value));

$("range-extrude").addEventListener("input", (e) => {
  $("label-extrude").textContent = `${parseFloat(e.target.value).toFixed(1)}x`;
  if (currentGeoJsonData) loadGeoJson(currentGeoJsonData, currentGeoJsonName);
});

$("input-default-height").addEventListener("change", () => {
  if (currentGeoJsonData) loadGeoJson(currentGeoJsonData, currentGeoJsonName);
});

canvas.addEventListener("pointerdown", (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener("pointerup", (e) => {
  const dx = e.clientX - pointerDownPos.x;
  const dy = e.clientY - pointerDownPos.y;
  if (Math.hypot(dx, dy) < 5) handlePick(e);
});

const dropZone = $("drop-zone");
const overlay = $("drop-overlay");
["dragenter", "dragover"].forEach((ev) => {
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    overlay.hidden = false;
  });
});
["dragleave", "drop"].forEach((ev) => {
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    overlay.hidden = true;
  });
});
dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) handleFile(file);
});

// Expose programmatic inspection hook for automated browser verification
window.__geo3dDebug = {
  locateBuildingById,
  getLoadedSummary: () => ({
    filename: $("hud-filename").textContent,
    crs: $("stat-crs").textContent,
    meshCount: featureMeshesById.size,
    buildings: Array.from(featureMeshesById.entries()).map(([id, m]) => ({
      id,
      computedHeight: m.userData.computedHeight,
      heightKey: m.userData.heightInfo.key,
      floorsSource: m.userData.heightInfo.floorsSource,
      qaIssuesCount: m.userData.qaIssues.length
    }))
  })
};

window.addEventListener("resize", resize);
resize();
applyLighting("studio");

const blockKeys = ["A", "B", "C"];
let activeSample = null;
let requestNumber = 0;

function clearBlocks() {
  requestNumber++;
  activeSample = null;
  platform.visible = false;
  $("demo-alert").hidden = true;
  for (const key of blockKeys) $("block-" + key).setAttribute("aria-pressed", "false");
}

async function openBlock(key) {
  const request = ++requestNumber;
  try {
    const res = await fetch("samples/synthetic-" + key + ".geojson");
    if (!res.ok) throw new Error("Sample unavailable");
    const data = await res.json();
    if (request !== requestNumber) return;
    activeSample = data;
    currentAuditIssues = parseAuditIssuesMap(data.offlineAudit);
    loadGeoJson(data, "Block " + key + " / Synthetic · Local metres");
  } catch (err) {
    console.error(err);
    showToast("Could not open the sample. Use a local HTTP server or open a GeoJSON file.");
  }
}

for (const key of blockKeys) {
  $("block-" + key).addEventListener("click", () => openBlock(key));
}
$("demo-alert").addEventListener("click", () => {
  const mesh = featureMeshesById.get("A14");
  if (mesh) selectMeshObject(mesh, false);
  $("feature-props").scrollIntoView({ block: "nearest" });
});
openBlock("A");
animate();
