"""Maakt compacte wegentegels voor het zoeken van hardlooprondjes (gegevens: OpenStreetMap, ODbL).

Gebruik: python wegen.py wegen.osm.pbf uitvoermap omgeving.osm.pbf
Tegel t_<lat>_<lon>.json.gz van 0,1 bij 0,1 graad:
  {"e": [[vlaggen, lat, lon, dlat, dlon, ...], ...], "s": [lat, lon, ...], "m": [omgeving per stuk weg]}  in miljoensten van een graad.
Vlaggen: bit 0 verlicht, bit 1 verhard, bits 2-4 soort weg (zie SOORT). "s" zijn stoplichten, "m" zie omgeving.py.
"""
import collections, datetime, gzip, json, math, os, sys
import osmium
from omgeving import Omgeving

SOORT = {}
for i, namen in enumerate([
    'footway pedestrian path cycleway living_street', 'residential service unclassified track road busway',
    'tertiary tertiary_link', 'secondary secondary_link', 'primary primary_link', 'steps']):
    for n in namen.split():
        SOORT[n] = i
HARD = {'asphalt', 'paved', 'concrete', 'concrete:plates', 'concrete:lanes', 'paving_stones', 'sett', 'bricks', 'brick', 'chipseal'}
LICHT = {'yes', '24/7', 'automatic', 'sunset-sunrise', 'dusk-dawn', 'limited', 'interval'}
DICHT = {'private', 'no', 'customers', 'delivery'}
GEEN_SERVICE = {'driveway', 'parking_aisle', 'drive-through', 'emergency_access'}


def beloopbaar(t):
    h = t.get('highway')
    if h not in SOORT or t.get('area') == 'yes' or t.get('indoor') == 'yes' or t.get('motorroad') == 'yes':
        return False
    voet = t.get('foot')
    if voet:
        if voet in ('private', 'no', 'use_sidepath'):
            return False
    elif t.get('access') in DICHT:
        return False
    return not (h == 'service' and t.get('service') in GEEN_SERVICE)


def vlaggen(t):
    h, o = t['highway'], t.get('surface')
    if o:
        hard = o.split(';')[0] in HARD
    else:
        hard = t.get('tracktype') == 'grade1' if h in ('track', 'path', 'bridleway') else True
    return (1 if t.get('lit') in LICHT else 0) | (2 if hard else 0) | (SOORT[h] << 2)


def versimpel(p, marge=2.0):
    """Douglas-Peucker op punten in miljoensten van een graad."""
    if len(p) < 3:
        return p
    kx = math.cos(math.radians(p[0][0] / 1e6)) * 0.11132
    houd = {0, len(p) - 1}
    stapel = [(0, len(p) - 1)]
    while stapel:
        a, b = stapel.pop()
        ay, ax = p[a][0] * 0.11132, p[a][1] * kx
        dy, dx = p[b][0] * 0.11132 - ay, p[b][1] * kx - ax
        l2 = dx * dx + dy * dy
        ver, best = marge, -1
        for i in range(a + 1, b):
            y, x = p[i][0] * 0.11132 - ay, p[i][1] * kx - ax
            t = max(0, min(1, (x * dx + y * dy) / l2)) if l2 else 0
            d = math.hypot(x - t * dx, y - t * dy)
            if d > ver:
                ver, best = d, i
        if best > 0:
            houd.add(best)
            stapel += [(a, best), (best, b)]
    return [p[i] for i in sorted(houd)]


def main(bron, uit, rondom):
    os.makedirs(uit, exist_ok=True)
    omgeving = Omgeving(rondom)
    keer, wegen, licht = collections.Counter(), [], {}
    for o in osmium.FileProcessor(bron).with_locations():
        if o.is_node():
            if o.tags.get('highway') == 'traffic_signals' or o.tags.get('crossing') == 'traffic_signals':
                licht[o.id] = (round(o.location.lat * 1e6), round(o.location.lon * 1e6))
        elif o.is_way():
            t = dict(o.tags)
            if not beloopbaar(t):
                continue
            kn = [(n.ref, round(n.location.lat * 1e6), round(n.location.lon * 1e6)) for n in o.nodes if n.location.valid()]
            if len(kn) < 2:
                continue
            wegen.append((vlaggen(t), kn))
            for r, _, _ in kn:
                keer[r] += 1
            keer[kn[0][0]] += 1
            keer[kn[-1][0]] += 1
    tegels = collections.defaultdict(lambda: {'e': [], 's': [], 'm': []})
    vak = lambda la, lo: (la // 100000, lo // 100000)
    n = 0
    for v, kn in wegen:
        a = 0
        for i in range(1, len(kn)):
            if i < len(kn) - 1 and keer[kn[i][0]] < 2 and kn[i][0] not in licht:
                continue
            p = versimpel([(la, lo) for _, la, lo in kn[a:i + 1]])
            a = i
            if len(p) == 2 and p[0] == p[1]:
                continue
            r = [v, p[0][0], p[0][1]]
            for q, w in zip(p, p[1:]):
                r += [w[0] - q[0], w[1] - q[1]]
            tegels[vak(*p[0])]['e'].append(r)
            tegels[vak(*p[0])]['m'].append(omgeving.langs(p))
            n += 1
    for r, (la, lo) in licht.items():
        if keer[r]:
            tegels[vak(la, lo)]['s'] += [la, lo]
    totaal = 0
    for (la, lo), d in tegels.items():
        b = gzip.compress(json.dumps(d, separators=(',', ':')).encode(), 9, mtime=0)
        totaal += len(b)
        with open(os.path.join(uit, f't_{la}_{lo}.json.gz'), 'wb') as f:
            f.write(b)
    with open(os.path.join(uit, 'index.json'), 'w') as f:
        json.dump({'datum': datetime.datetime.now().isoformat(timespec='minutes'), 'tegels': sorted(f'{a}_{b}' for a, b in tegels)}, f)
    print(len(wegen), 'wegen,', n, 'stukken,', len(licht), 'stoplichten,', len(tegels), 'tegels,', totaal // 1000, 'kB')


if __name__ == '__main__':
    main(*sys.argv[1:4])
