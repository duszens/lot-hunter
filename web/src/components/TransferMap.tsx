/**
 * Mapa dojazdu z lotniska (MapLibre GL + OpenFreeMap, dane OpenStreetMap). Osobny plik — ładowany na żądanie.
 */
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatLike, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { kmBetween, type TransferMode, type TransferOption } from '../../../shared/airport-transfers';

// MapLibre 6: wątek do kafelków w osobnym pliku (adres bezwzględny — strona może być w podkatalogu)
maplibregl.setWorkerUrl(new URL(workerUrl, location.href).href);

export interface Place {
  name: string;
  lat: number;
  lon: number;
}


const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RAIL = new Set<TransferMode>(['train', 'metro', 'tram']);
type Row = { o: TransferOption; last: { km: number } | null };

export default function TransferMap({
  airport,
  center,
  rows,
  selected,
  onSelect,
  hotel,
  hotels,
  onHotel,
}: {
  airport: Place;
  center: Place;
  rows: Row[];
  selected: number;
  onSelect: (i: number) => void;
  hotel: Place | null;
  hotels: Place[];
  onHotel: (h: Place) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const fitted = useRef('');
  const labels = useRef<maplibregl.Marker[]>([]);
  // aktualne funkcje dla zdarzeń mapy (rejestrowanych raz)
  const handlers = useRef({ onSelect, onHotel, hotels });
  handlers.current = { onSelect, onHotel, hotels };

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: [airport.lon, airport.lat],
      zoom: 10,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // atrybucja zwinięta do ikonki „i” (rozwinięta zasłaniała mapę na telefonie)
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    m.once('idle', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    m.on('load', () => {
      const [magenta, muted, cyan, ink, panel] = [css('--magenta'), css('--muted'), css('--cyan'), css('--ink'), css('--panel')];
      const empty = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
      m.addSource('routes', { type: 'geojson', data: empty });
      m.addSource('points', { type: 'geojson', data: empty });
      m.addLayer({
        id: 'route-rail',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], false], ['==', ['get', 'rail'], true]],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': muted, 'line-width': 2.5, 'line-opacity': 0.85 },
      });
      m.addLayer({
        id: 'route-road',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], false], ['==', ['get', 'rail'], false]],
        paint: { 'line-color': muted, 'line-width': 2.5, 'line-opacity': 0.85, 'line-dasharray': [2, 2] },
      });
      m.addLayer({
        id: 'route-last',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'last'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': magenta, 'line-width': 3, 'line-dasharray': [0.5, 2] },
      });
      m.addLayer({
        id: 'route-sel',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], true], ['!=', ['get', 'kind'], 'last']],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': magenta, 'line-width': 4.5 },
      });
      // szerokie, niewidoczne linie — łatwiej kliknąć
      m.addLayer({
        id: 'route-hit',
        type: 'line',
        source: 'routes',
        filter: ['!=', ['get', 'kind'], 'last'],
        paint: { 'line-color': '#000', 'line-width': 14, 'line-opacity': 0 },
      });
      m.addLayer({
        id: 'points',
        type: 'circle',
        source: 'points',
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'airport', 8, 'hotel-sel', 8, 'hotel', 6, 'stop-sel', 6, 'center', 5, 4],
          'circle-color': ['match', ['get', 'kind'], 'airport', cyan, 'center', ink, panel],
          'circle-stroke-color': ['match', ['get', 'kind'], 'airport', cyan, 'hotel-sel', magenta, 'stop-sel', magenta, 'hotel', ink, 'center', ink, muted],
          'circle-stroke-width': 2.5,
        },
      });
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'lh-tip', offset: 10 });
      for (const layer of ['points', 'route-hit']) {
        m.on('mousemove', layer, (e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (!f) return;
          m.getCanvas().style.cursor = f.properties.kind === 'hotel' || f.properties.kind === 'hotel-sel' || layer === 'route-hit' ? 'pointer' : '';
          tip.setLngLat(e.lngLat).setText(String(f.properties.name)).addTo(m);
        });
        m.on('mouseleave', layer, () => {
          m.getCanvas().style.cursor = '';
          tip.remove();
        });
      }
      m.on('click', 'route-hit', (e: MapLayerMouseEvent) => {
        const i = e.features?.[0]?.properties.i;
        if (i != null) handlers.current.onSelect(Number(i));
      });
      m.on('click', 'points', (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f || !String(f.properties.kind).startsWith('hotel')) return;
        const h = handlers.current.hotels.find((x) => x.name === f.properties.name);
        if (h) handlers.current.onHotel(h);
      });
      setReady(true);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // mapa tworzona raz na lotnisko
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [airport.name]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const pt = (p: { lat: number; lon: number }): [number, number] => [p.lon, p.lat];
    const features: GeoJSON.Feature[] = [];
    const points: GeoJSON.Feature[] = [];
    const bounds = new maplibregl.LngLatBounds(pt(airport), pt(airport));
    const target = hotel ?? center;
    bounds.extend(pt(target));
    // widok: lotnisko, cel, wybrany dojazd i przystanki blisko celu (dalekie miasta, np. Mediolan z Bergamo — tylko gdy wybrane)
    const near = (p: { lat: number; lon: number }) => kmBetween(p.lat, p.lon, target.lat, target.lon) < 20;
    rows.forEach((r, i) => {
      const sel = i === selected;
      const end = r.o.mode === 'taxi' && hotel ? hotel : r.o;
      features.push({
        type: 'Feature',
        properties: { i, sel, rail: RAIL.has(r.o.mode), kind: 'route', name: `${r.o.name} → ${r.o.to}` },
        geometry: { type: 'LineString', coordinates: [pt(airport), pt(end)] },
      });
      if (sel || near(end)) bounds.extend(pt(end));
      if (r.o.mode !== 'taxi') {
        points.push({ type: 'Feature', properties: { kind: sel ? 'stop-sel' : 'stop', name: r.o.to }, geometry: { type: 'Point', coordinates: pt(r.o) } });
      }
      if (sel && hotel && r.last) {
        features.push({
          type: 'Feature',
          properties: { i, sel: true, rail: false, kind: 'last', name: 'do hotelu' },
          geometry: { type: 'LineString', coordinates: [pt(r.o), pt(hotel)] },
        });
      }
    });
    points.push({ type: 'Feature', properties: { kind: 'center', name: center.name }, geometry: { type: 'Point', coordinates: pt(center) } });
    for (const h of hotels) {
      points.push({
        type: 'Feature',
        properties: { kind: hotel?.name === h.name ? 'hotel-sel' : 'hotel', name: h.name },
        geometry: { type: 'Point', coordinates: pt(h) },
      });
      if (near(h)) bounds.extend(pt(h));
    }
    points.push({ type: 'Feature', properties: { kind: 'airport', name: airport.name }, geometry: { type: 'Point', coordinates: pt(airport) } });
    (m.getSource('routes') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    (m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: points });

    // stałe podpisy: lotnisko i wybrany hotel
    labels.current.forEach((x) => x.remove());
    const label = (text: string, at: Place, cls: string) => {
      const div = document.createElement('div');
      div.className = `lh-label ${cls}`;
      div.textContent = text;
      return new maplibregl.Marker({ element: div, anchor: 'bottom', offset: [0, -12] }).setLngLat(pt(at) as LngLatLike).addTo(m);
    };
    labels.current = [label(`✈ ${airport.name}`, airport, 'lh-label-airport'), ...(hotel ? [label(hotel.name, hotel, 'lh-label-hotel')] : [])];

    // widok dopasowany tylko przy zmianie celu (nie przy każdym wyborze opcji)
    const key = `${airport.name}|${hotel?.name ?? ''}|${hotels.length}|${selected}`;
    if (fitted.current !== key) {
      const first = fitted.current === '';
      fitted.current = key;
      m.fitBounds(bounds, { padding: { top: 60, bottom: 40, left: 110, right: 110 }, maxZoom: 15, duration: first ? 0 : 600 });
    }
  }, [ready, airport, center, rows, selected, hotel, hotels]);

  return <div ref={el} className="lh-map size-full" role="region" aria-label="Mapa dojazdu z lotniska" />;
}
