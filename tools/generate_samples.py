"""Generate three invented local scenes using only arithmetic. No source imagery."""
import json
from pathlib import Path

DEST = Path(__file__).resolve().parents[1] / "samples"


def scene(key):
    features = []
    for i in range(25):
        row, col = divmod(i, 5)
        x = 500 + 23 * col + (6 if col >= 3 else 0)
        y = 500 + 18 * row + (6 if row >= 2 else 0)
        width = 11 + (i * 7) % 8
        depth = 9 + (i * 3) % 5
        if key == "A":
            height = 5 + 6 * row + (4 - col) * 3 + i % 3
        elif key == "B":
            if row in (1, 2, 3) and col in (1, 2, 3):
                continue
            height = 5 + i % 7
        else:
            x += 4 * row
            height = 6 + i % 5 + (24 if i in (7, 11, 17) else 0)
        ring = [[x, y], [x + width, y], [x + width, y + depth]]
        if i % 3 == 0:
            ring += [[x + 6, y + depth], [x + 6, y + 5], [x, y + 5]]
        else:
            ring += [[x, y + depth]]
        ring.append(ring[0])
        props = {"height_m": height, "floors": max(1, round(height / 3.2))}
        if key == "A" and i == 13:
            props = {"height_m": 42, "floors": 3}  # deliberate inconsistency
        features.append({
            "type": "Feature", "id": f"{key}{i + 1:02d}", "properties": props,
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })
    return {"type": "FeatureCollection", "features": features}


if __name__ == "__main__":
    for key in "ABC":
        path = DEST / f"synthetic-{key}.geojson"
        data = scene(key)
        if key == "A":
            report = json.loads((DEST / "audit-A.json").read_text(encoding="utf-8"))
            data["offlineAudit"] = {"issues": report["issues"]}
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
