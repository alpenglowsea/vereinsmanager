import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ClubInvoice, ClubSettings, Meeting } from '../types';
import { InvoicePdfService } from './invoicePdfService';
import { MeetingPdfService } from './meetingPdfService';

const { data } = JSON.parse(readFileSync('testdaten/Testverein.json', 'utf8')) as {
  data: { settings: ClubSettings; invoices: ClubInvoice[]; meetings: Meeting[] };
};
const einstellungen = Array.isArray(data.settings) ? (data.settings[0] as ClubSettings) : data.settings;
const mit = (dok: string): ClubSettings => ({
  ...einstellungen,
  boardMembers: einstellungen.boardMembers!.map((m, i) => (i === 1 ? { ...m, signature: einstellungen.signature, signatureFor: [dok] } : m))
});
const name = einstellungen.boardMembers![1].name;
const anzahl = (pdf: string, text: string) => pdf.split(text).length - 1;

describe('Hinterlegte Unterschrift in Rechnung und Einladung', () => {
  it('Rechnung: nur, wenn sie für Rechnungen festgelegt ist', async () => {
    const pdf = async (s: ClubSettings) => (await InvoicePdfService.generateInvoicePdf(data.invoices[0], s)).output();
    const ohne = await pdf(mit('invitation'));
    const mitU = await pdf(mit('invoice'));
    expect(anzahl(mitU, `(${name})`)).toBe(anzahl(ohne, `(${name})`) + 1);
    expect(mitU.length).toBeGreaterThan(ohne.length + 500);
  });
  it('Einladung: nur, wenn sie für Einladungen festgelegt ist', async () => {
    const pdf = async (s: ClubSettings) => (await MeetingPdfService.generateInvitationPdf(data.meetings[0], s)).output();
    const ohne = await pdf(mit('invoice'));
    const mitU = await pdf(mit('invitation'));
    expect(anzahl(mitU, `(${name})`)).toBe(anzahl(ohne, `(${name})`) + 1);
    // Unterschreibt jemand, steht unter dem Gruß nicht zusätzlich die Leitung
    const leitung = `(${data.meetings[0].chairperson})`;
    expect(anzahl(mitU, leitung)).toBe(anzahl(ohne, leitung) - 1);
    expect(mitU.length).toBeGreaterThan(ohne.length + 500);
  });
});
