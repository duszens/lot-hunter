/**
 * Generuje web/src/assets/basemap.json: kontury krajów (Natural Earth 1:50m z pakietu world-atlas)
 * przycięte do obszaru lotów z Polski i z zaokrąglonymi współrzędnymi, żeby plik był mały.
 * Uruchom po zmianie zasięgu: `node web/scripts/build-basemap.mjs`
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoArea } from 'd3-geo';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const world = feature(topo, topo.objects.countries);

// obszar z dużym zapasem: mapa dopasowuje się do kierunków (od Islandii i Kanarów po Zatokę Perską),
// a na szerokim lub wysokim ekranie pokazuje więcej niż sam ich zasięg
const BOX = { w: -55, e: 95, s: -25, n: 78 };
const inBox = ([x, y]) => x >= BOX.w - 12 && x <= BOX.e + 12 && y >= BOX.s - 8 && y <= BOX.n + 6;
const MIN_STEP = 0.08; // ~8 km: niewidoczne przy całej mapie, akceptowalne po przybliżeniu
const FAR_STEP = 0.3;
const round = (c) => [Math.round(c[0] * 100) / 100, Math.round(c[1] * 100) / 100];

// przycięcie pierścienia do prostokąta (Sutherland–Hodgman)
const CLIP = { w: BOX.w - 10, e: BOX.e + 10, s: BOX.s - 10, n: BOX.n + 6 };
function clipRing(ring) {
  const edges = [
    [(p) => p[0] >= CLIP.w, (a, b) => cut(a, b, 0, CLIP.w)],
    [(p) => p[0] <= CLIP.e, (a, b) => cut(a, b, 0, CLIP.e)],
    [(p) => p[1] >= CLIP.s, (a, b) => cut(a, b, 1, CLIP.s)],
    [(p) => p[1] <= CLIP.n, (a, b) => cut(a, b, 1, CLIP.n)],
  ];
  let pts = ring.slice(0, -1);
  for (const [inside, inter] of edges) {
    const res = [];
    pts.forEach((cur, i) => {
      const prev = pts[(i + pts.length - 1) % pts.length];
      if (inside(cur)) {
        if (!inside(prev)) res.push(inter(prev, cur));
        res.push(cur);
      } else if (inside(prev)) res.push(inter(prev, cur));
    });
    pts = res;
    if (!pts.length) return [];
  }
  return [...pts, pts[0]];
}
function cut(a, b, axis, v) {
  const t = (v - a[axis]) / (b[axis] - a[axis]);
  return axis === 0 ? [v, a[1] + t * (b[1] - a[1])] : [a[0] + t * (b[0] - a[0]), v];
}

const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

const features = [];
for (const f of world.features) {
  const kept = polygons(f.geometry)
    .map((poly) => poly.map(clipRing).filter((r) => r.length >= 4))
    .filter((poly) => poly.length && poly[0].some(inBox))
    .map((poly) =>
      poly.map((ring) => {
        // uproszczenie: pomiń punkty bliżej niż ~8 km od poprzedniego (pierwszy i ostatni zostają)
        const out = [];
        ring.forEach((c, i) => {
          const p = round(c);
          const last = out[out.length - 1];
          // poza Europą i Morzem Śródziemnym (zawsze w małej skali) upraszczamy mocniej
          const step = p[1] < 27 || p[0] > 48 || p[0] < -30 ? FAR_STEP : MIN_STEP;
          const far = !last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= step;
          if (far || i === ring.length - 1) out.push(p);
        });
        return out;
      }),
    )
    .filter((poly) => poly[0].length >= 4)
    // wielokąt o polu > półkuli ma odwróconą orientację po przycięciu (d3 narysowałby "wszystko poza nim")
    .filter((poly) => geoArea({ type: 'Polygon', coordinates: poly }) < 2 * Math.PI);
  if (!kept.length) continue;
  features.push({
    type: 'Feature',
    id: f.id,
    properties: { name: f.properties.name },
    geometry: { type: 'MultiPolygon', coordinates: kept },
  });
}

const out = new URL('../src/assets/basemap.json', import.meta.url);
const json = JSON.stringify({ type: 'FeatureCollection', features });
writeFileSync(out, json);
console.log(`basemap.json: ${features.length} krajów, ${Math.round(json.length / 1024)} KB`);
