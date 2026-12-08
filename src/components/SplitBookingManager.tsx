import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Tag,
  Calculator,
  CornerDownRight,
  Split
} from 'lucide-react';
import { TaxSphere, TransactionSplit } from '../types';
import { TAX_SPHERES, getAllSkr42MainCategories, getAllSkr42SubCategories, SKR42_STRUCTURE, DEFAULT_DEPARTMENTS } from '../data/taxSpheres';
import { useSkr42 } from '../hooks/useSkr42';
import { minderungsHinweis } from '../utils/kontenrahmen';
import { SearchableAccountSelect, SearchableAccountOption } from './SearchableAccountSelect';
import { CreateAccountModal } from './CreateAccountModal';

interface SplitBookingManagerProps {
  totalAmount: number; // Gesamtbetrag der Buchung
  transactionType: 'income' | 'expense' | 'transfer';
  splits: TransactionSplit[];
  departments?: string[];
  onChange: (splits: TransactionSplit[]) => void;
  onCancelSplit?: () => void;
  error?: string;
}

const formatEuro = (amount: number): string => {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR'
  }).format(amount);
};

export const SplitBookingManager: React.FC<SplitBookingManagerProps> = ({
  totalAmount,
  transactionType,
  splits,
  departments = DEFAULT_DEPARTMENTS,
  onChange,
  onCancelSplit,
  error
}) => {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'main' | 'sub'>('main');
  const [activeSplitIndex, setActiveSplitIndex] = useState(0);
  const [initialQuery, setInitialQuery] = useState('');
  // Derselbe Kontenrahmen wie in der Buchungsmaske. Hier stand vorher ein
  // Zähler, der hochgezählt, aber nirgends gelesen wurde — er diente allein
  // dazu, ein erneutes Zeichnen auszulösen. Das ist jetzt der ausdrückliche
  // Zweck des Hooks, und der Wert wird auch wirklich benutzt.
  const skr42 = useSkr42();

  // Rechnerische Summe aller Teilbeträge
  const sumOfSplits = useMemo(() => {
    return splits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
  }, [splits]);

  // Differenz zwischen Gesamtbuchungsbetrag und Summe der Teilbuchungen
  const difference = useMemo(() => {
    return Number((totalAmount - sumOfSplits).toFixed(2));
  }, [totalAmount, sumOfSplits]);

  const isBalanced = Math.abs(difference) < 0.009;

  // Kontenrahmen ist seit der Entkopplung von Konto und Sphäre für jede
  // Teilbuchung gleich, unabhängig von deren Sphäre (siehe Hinweis bei
  // Skr42MainCategory in src/types.ts).
  // Ausgeblendetes (Einstellungen → Kontenrahmen) fehlt; was die Teilbuchung schon trägt (`behalten`), bleibt.
  const getMainCatOptions = (behalten?: string): SearchableAccountOption[] => {
    const mains = getAllSkr42MainCategories(undefined, skr42).filter(
      m => !m.ausgeblendet || [m.id, m.code, `${m.code} - ${m.name}`].includes(behalten ?? '')
    );
    return mains.map(main => ({
      value: main.id,
      code: main.code,
      name: main.name,
      label: `${main.code} - ${main.name}`,
      group: main.type === 'income' ? 'Einnahmen-Konten (Erträge / Erlöse)' : 'Ausgaben-Konten (Kosten / Aufwand)',
      isCustom: main.isCustom
    }));
  };

  // Helper to generate account options for a given main category
  const getSubCatOptions = (mainCatId?: string, behalten?: string): SearchableAccountOption[] => {
    const subs = getAllSkr42SubCategories(undefined, mainCatId, skr42).filter(
      s => !s.ausgeblendet || s.label === behalten || s.code === behalten
    );
    return subs.map(sub => ({
      value: sub.label,
      code: sub.code,
      name: sub.name,
      label: sub.label,
      vatRateDefault: sub.vatRateDefault,
      isCustom: sub.isCustom
    }));
  };

  const handleAddSplit = () => {
    const remainder = difference > 0 ? difference : 0;
    const lastSplit = splits[splits.length - 1];
    const defaultSphere = lastSplit?.sphere || 'ideell';
    const mains = getAllSkr42MainCategories(undefined, skr42);
    const defaultMain = mains[0];
    const defaultSub = defaultMain?.subCategories[0];

    const newSplit: TransactionSplit = {
      id: `split-${Date.now()}-${splits.length + 1}`,
      amount: remainder > 0 ? remainder : 0,
      bookingText: '',
      sphere: defaultSphere,
      department: lastSplit?.department,
      mainCategory: defaultMain ? `${defaultMain.code} - ${defaultMain.name}` : '',
      subCategory: defaultSub?.label || '',
      category: defaultSub?.label || '',
      skrAccount: defaultSub?.code || '',
      vatRate: defaultSub?.vatRateDefault ?? 0
    };

    onChange([...splits, newSplit]);
  };

  const handleRemoveSplit = (index: number) => {
    if (splits.length <= 2) return;
    const updated = splits.filter((_, idx) => idx !== index);
    onChange(updated);
  };

  const handleUpdateSplit = (index: number, updates: Partial<TransactionSplit>) => {
    const updated = [...splits];
    const current = updated[index];
    if (!current) return;

    // Sphäre und Konto sind seit der Entkopplung unabhängige Felder: Ein
    // Wechsel der Sphäre lässt Nummernkreis, Konto und USt-Satz dieser
    // Teilbuchung unverändert (siehe Hinweis bei Skr42MainCategory in
    // src/types.ts).
    updated[index] = { ...current, ...updates };
    onChange(updated);
  };

  const handleMainCategoryChange = (index: number, mainCatId: string) => {
    const mainObj = SKR42_STRUCTURE.find(m => m.id === mainCatId || m.code === mainCatId);
    if (!mainObj) return;
    const firstSub = mainObj.subCategories[0];

    handleUpdateSplit(index, {
      mainCategory: `${mainObj.code} - ${mainObj.name}`,
      subCategory: firstSub?.label || '',
      category: firstSub?.label || '',
      skrAccount: firstSub?.code || '',
      vatRate: firstSub?.vatRateDefault ?? 0
    });
  };

  const handleSubCategoryChange = (index: number, subCatLabel: string) => {
    const current = splits[index];
    const subs = getAllSkr42SubCategories(undefined, current.mainCategory, skr42);
    const subObj = subs.find(s => s.label === subCatLabel || s.code === subCatLabel || s.name === subCatLabel);

    handleUpdateSplit(index, {
      subCategory: subCatLabel,
      category: subCatLabel,
      skrAccount: subObj?.code || '',
      vatRate: subObj?.vatRateDefault ?? current.vatRate
    });
  };

  const handleDepartmentChange = (index: number, department: string) => {
    handleUpdateSplit(index, { department: department || undefined });
  };

  const handleFillRemainderOnSplit = (index: number) => {
    const current = splits[index];
    if (!current) return;
    const newAmount = Number(((current.amount || 0) + difference).toFixed(2));
    if (newAmount >= 0) {
      handleUpdateSplit(index, { amount: newAmount });
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wide dark:text-slate-100">
            <Split className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Aufteilung in Teilsummen (Splittbuchung)</span>
          </h4>
          <p className="text-3xs text-slate-500 mt-0.5 dark:text-slate-400">
            Jede Teilsumme kann einer eigenen Sphäre (§§ 51 ff. AO), einem eigenen Nummernkreis/Konto (SKR 42) und einer eigenen Sparte zugewiesen werden.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {onCancelSplit && (
            <button
              type="button"
              onClick={onCancelSplit}
              className="text-2xs font-semibold text-slate-500 hover:text-slate-800 underline transition-colors cursor-pointer dark:text-slate-400 dark:hover:text-slate-100"
              title="Splittbuchung beenden und als Einzelbuchung erfassen"
            >
              Zu Einzelbuchung wechseln
            </button>
          )}
          <div className="text-right">
            <span className="text-3xs text-slate-400 block font-semibold uppercase">Vorgabe Buchungsbetrag:</span>
            <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 dark:text-white dark:bg-slate-700 dark:border-slate-800">
              {formatEuro(totalAmount)}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 dark:bg-rose-950/40 dark:border-rose-800/60 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Split Rows List */}
      <div className="space-y-3">
        {splits.map((split, index) => {
          const mainOptions = getMainCatOptions(split.mainCategory);
          const subOptions = getSubCatOptions(split.mainCategory, split.skrAccount || split.subCategory);

          // Find current main category ID
          const currentMain = SKR42_STRUCTURE.find(
            m => `${m.code} - ${m.name}` === split.mainCategory || m.code === split.mainCategory || m.id === split.mainCategory
          );
          const currentMainValue = currentMain?.id || mainOptions[0]?.value || split.mainCategory || '';
          const hinweis = minderungsHinweis(transactionType, split.mainCategory, split.subCategory || split.skrAccount, SKR42_STRUCTURE);

          return (
            <div
              key={split.id || `split-row-${index}`}
              className="p-3.5 bg-slate-50/90 border border-slate-200 rounded-xl shadow-2xs space-y-3 transition-all hover:border-slate-300 dark:bg-slate-800/90 dark:border-slate-800 dark:hover:border-slate-700"
            >
              {/* Row Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-2xs font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 dark:bg-indigo-900/40 dark:text-indigo-200 dark:border-indigo-800/60">
                    Teilbuchung #{index + 1}
                  </span>
                  {split.amount > 0 && totalAmount > 0 && (
                    <span className="text-3xs text-slate-500 font-mono dark:text-slate-400">
                      ({Math.round(((split.amount || 0) / totalAmount) * 100)}% der Gesamtsumme)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {difference > 0 && (
                    <button
                      type="button"
                      onClick={() => handleFillRemainderOnSplit(index)}
                      className="text-3xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-100/70 hover:bg-amber-100 px-2 py-0.5 rounded border border-amber-200 transition-colors cursor-pointer dark:text-amber-300 dark:hover:text-amber-100 dark:bg-amber-900/70 dark:hover:bg-amber-900/40 dark:border-amber-800/60"
                      title={`Restbetrag von ${formatEuro(difference)} auf diesen Teilbetrag addieren`}
                    >
                      + Rest ({formatEuro(difference)}) aufschlagen
                    </button>
                  )}

                  {splits.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSplit(index)}
                      className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition-colors cursor-pointer dark:hover:text-rose-400 dark:hover:bg-rose-950/40"
                      title="Diese Teilbuchung entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Row Inputs: Betrag & Teil-Buchungstext */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-2xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Teilbetrag (€) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={split.amount === 0 ? '' : split.amount}
                      onChange={e => {
                        const val = parseFloat(e.target.value);
                        handleUpdateSplit(index, { amount: isNaN(val) ? 0 : Math.abs(val) });
                      }}
                      placeholder="0,00"
                      className="w-full pl-2.5 pr-8 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                    />
                    <span className="absolute right-2.5 top-1.5 text-xs font-mono text-slate-400 pointer-events-none">
                      €
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-2xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Teil-Zweck / Buchungstext (optional)
                  </label>
                  <input
                    type="text"
                    value={split.bookingText || ''}
                    onChange={e => handleUpdateSplit(index, { bookingText: e.target.value })}
                    placeholder={index === 0 ? 'z.B. Rücklastschrift Mitgliedsbeitrag' : 'z.B. Bankspesen & Bearbeitungsgebühren'}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>
              </div>

              {/* Sphären-Auswahl für diesen Teilbetrag */}
              <div>
                <label className="block text-3xs font-semibold uppercase text-slate-500 mb-1 dark:text-slate-400">
                  Steuerliche Sphäre für Teil #{index + 1}:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['ideell', 'vermoegen', 'zweckbetrieb', 'wirtschaftlich'] as TaxSphere[]).map(sph => {
                    const isSelected = split.sphere === sph;
                    return (
                      <button
                        key={sph}
                        type="button"
                        onClick={() => handleUpdateSplit(index, { sphere: sph })}
                        className={`px-2 py-1 text-2xs font-semibold rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-white border-indigo-600 text-indigo-700 ring-1 ring-indigo-500 shadow-2xs font-bold dark:bg-slate-900 dark:text-indigo-300'
                            : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="text-3xs text-slate-400 mr-1">
                          {sph === 'ideell' ? '1.' : sph === 'vermoegen' ? '2.' : sph === 'zweckbetrieb' ? '3.' : '4.'}
                        </span>
                        {sph === 'ideell' ? 'Ideell' : sph === 'vermoegen' ? 'Vermögen' : sph === 'zweckbetrieb' ? 'Zweckbetr.' : 'Wirtschaftl.'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Konten-Auswahl für diesen Teilbetrag */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <SearchableAccountSelect
                  label={
                    <>
                      <Layers className="w-3 h-3 text-indigo-600 shrink-0 dark:text-indigo-400" />
                      <span>Nummernkreis (SKR 42) *</span>
                    </>
                  }
                  value={currentMainValue}
                  onChange={mainId => handleMainCategoryChange(index, mainId)}
                  options={mainOptions}
                  placeholder="Nummernkreis auswählen..."
                  searchPlaceholder="Nummernkreis oder Nummer suchen..."
                  onAddNew={(query) => {
                    setActiveSplitIndex(index);
                    setCreateMode('main');
                    setInitialQuery(query || '');
                    setCreateModalOpen(true);
                  }}
                  addNewLabel="Neuen Nummernkreis anlegen..."
                />

                <SearchableAccountSelect
                  label={
                    <>
                      <Tag className="w-3 h-3 text-emerald-600 shrink-0 dark:text-emerald-400" />
                      <span>Konto *</span>
                    </>
                  }
                  value={split.subCategory || split.category || ''}
                  onChange={subLabel => handleSubCategoryChange(index, subLabel)}
                  options={subOptions}
                  placeholder="Konto auswählen..."
                  searchPlaceholder="Konto suchen..."
                  onAddNew={(query) => {
                    setActiveSplitIndex(index);
                    setCreateMode('sub');
                    setInitialQuery(query || '');
                    setCreateModalOpen(true);
                  }}
                  addNewLabel="Neues Konto anlegen..."
                />
                {hinweis && (
                  <p role="note" className="md:col-span-2 px-2.5 py-1.5 text-3xs leading-snug rounded-lg border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                    {hinweis}
                  </p>
                )}
              </div>

              {/* Sparte für diesen Teilbetrag */}
              <div>
                <label className="block text-3xs font-semibold uppercase text-slate-500 mb-1 dark:text-slate-400">
                  Sparte für Teil #{index + 1}:
                </label>
                <select
                  value={split.department || ''}
                  onChange={e => handleDepartmentChange(index, e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                >
                  <option value="">Gesamtverein (keine Sparte)</option>
                  {departments.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              {/* USt-Satz & SKR-Code Info */}
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/80 text-2xs dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-700 text-3xs font-semibold dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200">
                    Konto: {split.skrAccount || '–'}
                  </span>
                  <span className="text-slate-400 text-3xs">
                    Sphäre: {TAX_SPHERES[split.sphere]?.name}
                  </span>
                  <span className="text-slate-400 text-3xs">
                    Sparte: {split.department || 'Gesamtverein'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="text-3xs font-semibold text-slate-600 dark:text-slate-300">Umsatzsteuer:</label>
                  <select
                    value={split.vatRate}
                    onChange={e => handleUpdateSplit(index, { vatRate: parseInt(e.target.value) as 0 | 7 | 19 })}
                    className="px-2 py-0.5 text-2xs bg-white border border-slate-200 rounded font-medium focus:ring-1 focus:ring-indigo-500 dark:bg-slate-800 dark:border-slate-800"
                  >
                    <option value="0">0% (stfrei)</option>
                    <option value="7">7% (ermäßigt)</option>
                    <option value="19">19% (Regelsatz)</option>
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Button to add further split */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleAddSplit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer shadow-2xs dark:text-indigo-300 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 dark:border-indigo-800/60"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Weitere Teilbuchung hinzufügen</span>
        </button>

        {difference > 0 && (
          <button
            type="button"
            onClick={handleAddSplit}
            className="inline-flex items-center gap-1 text-2xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 rounded-lg border border-amber-200 transition-colors cursor-pointer dark:text-amber-200 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 dark:border-amber-800/60"
          >
            <CornerDownRight className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>Restbetrag von {formatEuro(difference)} als neue Zeile anfügen</span>
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SCHRIFTLICHE ZUSAMMENRECHNUNG & RECHNERISCHE ÜBERPRÜFUNG                   */}
      {/* ========================================================================= */}
      <div className="p-4 rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white shadow-2xs space-y-3 dark:border-slate-800 dark:from-slate-800 dark:to-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-100 text-indigo-700 rounded-lg dark:bg-indigo-900/40 dark:text-indigo-300">
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                Rechnerische Überprüfung der Teilsummen
              </h5>
              <p className="text-3xs text-slate-500 dark:text-slate-400">
                Schriftlicher Kontrollabgleich zur Vermeidung von Rechen- & Tippfehlern
              </p>
            </div>
          </div>
          <div className="text-right">
            {isBalanced ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-800/60">
                <CheckCircle2 className="w-3 h-3" />
                <span>Aufgehend (0,00 € Differenz)</span>
              </span>
            ) : difference > 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-800/60">
                <AlertTriangle className="w-3 h-3" />
                <span>Noch {formatEuro(difference)} offen</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-900/40 dark:text-rose-200 dark:border-rose-800/60">
                <AlertCircle className="w-3 h-3" />
                <span>{formatEuro(Math.abs(difference))} Überschuss</span>
              </span>
            )}
          </div>
        </div>

        {/* Mathematical Breakdown Table */}
        <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2 text-xs font-mono dark:bg-slate-900 dark:border-slate-800">
          <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
            <span>Buchungsbetrag (Vorgabe oben):</span>
            <span className="font-bold text-slate-900 dark:text-white">{formatEuro(totalAmount)}</span>
          </div>

          <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
            <span>Summe aller {splits.length} Teilbuchungen:</span>
            <span className={`font-bold ${isBalanced ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
              {formatEuro(sumOfSplits)}
            </span>
          </div>

          {/* Detailed sum formula */}
          <div className="text-3xs text-slate-500 font-mono pt-1 border-t border-slate-100 flex items-center gap-1 flex-wrap dark:text-slate-400 dark:border-slate-800">
            <span className="font-sans text-slate-400 font-semibold">Formel:</span>
            {splits.map((s, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span className="text-slate-400">+</span>}
                <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 dark:bg-slate-700 dark:text-slate-200" title={s.bookingText || `Teil #${idx + 1}`}>
                  {formatEuro(s.amount || 0)}
                </span>
              </React.Fragment>
            ))}
            <span className="text-slate-400">=</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">{formatEuro(sumOfSplits)}</span>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-slate-200 font-bold dark:border-slate-800">
            <span className={isBalanced ? 'text-emerald-800 dark:text-emerald-200' : difference > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-rose-800 dark:text-rose-200'}>
              Verbleibende Differenz:
            </span>
            <span className={isBalanced ? 'text-emerald-700 dark:text-emerald-300' : difference > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-rose-700 dark:text-rose-300'}>
              {formatEuro(difference)}
            </span>
          </div>
        </div>

        {/* Dynamic Status Feedback Banner */}
        {isBalanced ? (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 dark:text-emerald-400" />
            <div>
              <p className="font-bold">
                ✓ Buchungssumme geht exakt auf ({formatEuro(totalAmount)} = {formatEuro(sumOfSplits)})
              </p>
              <p className="text-2xs text-emerald-700 mt-0.5 dark:text-emerald-300">
                Die Summe aller Teilbeträge stimmt centgenau mit der Buchungssumme überein. Die Splittbuchung kann gespeichert werden.
              </p>
            </div>
          </div>
        ) : difference > 0 ? (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:border-amber-800/60 dark:text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 dark:text-amber-400" />
            <div className="flex-1">
              <p className="font-bold">
                ⚠️ Teilsummen unvollständig: Es fehlen noch {formatEuro(difference)} zur Buchungssumme
              </p>
              <p className="text-2xs text-amber-800 mt-0.5 dark:text-amber-200">
                Die Summe der Teilbeträge ({formatEuro(sumOfSplits)}) ist geringer als der Buchungsbetrag ({formatEuro(totalAmount)}). Bitte ergänzen Sie die fehlenden {formatEuro(difference)} in einer bestehenden Teilzeile oder legen Sie eine neue an.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-900 dark:bg-rose-950/40 dark:border-rose-800/60 dark:text-rose-100">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 dark:text-rose-400" />
            <div className="flex-1">
              <p className="font-bold">
                ⚠️ Teilsummen übersteigen Buchungsbetrag um {formatEuro(Math.abs(difference))}
              </p>
              <p className="text-2xs text-rose-800 mt-0.5 dark:text-rose-200">
                Die Summe der Teilbeträge ({formatEuro(sumOfSplits)}) ist höher als die vorgegebene Buchungssumme ({formatEuro(totalAmount)}). Bitte korrigieren Sie die Teilbeträge, um Tippfehler zu beheben.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Modal für das Anlegen eigener Nummernkreise/Konten direkt aus den Teilbuchungs-Dropdowns */}
      {createModalOpen && (
        <CreateAccountModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          mode={createMode}
          currentType="expense"
          currentMainCatIdOrCode={splits[activeSplitIndex]?.mainCategory}
          initialQuery={initialQuery}
          onCreatedMain={(newMain) => {
            handleMainCategoryChange(activeSplitIndex, newMain.id);
          }}
          onCreatedSub={(newSub, parentMain) => {
            handleMainCategoryChange(activeSplitIndex, parentMain.id);
            handleSubCategoryChange(activeSplitIndex, newSub.label);
          }}
        />
      )}
    </div>
  );
};
