import { TransactionOrIncomeItem } from '../types/types';
import { Trip, localToday, visibleTrips } from './model';

/** UN members plus Vatican and Palestine. */
export const WORLD_SIZE = 195;

const WORLD = new Set(
  'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW VA PS'.split(
    ' '
  )
);

const add = (into: Record<string, string>, continent: string, codes: string) => {
  for (const cc of codes.split(' ')) into[cc] = continent;
};

const CONTINENT: Record<string, string> = {};
add(CONTINENT, 'Europe', 'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA UK VA XK');
add(CONTINENT, 'Asia', 'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE');
add(CONTINENT, 'Africa', 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW');
add(CONTINENT, 'North America', 'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI');
add(CONTINENT, 'South America', 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE');
add(CONTINENT, 'Oceania', 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS');
add(CONTINENT, 'Antarctica', 'AQ GS HM TF');

export interface TravelPoint {
  lat: number;
  lng: number;
  id?: string;
}

export interface TravelWorld {
  countries: string[];
  cities: string[];
  continents: string[];
  ofWorld: number;
  points: TravelPoint[];
}

/** Places from trips that have already started, not counting the home country. */
export const travelWorld = (
  raw: TransactionOrIncomeItem[],
  trips: Trip[],
  home: string | null
): TravelWorld => {
  const today = localToday();
  const known = new Set(
    visibleTrips(trips)
      .filter((trip) => trip.start <= today)
      .map((trip) => trip.id)
  );
  const countries = new Set<string>();
  const cities = new Set<string>();
  const points: TravelPoint[] = [];

  for (const trip of visibleTrips(trips)) {
    if (trip.start > today) continue;
    for (const cc of trip.countries) {
      if (cc && cc !== home) countries.add(cc);
    }
  }

  for (const item of raw) {
    if (item.type !== 'transaction' || !item.loc?.trip || !known.has(item.loc.trip)) continue;
    const { cc, city, lat, lng } = item.loc;
    if (cc && cc !== home) countries.add(cc);
    if (city) cities.add(city);
    if (lat !== undefined && lng !== undefined) points.push({ lat, lng });
  }

  const listed = [...countries].filter((cc) => WORLD.has(cc));
  const continents = [
    ...new Set([...countries].map((cc) => CONTINENT[cc]).filter(Boolean)),
  ].sort();

  return {
    countries: [...countries].sort(),
    cities: [...cities].sort(),
    continents,
    ofWorld: listed.length,
    points,
  };
};

export const continentOf = (cc: string) => CONTINENT[cc];
