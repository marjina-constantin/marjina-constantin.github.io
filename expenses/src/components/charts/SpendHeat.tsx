import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { STREET_STYLE, basemapColors, tintBasemap } from '../../location/basemap';
import { countryName } from '../../location/geo';
import { TransactionOrIncomeItem } from '../../types/types';

const asHeat = (items: TransactionOrIncomeItem[]) => ({
  type: 'FeatureCollection' as const,
  features: items.map((item) => ({
    type: 'Feature' as const,
    properties: { w: Math.min(8, Math.log10(Math.abs(Number(item.sum)) + 1) * 2.4) },
    geometry: { type: 'Point' as const, coordinates: [item.loc!.lng as number, item.loc!.lat as number] },
  })),
});

/** One label per visited country, sitting on the spend rather than the geographic center. */
const asNames = (items: TransactionOrIncomeItem[]) => {
  const byCc = new Map<string, { lat: number; lng: number; n: number }>();
  for (const item of items) {
    const cc = item.loc?.cc;
    if (!cc || !Number.isFinite(item.loc?.lat) || !Number.isFinite(item.loc?.lng)) continue;
    const sum = byCc.get(cc) || { lat: 0, lng: 0, n: 0 };
    sum.lat += item.loc.lat;
    sum.lng += item.loc.lng;
    sum.n += 1;
    byCc.set(cc, sum);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [...byCc].map(([cc, sum]) => ({
      type: 'Feature' as const,
      properties: { name: countryName(cc) },
      geometry: { type: 'Point' as const, coordinates: [sum.lng / sum.n, sum.lat / sum.n] },
    })),
  };
};

/** Street heat of every expense with GPS. MapLibre is loaded only with this chart. */
const SpendHeat = ({ items }: { items: TransactionOrIncomeItem[] }) => {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const itemsRef = useRef(items);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const pinKey = items.map((item) => `${item.id},${item.loc!.lat},${item.loc!.lng},${item.sum}`).join('|');
  itemsRef.current = items;

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    const first = itemsRef.current;

    const paint = (created: MapLibreMap, list: TransactionOrIncomeItem[]) => {
      const heat = asHeat(list);
      const names = asNames(list);
      const heatSource = created.getSource('heat') as GeoJSONSource | undefined;
      const nameSource = created.getSource('names') as GeoJSONSource | undefined;
      if (heatSource) heatSource.setData(heat);
      if (nameSource) nameSource.setData(names);
      if (heatSource) return;
      const colors = basemapColors();
      let font = ['Noto Sans Regular'];
      try {
        font = (created.getLayoutProperty('place_city', 'text-font') as string[]) || font;
      } catch {
        // OpenFreeMap font list is used when the city layer is present.
      }
      created.addSource('heat', { type: 'geojson', data: heat });
      created.addSource('names', { type: 'geojson', data: names });
      created.addLayer({
        id: 'glow',
        type: 'heatmap',
        source: 'heat',
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0.4, 8, 0.9],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.55, 5, 0.95, 12, 1.35],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 16, 4, 26, 9, 38, 14, 50],
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 12, 0.65, 15, 0.35],
          'heatmap-color': colors.heat,
        },
      });
      created.addLayer({
        id: 'pins',
        type: 'circle',
        source: 'heat',
        minzoom: 11,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.2, 15, 5],
          'circle-color': colors.accent,
          'circle-stroke-width': 1.4,
          'circle-stroke-color': colors.bg,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 13, 0.9],
        },
      });
      created.addLayer({
        id: 'visited',
        type: 'symbol',
        source: 'names',
        maxzoom: 6.5,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': font,
          'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 5, 12],
          'text-anchor': 'top',
          'text-offset': [0, 1.35],
          'text-padding': 6,
          'text-max-width': 8,
          'text-optional': true,
        },
        paint: {
          'text-color': colors.muted,
          'text-halo-color': colors.halo,
          'text-halo-width': 1.2,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.8, 1, 6.5, 0],
        },
      });
    };

    map = new maplibregl.Map({
      container: node,
      style: STREET_STYLE,
      center: [first[0].loc!.lng as number, first[0].loc!.lat as number],
      zoom: 2.2,
      fadeDuration: 0,
      attributionControl: false,
      canvasContextAttributes: { antialias: false },
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75),
      maxPitch: 0,
    });
    mapRef.current = map;
    map.on('load', () => {
      if (cancelled || !map) return;
      tintBasemap(map);
      const list = itemsRef.current;
      paint(map, list);
      const bounds = new maplibregl.LngLatBounds();
      list.forEach((item) => bounds.extend([item.loc!.lng as number, item.loc!.lat as number]));
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: 56, maxZoom: 11, duration: 900, bearing: 0, pitch: 0 });
      }
      setReady(true);
    });
    map.on('error', () => {
      if (!cancelled && map && !map.isStyleLoaded()) {
        setError("Couldn't load the street map. Check your connection.");
      }
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource('heat')) return;
    (map.getSource('heat') as GeoJSONSource).setData(asHeat(items));
    (map.getSource('names') as GeoJSONSource | undefined)?.setData(asNames(items));
  }, [pinKey, items]);

  return (
    <div className={`trip-map trip-map--heat${ready ? ' is-ready' : ''}`}>
      <div className="trip-map__stage">
        <div ref={host} className="trip-map__canvas" />
        <div className="trip-map__veil" aria-hidden />
      </div>
      {error && <p className="trip-map__error">{error}</p>}
    </div>
  );
};

export default SpendHeat;
