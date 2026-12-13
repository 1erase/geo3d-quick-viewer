import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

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

const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.45);
dirLight.position.set(120, 180, 90);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.5);
fillLight.position.set(-100, 60, -80);
scene.add(fillLight);

let gridHelper = new THREE.GridHelper(300, 30, 0x38bdf8, 0x1e293b);
scene.add(gridHelper);

let axesHelper = new THREE.AxesHelper(40);
scene.add(axesHelper);

let contentGroup = new THREE.Group();
scene.add(contentGroup);

let wireframeEnabled = false;
let currentGeoJsonData = null;
let currentGeoJsonName = "";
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
    hemiLight.color.setHex(0xdbeafe);
    hemiLight.groundColor.setHex(0x334155);
    hemiLight.intensity = 1.0;
    dirLight.color.setHex(0xffffff);
    dirLight.intensity = 1.45;
    fillLight.intensity = 0.5;
  }
}

function clearSceneContent() {
  selectedMesh = null;
  selectedOrigColor = null;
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
  renderFeatureProps(null);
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
  const dist = maxDim * 1.65;
  camera.near = Math.max(0.05, maxDim / 2000);
  camera.far = Math.max(5000, maxDim * 80);
  camera.updateProjectionMatrix();
  camera.position.set(updatedCenter.x + dist * 0.72, updatedCenter.y + dist * 0.58, updatedCenter.z + dist * 0.78);
  controls.target.copy(updatedCenter);
  controls.update();

  const gridSize = Math.max(20, Math.ceil((maxDim * 2.4) / 10) * 10);
  const gridVisible = gridHelper.visible;
  scene.remove(gridHelper);
  gridHelper.dispose();
  gridHelper = new THREE.GridHelper(gridSize, 24, 0x38bdf8, 0x1e293b);
  gridHelper.visible = gridVisible;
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

function getBuildingHeight(props, defaultH) {
  if (!props) return defaultH;
  const hKeys = ["height", "HEIGHT", "Height", "elevation", "h", "building_height"];
  for (const k of hKeys) {
    const val = Number(props[k]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const fKeys = ["floors", "FLOORS", "levels", "building:levels", "floor"];
  for (const k of fKeys) {
    const val = Number(props[k]);
    if (Number.isFinite(val) && val > 0) return val * 3.2;
  }
  return defaultH;
}

function extractAllCoords(geojson, bucket) {
  if (!geojson) return;
  const t = geojson.type;
  if (t === "FeatureCollection") {
    (geojson.features || []).forEach((f) => extractAllCoords(f, bucket));
  } else if (t === "Feature") {
    extractAllCoords(geojson.geometry, bucket);
  } else if (t === "Point") {
    bucket.push(geojson.coordinates);
  } else if (t === "LineString" || t === "MultiPoint") {
    geojson.coordinates.forEach((c) => bucket.push(c));
  } else if (t === "Polygon" || t === "MultiLineString") {
    geojson.coordinates.forEach((ring) => ring.forEach((c) => bucket.push(c)));
  } else if (t === "MultiPolygon") {
    geojson.coordinates.forEach((poly) => poly.forEach((ring) => ring.forEach((c) => bucket.push(c))));
  }
}

function colorForHeight(h) {
  if (h >= 60) return 0x38bdf8;
  if (h >= 36) return 0x60a5fa;
  if (h >= 20) return 0x818cf8;
  return 0x94a3b8;
}

function loadGeoJson(data, filename) {
  currentGeoJsonData = data;
  currentGeoJsonName = filename;
  clearSceneContent();

  const coords = [];
  extractAllCoords(data, coords);
  if (coords.length === 0) {
    showToast("No valid coordinates found in GeoJSON.");
    return;
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  coords.forEach(([x, y]) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  });

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const isWgs84 = Math.abs(cx) <= 180 && Math.abs(cy) <= 90 && (maxX - minX) < 5 && (maxY - minY) < 5;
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

  const features = data.type === "FeatureCollection"
    ? data.features
    : data.type === "Feature"
      ? [data]
      : [{ type: "Feature", properties: {}, geometry: data }];

  const addPolygonRings = (rings, props) => {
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

    const baseH = getBuildingHeight(props, defaultH);
    const h = Math.max(0.5, baseH * extrudeScale);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshStandardMaterial({
      color: colorForHeight(baseH),
      roughness: 0.55,
      metalness: 0.12,
      wireframe: wireframeEnabled
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { properties: props || {}, computedHeight: baseH };
    contentGroup.add(mesh);

    const edges = new THREE.EdgesGeometry(geo, 28);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.35 }));
    mesh.add(line);
  };

  features.forEach((feat) => {
    const g = feat && feat.geometry;
    if (!g) return;
    const props = feat.properties || {};
    if (g.type === "Polygon") {
      addPolygonRings(g.coordinates, props);
    } else if (g.type === "MultiPolygon") {
      g.coordinates.forEach((poly) => addPolygonRings(poly, props));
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
      sphere.userData = { properties: props };
      contentGroup.add(sphere);
    }
  });

  $("hud-filename").textContent = filename;
  fitCameraAndStats("GeoJSON LOD1", isWgs84 ? "WGS84 (to meters)" : "Planar (meters)");
}

function buildSampleMesh() {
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

async function loadSampleGeoJson() {
  try {
    const res = await fetch("samples/campus-buildings.geojson");
    if (!res.ok) throw new Error("fetch failed");
    const data = await res.json();
    loadGeoJson(data, "Sample: campus-buildings.geojson");
  } catch {
    const fallback = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "Tower A1", floors: 18, height: 64, usage: "R&D Office" }, geometry: { type: "Polygon", coordinates: [[[-122.4010, 37.7890], [-122.4003, 37.7890], [-122.4003, 37.7895], [-122.4010, 37.7895], [-122.4010, 37.7890]]] } },
        { type: "Feature", properties: { name: "Lab B2", floors: 9, height: 34, usage: "Laboratory" }, geometry: { type: "Polygon", coordinates: [[[-122.4000, 37.7890], [-122.3994, 37.7890], [-122.3994, 37.7896], [-122.4000, 37.7896], [-122.4000, 37.7890]]] } },
        { type: "Feature", properties: { name: "Pavilion C3", floors: 4, height: 18, usage: "Exhibition" }, geometry: { type: "Polygon", coordinates: [[[-122.4009, 37.7898], [-122.3998, 37.7898], [-122.3998, 37.7902], [-122.4009, 37.7902], [-122.4009, 37.7898]]] } }
      ]
    };
    loadGeoJson(fallback, "Sample: Campus GeoJSON LOD1 Massing");
  }
}

async function handleFile(file) {
  const name = file.name;
  const ext = name.split(".").pop().toLowerCase();

  try {
    if (ext === "geojson" || ext === "json") {
      const text = await file.text();
      const data = JSON.parse(text);
      loadGeoJson(data, name);
      showToast(`Loaded GeoJSON: ${name}`);
      return;
    }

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

function renderFeatureProps(props) {
  const container = $("feature-props");
  const badge = $("picked-badge");
  if (!props) {
    badge.textContent = "Click to pick";
    container.innerHTML = '<p class="muted">Click any extruded GeoJSON building block in the 3D viewport to inspect its attributes.</p>';
    return;
  }
  badge.textContent = props.name || "Selected Feature";
  const entries = Object.entries(props);
  if (entries.length === 0) {
    container.innerHTML = '<p class="muted">No properties on this feature.</p>';
    return;
  }
  const rows = entries
    .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`)
    .join("");
  container.innerHTML = `<table class="props-table"><tbody>${rows}</tbody></table>`;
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

  if (selectedMesh && selectedOrigColor !== null) {
    selectedMesh.material.color.setHex(selectedOrigColor);
    selectedMesh = null;
    selectedOrigColor = null;
  }

  if (hits.length > 0 && hits[0].object.userData && hits[0].object.userData.properties) {
    selectedMesh = hits[0].object;
    selectedOrigColor = selectedMesh.material.color.getHex();
    selectedMesh.material.color.setHex(0xf59e0b);
    renderFeatureProps(selectedMesh.userData.properties);
  } else {
    renderFeatureProps(null);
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

$("btn-sample-geo").addEventListener("click", loadSampleGeoJson);
$("btn-sample-mesh").addEventListener("click", buildSampleMesh);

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

window.addEventListener("resize", resize);
resize();
applyLighting("studio");
loadSampleGeoJson();
animate();
