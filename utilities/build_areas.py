"""Build assets/data/areas.json, the coloured areas of the map.

The forecast covers points, not official regions. Each municipality goes to the
nearest point, with corrections (MOVE) so that areas follow the regional units
people know, and municipalities of the same point are merged into one area.

Only needed again if the list of areas in exec_map.py changes:
    python utilities/build_areas.py geoBoundaries-GRC-ADM3.geojson
Input: municipalities of Greece from geoboundaries.org (gbOpen GRC ADM3, CC0).
"""
import json
import math
import sys
from collections import Counter, defaultdict

TOLERANCE = 0.003      # simplification, in degrees (about 300 m)
MIN_ISLAND_KM2 = 1.0   # smaller islets are dropped
OUTPUT = "assets/data/areas.json"

MOVE = {
    "KOZANI": ["Voio"],
    "IOANNINA": ["Konitsa", "Dodoni"],
    "ALIARTOS": ["Tanagra"],
    "ATTICA": ["Mandra-Eidyllia", "Agistri"],
    "LAMIA": ["Lokroi", "Dorida", "Makrakomi"],
    "CHALKIDA": ["Mantoudi-Limni-Agia Anna", "Istiaia-Aidipsos"],
    "NAFPLIO": ["Spetses", "Ydra", "Poros"],
    "GREVENA": ["Deskati"],
    "LARISA": ["Elassona", "Farsala"],
    "TRIKALA": ["Farkadona"],
    "KARDITSA": ["Argithea"],
    "TRIPOLI": ["Megalopolis"],
    "METHONI": ["West Mani"],
    "ANDRAVIDA": ["Andritsaina-Krestena", "Zacharo", "Olympia"],
    "PATRA": ["West Achaea"],
    # The Thessaloniki marker sits in Chalkidiki, so the city needs moving
    "THESSALONIKI": ["Pavlos Melas", "Oraiokastro", "Chalkidona", "Delta", "Lagkadas",
                     "Ampelokipoi-Menemeni", "Kordelio-Evosmos", "Thessaloniki", "Kalamaria",
                     "Neapoli-Sykies", "Thermaikos", "Pylaia-Chortiatis"],
    "KERKYRA": ["Paxos"],
    "AGRINIO": ["Amfilochia", "Aktio-Vonitsa"],
    "NEA ANCHIALOS": ["Alonnisos", "Skopelos"],
    "EDESSA": ["Veria", "Alexandria"],
    "KOMOTINI": ["Arrianon"],
    "DRAMA": ["Doxatou"],
    "CHANIA": ["Apokoronas", "Gavdos"],
    "IRAKLEION": ["Viannos"],
    "RHODES": ["Kasos"],
    "PAROS": ["Kea"],
}


def polygons(feature):
    g = feature["geometry"]
    return g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]


def signed_area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:])) / 2


def km2(ring):
    return abs(signed_area(ring)) * 111.2 ** 2 * math.cos(math.radians(ring[0][1]))


def centre(feature):
    ring = max((p[0] for p in polygons(feature)), key=lambda r: abs(signed_area(r)))
    a = signed_area(ring)
    x = sum((x0 + x1) * (x0 * y1 - x1 * y0) for (x0, y0), (x1, y1) in zip(ring, ring[1:]))
    y = sum((y0 + y1) * (x0 * y1 - x1 * y0) for (x0, y0), (x1, y1) in zip(ring, ring[1:]))
    return x / (6 * a), y / (6 * a)


def merge(rings):
    """Join rings that share borders: shared edges cancel, the rest is stitched."""
    edges = set()
    for ring in rings:
        for a, b in zip(ring, ring[1:]):
            if (b, a) in edges:
                edges.discard((b, a))
            else:
                edges.add((a, b))
    out = defaultdict(list)
    for a, b in edges:
        out[a].append(b)
    result = []
    while out:
        start = min(out)
        ring, here, before = [start], start, None
        while True:
            options = out[here]
            if before is None or len(options) == 1:
                nxt = options[0]
            else:  # several rings touch here: take the sharpest left turn
                back = math.atan2(before[1] - here[1], before[0] - here[0])
                nxt = min(options, key=lambda p: (back - math.atan2(p[1] - here[1], p[0] - here[0])) % (2 * math.pi) or 9)
            options.remove(nxt)
            if not options:
                del out[here]
            ring.append(nxt)
            before, here = here, nxt
            if here == start:
                break
            if here not in out:
                ring = None
                break
        if ring:
            result.append(ring)
    return result


def simplify(points, tolerance):
    """Douglas-Peucker; returns the points to keep."""
    keep, stack = {0, len(points) - 1}, [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        (ax, ay), (bx, by) = points[i], points[j]
        k = math.cos(math.radians(ay))
        dx, dy = (bx - ax) * k, by - ay
        length = math.hypot(dx, dy)
        worst, at = 0, None
        for n in range(i + 1, j):
            px, py = (points[n][0] - ax) * k, points[n][1] - ay
            if length:
                t = max(0, min(1, (px * dx + py * dy) / length ** 2))
                d = math.hypot(px - t * dx, py - t * dy)
            else:
                d = math.hypot(px, py)
            if d > worst:
                worst, at = d, n
        if worst > tolerance:
            keep.add(at)
            stack += [(i, at), (at, j)]
    return [points[n] for n in sorted(keep)]


def inside(x, y, ring):
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def label_point(ring):
    """Point well inside the ring, for the area's name."""
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    k = math.cos(math.radians(ys[0]))
    best = (-1, None)
    for i in range(1, 30):
        for j in range(1, 30):
            x = min(xs) + (max(xs) - min(xs)) * i / 30
            y = min(ys) + (max(ys) - min(ys)) * j / 30
            if inside(x, y, ring):
                # names are wide: count room to the sides less than room above
                d = min(math.hypot((px - x) * k * 0.6, py - y) for px, py in ring)
                best = max(best, (d, (round(x, 3), round(y, 3))))
    return best[1]


def main(source):
    features = json.load(open(source, encoding="utf-8"))["features"]
    points = json.load(open("risk.json", encoding="utf-8"))["areas"]
    moved = {name: area for area, names in MOVE.items() for name in names}
    unknown = set(moved) - {f["properties"]["shapeName"] for f in features}
    assert not unknown, unknown

    groups = defaultdict(list)
    for f in features:
        x, y = centre(f)
        nearest = min(points, key=lambda a: math.hypot((x - a["lon"]) * math.cos(math.radians(y)), y - a["lat"]))
        area = moved.get(f["properties"]["shapeName"], nearest["id"])
        for polygon in polygons(f):
            ring = [(round(p[0], 6), round(p[1], 6)) for p in polygon[0]]
            groups[area].append(ring if signed_area(ring) > 0 else ring[::-1])
    assert set(groups) == {a["id"] for a in points}

    merged = {area: merge(rings) for area, rings in groups.items()}

    # Simplify every border once, so that neighbours still fit together exactly
    links = defaultdict(set)
    for rings in merged.values():
        for ring in rings:
            for a, b in zip(ring, ring[1:]):
                links[a].add(b)
                links[b].add(a)
    corner = {p for p, n in links.items() if len(n) != 2}
    done = {}

    def shorten(arc, tolerance):
        key = min((arc[0], arc[1], arc[-1]), (arc[-1], arc[-2], arc[0]))
        if key not in done:
            forward = key == (arc[0], arc[1], arc[-1])
            done[key] = simplify(arc if forward else arc[::-1], tolerance)
        kept = done[key]
        return kept if kept[0] == arc[0] and (arc[0] != arc[-1]) else (kept[::-1] if arc[0] != arc[-1] else kept)

    result, holes = [], 0
    for area, rings in sorted(merged.items()):
        shapes = []
        for ring in rings:
            if signed_area(ring) < 0:
                holes += 1
                continue
            if km2(ring) < MIN_ISLAND_KM2:
                continue
            body = ring[:-1]
            cuts = [i for i, p in enumerate(body) if p in corner]
            tolerance = min(TOLERANCE, math.sqrt(km2(ring)) / 111 / 25)
            if not cuts:
                # an island: cut it at two far points, as a closed line cannot be simplified
                far = max(range(len(body)), key=lambda i: math.dist(body[0], body[i]))
                out = simplify(body[:far + 1], tolerance)[:-1] + simplify(body[far:] + body[:1], tolerance)
            else:
                body = body[cuts[0]:] + body[:cuts[0]]
                cuts = [c - cuts[0] for c in cuts] + [len(body)]
                body = body + body[:1]
                out = []
                for i, j in zip(cuts, cuts[1:]):
                    out += shorten(body[i:j + 1], TOLERANCE)[:-1]
                out.append(out[0])
            if len(out) >= 4:
                shapes.append(out)
        shapes.sort(key=km2, reverse=True)
        result.append({
            "type": "Feature",
            "properties": {"id": area, "label": label_point(shapes[0]), "km2": round(sum(map(km2, shapes)))},
            "geometry": {"type": "MultiPolygon",
                         "coordinates": [[[[round(x, 4), round(y, 4)] for x, y in s]] for s in shapes]},
        })

    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": result}, f, separators=(",", ":"))
    n = sum(len(p[0]) for r in result for p in r["geometry"]["coordinates"])
    print(f"{len(result)} areas, {n} points, {sum(r['properties']['km2'] for r in result)} km2, holes skipped: {holes}")


if __name__ == "__main__":
    main(sys.argv[1])
