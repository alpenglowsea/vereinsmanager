import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Filter, X } from 'lucide-react';
import { useGemerkt } from '../utils/gemerkteFilter';
import {
  KEIN_FILTER, LEER, filterBeschreibung, filterGesetzt, filtere, mitFeldFilter, spalteGefiltert, werteListe,
  type FeldFilter, type FilterZustand, type SpaltenFeld
} from '../utils/spaltenfilter';

/**
 * Spaltenfilter wie in Excel (Wunsch Johannes, 7.12.2026). Regeln: `utils/spaltenfilter.ts`.
 *
 * Benutzung in einer Tabelle:
 *   const sf = useSpaltenfilter('buchungen', vorgefiltert, felder);   // felder per useMemo
 *   … sf.zeilen statt vorgefiltert weiterverwenden (Sortierung, Seiten, Auswahl, Export)
 *   … im Spaltenkopf sf.knopf('amount')
 *
 * Der Zustand liegt im Merker der Liste (`gemerkteFilter`): Er bleibt stehen, solange die App läuft, und
 * „Filter zurücksetzen“ nimmt ihn mit weg.
 */

const MAX_WERTE = 500;

export interface Spaltenfilter<T> {
  zeilen: T[];
  /** Filterknopf für den Kopf der Spalte (nichts, wenn die Spalte keine Felder hat). */
  knopf: (spalte: string) => React.ReactNode;
  aktiv: boolean;
  /** Kurztext der gesetzten Spaltenfilter für den Hinweis über der Tabelle. */
  beschreibung: string;
  alleEntfernen: () => void;
}

export function useSpaltenfilter<T>(liste: string, zeilen: readonly T[], felder: readonly SpaltenFeld<T>[]): Spaltenfilter<T> {
  const [zustand, setZustand] = useGemerkt<FilterZustand>(liste, 'spaltenfilter', KEIN_FILTER);
  const gefiltert = useMemo(() => filtere(zeilen, felder, zustand), [zeilen, felder, zustand]);
  const [offen, setOffen] = useState<{ spalte: string; anker: DOMRect } | null>(null);

  const knopf = useCallback(
    (spalte: string) => {
      if (!felder.some(f => f.spalte === spalte)) return null;
      const gesetzt = spalteGefiltert(felder, zustand, spalte);
      return (
        <button
          type="button"
          draggable={false}
          onClick={e => {
            e.stopPropagation();
            setOffen({ spalte, anker: e.currentTarget.getBoundingClientRect() });
          }}
          onMouseDown={e => e.stopPropagation()}
          onDragStart={e => {
            e.preventDefault();
            e.stopPropagation();
          }}
          title={gesetzt ? 'Spalte ist gefiltert – Filter ändern' : 'Spalte filtern'}
          aria-label={`Spalte ${felder.find(f => f.spalte === spalte)?.titel ?? spalte} filtern`}
          aria-pressed={gesetzt}
          className={`inline-flex items-center justify-center w-5 h-5 shrink-0 rounded transition-colors cursor-pointer ${
            gesetzt
              ? 'bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500'
              : 'text-slate-400 opacity-60 hover:opacity-100 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200'
          }`}
        >
          <Filter className="w-3 h-3" />
        </button>
      );
    },
    [felder, zustand]
  );

  const fenster =
    offen &&
    createPortal(
      <FilterFenster
        felder={felder.filter(f => f.spalte === offen.spalte)}
        alleFelder={felder}
        zeilen={zeilen}
        zustand={zustand}
        anker={offen.anker}
        onSetze={setZustand}
        onSchliessen={() => setOffen(null)}
      />,
      document.body
    );

  return {
    zeilen: gefiltert,
    knopf: (spalte: string) => (
      <>
        {knopf(spalte)}
        {offen?.spalte === spalte && fenster}
      </>
    ),
    aktiv: zustand !== KEIN_FILTER,
    beschreibung: filterBeschreibung(felder, zustand),
    alleEntfernen: () => setZustand(KEIN_FILTER)
  };
}

interface FensterProps<T> {
  felder: readonly SpaltenFeld<T>[];
  alleFelder: readonly SpaltenFeld<T>[];
  zeilen: readonly T[];
  zustand: FilterZustand;
  anker: DOMRect;
  onSetze: (z: FilterZustand) => void;
  onSchliessen: () => void;
}

/** Das kleine Fenster unter dem Spaltenkopf: Werte abhaken bzw. von/bis, dann „OK“. */
function FilterFenster<T>({ felder, alleFelder, zeilen, zustand, anker, onSetze, onSchliessen }: FensterProps<T>) {
  const [feldId, setFeldId] = useState(felder[0].id);
  const feld = felder.find(f => f.id === feldId) ?? felder[0];
  // Entwurf je Feld; erst „OK“ übernimmt ihn
  const [entwurf, setEntwurf] = useState<Record<string, FeldFilter | null>>({});
  const [suche, setSuche] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anker.left, top: anker.bottom + 4 });

  // im Fenster halten
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(anker.left, window.innerWidth - b.width - 8));
    const top = anker.bottom + 4 + b.height > window.innerHeight - 8 ? Math.max(8, anker.top - b.height - 4) : anker.bottom + 4;
    setPos({ left, top });
  }, [anker]);

  useEffect(() => {
    const weg = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onSchliessen();
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSchliessen();
    };
    const rollen = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onSchliessen();
    };
    document.addEventListener('mousedown', weg);
    document.addEventListener('keydown', taste);
    window.addEventListener('scroll', rollen, true);
    window.addEventListener('resize', onSchliessen);
    return () => {
      document.removeEventListener('mousedown', weg);
      document.removeEventListener('keydown', taste);
      window.removeEventListener('scroll', rollen, true);
      window.removeEventListener('resize', onSchliessen);
    };
  }, [onSchliessen]);

  const aktuell: FeldFilter | null = feldId in entwurf ? entwurf[feldId] : (zustand[feldId] ?? null);
  const setzeAktuell = (f: FeldFilter | null) => setEntwurf(e => ({ ...e, [feldId]: f }));

  // Werte aus den Zeilen, die die übrigen Filter bestehen (wie Excel)
  const werte = useMemo(
    () => (feld.art === 'text' ? werteListe(filtere(zeilen, alleFelder, zustand, feld.id), feld) : []),
    [feld, zeilen, alleFelder, zustand]
  );
  const sichtbar = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return q ? werte.filter(w => w.wert.toLowerCase().includes(q)) : werte;
  }, [werte, suche]);

  const gewaehlt = useMemo(() => {
    if (aktuell && 'werte' in aktuell) return new Set(aktuell.werte);
    return new Set(werte.map(w => w.wert));
  }, [aktuell, werte]);

  const setzeAuswahl = (s: Set<string>) => {
    // alles gewählt = kein Filter
    setzeAktuell(werte.every(w => s.has(w.wert)) ? null : { werte: [...s] });
  };

  const umschalten = (w: string) => {
    const s = new Set(gewaehlt);
    if (s.has(w)) s.delete(w);
    else s.add(w);
    setzeAuswahl(s);
  };

  const alleSichtbarenGewaehlt = sichtbar.length > 0 && sichtbar.every(w => gewaehlt.has(w.wert));
  const sichtbareUmschalten = () => {
    const s = new Set(gewaehlt);
    for (const w of sichtbar) {
      if (alleSichtbarenGewaehlt) s.delete(w.wert);
      else s.add(w.wert);
    }
    setzeAuswahl(s);
  };

  const ok = () => {
    let z = zustand;
    for (const [id, f] of Object.entries(entwurf)) z = mitFeldFilter(z, id, f);
    onSetze(z);
    onSchliessen();
  };
  const entfernen = () => {
    let z = zustand;
    for (const f of felder) z = mitFeldFilter(z, f.id, null);
    onSetze(z);
    onSchliessen();
  };

  const vonBis = aktuell && !('werte' in aktuell) ? aktuell : { von: '', bis: '' };
  const keineAuswahl = feld.art === 'text' && aktuell !== null && 'werte' in aktuell && aktuell.werte.length === 0;
  const eingabe =
    'w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white';

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Filter: ${feld.titel}`}
      style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 1000 }}
      className="w-72 rounded-xl border border-slate-200 bg-white shadow-xl text-xs normal-case tracking-normal font-normal text-slate-700 text-left dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
      // Das Fenster hängt über ein Portal am Spaltenkopf: Ereignisse laufen in React trotzdem zu ihm hoch und dürfen dort
      // weder sortieren noch die Spalte verschieben.
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
      onContextMenu={e => e.stopPropagation()}
      onDragStart={e => e.stopPropagation()}
      onDragOver={e => e.stopPropagation()}
      onDrop={e => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
        <span className="font-bold text-slate-900 dark:text-white">Filtern</span>
        <button type="button" onClick={onSchliessen} aria-label="Schließen" className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {felder.length > 1 && (
        <div className="flex gap-1 px-3 pt-2" role="tablist">
          {felder.map(f => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === feldId}
              onClick={() => {
                setFeldId(f.id);
                setSuche('');
              }}
              className={`px-2 py-1 rounded-lg font-semibold cursor-pointer ${
                f.id === feldId ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {f.titel}
              {filterGesetzt(f.id in entwurf ? (entwurf[f.id] ?? undefined) : zustand[f.id]) ? ' •' : ''}
            </button>
          ))}
        </div>
      )}

      <div className="p-3 space-y-2">
        {feld.art === 'text' ? (
          <>
            <input
              autoFocus
              value={suche}
              onChange={e => setSuche(e.target.value)}
              placeholder={`${feld.titel} suchen …`}
              aria-label={`${feld.titel} suchen`}
              className={eingabe}
            />
            <label className="flex items-center gap-2 px-1 py-1 font-semibold cursor-pointer border-b border-slate-100 dark:border-slate-800">
              <input type="checkbox" checked={alleSichtbarenGewaehlt} onChange={sichtbareUmschalten} className="w-3.5 h-3.5" />
              {suche.trim() ? '(Alle Treffer auswählen)' : '(Alle auswählen)'}
            </label>
            <div className="max-h-60 overflow-y-auto space-y-0.5" role="group" aria-label={`Werte von ${feld.titel}`}>
              {sichtbar.slice(0, MAX_WERTE).map(w => (
                <label key={w.wert} className="flex items-center gap-2 px-1 py-0.5 rounded cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <input type="checkbox" checked={gewaehlt.has(w.wert)} onChange={() => umschalten(w.wert)} className="w-3.5 h-3.5 shrink-0" />
                  <span className={`truncate flex-1 ${w.wert === LEER ? 'italic text-slate-400' : ''}`} title={w.wert}>
                    {w.wert}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">{w.anzahl}</span>
                </label>
              ))}
              {sichtbar.length === 0 && <p className="px-1 py-2 text-slate-400">Keine Werte.</p>}
              {sichtbar.length > MAX_WERTE && (
                <p className="px-1 py-1 text-[10px] text-slate-400">
                  {sichtbar.length - MAX_WERTE} weitere Werte – bitte die Suche eingrenzen.
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block text-[10px] font-semibold uppercase text-slate-500">von</span>
              <input
                autoFocus
                type={feld.art === 'datum' ? 'date' : 'text'}
                inputMode={feld.art === 'zahl' ? 'decimal' : undefined}
                value={vonBis.von ?? ''}
                onChange={e => setzeAktuell({ von: e.target.value, bis: vonBis.bis ?? '' })}
                aria-label={`${feld.titel} von`}
                className={eingabe}
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] font-semibold uppercase text-slate-500">bis</span>
              <input
                type={feld.art === 'datum' ? 'date' : 'text'}
                inputMode={feld.art === 'zahl' ? 'decimal' : undefined}
                value={vonBis.bis ?? ''}
                onChange={e => setzeAktuell({ von: vonBis.von ?? '', bis: e.target.value })}
                aria-label={`${feld.titel} bis`}
                className={eingabe}
              />
            </label>
            <p className="col-span-2 text-[10px] text-slate-400">
              {feld.art === 'zahl' ? 'Grenzen zählen mit. Ein Feld darf leer bleiben.' : 'Beide Tage zählen mit. Ein Feld darf leer bleiben.'}
            </p>
          </div>
        )}
        {keineAuswahl && <p className="text-[10px] text-amber-600 dark:text-amber-400">Nichts abgehakt: Die Tabelle wird leer.</p>}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={entfernen}
          disabled={!felder.some(f => filterGesetzt(zustand[f.id]))}
          className="px-2 py-1.5 rounded-lg font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-default cursor-pointer dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          Filter entfernen
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onSchliessen} className="px-3 py-1.5 rounded-lg font-semibold bg-slate-100 hover:bg-slate-200 cursor-pointer dark:bg-slate-800 dark:hover:bg-slate-700">
            Abbrechen
          </button>
          <button type="button" onClick={ok} className="px-3 py-1.5 rounded-lg font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

/** Hinweis über der Tabelle, solange Spaltenfilter gesetzt sind. */
export const SpaltenfilterHinweis: React.FC<{ filter: Pick<Spaltenfilter<unknown>, 'aktiv' | 'beschreibung' | 'alleEntfernen'>; anzahl: number }> = ({
  filter,
  anzahl
}) => {
  if (!filter.aktiv) return null;
  return (
    <div className="flex items-center gap-2 px-3 py-2 text-xs rounded-xl border border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-200">
      <Filter className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate" title={filter.beschreibung}>
        Spaltenfilter: {filter.beschreibung} ({anzahl} {anzahl === 1 ? 'Eintrag' : 'Einträge'})
      </span>
      <button type="button" onClick={filter.alleEntfernen} className="ml-auto shrink-0 font-bold underline cursor-pointer hover:no-underline">
        Spaltenfilter entfernen
      </button>
    </div>
  );
};

/** Hängt den Filterknopf an einen fertigen Spaltenkopf (`SortableResizableTh`), ohne dessen Beschreibung zu ändern. */
export function mitFilter(kopf: React.ReactNode, knopf: React.ReactNode): React.ReactNode {
  return React.isValidElement<{ filter?: React.ReactNode }>(kopf) ? React.cloneElement(kopf, { filter: knopf }) : kopf;
}
