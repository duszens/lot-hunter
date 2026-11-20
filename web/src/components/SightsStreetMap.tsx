/**
 * Mapa ulic z atrakcjami (MapLibre + OpenFreeMap). Osobny plik ładowany na żądanie — ten sam moduł mapy co
 * „Z lotniska do miasta”. Punkty numerowane; w planie kolor = dzień, linie = kolejność zwiedzania w danym dniu.
 */
import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(new URL(workerUrl, location.href).href);

export interface MapPoint {
  id: string;
  label: string;
  name: string;
  lat: number;
  lon: number;
  color: string;
}

export default function SightsStreetMap({ points, routes, onPick }: { points: MapPoint[]; routes: { color: string; coords: [number, number][] }[]; onPick?: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const ready = useRef(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: [points[0]?.lon ?? 0, points[0]?.lat ?? 0],
      zoom: 12,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    m.once('idle', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    m.on('load', () => {
      m.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.9 } });
      ready.current = true;
      draw();
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      ready.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource('routes') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: routes.filter((r) => r.coords.length > 1).map((r) => ({ type: 'Feature', properties: { color: r.color }, geometry: { type: 'LineString', coordinates: r.coords.map(([lat, lon]) => [lon, lat]) } })),
    });
    markers.current.forEach((x) => x.remove());
    markers.current = points.map((p) => {
      const div = document.createElement('button');
      div.type = 'button';
      div.className = 'lh-pin';
      div.style.borderColor = p.color;
      div.textContent = p.label;
      div.title = p.name;
      div.setAttribute('aria-label', `${p.label}. ${p.name}`);
      div.addEventListener('click', () => pick.current?.(p.id));
      return new maplibregl.Marker({ element: div }).setLngLat([p.lon, p.lat]).addTo(m);
    });
    if (points.length) {
      const b = new maplibregl.LngLatBounds([points[0].lon, points[0].lat], [points[0].lon, points[0].lat]);
      // widok na miasto: pomijamy odległe wycieczki (ponad 25 km od mediany), żeby nie oddalać mapy
      const lat0 = [...points].sort((a, c) => a.lat - c.lat)[points.length >> 1].lat;
      const lon0 = [...points].sort((a, c) => a.lon - c.lon)[points.length >> 1].lon;
      for (const p of points) if (Math.abs(p.lat - lat0) < 0.25 && Math.abs(p.lon - lon0) < 0.35) b.extend([p.lon, p.lat]);
      m.fitBounds(b, { padding: 50, maxZoom: 15, duration: 0 });
    }
  };

  useEffect(draw, [points, routes]);

  return <div ref={el} className="lh-map size-full" role="region" aria-label="Mapa atrakcji" />;
}
