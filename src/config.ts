// Uživatelské nastavení – ukládá se do localStorage stránky.

export type Tab = "overview" | "garden" | "harvest" | "plant" | "pets" | "calc" | "log";
export type PlantMode = "priority" | "rotate" | "profit";

export interface PanelState {
  x: number | null;
  y: number | null;
  tab: Tab;
  min: boolean;
  hidden: boolean;
}

export interface Settings {
  // sklizeň
  harvestOn: boolean;
  minSize: number;
  skipPreserved: boolean;
  onlyMutated: boolean;
  /** druhy, které se nesklízí */
  excludeSpecies: string[];
  sellAfter: boolean;
  /** nechat zralý plod na poli, když se vyplatí počkat na mutaci z počasí */
  waitWeather: boolean;
  // sbírka (deník)
  /** před sklizní zapsat do sbírky plody s chybějící variantou */
  journalOn: boolean;
  // sázení
  plantOn: boolean;
  plantMode: PlantMode;
  /** pořadí druhů (priorita) */
  plantOrder: string[];
  /** druhy, které se nesází */
  plantDisabled: string[];
  /** nesázet rostliny na víc sklizní (stromy, keře…) */
  plantSkipMulti: boolean;
  /** výjimka z `plantSkipMulti`: jeden sloupec nejvýdělečnějšího stromu z batohu */
  treeColumn: boolean;
  /** v jednom sloupci zahrady držet jeden druh (klíč je z doby, kdy se sázelo do řádků) */
  plantRows: boolean;
  // předělání farmy lopatou (jen ručně)
  /** smí vykopat i rostliny na víc sklizní */
  digMulti: boolean;
  /** druhy, které se nikdy nevykopou */
  digProtected: string[];
  /** kolik semínek od druhu nechat v batohu */
  seedReserve: number;
  // nákup semínek (jen jednorázové rostliny)
  buyOn: boolean;
  /** dokupovat do tolika kusů od druhu v batohu */
  buyTarget: number;
  /** pod tolik mincí nikdy neklesnout */
  buyCoinReserve: number;
  /** druhy, které se nekupují */
  buyDisabled: string[];
  /** kupovat jen nejvýnosnější druhy z obchodu */
  buyBest: boolean;
  /** kolik nejvýnosnějších druhů kupovat */
  buyBestCount: number;
  /** nekupovat semínka, která rostou déle než X hodin (0 = bez omezení) */
  buyMaxGrowH: number;
  /** nakupovat i v obchodech podle počasí */
  buyWeather: boolean;
  /** do kolika kusů od druhu se v nich zásobit */
  weatherTarget: number;
  // krmení mazlíčků
  feedOn: boolean;
  /** krmit, když je sytost pod X % */
  feedBelow: number;
  /** krmit až do X % */
  feedTarget: number;
  /** smí sníst plody s mutací */
  feedMutated: boolean;
  /** když v batohu není jídlo, sklidit ho ze zahrady */
  feedFromGarden: boolean;
  /** plodiny, které se nikdy nekrmí */
  feedBanned: string[];
  /** kolik kusů jídla držet na poli pro každého mazlíčka */
  petReserve: number;
  /** upozornit, když hladový mazlíček nemá co jíst */
  notifyHungry: boolean;
  // obecné
  intervalSec: number;
  gapMs: number;
  maxPerCycle: number;
  notifyMutation: boolean;
  notifySound: boolean;
  /** držet spojení i na pozadí (anti-AFK) */
  keepAlive: boolean;
  panel: PanelState;
}

/** Hlavní přepínače v hlavičce panelu. */
export type ToggleKey = "harvestOn" | "plantOn" | "feedOn";

/** Klíče nastavení, která jdou upravit formulářovým prvkem (`data-k`). */
export type FieldKey = {
  [K in keyof Settings]: Settings[K] extends number | boolean | string ? K : never;
}[keyof Settings];

export const DEFAULTS: Settings = {
  harvestOn: false,
  minSize: 50,
  skipPreserved: true,
  onlyMutated: false,
  excludeSpecies: [],
  sellAfter: false,
  waitWeather: true,
  journalOn: true,
  plantOn: false,
  plantMode: "priority",
  plantOrder: [],
  plantDisabled: [],
  plantSkipMulti: false,
  treeColumn: false,
  plantRows: true,
  digMulti: false,
  digProtected: [],
  seedReserve: 0,
  buyOn: false,
  buyTarget: 10,
  buyCoinReserve: 0,
  buyDisabled: [],
  buyBest: true,
  buyBestCount: 3,
  buyMaxGrowH: 6,
  buyWeather: true,
  weatherTarget: 30,
  feedOn: false,
  feedBelow: 40,
  feedTarget: 90,
  feedMutated: false,
  feedFromGarden: true,
  feedBanned: [],
  petReserve: 2,
  notifyHungry: true,
  intervalSec: 10,
  gapMs: 450,
  maxPerCycle: 40,
  notifyMutation: false,
  notifySound: true,
  keepAlive: true,
  panel: { x: null, y: null, tab: "overview", min: false, hidden: false },
};

const KEY = "mg-autofarm-settings";

/** Načte objekt z localStorage a doplní chybějící klíče z výchozích hodnot. */
export function readLS<T extends object>(key: string, defaults: T): T {
  const fresh = (): T => JSON.parse(JSON.stringify(defaults));
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "null") as Partial<T> | null;
    return stored ? { ...fresh(), ...stored } : fresh();
  } catch { return fresh(); }
}

export function writeLS(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const stored = readLS(KEY, DEFAULTS);

/** Aktuální nastavení (mutuje se na místě, pak se volá `save()`). */
export const S: Settings = { ...stored, panel: { ...DEFAULTS.panel, ...stored.panel } };

export const save = (): void => writeLS(KEY, S);


/** Omezení rozsahu hodnot – stejné meze jako v HTML atributech min/max. */
export function clampField(k: FieldKey, v: number): number {
  switch (k) {
    case "gapMs": return Math.max(250, v || DEFAULTS.gapMs);
    case "intervalSec": return Math.max(3, v || DEFAULTS.intervalSec);
    case "minSize": return Math.min(100, Math.max(50, v || 50));
    case "maxPerCycle": return Math.max(1, v || 1);
    case "petReserve": return Math.min(20, Math.max(0, Math.floor(v) || 0));
    case "seedReserve": return Math.max(0, v || 0);
    case "feedBelow": return Math.min(99, Math.max(1, v || 40));
    case "feedTarget": return Math.min(100, Math.max(S.feedBelow + 1, v || 90));
    case "buyTarget": return Number.isFinite(v) ? Math.max(1, Math.floor(v)) : 10;
    case "buyBestCount": return Number.isFinite(v) ? Math.max(1, Math.floor(v)) : DEFAULTS.buyBestCount;
    case "buyMaxGrowH": return Math.max(0, v || 0);
    case "weatherTarget": return Number.isFinite(v) ? Math.max(1, Math.floor(v)) : DEFAULTS.weatherTarget;
    case "buyCoinReserve": return Math.max(0, v || 0);
    default: return v;
  }
}

export function setField<K extends FieldKey>(k: K, v: Settings[K]): void {
  S[k] = v;
}
