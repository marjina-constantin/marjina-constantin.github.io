import { Map as MapLibreMap } from 'maplibre-gl';

export const STREET_STYLE = 'https://tiles.openfreemap.org/styles/dark';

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

export const basemapColors = () => {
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

const fade = (from: number, to: number) => ['interpolate', ['linear'], ['zoom'], from, 0, to, 1];

/** Recolor OpenFreeMap dark with the active theme tokens. */
export const tintBasemap = (map: MapLibreMap, streets = false) => {
  const c = basemapColors();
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
  if (!streets) {
    hideIf(map, 'place_suburb');
    hideIf(map, 'place_village');
  }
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
  label('highway_name_motorway', streets ? c.label : c.muted, streets ? 9 : 10, streets ? 11 : 12);
  label('highway_name_other', streets ? c.label : c.muted, streets ? 12 : 12, streets ? 13 : 13.5);
  if (streets) {
    paintIf(map, 'highway_name_other', 'text-halo-width', 1.4);
    paintIf(map, 'highway_minor', 'line-opacity', fade(4, 6.5));
    paintIf(map, 'highway_path', 'line-opacity', fade(4, 6.5));
  }
};
