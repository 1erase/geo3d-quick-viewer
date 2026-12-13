# Geo3D Quick Viewer
A lightweight, client-side **3D Mesh & GeoJSON Web Viewer** built with Three.js for rapid inspection of `.glb`, `.gltf`, `.obj`, `.stl`, and `.geojson` spatial building datasets — zero server upload.
- **Live Demo**: https://1erase.github.io/geo3d-quick-viewer/
- **Built-in Samples**: Ships with a campus GeoJSON building dataset (`samples/campus-buildings.geojson`) and a procedural 3D CAD assembly for instant inspection.
## Key Features
- **Drag-and-Drop Multi-Format Support**: Inspect `.glb`, `.gltf`, `.obj`, `.stl`, and `.geojson`/`.json` files locally in the browser.
- **GeoJSON Auto 3D Extrusion**: Detects WGS84 lat/lon vs. planar coordinates automatically, projects footprints to meters, and extrudes LOD1 3D building massing using `height` / `floors` attributes with real-time scale control.
- **Interactive Feature Picking**: Click any GeoJSON building in the 3D viewport to highlight it and inspect all feature properties.
- **Geometry QA Panel**: Real-time mesh/feature counts, vertex & triangle totals, exact bounding-box dimensions (`X × Y × Z`), and CRS detection.
- **Viewport Tools**: Wireframe toggle, ground grid & axes, auto-rotate, 3 lighting presets (`Studio Soft`, `Daylight Sun`, `Night Showcase`), and one-click PNG screenshot export.
## Ecosystem Integration
Works seamlessly as the browser preview companion for [`gf7-white-model`](https://github.com/1erase/gf7-white-model) (stereo DSM building extraction), [`cad-rapid-modeling`](https://github.com/1erase/cad-rapid-modeling) (parametric CAD massing), and [`grok-geo-inspector`](https://github.com/1erase/grok-geo-inspector) (Grok-powered GeoJSON QA).
## Local Development
```bash
git clone https://github.com/1erase/geo3d-quick-viewer.git
cd geo3d-quick-viewer
python -m http.server 8080
```
Open `http://localhost:8080` in any modern browser.
## License
Released under the [MIT License](LICENSE).
