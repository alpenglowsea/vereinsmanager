import React, { useState } from 'react';
import type { BoardMember } from '../types';
import { Unterschrift, leseUnterschrift } from '../utils/unterschrift';
import { UNTERSCHRIFT_DOKUMENTE, ordneZu, setzeDokument, setzeUnterschrift, unterschriftFuer } from '../utils/vorstandsUnterschriften';
import { UnterschriftFeld, Vorschau } from './UnterschriftFeld';

interface Props {
  vorstand: BoardMember[];
  onVorstand: (liste: BoardMember[]) => void;
  /** Frühere Unterschrift ohne Namen (bis 30.12.2026), noch keiner Person zugeordnet. */
  ohneNamen: Unterschrift | null;
  onOhneNamen: (u: Unterschrift | null) => void;
  ungespeichert: boolean;
}

/** Unterschriften der Vorstandsmitglieder und in welche Dokumente sie kommen. Gilt erst mit „Speichern“ oben in der Kopfzeile. */
export const VorstandsUnterschriftenKarte: React.FC<Props> = ({ vorstand, onVorstand, ohneNamen, onOhneNamen, ungespeichert }) => {
  const personen = vorstand.filter(m => m.name.trim());
  const [ziel, setZiel] = useState('');
  // Nur Personen ohne eigene Unterschrift, damit „Zuordnen“ keine überschreibt
  const freie = personen.filter(p => leseUnterschrift(p.signature) === null);
  const gewaehlt = freie.find(p => p.id === ziel) ?? freie[0];
  // Hat jemand „Spendenbescheinigung“ angehakt, ersetzt das die frühere Unterschrift; nimmt man das Häkchen weg, ist sie wieder da
  const zeigeOhneNamen = ohneNamen !== null && unterschriftFuer(vorstand, 'donation') === null;

  return (
    <div data-karte="unterschriften" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Unterschriften der Vorstandsmitglieder</h3>
        <p className="text-2xs text-slate-500 dark:text-slate-400 mt-0.5">
          Jedes Vorstandsmitglied kann hier unterschreiben und festlegen, in welche Dokumente die Unterschrift kommt. Spendenbescheinigung, Einladung und
          Rechnung haben Platz für eine Unterschrift; wählen Sie dort eine andere Person, wechselt das Häkchen. Ein Protokoll wird nie von selbst
          unterschrieben: Dort erscheint beim Unterschreiben der Knopf „Hinterlegte Unterschrift einsetzen“. Die Unterschriften stehen auch in jeder Datensicherung.
        </p>
        {ungespeichert && (
          <p className="text-2xs font-semibold text-amber-700 dark:text-amber-300 mt-1">Noch nicht gespeichert – gilt erst nach „Speichern“ oben in der Kopfzeile.</p>
        )}
      </div>

      {ohneNamen && zeigeOhneNamen && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-2 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
          <p>Diese Unterschrift wurde früher ohne Namen hinterlegt. Sie gilt weiter für Spendenbescheinigungen. Wem gehört sie?</p>
          <div className="bg-white rounded-lg px-3 text-slate-900 max-w-xs"><Vorschau u={ohneNamen} /></div>
          <div className="flex flex-wrap items-center gap-2">
            {gewaehlt && (
              <>
                <select
                  value={gewaehlt.id}
                  onChange={e => setZiel(e.target.value)}
                  aria-label="Person für die frühere Unterschrift"
                  className="px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-800 rounded-xl text-xs text-slate-900 dark:text-white"
                >
                  {freie.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onVorstand(ordneZu(vorstand, gewaehlt.id, ohneNamen));
                    onOhneNamen(null);
                  }}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg"
                >
                  Zuordnen
                </button>
              </>
            )}
            <button type="button" onClick={() => onOhneNamen(null)} className="px-3 py-1.5 font-bold">Entfernen</button>
          </div>
        </div>
      )}

      {personen.length === 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">Tragen Sie zuerst oben unter „Vorstand &amp; Vertretungsberechtigte“ ein Vorstandsmitglied mit Namen ein.</p>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {personen.map(p => {
          const hat = leseUnterschrift(p.signature) !== null;
          return (
            <div key={p.id} data-person={p.name} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {p.name} <span className="font-normal text-slate-500 dark:text-slate-400">{p.role}</span>
              </p>
              <UnterschriftFeld
                wert={p.signature}
                onChange={u => onVorstand(setzeUnterschrift(vorstand, p.id, u))}
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {UNTERSCHRIFT_DOKUMENTE.map(d => (
                  <label key={d.id} className={`inline-flex items-center gap-1.5 ${hat ? 'cursor-pointer' : 'opacity-40'}`}>
                    <input
                      type="checkbox"
                      disabled={!hat}
                      checked={hat && !!p.signatureFor?.includes(d.id)}
                      onChange={e => onVorstand(setzeDokument(vorstand, p.id, d.id, e.target.checked))}
                    />
                    {d.name}
                  </label>
                ))}
              </div>
              {!hat && <p className="text-2xs text-slate-500 dark:text-slate-400">Die Dokumente lassen sich wählen, sobald eine Unterschrift hinterlegt ist.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
};
