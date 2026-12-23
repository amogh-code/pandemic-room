"""Builds data/india.json and data/dots.bin from open data.

Inputs (put them in RAW, see README for links):
  in.gpkg        Kontur Population, India, 400 m hexagons (CC BY 4.0)
  map.json       district TopoJSON from covid19india-react (MIT), official India boundary
  contacts.json  India and UK contact matrices from Prem et al. 2021 (CC BY 4.0)
  popage.csv     UN WPP 2019 population by age, as shipped with Prem et al.

Run: python tools/build_data.py RAW_DIR
"""
import csv, json, math, sqlite3, sys
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon

RAW = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "data"
PEOPLE_PER_DOT = 5000
rng = np.random.default_rng(1918)

# ---------- projection: Lambert conformal conic for India ----------
P1, P2, LAT0, LON0 = map(math.radians, (12.47, 35.17, 24.0, 80.0))
_n = math.log(math.cos(P1) / math.cos(P2)) / math.log(math.tan(math.pi / 4 + P2 / 2) / math.tan(math.pi / 4 + P1 / 2))
_F = math.cos(P1) * math.tan(math.pi / 4 + P1 / 2) ** _n / _n
_r0 = _F / math.tan(math.pi / 4 + LAT0 / 2) ** _n


def project(lon, lat):
    """Degrees to kilometres, y down."""
    r = 6371.0 * _F / np.tan(np.pi / 4 + np.radians(lat) / 2) ** _n
    t = _n * (np.radians(lon) - LON0)
    return r * np.sin(t), r * np.cos(t) - 6371.0 * _r0


# ---------- districts ----------
topo = json.loads((RAW / "map.json").read_text())
sx, sy = topo["transform"]["scale"]
tx, ty = topo["transform"]["translate"]
arcs = []
for a in topo["arcs"]:
    p = np.cumsum(np.array(a, float), axis=0)
    arcs.append(np.column_stack(project(p[:, 0] * sx + tx, p[:, 1] * sy + ty)))


def ring(ids):
    pts = []
    for i in ids:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        pts.extend(a if not pts else a[1:])
    return pts


names, states, shapes, arc_sets = [], [], [], []
for g in topo["objects"]["districts"]["geometries"]:
    polys = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
    ps = [Polygon(ring(p[0]), [ring(h) for h in p[1:] if len(ring(h)) > 3]) for p in polys if len(ring(p[0])) > 3]
    names.append(g["properties"]["district"])
    states.append(g["properties"]["st_nm"])
    shapes.append(shapely.make_valid(MultiPolygon(ps)))
    arc_sets.append({i if i >= 0 else ~i for p in polys for r in p for i in r})
P = len(names)

# ---------- population hexagons ----------
con = sqlite3.connect(RAW / "in.gpkg")
rows = con.execute("select h3, population from population").fetchall()
import h3  # noqa: E402

ll = np.array([h3.cell_to_latlng(r[0]) for r in rows])
pop = np.array([r[1] for r in rows])
hx, hy = project(ll[:, 1], ll[:, 0])
pts = shapely.points(hx, hy)
tree = shapely.STRtree(shapes)
pi, di = tree.query(pts, predicate="within")
hd = np.full(len(pop), -1)
hd[pi] = di
miss = np.flatnonzero(hd < 0)
if len(miss):
    near = tree.query_nearest(pts[miss], max_distance=12, all_matches=False)
    hd[miss[near[0]]] = near[1]
keep = hd >= 0
print("hexes", len(pop), "outside any district", int((~keep).sum()), "people lost", int(pop[~keep].sum()))
hx, hy, pop, hd = hx[keep], hy[keep], pop[keep], hd[keep]
total = np.bincount(hd, pop, P)
dens = np.bincount(hd, pop * pop / 0.737, P) / np.maximum(total, 1)  # density felt by the average person, per km2
cx = np.bincount(hd, pop * hx, P) / np.maximum(total, 1)
cy = np.bincount(hd, pop * hy, P) / np.maximum(total, 1)
live = np.flatnonzero(total > 0)
print("districts", P, "with people", len(live), "population", int(total.sum()))
renum = np.full(P, -1)
renum[live] = np.arange(len(live))

# ---------- dots: error diffusion inside each district, so small places keep their share ----------
minx = min(a[:, 0].min() for a in arcs)
maxx = max(a[:, 0].max() for a in arcs)
miny = min(a[:, 1].min() for a in arcs)
maxy = max(a[:, 1].max() for a in arcs)
SCALE = 65535 / max(maxx - minx, maxy - miny)
qx = lambda x: np.clip(np.round((x - minx) * SCALE), 0, 65535)
qy = lambda y: np.clip(np.round((y - miny) * SCALE), 0, 65535)
dots, counts = [], []
for d in live:
    m = np.flatnonzero(hd == d)
    # walk the hexagons along a fine space-filling order and drop a dot every PEOPLE_PER_DOT people
    ix, iy = (hx[m] // 6).astype(int), (hy[m] // 6).astype(int)
    order = np.lexsort((np.where(iy % 2, -ix, ix), iy))
    m = m[order]
    c = np.cumsum(pop[m])
    n = max(1, round(c[-1] / PEOPLE_PER_DOT))
    at = (np.arange(n) + rng.random()) / n * c[-1]
    pick = m[np.minimum(np.searchsorted(c, at), len(m) - 1)]
    x = hx[pick] + rng.normal(0, 0.45, n)
    y = hy[pick] + rng.normal(0, 0.45, n)
    # rank: how early the wave reaches this dot. Starts at the densest hexagon, with ragged edges.
    core = m[np.argmax(pop[m])]
    dist = np.hypot(x - hx[core], y - hy[core])
    size = np.median(dist) + 1
    f = np.sin(x / 9.1 + d) * np.cos(y / 7.3 - d) + np.sin((x + y) / 17.7)
    key = dist / size + 0.35 * f + rng.gumbel(0, 0.42, n)
    o = np.argsort(key)
    dots.append(np.column_stack((qx(x[o]), qy(y[o]))).astype("<u2"))
    counts.append(n)
np.concatenate(dots).tofile(OUT / "dots.bin")
print("dots", sum(counts))

# ---------- borders: simplified arcs, each knowing the two districts it separates ----------
sides = [[] for _ in arcs]
for d in range(P):
    for i in arc_sets[d]:
        sides[i].append(d)
out_arcs, out_sides = [], []
for i, a in enumerate(arcs):
    if not sides[i]:
        continue
    s = shapely.simplify(shapely.LineString(a), 2.2) if len(a) > 2 else shapely.LineString(a)
    q = np.column_stack((qx(shapely.get_coordinates(s)[:, 0]), qy(shapely.get_coordinates(s)[:, 1]))).astype(int)
    q = np.vstack((q[:1], np.diff(q, axis=0)))
    out_arcs.append(q.ravel().tolist())
    out_sides.append([int(renum[d]) for d in (sides[i] + [-1])[:2] if d >= 0] if len(sides[i]) > 1 else [int(renum[sides[i][0]])])

# ---------- ages and contacts ----------
GROUPS = [(0, 5), (5, 15), (15, 25), (25, 40), (40, 55), (55, 65), (65, 75), (75, 101)]
age = {}
for row in csv.reader(open(RAW / "popage.csv", encoding="utf-8-sig")):
    key = {"India": "IND", "United Kingdom": "GBR"}.get(row[0].strip())
    if key:
        age[key] = [float(v.replace(" ", "")) for v in row[2:23]]
raw = json.loads((RAW / "contacts.json").read_text())


def group_contacts(m, n5):
    """16x16 five-year matrix to our 8 groups: average over people, sum over contacts."""
    m = np.array(m)
    n16 = np.append(n5[:15], sum(n5[15:]))
    g16 = [[i for i in range(16) if lo <= i * 5 < hi] for lo, hi in GROUPS]
    out = np.array([[(n16[a] @ m[np.ix_(a, b)].sum(1)) / n16[a].sum() for b in g16] for a in g16])
    n8 = np.array([n16[a].sum() for a in g16])
    t = out * n8[:, None]  # total contacts must agree from both sides
    return ((t + t.T) / 2 / n8[:, None]).round(4).tolist()


contacts, age5 = {}, {}
for c in ("IND", "GBR"):
    n5 = np.array(age[c])
    age5[c] = (n5 / n5.sum()).round(6).tolist()
    contacts[c] = {k: group_contacts(raw[c][k], n5) for k in ("home", "work", "school", "others")}

snames = sorted(set(states[d] for d in live))
json.dump({
    "scale": SCALE, "origin": [minx, miny], "extent": [round((maxx - minx) * SCALE), round((maxy - miny) * SCALE)],
    "peoplePerDot": PEOPLE_PER_DOT,
    "states": snames,
    "districts": {
        "name": [names[d] for d in live], "state": [snames.index(states[d]) for d in live],
        "pop": [int(total[d]) for d in live], "density": [round(dens[d]) for d in live],
        "x": [int(qx(cx[d])) for d in live], "y": [int(qy(cy[d])) for d in live], "dots": counts},
    "arcs": out_arcs, "sides": out_sides, "groups": GROUPS, "age5": age5, "contacts": contacts,
}, open(OUT / "india.json", "w"), separators=(",", ":"))
for lab, (lo, la) in {"Delhi": (77.2, 28.6), "Mumbai": (72.9, 19.1)}.items():
    x, y = project(np.array(lo), np.array(la))
    print(lab, int(qx(x)), int(qy(y)))
