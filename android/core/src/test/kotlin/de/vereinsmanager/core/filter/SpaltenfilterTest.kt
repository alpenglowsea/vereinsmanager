package de.vereinsmanager.core.filter

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** Dieselben Fälle wie `spaltenfilter.test.ts` am Desktop. */
class SpaltenfilterTest {
    data class Z(val nk: List<String>, val betrag: Double, val datum: String, val notiz: String? = null)

    private val zeilen = listOf(
        Z(listOf("40000 - Beiträge"), 100.0, "2026-01-10"),
        Z(listOf("40400 - Spenden"), -30.0, "2026-02-01", "Rückerstattung"),
        Z(listOf("60000 - Sport", "40000 - Beiträge"), -80.0, "2026-03-05"),
        Z(emptyList(), 10.0, ""),
    )
    private val nk = Feld.texte<Z>("nummernkreis", "Nummernkreis") { it.nk }
    private val betrag = Feld.zahl<Z>("amount", "Betrag") { it.betrag }
    private val datum = Feld.datum<Z>("date", "Datum") { it.datum }
    private val notiz = Feld.text<Z>("notes", "Notizen") { it.notiz }
    private val felder = listOf(nk, betrag, datum, notiz)

    @Test fun werteMitAnzahlLeerZuletzt() {
        assertEquals(
            listOf("40000 - Beiträge" to 2, "40400 - Spenden" to 1, "60000 - Sport" to 1, Spaltenfilter.LEER to 1),
            Spaltenfilter.werteListe(zeilen, nk),
        )
    }

    @Test fun mehrereWerteJeEintrag() {
        val z = Spaltenfilter.mit(emptyMap(), "nummernkreis", FeldFilter.Werte(setOf("40000 - Beiträge")))
        assertEquals(listOf(100.0, -80.0), Spaltenfilter.filtere(zeilen, felder, z).map { it.betrag })
        assertEquals(3, Spaltenfilter.filtere(zeilen, felder, mapOf("notes" to FeldFilter.Werte(setOf(Spaltenfilter.LEER)))).size)
        assertEquals(0, Spaltenfilter.filtere(zeilen, felder, mapOf("notes" to FeldFilter.Werte(emptySet()))).size)
    }

    @Test fun vonBisEinschliesslich() {
        assertEquals(listOf(-30.0, 10.0), Spaltenfilter.filtere(zeilen, felder, mapOf("amount" to FeldFilter.Bereich("-30", "10"))).map { it.betrag })
        assertEquals(4, Spaltenfilter.filtere(zeilen, felder, mapOf("amount" to FeldFilter.Bereich())).size)
        assertEquals(listOf(-30.0, -80.0), Spaltenfilter.filtere(zeilen, felder, mapOf("date" to FeldFilter.Bereich("2026-02-01", "2026-03-05"))).map { it.betrag })
        assertFalse(Spaltenfilter.passt(zeilen[3], datum, FeldFilter.Bereich(von = "2026-01-01")))
        assertEquals(1234.5, Spaltenfilter.alsZahl("1.234,50")!!, 0.0)
        assertEquals(1234.5, Spaltenfilter.alsZahl("1234.5")!!, 0.0)
        assertNull(Spaltenfilter.alsZahl("abc"))
    }

    @Test fun werteListeNachUebrigenFiltern() {
        val z = mapOf("nummernkreis" to FeldFilter.Werte(setOf("40000 - Beiträge")), "amount" to FeldFilter.Bereich(bis = "0"))
        assertEquals(listOf(-80.0), Spaltenfilter.filtere(zeilen, felder, z).map { it.betrag })
        val ohne = Spaltenfilter.filtere(zeilen, felder, z, ausser = "nummernkreis")
        assertEquals(listOf("40000 - Beiträge", "40400 - Spenden", "60000 - Sport"), Spaltenfilter.werteListe(ohne, nk).map { it.first })
    }

    @Test fun ohneFilterLeereMapUndChiptext() {
        val a = Spaltenfilter.mit(emptyMap(), "amount", FeldFilter.Bereich(von = "5"))
        assertEquals(emptyMap<String, FeldFilter>(), Spaltenfilter.mit(a, "amount", null))
        assertEquals(emptyMap<String, FeldFilter>(), Spaltenfilter.mit(a, "amount", FeldFilter.Bereich()))
        assertEquals("Nummernkreis: 40000 - Beiträge", Spaltenfilter.chipText(nk, FeldFilter.Werte(setOf("40000 - Beiträge"))))
        assertEquals("Betrag: ab 1 bis 9", Spaltenfilter.chipText(betrag, FeldFilter.Bereich("1", "9")))
        assertEquals("Datum: ab 01.02.2026", Spaltenfilter.chipText(datum, FeldFilter.Bereich(von = "2026-02-01")))
        assertEquals(listOf("Konto 2", "Konto 10"), Spaltenfilter.werteListe(listOf("Konto 10", "Konto 2"), Feld.text<String>("x", "x") { it }).map { it.first })
    }
}
