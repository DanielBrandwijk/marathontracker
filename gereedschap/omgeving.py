"""Wat ligt er langs een weg? Tekent OpenStreetMap-vlakken op een raster van 10 meter.

Uitkomst per stuk weg is een getal met bits:
  1 water, 2 bos/park/natuur, 4 open polder, 8 industrie/snelweg/spoor/drukke weg, 16 molen/uitkijkpunt/kasteel
"""
import math
import re
import numpy as np
import osmium
from PIL import Image, ImageDraw
from scipy import ndimage

W, Z, O, N = 4.2, 51.5, 5.6, 52.2
CEL = 10
KY = 111320
KX = KY * math.cos(math.radians((Z + N) / 2))
B, H = int((O - W) * KX / CEL), int((N - Z) * KY / CEL)

GROEN = {('landuse', 'forest'), ('natural', 'wood'), ('natural', 'heath'), ('natural', 'scrub'), ('natural', 'wetland'), ('natural', 'sand'),
         ('leisure', 'park'), ('leisure', 'nature_reserve'), ('leisure', 'garden'), ('landuse', 'recreation_ground')}
OPEN = {('landuse', 'farmland'), ('landuse', 'meadow'), ('landuse', 'orchard'), ('landuse', 'grass'), ('natural', 'grassland')}
LELIJK = {('landuse', x) for x in ('industrial', 'commercial', 'retail', 'railway', 'landfill', 'quarry', 'construction', 'greenhouse_horticulture')}
SPOOR = {'rail', 'light_rail'}
SNEL = {'motorway', 'trunk', 'motorway_link', 'trunk_link'}
DRUK = {'primary', 'secondary'}
WEG = DRUK | {'tertiary', 'unclassified', 'primary_link', 'secondary_link'}
NWEG = re.compile(r'(^|;)\s*N\s?\d')


def pix(lat, lon):
    return (lon - W) * KX / CEL, (N - lat) * KY / CEL


def dik(m, meter):
    """Alles binnen zoveel meter van het masker."""
    return ndimage.distance_transform_edt(~m) * CEL <= meter


class Omgeving:
    def __init__(self, bron):
        self.water, groen, open_, lelijk = (np.zeros((H, B), bool) for _ in range(4))
        lijn = {k: Image.new('1', (B, H)) for k in ('water', 'spoor', 'snel', 'nweg', 'druk')}
        pen = {k: ImageDraw.Draw(v) for k, v in lijn.items()}
        mooi = Image.new('1', (B, H))
        mp = ImageDraw.Draw(mooi)
        n = 0
        for o in osmium.FileProcessor(bron).with_areas():
            t = o.tags
            if o.is_node() or o.is_area():
                if t.get('man_made') == 'windmill' or t.get('tourism') == 'viewpoint' or t.get('historic') in ('castle', 'windmill'):
                    if o.is_node():
                        x, y = pix(o.location.lat, o.location.lon)
                    else:
                        r = next(iter(next(iter(o.outer_rings()))))
                        x, y = pix(r.lat, r.lon)
                    mp.point((x, y), 1)
            if o.is_way():
                soort = ('water' if t.get('waterway') in ('river', 'canal') and t.get('tunnel') is None else
                         'spoor' if t.get('railway') in SPOOR and t.get('tunnel') != 'yes' else
                         'snel' if t.get('highway') in SNEL and t.get('tunnel') != 'yes' else
                         'nweg' if t.get('highway') in WEG and NWEG.search(t.get('ref') or '') and t.get('tunnel') != 'yes' else
                         'druk' if t.get('highway') in DRUK else None)
                if soort:
                    p = [pix(q.location.lat, q.location.lon) for q in o.nodes if q.location.valid()]
                    if len(p) > 1:
                        pen[soort].line(p, fill=1, width=1)
            elif o.is_area():
                paren = {(k, t.get(k)) for k in ('landuse', 'natural', 'leisure')}
                doel = (self.water if ('natural', 'water') in paren or t.get('waterway') == 'riverbank' else
                        lelijk if paren & LELIJK else groen if paren & GROEN else open_ if paren & OPEN else None)
                if doel is not None:
                    self.vlak(o, doel)
                    n += 1
        haal = lambda k: np.array(lijn[k], bool)
        # Poldersloten zijn ook als water getekend; die zijn smal en tellen niet mee.
        breed = ndimage.binary_opening(self.water, np.ones((3, 3), bool))
        rivier = ndimage.binary_opening(self.water, np.ones((9, 9), bool))
        water = dik(breed | haal('water'), 40) | dik(rivier, 100)
        deel = ndimage.uniform_filter((open_ | self.water).astype(np.float32), 21) >= 0.65
        slecht = dik(lelijk, 25) | dik(haal('snel'), 120) | dik(haal('spoor'), 50) | dik(haal('nweg'), 60) | dik(haal('druk'), 25)
        self.kaart = (water * 1 + dik(groen, 15) * 2 + deel * 4 + slecht * 8 + dik(np.array(mooi, bool), 150) * 16).astype(np.uint8)
        print(n, 'vlakken; deel van de kaart per soort:', [round(float((self.kaart & b > 0).mean()), 3) for b in (1, 2, 4, 8, 16)])

    @staticmethod
    def vlak(o, doel):
        for buiten in o.outer_rings():
            p = [pix(q.lat, q.lon) for q in buiten]
            x0, y0 = max(0, int(min(a for a, _ in p))), max(0, int(min(b for _, b in p)))
            x1, y1 = min(B, int(max(a for a, _ in p)) + 2), min(H, int(max(b for _, b in p)) + 2)
            if len(p) < 3 or x1 <= x0 or y1 <= y0:
                continue
            im = Image.new('1', (x1 - x0, y1 - y0))
            d = ImageDraw.Draw(im)
            d.polygon([(a - x0, b - y0) for a, b in p], fill=1)
            for binnen in o.inner_rings(buiten):
                q = [pix(z.lat, z.lon) for z in binnen]
                if len(q) > 2:
                    d.polygon([(a - x0, b - y0) for a, b in q], fill=0)
            doel[y0:y1, x0:x1] |= np.array(im, bool)

    def langs(self, p):
        """p: punten in miljoensten van een graad. Een soort telt als minstens de helft van het stuk eraan ligt."""
        tel, n = [0] * 5, 0
        for (a, b), (c, d) in zip(p, p[1:]):
            m = math.hypot((c - a) / 1e6 * KY, (d - b) / 1e6 * KX)
            k = max(1, round(m / 20))
            for i in range(k):
                f = (i + 0.5) / k
                x, y = pix((a + f * (c - a)) / 1e6, (b + f * (d - b)) / 1e6)
                x, y = int(x), int(y)
                n += m / k
                if 0 <= x < B and 0 <= y < H:
                    v = int(self.kaart[y, x])
                    for j in range(5):
                        if v >> j & 1:
                            tel[j] += m / k
        return sum(1 << j for j in range(5) if tel[j] >= n / 2) if n else 0
