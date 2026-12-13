# Geo3D Quick Viewer
A lightweight, client-side **3D Mesh & GeoJSON Web Viewer** built with Three.js for rapid inspection of `.glb`, `.gltf`, `.obj`, `.stl`, and `.geojson` spatial building datasets — zero server upload.
- **Live Demo**: https://1erase.github.io/geo3d-quick-viewer/
- **Built-in Samples**: Ships with a campus GeoJSON building dataset (`samples/campus-buildings.geojson`) and a procedural 3D mechanical assembly for instant inspection.
## Key Features
- **Drag-and-Drop Multi-Format Support**: Inspect `.glb`, `.gltf`, `.obj`, `.stl`, and `.geojson`/`.json` files locally in the browser.
- **GeoJSON Auto 3D Extrusion**: Detects WGS84 lat/lon vs. planar coordinates automatically, projects footprints to meters, and extrudes LOD1 3D building massing using `height` / `floors` attributes with real-time scale control.
- **Interactive Feature Picking**: Click any GeoJSON building in the 3D viewport to highlight it and inspect all feature properties.
- **Geometry QA Panel**: Real-time mesh/feature counts, vertex & triangle totals, exact bounding-box dimensions (`X × Y × Z`), and CRS detection.
- **Viewport Tools**: Wireframe toggle, ground grid & axes, auto-rotate, 3 lighting presets (`studio`, `daylight`, `night`), and one-click PNG screenshot export.
## Ecosystem Integration
Works seamlessly as the browser preview companion for [`gf7-white-model`](https://github.com/1erase/gf7-white-model) (GF-7 DSM building extraction), [`cad-rapid-modeling`](https://github.com/1erase/cad-rapid-modeling) (parametric CAD massing), and [`grok-geo-inspector`](https://github.com/1erase/grok-geo-inspector) (Grok-powered GeoJSON QA).
## Local Run
```bash
git clone https://github.com/1erase/geo3d-quick-viewer.git
cd geo3d-quick-viewer
python -m http.server 8080
```
---
## 中文说明
面向三维建模与GIS从业者的浏览器端轻量查看与质检工具，拖入本地`.glb`/`.gltf`/`.obj`/`.stl`三维模型或`.geojson`矢量文件即可实时预览，全程本地解析不上传服务器。
在线体验：https://1erase.github.io/geo3d-quick-viewer/
- **GeoJSON自动3D白模拉伸**：自动识别WGS84经纬度与平面投影坐标，按`height`/`floors`字段拉伸成带边线三维白模，并支持点击建筑拾取查看全部属性字段。
- **几何质检与截图**：实时统计顶点数、三角面数、包围盒尺寸，支持线框切换、3种光照预设与高清PNG截图导出。
## License
Released under the [MIT License](LICENSE).
