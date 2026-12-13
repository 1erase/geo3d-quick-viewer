# Geo3D Quick Viewer
面向三维建模与GIS从业者的浏览器端轻量查看与质检工具，拖入本地`.glb`/`.gltf`/`.obj`/`.stl`三维模型或`.geojson`矢量文件即可实时预览，全程本地解析不上传服务器。
在线体验：https://1erase.github.io/geo3d-quick-viewer/
## 核心功能
- **多格式拖拽预览**：原生支持`.glb`、`.gltf`、`.obj`、`.stl`三维网格模型与`.geojson`/`.json`矢量文件。
- **GeoJSON自动3D白模拉伸**：自动识别WGS84经纬度与平面投影坐标，按`height`/`floors`等字段将建筑轮廓拉伸为带边线的三维白模，支持实时调节高度倍率。
- **点击拾取要素属性**：在三维视口点击任意GeoJSON建筑体块，右侧面板即时列出该要素的全部属性表。
- **几何质检统计**：自动统计网格/要素数、顶点数、三角面数及X/Y/Z包围盒尺寸。
- **视口工具与截图**：支持线框切换、地面网格与坐标轴开关、自动旋转、3种光照预设及一键导出高清PNG截图。
## 本地运行
```bash
git clone https://github.com/1erase/geo3d-quick-viewer.git
cd geo3d-quick-viewer
python -m http.server 8080
```
打开浏览器访问`http://localhost:8080`即可体验（默认自带`samples/campus-buildings.geojson`园区建筑示例）。
## 开源协议
本项目基于[MIT License](LICENSE)开源。
