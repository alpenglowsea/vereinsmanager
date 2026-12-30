package de.vereinsmanager.core.settings

import de.vereinsmanager.core.donation.Unterschrift
import de.vereinsmanager.core.donation.UnterschriftBlock
import de.vereinsmanager.core.donation.Unterschriften
import de.vereinsmanager.core.donation.Zeichnung
import de.vereinsmanager.core.store.InMemoryDocumentStore
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gleiche Fälle wie Desktop `vorstandsUnterschriften.test.ts`, dazu das Speichern. */
class VorstandsUnterschriftenTest {
    private val v = VorstandsUnterschriften
    private fun u(x: Double) = Unterschrift(3.0, listOf(listOf(0.0 to 0.0, x to 1.0)))
    private val vorstand = listOf(Vorstandsmitglied("a", "1. Vorsitzende", "Anna Berg"), Vorstandsmitglied("b", "Kassenwart", "Bernd  Tal"))

    @Test fun eineJeDokumentMehrereBeimProtokoll() {
        var l = v.setzeUnterschrift(v.setzeUnterschrift(vorstand, "a", u(0.1)), "b", u(0.2))
        for (d in listOf(v.SPENDE, v.PROTOKOLL)) l = v.setze(v.setze(l, "a", d, true), "b", d, true)
        assertEquals(v.fuer(l, v.SPENDE), VorstandsUnterschriften.Hinterlegt("Bernd  Tal", "Kassenwart", u(0.2)))
        assertEquals(listOf(v.PROTOKOLL), l[0].dokumente)
        assertEquals(u(0.1), v.fuerProtokoll(l, "anna berg")); assertEquals(u(0.2), v.fuerProtokoll(l, "Bernd Tal"))
        assertNull(v.fuer(l, v.RECHNUNG))
    }

    @Test fun fremdeUndNichtFreigegebeneNamenBekommenKeine() {
        val l = v.setzeUnterschrift(vorstand, "a", u(0.1))
        assertNull(v.fuerProtokoll(l, "Anna Berg"))
        assertNull(v.fuerProtokoll(v.setze(l, "a", v.PROTOKOLL, true), "Anna")); assertNull(v.fuerProtokoll(v.setze(l, "a", v.PROTOKOLL, true), ""))
        assertNull(v.fuer(v.setze(vorstand, "a", v.RECHNUNG, true), v.RECHNUNG))
        assertEquals(vorstand[0], v.setzeUnterschrift(v.ordneZu(vorstand, "a", u(0.3)), "a", null)[0])
    }

    @Test fun nameImProtokollUndHinweise() {
        val l = v.setzeUnterschrift(vorstand, "a", u(0.1))
        val frei = v.setze(l, "a", v.PROTOKOLL, true)
        for (n in listOf("Berg, Anna", "Dr. Anna Berg", "anna  BERG")) assertEquals(u(0.1), v.fuerProtokoll(frei, n))
        assertNull(v.fuerProtokoll(frei, "Anna Bergmann"))
        assertTrue(v.protokollHinweis(l, false, "Anna Berg")!!.contains("nicht für Protokolle freigegeben"))
        assertTrue(v.protokollHinweis(l, false, "Bernd Tal")!!.contains("nur für Anna Berg"))
        assertNull(v.protokollHinweis(frei, false, "Anna Berg"))
        assertTrue(v.protokollHinweis(vorstand, true, "Anna Berg")!!.contains("gehört noch niemandem"))
        assertNull(v.protokollHinweis(vorstand, false, "Anna Berg"))
    }

    @Test fun fruehereUnterschriftBleibtBisSieZugeordnetIst() {
        val s = InMemoryDocumentStore()
        Unterschriften.speichern(s, u(0.5))
        fun settings() = s.get(Vereinsdaten.BEREICH, Vereinsdaten.ID)
        Vorstand.speichern(s, vorstand)
        assertEquals(u(0.5), v.ohneNamen(settings())); assertEquals(u(0.5), Unterschriften.lesen(s))
        val l = Vorstand.speichern(s, v.ordneZu(vorstand, "b", u(0.5)))
        assertNull(v.ohneNamen(settings())); assertEquals(u(0.5), Unterschriften.lesen(s)); assertEquals(u(0.5), l[1].unterschrift)
        // Person gelöscht: Die Unterschrift verschwindet mit ihr
        Vorstand.speichern(s, listOf(vorstand[0]))
        assertNull(Unterschriften.lesen(s))
        Unterschriften.speichern(s, u(0.5)); Vorstand.speichern(s, vorstand, ohneNamenBehalten = false)
        assertNull(Unterschriften.lesen(s))
    }

    @Test fun formatWieDesktopUndFremdeFelderBleiben() {
        val s = InMemoryDocumentStore()
        s.put(Vereinsdaten.BEREICH, Vereinsdaten.ID, Json.parseToJsonElement("""{"id":"main","boardMembers":[{"id":"a","role":"1. Vorsitzende","name":"Anna Berg","neuesFeld":7,
            "signature":{"aspect":3,"strokes":[[[0,0],[0.1,1]]]},"signatureFor":["protocol","kuenftig"]}]}""").jsonObject)
        val l = Vorstand.lesen(s)
        assertEquals(u(0.1), l[0].unterschrift); assertEquals(listOf("protocol", "kuenftig"), l[0].dokumente)
        Vorstand.speichern(s, l)
        val o = (s.get(Vereinsdaten.BEREICH, Vereinsdaten.ID)!!["boardMembers"] as JsonArray)[0].jsonObject
        assertEquals("7", (o["neuesFeld"] as JsonPrimitive).content)
        assertEquals(l, Vorstand.lesen(s))
    }

    @Test fun blockBleibtInSeinerHoehe() {
        val z = UnterschriftBlock.bauen(VorstandsUnterschriften.Hinterlegt("Anna Berg", "1. Vorsitzende", u(1.0)), 20.0, 100.0)
        assertEquals(listOf("Anna Berg", "1. Vorsitzende"), z.filterIsInstance<Zeichnung.Text>().map { it.text })
        assertTrue(z.filterIsInstance<Zeichnung.Linienzug>().flatMap { it.punkte }.all { it.second in 100.0..111.0 && it.first in 20.0..90.0 })
    }
}
