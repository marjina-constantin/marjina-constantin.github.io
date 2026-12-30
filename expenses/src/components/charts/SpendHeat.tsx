import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { countryName } from '../../location/geo';
import { TransactionOrIncomeItem } from '../../types/types';

const STYLE = 'https://tiles.openfreemap.org/styles/dark';

const token = (name: string, fallback: string) =>
  getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;

const rgbOf = (value: string): [number, number, number] => {
  const hex = value.replace('#', '');
  if (hex.length === 6 && /^[0-9a-f]+$/i.test(hex)) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const m = value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [12, 20, 36];
};

const rgba = (value: string, alpha: number) => {
  const [r, g, b] = rgbOf(value);
  return `rgba(${r},${g},${b},${alpha})`;
};

const mix = (value: string, toward: [number, number, number], amount: number) => {
  const [r, g, b] = rgbOf(value);
  return `rgb(${Math.round(r + (toward[0] - r) * amount)},${Math.round(g + (toward[1] - g) * amount)},${Math.round(
    b + (toward[2] - b) * amount
  )})`;
};

const appColors = () => {
  const accent = token('--accent-color', '#38d9df');
  const bg = token('--bg-color', '#0c1424');
  return {
    accent,
    bg,
    land: mix(bg, [255, 255, 255], 0.09),
    water: mix(bg, [0, 0, 0], 0.28),
    building: mix(bg, [255, 255, 255], 0.16),
    road: rgba(accent, 0.18),
    roadMajor: rgba(accent, 0.32),
    roadCasing: rgba(accent, 0.08),
    label: token('--text-secondary', 'rgba(255,255,255,0.60)'),
    muted: token('--text-muted', 'rgba(255,255,255,0.42)'),
    halo: rgba(bg, 0.92),
    heat: [
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0,0,0,0)',
      0.12,
      rgba(accent, 0.28),
      0.35,
      rgba(accent, 0.5),
      0.62,
      rgba(accent, 0.78),
      1,
      mix(accent, [255, 255, 255], 0.22),
    ] as never,
  };
};

const paintIf = (map: MapLibreMap, id: string, prop: string, value: unknown) => {
  if (!map.getLayer(id)) return;
  try {
    map.setPaintProperty(id, prop, value as never);
  } catch {
    // Layer exists but does not take this paint property.
  }
};

const hideIf = (map: MapLibreMap, id: string) => {
  if (!map.getLayer(id)) return;
  try {
    map.setLayoutProperty(id, 'visibility', 'none');
  } catch {
    // Ignore missing layout.
  }
};

/** Recolor OpenFreeMap dark with the active theme tokens. */
const tintBasemap = (map: MapLibreMap) => {
  const c = appColors();
  paintIf(map, 'background', 'background-color', c.bg);
  paintIf(map, 'water', 'fill-color', c.water);
  paintIf(map, 'waterway', 'line-color', c.water);
  [
    'landuse_residential',
    'landcover_wood',
    'landuse_park',
    'landcover_ice_shelf',
    'landcover_glacier',
    'aeroway-area',
    'road_area_pier',
  ].forEach((id) => {
    paintIf(map, id, 'fill-color', c.land);
    paintIf(map, id, 'fill-opacity', 0.92);
  });
  paintIf(map, 'building', 'fill-color', c.building);
  paintIf(map, 'building', 'fill-opacity', 0.55);
  const fade = (from: number, to: number) => ['interpolate', ['linear'], ['zoom'], from, 0, to, 1];
  ['highway_path', 'highway_minor', 'highway_major_subtle', 'highway_motorway_subtle', 'road_pier'].forEach((id) => {
    paintIf(map, id, 'line-color', c.road);
    paintIf(map, id, 'line-opacity', fade(5.5, 8));
  });
  ['highway_major_inner', 'highway_motorway_inner', 'aeroway-runway', 'aeroway-taxiway'].forEach((id) => {
    paintIf(map, id, 'line-color', c.roadMajor);
    paintIf(map, id, 'line-opacity', fade(4.5, 7));
  });
  ['highway_major_casing', 'highway_motorway_casing', 'aeroway-runway-casing'].forEach((id) => {
    paintIf(map, id, 'line-color', c.roadCasing);
    paintIf(map, id, 'line-opacity', fade(4.5, 7));
  });
  [
    'railway',
    'railway_minor',
    'railway_transit',
    'railway_dashline',
    'railway_minor_dashline',
    'railway_transit_dashline',
  ].forEach((id) => {
    paintIf(map, id, 'line-color', c.road);
    paintIf(map, id, 'line-opacity', fade(7, 9));
  });
  paintIf(map, 'boundary_state', 'line-color', 'rgba(255,255,255,0.06)');
  paintIf(map, 'boundary_state', 'line-opacity', fade(5, 7));
  ['boundary_country_z0-4', 'boundary_country_z5-'].forEach((id) =>
    paintIf(map, id, 'line-color', 'rgba(255,255,255,0.10)')
  );
  hideIf(map, 'road_oneway');
  hideIf(map, 'road_oneway_opposite');
  hideIf(map, 'place_other');
  hideIf(map, 'place_suburb');
  hideIf(map, 'place_village');
  hideIf(map, 'place_state');
  const label = (id: string, color: string, from: number, to: number) => {
    paintIf(map, id, 'text-color', color);
    paintIf(map, id, 'text-halo-color', c.halo);
    paintIf(map, id, 'text-halo-width', 1.1);
    paintIf(map, id, 'text-opacity', fade(from, to));
  };
  hideIf(map, 'place_country_major');
  hideIf(map, 'place_country_minor');
  hideIf(map, 'place_country_other');
  ['place_city_large', 'place_city'].forEach((id) => label(id, c.label, 6.2, 7.5));
  label('place_town', c.label, 8, 9.5);
  label('water_name', c.muted, 6.5, 8);
  label('highway_name_motorway', c.muted, 10, 12);
  label('highway_name_other', c.muted, 12, 13.5);
};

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
    if (!cc || item.loc?.lat == null || item.loc?.lng == null) continue;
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
      const colors = appColors();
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
      style: STYLE,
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
