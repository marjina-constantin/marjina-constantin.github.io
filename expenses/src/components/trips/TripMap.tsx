import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { GeoJSONSource, Map as MapLibreMap, SkySpecification, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { countryPolygons } from '../../location/geo';
import { TravelPoint } from '../../trips/world';

export type MapMode = 'globe' | 'map';

interface TripMapProps {
  countries: string[];
  points: TravelPoint[];
  /** Connect the points in the given order. */
  route?: boolean;
  modes?: MapMode[];
  compact?: boolean;
}

const MODES: { id: MapMode; label: string }[] = [
  { id: 'globe', label: 'Globe' },
  { id: 'map', label: 'Map' },
];
const GLOBE_SKY: SkySpecification = {
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
};

const accentOf = () =>
  getComputedStyle(document.body).getPropertyValue('--accent-color').trim() || '#a78bfa';

const asGeo = (polygons: { cc: string; polygons: [number, number][][][] }[]) => ({
  type: 'FeatureCollection' as const,
  features: polygons.map(({ cc, polygons: rings }) => ({
    type: 'Feature' as const,
    id: cc,
    properties: { cc },
    geometry: { type: 'MultiPolygon' as const, coordinates: rings },
  })),
});

const asPoints = (points: TravelPoint[]) => ({
  type: 'FeatureCollection' as const,
  features: points.map((point, index) => ({
    type: 'Feature' as const,
    properties: { i: index },
    geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
  })),
});

const localStyle = (accent: string, data: ReturnType<typeof asGeo>): StyleSpecification => ({
  version: 8,
  sources: {
    countries: { type: 'geojson', data, promoteId: 'cc', tolerance: 1.6, buffer: 16 },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0c1424' } },
    {
      id: 'land',
      type: 'fill',
      source: 'countries',
      paint: {
        'fill-color': [
          'case',
          ['boolean', ['feature-state', 'visited'], false],
          accent,
          'rgba(255,255,255,0.08)',
        ],
        'fill-opacity': ['case', ['boolean', ['feature-state', 'visited'], false], 0.85, 1],
      },
    },
    {
      id: 'border',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': 'rgba(255,255,255,0.16)', 'line-width': 0.45 },
    },
  ],
});

const countryBounds = new Map<string, maplibregl.LngLatBoundsLike>();

let geoWait: Promise<ReturnType<typeof asGeo>> | null = null;
const loadGeo = () => {
  geoWait ??= countryPolygons()
    .then((polygons) => {
      const geo = asGeo(polygons);
      for (const { cc, polygons: rings } of polygons) {
        const bounds = new maplibregl.LngLatBounds();
        for (const polygon of rings) {
          for (const ring of polygon) {
            for (const [lng, lat] of ring) bounds.extend([lng, lat]);
          }
        }
        if (!bounds.isEmpty()) countryBounds.set(cc, bounds);
      }
      return geo;
    })
    .catch((error) => {
      geoWait = null;
      throw error;
    });
  return geoWait;
};

const waitVisible = (node: Element) =>
  new Promise<void>((resolve) => {
    const view = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          view.disconnect();
          resolve();
        }
      },
      { rootMargin: '120px' }
    );
    view.observe(node);
  });

const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

type GeoData = Parameters<GeoJSONSource['setData']>[0];

const putSource = (map: MapLibreMap, id: string, data: GeoData) => {
  const source = map.getSource(id) as GeoJSONSource | undefined;
  if (source) source.setData(data);
  else map.addSource(id, { type: 'geojson', data });
};

const putLayer = (map: MapLibreMap, layer: Parameters<MapLibreMap['addLayer']>[0]) => {
  if ('id' in layer && map.getLayer(layer.id)) return;
  map.addLayer(layer);
};

const drop = (map: MapLibreMap, id: string) => {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
};

const visitedByMap = new WeakMap<MapLibreMap, string[]>();

const markVisited = (map: MapLibreMap, codes: string[]) => {
  if (!map.getSource('countries')) return;
  const next = new Set(codes);
  for (const cc of visitedByMap.get(map) || []) {
    if (!next.has(cc)) map.setFeatureState({ source: 'countries', id: cc }, { visited: false });
  }
  for (const cc of codes) {
    map.setFeatureState({ source: 'countries', id: cc }, { visited: true });
  }
  visitedByMap.set(map, codes);
};

const fitPlaces = (map: MapLibreMap, points: TravelPoint[], countries: string[], duration: number) => {
  const bounds = new maplibregl.LngLatBounds();
  for (const cc of countries) {
    const box = countryBounds.get(cc);
    if (box) bounds.extend(box);
  }
  points.forEach((point) => bounds.extend([point.lng, point.lat]));
  if (bounds.isEmpty() && points.length === 1) {
    const { lat, lng } = points[0];
    bounds.extend([lng - 6, lat - 4]);
    bounds.extend([lng + 6, lat + 4]);
  }
  if (bounds.isEmpty()) return;
  map.fitBounds(bounds, {
    padding: 28,
    maxZoom: countries.length > 1 || points.length <= 1 ? 4 : 5.2,
    bearing: 0,
    pitch: 0,
    duration,
  });
};

const paintPlaces = (
  map: MapLibreMap,
  points: TravelPoint[],
  route: boolean,
  accent: string,
  countries: string[]
) => {
  markVisited(map, countries);
  putSource(map, 'points', asPoints(points));
  putLayer(map, {
    id: 'dots',
    type: 'circle',
    source: 'points',
    paint: {
      'circle-radius': 4.5,
      'circle-color': accent,
      'circle-stroke-width': 1.2,
      'circle-stroke-color': '#0c1424',
    },
  });
  if (route && points.length > 1) {
    putSource(map, 'route', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: points.map((point) => [point.lng, point.lat]) },
    });
    putLayer(map, {
      id: 'route',
      type: 'line',
      source: 'route',
      paint: { 'line-color': accent, 'line-width': 2.5, 'line-opacity': 0.85 },
    });
  } else {
    drop(map, 'route');
  }
};

const lookAt = (
  map: MapLibreMap,
  mode: MapMode,
  points: TravelPoint[],
  countries: string[],
  first: boolean
) => {
  map.stop();
  if (mode === 'globe') {
    map.setProjection({ type: 'globe' });
    map.setSky(GLOBE_SKY);
    if (first) {
      map.jumpTo({ center: [20, 16], zoom: 0.28, bearing: -22, pitch: 0 });
      map.easeTo({ center: [20, 20], zoom: 0.85, bearing: 0, duration: 1200, easing: (t) => 1 - (1 - t) ** 3 });
    } else {
      map.easeTo({ center: [20, 20], zoom: 0.85, bearing: 0, pitch: 0, duration: 700 });
    }
    return;
  }
  map.setProjection({ type: 'mercator' });
  map.setSky({ 'atmosphere-blend': 0 });
  fitPlaces(map, points, countries, first ? 900 : 500);
};

/** Globe or flat countries. One MapLibre instance. */
const TripMap = ({
  countries,
  points,
  route = false,
  modes = ['globe', 'map'],
  compact = false,
}: TripMapProps) => {
  const host = useRef<HTMLDivElement>(null);
  const showRef = useRef<((move: boolean) => void) | null>(null);
  const modeRef = useRef<MapMode>(modes[0]);
  const propsRef = useRef({ countries, points, route, compact });
  const [mode, setMode] = useState<MapMode>(modes[0]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  modeRef.current = mode;
  propsRef.current = { countries, points, route, compact };

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;

    const start = async () => {
      await waitVisible(node);
      if (cancelled) return;
      await afterPaint();
      if (cancelled) return;
      let geo: ReturnType<typeof asGeo>;
      try {
        geo = await loadGeo();
      } catch {
        if (!cancelled) setError("Couldn't load the country borders.");
        return;
      }
      if (cancelled || !host.current) return;

      const firstMode = modeRef.current;
      let intro = true;
      const created = new maplibregl.Map({
        container: host.current,
        style: localStyle(accentOf(), geo),
        center: [20, 20],
        zoom: firstMode === 'globe' ? 0.28 : 1.4,
        fadeDuration: 0,
        renderWorldCopies: false,
        validateStyle: false,
        attributionControl: { compact: true },
        canvasContextAttributes: { antialias: false },
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75),
      });
      map = created;

      const show = (move: boolean) => {
        const { points: pins, route: line, countries: codes } = propsRef.current;
        paintPlaces(created, pins, line, accentOf(), codes);
        if (move) {
          lookAt(created, modeRef.current, pins, codes, intro);
          intro = false;
        }
      };
      showRef.current = show;

      created.on('style.load', () => {
        show(true);
        setReady(true);
      });
    };

    start();
    return () => {
      cancelled = true;
      showRef.current = null;
      map?.remove();
    };
  }, []);

  const countryKey = countries.join(',');
  const pinKey = points.map((point) => `${point.id ?? ''}:${point.lat},${point.lng}`).join('|');

  useEffect(() => {
    if (!showRef.current) return;
    setError('');
    showRef.current(true);
  }, [mode]);

  useEffect(() => {
    showRef.current?.(compact);
  }, [countryKey, pinKey, route, compact]);

  return (
    <div className={`trip-map${compact ? ' trip-map--compact' : ''}${ready ? ' is-ready' : ''}`}>
      {modes.length > 1 && (
        <div
          className="budget-segment trip-map__modes"
          role="group"
          aria-label="Map type"
          style={{ '--count': modes.length, '--index': Math.max(0, modes.indexOf(mode)) } as React.CSSProperties}
        >
          <span className="budget-segment__thumb" aria-hidden />
          {modes.map((id) => (
            <button
              key={id}
              type="button"
              className={mode === id ? 'is-on' : ''}
              onClick={() => setMode(id)}
            >
              {MODES.find((entry) => entry.id === id)?.label}
            </button>
          ))}
        </div>
      )}
      <div className="trip-map__stage">
        <div ref={host} className="trip-map__canvas" />
        <div className="trip-map__veil" aria-hidden />
      </div>
      {error && <p className="trip-map__error">{error}</p>}
    </div>
  );
};

export default TripMap;
