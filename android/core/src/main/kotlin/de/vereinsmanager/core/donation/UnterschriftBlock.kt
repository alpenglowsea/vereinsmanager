package de.vereinsmanager.core.donation

import de.vereinsmanager.core.settings.VorstandsUnterschriften

/** Unterschrift mit Name und Funktion darunter, für Rechnung und Einladung (gleiche Maße wie Desktop `unterschriftBlock`). */
object UnterschriftBlock {
    /** Höhe in mm */
    const val HOEHE = 23.0
    private const val SCHRIFT = 0xFF334155.toInt()

    fun bauen(h: VorstandsUnterschriften.Hinterlegt, x: Double, y: Double): List<Zeichnung> = buildList {
        val hoehe = minOf(11.0, 70.0 / h.u.seitenverhaeltnis)
        val breite = hoehe * h.u.seitenverhaeltnis
        val oben = y + 11.0 - hoehe
        for (st in h.u.striche) if (st.size >= 2) add(Zeichnung.Linienzug(st.map { (px, py) -> (x + px * breite) to (oben + py * hoehe) }))
        add(Zeichnung.Text(h.name, x, y + 16.0, 9.0, farbe = SCHRIFT))
        if (h.funktion.isNotBlank()) add(Zeichnung.Text(h.funktion, x, y + 20.0, 9.0, farbe = SCHRIFT))
    }
}
