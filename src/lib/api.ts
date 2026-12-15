import type { TransitLine } from "../data/lines";

/**
 * What the server's /api answers, shared by the server that builds it and
 * the screens that show it.
 */

/** The weather drawings: what the sky looks like, not the WMO code itself. */
export type SkyKind =
  | "sun"
  | "moon"
  | "part"
  | "cloud"
  | "fog"
  | "rain"
  | "snow"
  | "storm";

/** Words the server writes, in each of the site's languages. */
export interface Localized {
  en: string;
  fr: string;
}

export interface WeatherReport {
  /** When Open-Meteo's current values are from, as an ISO time in Paris. */
  updatedAt: string;
  now: {
    temp: number;
    feelsLike: number;
    sky: SkyKind;
    label: Localized;
    uv: number;
    windKmh: number;
    gustsKmh: number;
    /** Where the wind blows from, in degrees: 0 is north, 90 east. */
    windFrom: number;
    humidity: number;
    dewPoint: number;
    /** The European Air Quality Index, or null when it could not be read. */
    aqi: number | null;
    pm25: number | null;
  };
  /** The next hours, from the one after now. */
  hourly: { time: string; temp: number; rain: number }[];
  /** Today and the six days after, as dates in Paris. */
  days: {
    date: string;
    sky: SkyKind;
    label: Localized;
    hi: number;
    lo: number;
    rain: number;
    uv: number;
  }[];
  sun: {
    /** Today's, as "07:30" in Paris. */
    sunrise: string;
    sunset: string;
  };
}

export type LineLevel = "ok" | "warn" | "works";

export interface LineStatus {
  /** The line's key in this app: "metro:1", "rer:A", "transilien:H". */
  key: string;
  level: LineLevel;
  /** What is happening, or that traffic is normal, in English and in French. */
  detail: Localized;
  /** PRIM's own messages for each disruption on the line, whole and in French, as plain text. */
  notices?: Notice[];
}

/** One disruption as PRIM words it: its title, if it has one, and its whole message. */
export interface Notice {
  title: string | null;
  text: string;
}

export interface TrafficReport {
  updatedAt: string;
  lines: LineStatus[];
}

export interface LinesReport {
  lines: TransitLine[];
  /** False without the PRIM key: the lines show, but no stops or times. */
  live: boolean;
}

export interface Stop {
  /** PRIM's stop area id. */
  id: string;
  name: string;
  /** Where it is, to find the one nearest the rider. */
  lat: number;
  lon: number;
}

/** Which way a line runs, as PRIM files its routes. */
export type DirectionId = "inbound" | "outbound";

export interface Direction {
  id: DirectionId;
  /** The termini that way: "Mairie d'Ivry / Villejuif - Louis Aragon". */
  towards: string;
}

/** One of the next trains from a stop. */
export interface DepartureTrain {
  minutes: number;
  at: string;
  /** "POPI", an RER or Transilien train's mission code, when PRIM gives one. */
  mission?: string;
  /** "3", an RER or Transilien train's platform, when SNCF gives one. */
  platform?: string;
  /** An RER or Transilien train's stops after this one, by name, to its terminus, when PRIM gives them. */
  stops?: string[];
}

export interface Departures {
  /** Where trains from the stop go, the soonest first, each with its next trains. */
  directions: { towards: string; trains: DepartureTrain[] }[];
}

/** A train from one stop that calls at another, with no change. */
export interface Trip {
  /** "19:28", when it leaves, and in how many minutes. */
  at: string;
  minutes: number;
  /** "19:34", when it gets there. */
  arrives: string;
  towards: string;
  /** "POPI", the train's four-letter mission code, which says where it calls, when PRIM gives one. */
  mission?: string;
  /** False when the time is the timetable's, not live. */
  live: boolean;
  /** "3", the platform it leaves from, when SNCF gives one (Transilien). */
  platform?: string;
}

export interface Trips {
  trips: Trip[];
}

/** A bus line as a search finds it: codes repeat between networks. */
export interface BusLine {
  /** PRIM's line id, "line:IDFM:C01107". */
  id: string;
  code: string;
  network: string;
  colour: string;
  ink: string;
}

/** A stop near the rider, with what leaves from it soonest, line by line. */
export interface NearbyStop {
  id: string;
  name: string;
  /** In metres. */
  distance: number;
  departures: {
    line: { code: string; colour: string; ink: string };
    towards: string;
    minutes: number[];
  }[];
}

export interface VelibStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  mechanical: number;
  ebike: number;
  docks: number;
}

export interface VelibReport {
  updatedAt: string;
  stations: VelibStation[];
}

/** The pollen counted in Europe, from Copernicus through Open-Meteo. */
export type PollenKind =
  | "alder"
  | "birch"
  | "grass"
  | "mugwort"
  | "olive"
  | "ragweed";

/** One town on the Île-de-France map, now. */
export interface TownNow {
  name: string;
  lat: number;
  lon: number;
  temp: number;
  humidity: number;
  windKmh: number;
  /** Where the wind blows from, in degrees: 0 is north, 90 east. */
  windFrom: number;
  /** The European Air Quality Index, or null when it could not be read. */
  aqi: number | null;
  /** The most of any one pollen, in grains per m³, and which; null when it could not be read. */
  pollen: { grains: number; kind: PollenKind } | null;
}

export interface RegionReport {
  updatedAt: string;
  towns: TownNow[];
}

/** What Irma rates a restaurant on. */
export const RATED = ["food", "service", "value", "toilet"] as const;

export type Rated = (typeof RATED)[number];

/** Out of five stars each; null when not rated. */
export type Ratings = Record<Rated, number | null>;

export interface Photo {
  id: string;
  notes: string;
  width: number;
  height: number;
}

export interface Place {
  id: string;
  name: string;
  cuisine: string;
  address: string;
  area: string;
  ratings: Ratings;
  lat: number;
  lon: number;
  /** The restaurant on Google Maps; null for places added before, from an address. */
  mapsUrl: string | null;
  photos: Photo[];
}

/** A restaurant Google Maps offers as the admin types its name. */
export interface Suggestion {
  placeId: string;
  name: string;
  address: string;
}

/** The restaurant the admin picked, before it is added. */
export interface PickedPlace {
  placeId: string;
  name: string;
  address: string;
  /** The cuisine Google's type points to, to start the menu on. */
  cuisine: string | null;
}

export interface Me {
  /** Whether the visitor may add and remove places and photos. */
  admin: boolean;
}

/** Why an /api request failed, as its JSON body says. */
export interface ApiError {
  error: string;
}
