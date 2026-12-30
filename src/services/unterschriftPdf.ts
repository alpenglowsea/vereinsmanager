import type { jsPDF } from 'jspdf';
import { Unterschrift, unterschriftImPdf } from '../utils/unterschrift';
import type { HinterlegteUnterschrift } from '../utils/vorstandsUnterschriften';

/** Zeichnet eine Unterschrift als Linienzüge (scharf in jeder Größe), auf der Linie `grundlinie` stehend. */
export function zeichneUnterschriftLinien(doc: jsPDF, u: Unterschrift, x: number, grundlinie: number): void {
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  for (const zug of unterschriftImPdf(u, x, grundlinie)) {
    for (let i = 1; i < zug.length; i++) doc.line(zug[i - 1][0], zug[i - 1][1], zug[i][0], zug[i][1]);
  }
  doc.setLineWidth(0.25);
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
}

/** Höhe von Unterschrift, Name und Funktion unter einem Brief (mm). */
export const UNTERSCHRIFT_BLOCK = 23;

/** Unterschrift mit Name und Funktion darunter, ab `y`; gibt die Höhe darunter zurück. */
export function unterschriftBlock(doc: jsPDF, h: HinterlegteUnterschrift, x: number, y: number): number {
  zeichneUnterschriftLinien(doc, h.u, x, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(h.name, x, y + 16);
  if (h.funktion) doc.text(h.funktion, x, y + 20);
  return y + UNTERSCHRIFT_BLOCK;
}
