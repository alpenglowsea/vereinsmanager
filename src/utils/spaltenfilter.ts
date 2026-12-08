/**
 * Spaltenfilter wie in Excel (Wunsch Johannes, 7.12.2026): Jede Spalte einer Tabelle lässt sich filtern, statt für
 * jeden Wunsch einen eigenen Filter einzubauen. Hier stehen nur die Regeln (ohne React), die Oberfläche ist
 * `components/SpaltenFilter.tsx`.
 *
 * Eine Spalte kann mehrere Filterfelder haben, z. B. „Nummernkreis & SKR42-Konto“ mit den Feldern „Nummernkreis“ und
 * „Konto“. Ein Feld hat eine Art:
 *  - `text`: Liste der vorkommenden Werte zum Abhaken (wie Excel). Ein Feld darf je Zeile mehrere Werte liefern
 *    (aufgeteilte Buchung mit mehreren Konten); die Zeile bleibt, wenn einer davon abgehakt ist.
 *  - `zahl`: von/bis (einschließlich).
 *  - `datum`: von/bis als JJJJ-MM-TT (einschließlich).
 * Alle gesetzten Felder gelten zugleich (UND), wie in Excel.
 */

export type FeldArt = 'text' | 'zahl' | 'datum';

export interface SpaltenFeld<T> {
  /** Spalte der Tabelle, an deren Kopf der Filterknopf sitzt. */
  spalte: string;
  /** Eindeutig je Tabelle; Schlüssel im Filterzustand. */
  id: string;
  /** Überschrift im Filterfenster. */
  titel: string;
  art: FeldArt;
  /** text: angezeigter Text (oder mehrere); zahl: Zahl; datum: JJJJ-MM-TT. Leer/null = „(Leer)“. */
  wert: (zeile: T) => string | number | null | undefined | readonly (string | null | undefined)[];
}

export type FeldFilter = { werte: readonly string[] } | { von?: string; bis?: string };
export type FilterZustand = Readonly<Record<string, FeldFilter>>;

/** Fester leerer Zustand (der Merker erkennt „kein Filter“ an genau diesem Objekt). */
export const KEIN_FILTER: FilterZustand = Object.freeze({});

/** So heißt ein leerer Wert in der Liste (wie Excel). */
export const LEER = '(Leer)';

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

/** Die Werte einer Zeile für ein Textfeld, leere als „(Leer)“; ohne Doppelte. */
export function textWerte<T>(zeile: T, feld: SpaltenFeld<T>): string[] {
  const roh = feld.wert(zeile);
  const liste = Array.isArray(roh) ? roh : [roh];
  const werte = new Set<string>();
  for (const v of liste) werte.add(text(v) || LEER);
  if (werte.size === 0) werte.add(LEER);
  return [...werte];
}

/** Zahl aus Eingabe oder Wert; akzeptiert „1.234,50“, „1234,5“ und „1234.5“. */
export function alsZahl(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = text(v);
  if (!t) return null;
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

const istListe = (f: FeldFilter): f is { werte: readonly string[] } => 'werte' in f;

/** Ist der Filter eines Felds wirksam? (leere von/bis zählen nicht) */
export function filterGesetzt(f: FeldFilter | undefined): boolean {
  if (!f) return false;
  if (istListe(f)) return true;
  return !!(text(f.von) || text(f.bis));
}

/** Besteht die Zeile den Filter dieses Felds? */
export function passt<T>(zeile: T, feld: SpaltenFeld<T>, f: FeldFilter | undefined): boolean {
  if (!filterGesetzt(f)) return true;
  if (istListe(f!)) {
    const erlaubt = new Set(f.werte);
    return textWerte(zeile, feld).some(w => erlaubt.has(w));
  }
  const { von, bis } = f as { von?: string; bis?: string };
  const roh = feld.wert(zeile);
  if (feld.art === 'zahl') {
    const n = alsZahl(Array.isArray(roh) ? roh[0] : roh);
    if (n === null) return false;
    const a = alsZahl(von);
    const b = alsZahl(bis);
    return (a === null || n >= a) && (b === null || n <= b);
  }
  // datum: Text JJJJ-MM-TT vergleicht sich richtig als Zeichenkette
  const d = text(Array.isArray(roh) ? roh[0] : roh).slice(0, 10);
  if (!d) return false;
  return (!text(von) || d >= text(von)) && (!text(bis) || d <= text(bis));
}

/** Zeilen, die alle gesetzten Felder bestehen; `ausser`: dieses Feld nicht prüfen (für dessen Werteliste). */
export function filtere<T>(zeilen: readonly T[], felder: readonly SpaltenFeld<T>[], zustand: FilterZustand, ausser?: string): T[] {
  const aktiv = felder.filter(f => f.id !== ausser && filterGesetzt(zustand[f.id]));
  if (aktiv.length === 0) return zeilen.slice();
  return zeilen.filter(z => aktiv.every(f => passt(z, f, zustand[f.id])));
}

const vergleich = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/**
 * Die Werte eines Textfelds mit Anzahl, wie Excel sie anbietet: aus den Zeilen, die die übrigen Filter bestehen;
 * sortiert, „(Leer)“ am Ende.
 */
export function werteListe<T>(zeilen: readonly T[], feld: SpaltenFeld<T>): { wert: string; anzahl: number }[] {
  const m = new Map<string, number>();
  for (const z of zeilen) for (const w of textWerte(z, feld)) m.set(w, (m.get(w) || 0) + 1);
  return [...m.entries()]
    .map(([wert, anzahl]) => ({ wert, anzahl }))
    .sort((a, b) => (a.wert === LEER ? 1 : b.wert === LEER ? -1 : vergleich.compare(a.wert, b.wert)));
}

/** Neuer Zustand mit dem Filter eines Felds (null = entfernen); ohne Filter genau `KEIN_FILTER`. */
export function mitFeldFilter(zustand: FilterZustand, id: string, f: FeldFilter | null): FilterZustand {
  const neu: Record<string, FeldFilter> = { ...zustand };
  if (f && filterGesetzt(f)) neu[id] = f;
  else delete neu[id];
  return Object.keys(neu).length ? neu : KEIN_FILTER;
}

/** Hat die Spalte (eines ihrer Felder) einen wirksamen Filter? */
export function spalteGefiltert<T>(felder: readonly SpaltenFeld<T>[], zustand: FilterZustand, spalte: string): boolean {
  return felder.some(f => f.spalte === spalte && filterGesetzt(zustand[f.id]));
}

/** Kurztext für den Hinweis über der Tabelle, z. B. „Nummernkreis: 2 Werte · Betrag: von 10“. */
export function filterBeschreibung<T>(felder: readonly SpaltenFeld<T>[], zustand: FilterZustand): string {
  const teile: string[] = [];
  for (const f of felder) {
    const z = zustand[f.id];
    if (!filterGesetzt(z)) continue;
    if (istListe(z!)) teile.push(`${f.titel}: ${z.werte.length === 1 ? z.werte[0] : `${z.werte.length} Werte`}`);
    else {
      const { von, bis } = z as { von?: string; bis?: string };
      const fmt = (v?: string) => (f.art === 'datum' && text(v) ? text(v).split('-').reverse().join('.') : text(v));
      teile.push(`${f.titel}: ${text(von) ? `ab ${fmt(von)}` : ''}${text(von) && text(bis) ? ' ' : ''}${text(bis) ? `bis ${fmt(bis)}` : ''}`);
    }
  }
  return teile.join(' · ');
}

/** Kurzformen zum Beschreiben der Felder einer Tabelle (id = Spalte, wenn nicht anders angegeben). */
export function textFeld<T>(spalte: string, titel: string, wert: SpaltenFeld<T>['wert'], id: string = spalte): SpaltenFeld<T> {
  return { spalte, id, titel, art: 'text', wert };
}
export function zahlFeld<T>(spalte: string, titel: string, wert: (z: T) => number | null | undefined, id: string = spalte): SpaltenFeld<T> {
  return { spalte, id, titel, art: 'zahl', wert };
}
export function datumFeld<T>(spalte: string, titel: string, wert: (z: T) => string | null | undefined, id: string = spalte): SpaltenFeld<T> {
  return { spalte, id, titel, art: 'datum', wert };
}
