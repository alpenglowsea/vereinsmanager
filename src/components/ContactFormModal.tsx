import { nummerVergeben } from '../utils/nummern';
import React, { useState, useEffect } from 'react';
import { ibanFehler, bicFehler, emailFehler } from '../utils/kontaktRegeln';
import { keepUnknownFields } from '../utils/keepUnknownFields';
import {
  ClubContact,
  ContactPersonType,
  ContactType,
  Address
} from '../types';
import {
  CONTACT_TYPES_LIST
} from '../data/contactConstants';
import {
  X,
  Building2,
  User,
  Check,
  CreditCard,
  MapPin,
  Mail,
  Phone,
  Globe,
  AlertCircle,
  Briefcase
} from 'lucide-react';

import VeraenderbaresFenster from './VeraenderbaresFenster';
interface ContactFormModalProps {
  contact: ClubContact | null;
  isOpen: boolean;
  nextContactNumber: string;
  /** Alle Kontakte; damit wird eine doppelte Kontaktnummer abgelehnt. */
  existingContacts?: ClubContact[];
  initialName?: string;
  initialType?: ContactType;
  initialIban?: string;
  /** Anschrift aus der Rechnung oder Spendenbescheinigung, von der aus der Kontakt angelegt wird */
  initialAddress?: Address;
  onSave: (contact: ClubContact) => void;
  onClose: () => void;
}

const COMMON_LEGAL_FORMS = [
  'GmbH',
  'AG',
  'GmbH & Co. KG',
  'UG (haftungsbeschränkt)',
  'e.V.',
  'GbR',
  'OHG',
  'KG',
  'Einzelunternehmen',
  'Stiftung',
  'Körperschaft d.ö.R.',
  'Sonstige'
];

// Reihenfolge der Pflichtfelder im Formular, von oben nach unten; das
// Speichern springt zum ersten fehlerhaften.
const KONTAKT_FEHLER_REIHENFOLGE = ['types', 'companyName', 'natLastName', 'cpEmail', 'email', 'contactNumber', 'iban', 'bic'];

export const ContactFormModal: React.FC<ContactFormModalProps> = ({
  contact,
  isOpen,
  nextContactNumber,
  existingContacts = [],
  initialName,
  initialType,
  initialIban,
  initialAddress,
  onSave,
  onClose
}) => {

  // Determine initial person type
  const isEditing = Boolean(contact);

  const [personType, setPersonType] = useState<ContactPersonType>(
    contact?.personType || 'legal'
  );

  // Form states
  const [contactNumber, setContactNumber] = useState(
    contact?.contactNumber || nextContactNumber
  );
  const [selectedTypes, setSelectedTypes] = useState<ContactType[]>(
    contact?.types && contact.types.length > 0
      ? contact.types
      : initialType
      ? [initialType]
      : ['sponsor']
  );

  // Legal entity fields
  const [companyName, setCompanyName] = useState(
    contact?.companyName || (personType === 'legal' ? initialName || '' : '')
  );
  const [legalForm, setLegalForm] = useState(contact?.legalForm || 'GmbH');
  const [customLegalForm, setCustomLegalForm] = useState('');
  const [taxId, setTaxId] = useState(contact?.taxId || '');
  const [commercialRegister, setCommercialRegister] = useState(
    contact?.commercialRegister || ''
  );

  // Contact person for legal entity
  const [cpSalutation, setCpSalutation] = useState(
    contact?.contactPerson?.salutation || 'Herr'
  );
  const [cpFirstName, setCpFirstName] = useState(
    contact?.contactPerson?.firstName || ''
  );
  const [cpLastName, setCpLastName] = useState(
    contact?.contactPerson?.lastName || ''
  );
  const [cpRole, setCpRole] = useState(
    contact?.contactPerson?.roleOrPosition || ''
  );
  const [cpEmail, setCpEmail] = useState(contact?.contactPerson?.email || '');
  const [cpPhone, setCpPhone] = useState(contact?.contactPerson?.phone || '');

  // Natural person fields
  const [natSalutation, setNatSalutation] = useState(
    contact?.salutation || 'Herr'
  );
  const [natFirstName, setNatFirstName] = useState(
    contact?.firstName || (personType === 'natural' ? initialName?.split(' ')[0] || '' : '')
  );
  const [natLastName, setNatLastName] = useState(
    contact?.lastName || (personType === 'natural' ? initialName?.split(' ').slice(1).join(' ') || '' : '')
  );
  const [natBirthDate, setNatBirthDate] = useState(contact?.dateOfBirth || '');

  // Common contact & address fields
  const [email, setEmail] = useState(contact?.email || '');
  const [phone, setPhone] = useState(contact?.phone || '');
  const [mobile, setMobile] = useState(contact?.mobile || '');
  const [website, setWebsite] = useState(contact?.website || '');

  const vorgabe = contact?.address ?? initialAddress;
  const [address, setAddress] = useState<Address>({
    // Vorher standen hier „12345“ und „Musterstadt“ als echte Werte und wurden mitgespeichert
    street: vorgabe?.street || '',
    houseNumber: vorgabe?.houseNumber || '',
    zip: vorgabe?.zip || '',
    city: vorgabe?.city || '',
    country: vorgabe?.country || 'Deutschland'
  });

  // Bank & Accounting details
  const [iban, setIban] = useState(contact?.bankDetails?.iban || initialIban || '');
  const [bic, setBic] = useState(contact?.bankDetails?.bic || '');
  const [bankName, setBankName] = useState(contact?.bankDetails?.bankName || '');
  const [accountHolder, setAccountHolder] = useState(
    contact?.bankDetails?.accountHolder || ''
  );
  const [creditorOrDebtorNumber, setCreditorOrDebtorNumber] = useState(
    contact?.creditorOrDebtorNumber || ''
  );

  // Notes & tags
  const [notes, setNotes] = useState(contact?.notes || '');
  const [tagsInput, setTagsInput] = useState(contact?.tags?.join(', ') || '');

  const [gemeldeteFehler, setErrors] = useState<Record<string, string>>({});

  // Sync if initial values change
  useEffect(() => {
    if (!contact && initialName) {
      if (personType === 'legal' && !companyName) {
        setCompanyName(initialName);
      } else if (personType === 'natural' && !natLastName) {
        const parts = initialName.trim().split(' ');
        if (parts.length > 1) {
          setNatFirstName(parts[0]);
          setNatLastName(parts.slice(1).join(' '));
        } else {
          setNatLastName(parts[0]);
        }
      }
    }
  }, [initialName, personType]);

  const toggleType = (t: ContactType) => {
    setSelectedTypes(prev => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev; // Keep at least one type
        return prev.filter(x => x !== t);
      } else {
        return [...prev, t];
      }
    });
  };

  /** Prüft das Formular und gibt die Fehler zurück (leer = alles in Ordnung). */
  const pruefeFehler = (): Record<string, string> => {
    const newErrors: Record<string, string> = {};

    if (!contactNumber.trim()) {
      newErrors.contactNumber = 'Kontaktnummer ist erforderlich';
    } else if (
      nummerVergeben(
        contactNumber,
        existingContacts.map(k => ({ id: k.id, nummer: k.contactNumber })),
        contact?.id
      )
    ) {
      newErrors.contactNumber = 'Diese Kontaktnummer ist schon vergeben';
    }

    if (personType === 'legal') {
      if (!companyName.trim()) {
        newErrors.companyName = 'Firmenname / Organisationsname ist erforderlich';
      }
    } else {
      if (!natLastName.trim()) {
        newErrors.natLastName = 'Nachname ist erforderlich';
      }
    }

    if (selectedTypes.length === 0) {
      newErrors.types = 'Bitte mindestens einen Kontakttyp auswählen';
    }

    // E-Mail, IBAN und BIC prüfen (D-61, wie Android); leere Felder sind erlaubt
    const fehlerEmail = emailFehler(email);
    if (fehlerEmail) newErrors.email = fehlerEmail;
    const fehlerCpEmail = emailFehler(cpEmail);
    if (fehlerCpEmail) newErrors.cpEmail = fehlerCpEmail;
    const fehlerIban = ibanFehler(iban);
    if (fehlerIban) newErrors.iban = fehlerIban;
    const fehlerBic = bicFehler(bic);
    if (fehlerBic) newErrors.bic = fehlerBic;

    return newErrors;
  };

  // Nach einem misslungenen Speichern werden die Fehler bei jeder Eingabe neu
  // berechnet: Eine rote Markierung verschwindet, sobald das Feld stimmt,
  // statt bis zum nächsten Speichern stehen zu bleiben (wie bei Android).
  const errors = Object.keys(gemeldeteFehler).length > 0 ? pruefeFehler() : gemeldeteFehler;

  /** Prüft das Formular, zeigt die Fehler an und gibt sie zurück. */
  const validate = (): Record<string, string> => {
    const gefunden = pruefeFehler();
    setErrors(gefunden);
    return gefunden;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const gefunden = validate();
    if (Object.keys(gefunden).length > 0) {
      // Zum ersten fehlerhaften Feld scrollen: Der Speichern-Knopf sitzt unten
      // in der festen Fußleiste, die Meldung oft weit oben im Formular (T-18).
      const erstesFeld = KONTAKT_FEHLER_REIHENFOLGE.find(feld => gefunden[feld]);
      if (erstesFeld) {
        window.setTimeout(() => {
          document
            .querySelector(`[data-kontakt-feld="${erstesFeld}"]`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 0);
      }
      return;
    }

    const actualLegalForm =
      legalForm === 'Sonstige' ? customLegalForm.trim() || 'Sonstige' : legalForm;

    const parsedTags = tagsInput
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);

    let finalDisplayName: string;
    if (personType === 'legal') {
      finalDisplayName = companyName.trim();
    } else {
      finalDisplayName = [natSalutation, natFirstName, natLastName]
        .filter(Boolean)
        .join(' ')
        .trim();
    }

    const newOrUpdated: ClubContact = {
      id: contact?.id || `cnt-${Date.now()}`,
      contactNumber: contactNumber.trim(),
      personType,
      types: selectedTypes,
      displayName: finalDisplayName,
      address: {
        street: address.street.trim(),
        houseNumber: address.houseNumber.trim(),
        zip: address.zip.trim(),
        city: address.city.trim(),
        country: address.country.trim() || 'Deutschland'
      },
      email: email.trim(),
      phone: phone.trim(),
      mobile: mobile.trim() || undefined,
      website: website.trim() || undefined,
      notes: notes.trim() || undefined,
      tags: parsedTags.length > 0 ? parsedTags : undefined,
      creditorOrDebtorNumber: creditorOrDebtorNumber.trim() || undefined,
      createdAt: contact?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (personType === 'legal') {
      newOrUpdated.companyName = companyName.trim();
      newOrUpdated.legalForm = actualLegalForm;
      newOrUpdated.taxId = taxId.trim() || undefined;
      newOrUpdated.commercialRegister = commercialRegister.trim() || undefined;
      if (cpLastName.trim() || cpFirstName.trim() || cpEmail.trim() || cpPhone.trim()) {
        newOrUpdated.contactPerson = {
          salutation: cpSalutation,
          firstName: cpFirstName.trim() || undefined,
          lastName: cpLastName.trim() || undefined,
          roleOrPosition: cpRole.trim() || undefined,
          email: cpEmail.trim() || undefined,
          phone: cpPhone.trim() || undefined
        };
      }
    } else {
      newOrUpdated.salutation = natSalutation;
      newOrUpdated.firstName = natFirstName.trim() || undefined;
      newOrUpdated.lastName = natLastName.trim();
      newOrUpdated.dateOfBirth = natBirthDate || undefined;
    }

    if (iban.trim() || bic.trim() || bankName.trim() || accountHolder.trim()) {
      newOrUpdated.bankDetails = {
        iban: iban.replace(/\s+/g, '').toUpperCase(),
        bic: bic.trim().toUpperCase() || undefined,
        bankName: bankName.trim() || undefined,
        accountHolder: accountHolder.trim() || finalDisplayName
      };
    }

    // keepUnknownFields: Felder, die dieses Formular nicht kennt, bleiben
    // erhalten (D-60). Die unter managedKeys genannten Felder setzt das
    // Formular nur je nach Personenart bzw. nur, wenn etwas eingetragen ist;
    // fehlen sie hier, sollen sie wirklich weg sein (z. B. geleerte
    // Bankverbindung, Wechsel von Firma zu Privatperson).
    onSave(
      keepUnknownFields(contact, newOrUpdated, {
        managedKeys: [
          'companyName',
          'legalForm',
          'taxId',
          'commercialRegister',
          'contactPerson',
          'salutation',
          'firstName',
          'lastName',
          'dateOfBirth',
          'bankDetails'
        ],
        nestedKeys: ['address', 'bankDetails', 'contactPerson']
      })
    );
  };

  // Frühzeitiger Ausstieg MUSS unterhalb aller Hooks stehen: React
  // erkennt Hooks an ihrer Aufrufreihenfolge, und die muss bei jedem
  // Durchlauf identisch sein.
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <VeraenderbaresFenster kennung="kontakt"
        className="beispielfelder bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150 dark:bg-slate-900 dark:border-slate-800"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {personType === 'legal' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isEditing ? 'Kontakt bearbeiten' : 'Neuen Kontakt anlegen'}
              </h2>
              <p className="text-xs text-slate-400">
                {personType === 'legal'
                  ? 'Juristische Person / Firma / Organisation'
                  : 'Natürliche Person / Privatperson'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            aria-label="Schließen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. Auswahl: Juristische vs. Natürliche Person */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 dark:text-slate-200">
              Personenart auswählen *
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPersonType('legal')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  personType === 'legal'
                    ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-200 text-orange-950 dark:bg-orange-950/40'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <div
                  className={`p-2 rounded-lg ${
                    personType === 'legal'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
                  }`}
                >
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm">
                    Juristische Person (Firma)
                  </div>
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    Unternehmen, Sponsor, Lieferant, Behörde, Verband
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPersonType('natural')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  personType === 'natural'
                    ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-200 text-orange-950 dark:bg-orange-950/40'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <div
                  className={`p-2 rounded-lg ${
                    personType === 'natural'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
                  }`}
                >
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm">
                    Natürliche Person
                  </div>
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    Privatperson, Einzelspender, Förderer, Trainer
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Kontakttypen (Mehrfachauswahl) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider dark:text-slate-200">
                Kontakttypen / Rollen * (Mehrfachauswahl)
              </label>
              <span className="text-2xs text-slate-400">
                Klicken zum Aktivieren/Deaktivieren
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {CONTACT_TYPES_LIST.map(meta => {
                const isSelected = selectedTypes.includes(meta.id);
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => toggleType(meta.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? `${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder} ring-2 ring-orange-300 font-bold shadow-xs`
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: meta.accentColor }}
                    />
                    <span>{meta.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                );
              })}
            </div>
            {errors.types && (
              <p data-kontakt-feld="types" className="text-xs text-rose-600 mt-1 flex items-center gap-1 dark:text-rose-400">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{errors.types}</span>
              </p>
            )}
          </div>

          {/* 3. Stammdaten je nach Personenart */}
          {personType === 'legal' ? (
            /* Juristische Person: Firma */
            <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-4 dark:bg-slate-800/80 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider pb-2 border-b border-slate-200 dark:text-slate-100 dark:border-slate-800">
                <Building2 className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>Unternehmens- / Organisationsdaten</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Firmenname / Organisation *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    placeholder="z.B. Stadtwerke Musterstadt AG"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 dark:border-slate-700"
                  />
                  {errors.companyName && (
                    <p data-kontakt-feld="companyName" className="text-xs text-rose-600 mt-1 dark:text-rose-400">
                      {errors.companyName}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Rechtsform
                  </label>
                  <select
                    value={legalForm}
                    onChange={e => setLegalForm(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  >
                    {COMMON_LEGAL_FORMS.map(rf => (
                      <option key={rf} value={rf}>
                        {rf}
                      </option>
                    ))}
                  </select>
                </div>

                {legalForm === 'Sonstige' && (
                  <div className="sm:col-span-12">
                    <input
                      type="text"
                      value={customLegalForm}
                      onChange={e => setCustomLegalForm(e.target.value)}
                      placeholder="Genaue Rechtsform eingeben..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                    />
                  </div>
                )}

                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Steuernummer / USt-IdNr.
                  </label>
                  <input
                    type="text"
                    value={taxId}
                    onChange={e => setTaxId(e.target.value)}
                    placeholder="z.B. DE123456789 oder 112/5840/0199"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Handelsregister (HRB / HRA)
                  </label>
                  <input
                    type="text"
                    value={commercialRegister}
                    onChange={e => setCommercialRegister(e.target.value)}
                    placeholder="z.B. HRB 12345 (Amtsgericht Musterstadt)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>
              </div>

              {/* Ansprechpartner im Unternehmen */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2 dark:text-slate-200">
                  <Briefcase className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Ansprechpartner / Kontaktperson im Unternehmen</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Anrede
                    </label>
                    <select
                      value={cpSalutation}
                      onChange={e => setCpSalutation(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg dark:border-slate-700"
                    >
                      <option value="Herr">Herr</option>
                      <option value="Frau">Frau</option>
                      <option value="Divers">Divers</option>
                      <option value="Dr.">Dr.</option>
                      <option value="Prof.">Prof.</option>
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Vorname
                    </label>
                    <input
                      type="text"
                      value={cpFirstName}
                      onChange={e => setCpFirstName(e.target.value)}
                      placeholder="Klaus"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Nachname
                    </label>
                    <input
                      type="text"
                      value={cpLastName}
                      onChange={e => setCpLastName(e.target.value)}
                      placeholder="Bergmann"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Position / Abteilung
                    </label>
                    <input
                      type="text"
                      value={cpRole}
                      onChange={e => setCpRole(e.target.value)}
                      placeholder="z.B. Marketingleiter"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Direkte E-Mail
                    </label>
                    <input
                      type="email"
                      value={cpEmail}
                      onChange={e => setCpEmail(e.target.value)}
                      placeholder="k.bergmann@firma.de"
                      className={`w-full px-2.5 py-1.5 text-xs border rounded-lg ${errors.cpEmail ? 'border-rose-500' : 'border-slate-300 dark:border-slate-700'}`}
                    />
                    {errors.cpEmail && <p data-kontakt-feld="cpEmail" className="text-xs text-rose-600 mt-1 dark:text-rose-400">{errors.cpEmail}</p>}
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-2xs font-semibold text-slate-600 mb-1 dark:text-slate-300">
                      Durchwahl / Mobil
                    </label>
                    <input
                      type="tel"
                      value={cpPhone}
                      onChange={e => setCpPhone(e.target.value)}
                      placeholder="01234 9876-140"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg dark:border-slate-700"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Natürliche Person */
            <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-4 dark:bg-slate-800/80 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider pb-2 border-b border-slate-200 dark:text-slate-100 dark:border-slate-800">
                <User className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>Persönliche Daten (Privatperson)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Anrede
                  </label>
                  <select
                    value={natSalutation}
                    onChange={e => setNatSalutation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  >
                    <option value="Herr">Herr</option>
                    <option value="Frau">Frau</option>
                    <option value="Divers">Divers</option>
                    <option value="Dr.">Dr.</option>
                    <option value="Prof.">Prof.</option>
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Vorname
                  </label>
                  <input
                    type="text"
                    value={natFirstName}
                    onChange={e => setNatFirstName(e.target.value)}
                    placeholder="Martin"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Nachname *
                  </label>
                  <input
                    type="text"
                    required
                    value={natLastName}
                    onChange={e => setNatLastName(e.target.value)}
                    placeholder="Lindner"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                  {errors.natLastName && (
                    <p data-kontakt-feld="natLastName" className="text-xs text-rose-600 mt-1 dark:text-rose-400">
                      {errors.natLastName}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Geburtsdatum (optional)
                  </label>
                  <input
                    type="date"
                    value={natBirthDate}
                    onChange={e => setNatBirthDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                    Kontaktnummer *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactNumber}
                    onChange={e => setContactNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Wenn Legal: Kontaktnummer als Feld */}
          {personType === 'legal' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Kontaktnummer *
                </label>
                <input
                  type="text"
                  required
                  value={contactNumber}
                  onChange={e => setContactNumber(e.target.value)}
                  placeholder="z.B. K-1008"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
                {errors.contactNumber && (
                  <p data-kontakt-feld="contactNumber" className="text-xs text-rose-600 mt-1 dark:text-rose-400">{errors.contactNumber}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Kreditoren- / Debitorennr. (Buchhaltung)
                </label>
                <input
                  type="text"
                  value={creditorOrDebtorNumber}
                  onChange={e => setCreditorOrDebtorNumber(e.target.value)}
                  placeholder="z.B. KRED-70004 oder DEB-10003"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>
            </div>
          )}

          {/* 4. Kontaktdaten (Telefon, Mail, Web) */}
          <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider pb-2 border-b border-slate-100 dark:text-slate-100 dark:border-slate-800">
              <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Kommunikation & Online</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  E-Mail-Adresse
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="kontakt@example.de"
                    className={`w-full pl-9 pr-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 ${errors.email ? 'border-rose-500' : 'border-slate-300 dark:border-slate-700'}`}
                  />
                </div>
                {errors.email && <p data-kontakt-feld="email" className="text-xs text-rose-600 mt-1 dark:text-rose-400">{errors.email}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Telefon (Festnetz / Zentrale)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="01234 56789"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Mobiltelefon
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={e => setMobile(e.target.value)}
                  placeholder="0171 1234567"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Website
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
                  <input
                    type="url"
                    value={website}
                    onChange={e => setWebsite(e.target.value)}
                    placeholder="https://www.example.de"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. Anschrift */}
          <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider pb-2 border-b border-slate-100 dark:text-slate-100 dark:border-slate-800">
              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Anschrift & Standort</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-9">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Straße
                </label>
                <input
                  type="text"
                  value={address.street}
                  onChange={e =>
                    setAddress({ ...address, street: e.target.value })
                  }
                  placeholder="Hauptstraße"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Hausnummer
                </label>
                <input
                  type="text"
                  value={address.houseNumber}
                  onChange={e =>
                    setAddress({ ...address, houseNumber: e.target.value })
                  }
                  placeholder="12a"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  PLZ
                </label>
                <input
                  type="text"
                  value={address.zip}
                  onChange={e =>
                    setAddress({ ...address, zip: e.target.value })
                  }
                  placeholder="12345"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Ort
                </label>
                <input
                  type="text"
                  value={address.city}
                  onChange={e =>
                    setAddress({ ...address, city: e.target.value })
                  }
                  placeholder="Musterstadt"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Land
                </label>
                <input
                  type="text"
                  value={address.country}
                  onChange={e =>
                    setAddress({ ...address, country: e.target.value })
                  }
                  placeholder="Deutschland"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>
            </div>
          </div>

          {/* 6. Bankverbindung (IBAN / BIC) */}
          <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider pb-2 border-b border-slate-100 dark:text-slate-100 dark:border-slate-800">
              <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Bankverbindung (für Überweisungen & Lastschriften)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  IBAN
                </label>
                <input
                  type="text"
                  value={iban}
                  onChange={e => setIban(e.target.value)}
                  placeholder="DE00 0000 0000 0000 0000 00"
                  className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:ring-2 focus:ring-orange-500 ${errors.iban ? 'border-rose-500' : 'border-slate-300 dark:border-slate-700'}`}
                />
                {errors.iban && <p data-kontakt-feld="iban" className="text-xs text-rose-600 mt-1 dark:text-rose-400">{errors.iban}</p>}
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  BIC
                </label>
                <input
                  type="text"
                  value={bic}
                  onChange={e => setBic(e.target.value)}
                  placeholder="SPKDMUSTXXX"
                  className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:ring-2 focus:ring-orange-500 ${errors.bic ? 'border-rose-500' : 'border-slate-300 dark:border-slate-700'}`}
                />
                {errors.bic && <p data-kontakt-feld="bic" className="text-xs text-rose-600 mt-1 dark:text-rose-400">{errors.bic}</p>}
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Kreditinstitut (Bankname)
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={e => setBankName(e.target.value)}
                  placeholder="Sparkasse Musterstadt"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                  Kontoinhaber
                </label>
                <input
                  type="text"
                  value={accountHolder}
                  onChange={e => setAccountHolder(e.target.value)}
                  placeholder="Falls abweichend vom Kontaktnamen"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
                />
              </div>
            </div>
          </div>

          {/* 7. Notizen & Schlagwörter */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                Notizen & Vereinbarungen
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="z.B. Sponsoringvereinbarung 2026/27, Konditionen, Ansprechzeiten..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 resize-none dark:border-slate-700"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-slate-200">
                Schlagwörter / Tags
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={e => setTagsInput(e.target.value)}
                placeholder="Bandenwerbung, Großkunde, A-Jugend (kommagetrennt)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 dark:border-slate-700"
              />
              <p className="text-2xs text-slate-400 mt-1">
                Mit Komma getrennt eingeben
              </p>
            </div>
          </div>
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0 dark:bg-slate-800 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer dark:text-slate-200 dark:hover:bg-slate-600"
          >
            Abbrechen
          </button>

          {/* Hinweis neben dem Knopf: Die Fehlermeldung selbst steht oft
              außerhalb des sichtbaren Bereichs (T-18). */}
          {Object.keys(errors).length > 0 && (
            <p className="ml-auto mr-3 text-xs font-semibold text-rose-600 flex items-center gap-1 dark:text-rose-400">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {KONTAKT_FEHLER_REIHENFOLGE.map(feld => errors[feld]).find(Boolean) || 'Bitte die rot markierten Angaben prüfen.'}
              </span>
            </p>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{isEditing ? 'Änderungen speichern' : 'Kontakt anlegen'}</span>
          </button>
        </div>
      </VeraenderbaresFenster>
    </div>
  );
};
