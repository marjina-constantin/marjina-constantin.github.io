// Country and city from coordinates, worked out on the device.
// Borders: Natural Earth (world-atlas 50m). Cities: GeoNames cities5000, CC BY 4.0.

const GEO_URL = `${import.meta.env.BASE_URL}geo/`;
const MAX_CITY_KM = 50;

const COUNTRY_CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(
    ' '
  );

const regionNames =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

export const countryName = (cc: string): string => regionNames?.of(cc) ?? cc;

export const countryOptions = () =>
  COUNTRY_CODES.map((cc) => ({ cc, name: countryName(cc) })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

export interface City {
  name: string;
  lat: number;
  lng: number;
  /** Rough city radius, from its population. */
  km: number;
}

type Ring = [number, number][];

interface Shape {
  cc: string;
  box: [number, number, number, number];
  rings: Ring[];
}

interface BordersFile {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  /** Country code -> polygons -> rings -> arc indexes (TopoJSON). */
  countries: Record<string, number[][][]>;
}

/** Downloads once and shares the result. A failed download is tried again next time. */
const once = <T>(load: () => Promise<T>) => {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= load().catch((error) => {
      pending = null;
      throw error;
    });
    return pending;
  };
};

const download = async (file: string): Promise<Response> => {
  const response = await fetch(GEO_URL + file);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
};

const loadShapes = once(async (): Promise<Shape[]> => {
  const file: BordersFile = await (await download('countries-v1.json')).json();
  const { scale, translate } = file.transform;
  const arcs = file.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]): [number, number] => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
  // A negative index means the arc is walked backwards.
  const toRing = (indexes: number[]): Ring =>
    indexes.flatMap((index) => (index >= 0 ? arcs[index] : [...arcs[~index]].reverse()));

  return Object.entries(file.countries).flatMap(([cc, polygons]) =>
    polygons.map((polygon): Shape => {
      const rings = polygon.map(toRing);
      const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [lng, lat] of rings[0]) {
        box[0] = Math.min(box[0], lng);
        box[1] = Math.min(box[1], lat);
        box[2] = Math.max(box[2], lng);
        box[3] = Math.max(box[3], lat);
      }
      return { cc, box, rings };
    })
  );
});

const simplifyRing = (ring: Ring): Ring => {
  const step = ring.length > 80 ? 4 : ring.length > 24 ? 2 : 1;
  if (step === 1) return ring;
  const out: Ring = [];
  for (let i = 0; i < ring.length - 1; i += step) out.push(ring[i]);
  const [lng, lat] = ring[0];
  const last = out[out.length - 1];
  if (!last || last[0] !== lng || last[1] !== lat) out.push([lng, lat]);
  return out;
};

/** One MultiPolygon per country, for the trip maps. Coarser than the geocoder rings. */
export const countryPolygons = async (): Promise<{ cc: string; polygons: Ring[][] }[]> => {
  const grouped = new Map<string, Ring[][]>();
  for (const shape of await loadShapes()) {
    if (!grouped.has(shape.cc)) grouped.set(shape.cc, []);
    grouped.get(shape.cc)!.push(shape.rings.map(simplifyRing));
  }
  return [...grouped].map(([cc, polygons]) => ({ cc, polygons }));
};

const loadCityText = once(async () => (await download('cities-v1.txt')).text());

const parseCities = (block: string): City[] =>
  block
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, lat, lng, size] = line.split('\t');
      return { name, lat: Number(lat) / 1000, lng: Number(lng) / 1000, km: Number(size) / 10 };
    });

/** Biggest city first. */
export const citiesOf = async (cc: string): Promise<City[]> => {
  const text = await loadCityText();
  const header = `#${cc}\n`;
  const start = text.indexOf(header);
  if (start < 0) return [];
  const from = start + header.length;
  return parseCities(text.slice(from, text.indexOf('\n#', from)));
};

const isInside = ({ box, rings }: Shape, lat: number, lng: number) => {
  if (lng < box[0] || lng > box[2] || lat < box[1] || lat > box[3]) return false;
  let inside = false;
  for (const ring of rings) {
    let [px, py] = ring[ring.length - 1];
    for (const [x, y] of ring) {
      if (y > lat !== py > lat && lng < ((px - x) * (lat - y)) / (py - y) + x) inside = !inside;
      px = x;
      py = y;
    }
  }
  return inside;
};

/** Nearest city, where a big one reaches further than the village next to it. */
const nearestCity = (cities: City[], lat: number, lng: number): City | undefined => {
  const shrink = Math.cos((lat * Math.PI) / 180);
  let best: City | undefined;
  let bestScore = Infinity;
  for (const city of cities) {
    const distance = 111.2 * Math.hypot(city.lat - lat, (city.lng - lng) * shrink);
    const score = distance / (city.km + 2);
    if (distance <= MAX_CITY_KM && score < bestScore) {
      best = city;
      bestScore = score;
    }
  }
  return best;
};

export const resolvePlace = async (
  lat: number,
  lng: number
): Promise<{ cc?: string; city?: string }> => {
  const shapes = await loadShapes();
  const cc = shapes.find((shape) => isInside(shape, lat, lng))?.cc;
  if (cc) {
    return { cc, city: nearestCity(await citiesOf(cc), lat, lng)?.name };
  }
  // Coast or small island outside the simplified borders: the nearest city also tells the country.
  let best: { cc: string; city: City } | undefined;
  for (const block of (await loadCityText()).slice(1).split('\n#')) {
    const city = nearestCity(parseCities(block.slice(3)), lat, lng);
    if (city && (!best || nearestCity([best.city, city], lat, lng) === city)) {
      best = { cc: block.slice(0, 2), city };
    }
  }
  return best ? { cc: best.cc, city: best.city.name } : {};
};
