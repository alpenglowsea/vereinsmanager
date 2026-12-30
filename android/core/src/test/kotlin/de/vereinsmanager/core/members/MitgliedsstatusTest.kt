package de.vereinsmanager.core.members

import de.vereinsmanager.core.settings.Vereinsdaten
import de.vereinsmanager.core.store.InMemoryDocumentStore
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZonedDateTime

/** Gleiche Fälle wie Desktop `mitgliedsstatus.test.ts`. */
class MitgliedsstatusTest {
    private fun obj(json: String) = Json.parseToJsonElement(json).jsonObject
    private val jetzt = ZonedDateTime.parse("2026-12-30T10:00:00+01:00")
    private val heute = LocalDate.of(2026, 12, 30)
    private val probe = Mitgliedsstatus.lesen(obj("""{"membershipStatuses":[
        {"id":"active","name":"Aktiv"},{"id":"status-probe","name":"Probemitglied","basis":"active"},
        {"id":"status-pause","name":"Elternzeit","basis":"suspended"},{"id":"kaputt","name":"X","basis":"unsinn"},
        {"id":"status-probe","name":"doppelt","basis":"passive"}]}"""))

    private fun mitglied(id: String, status: String, eigen: String = "") = obj(
        """{"id":"$id","memberNumber":"M-$id","firstName":"A","lastName":"$id","status":"$status",${if (eigen.isEmpty()) "" else "\"statusId\":\"$eigen\","}
        "membershipType":"full","feeAmount":120,"feePeriod":"yearly","paymentMethod":"sepa","entryDate":"2020-01-01","fremd":"bleibt"}""",
    )

    @Test fun ohneListeGeltenDieVierBisherigen() = assertEquals(Mitgliedsstatus.STANDARD, Mitgliedsstatus.lesen(null as JsonObject?))

    @Test fun unbrauchbaresFaelltWegUndStandardKommtDazu() {
        assertEquals(listOf("active", "status-probe", "status-pause", "passive", "suspended", "terminated"), probe.map { it.id })
        val p = Mitgliedsstatus.lesen(obj("""{"membershipStatuses":[{"id":"passive","name":"Förderer","basis":"terminated"}]}""")).first()
        assertEquals(MitgliedsStatus("passive", "Förderer", "passive"), p)
    }

    @Test fun amMitgliedStehtDasVerhaltenUndZusaetzlichDerEigeneStatus() {
        assertEquals("suspended" to "status-pause", Mitgliedsstatus.felder(probe, "status-pause"))
        assertEquals("passive" to "", Mitgliedsstatus.felder(probe, "passive"))
        assertEquals("Elternzeit", Mitgliedsstatus.name(probe, Member.from(mitglied("1", "suspended", "status-pause"))))
        assertEquals("terminated", Mitgliedsstatus.kennung(probe, "terminated", "status-probe"))
        assertEquals("active", Mitgliedsstatus.kennung(probe, "active", "fremd"))
    }

    @Test fun loeschenWiederherstellenUndPflichtstatus() {
        val weg = Mitgliedsstatus.loeschen(probe, "status-probe")
        assertEquals("Probemitglied (gelöscht)", Mitgliedsstatus.nameVon(weg, "status-probe"))
        assertFalse("status-probe" in Mitgliedsstatus.auswahl(weg)); assertTrue("status-probe" in Mitgliedsstatus.auswahl(weg, "status-probe"))
        assertEquals(probe, Mitgliedsstatus.wiederherstellen(weg, "status-probe"))
        assertEquals(probe, Mitgliedsstatus.loeschen(probe, "active"))
    }

    @Test fun namenPruefenUndRundlauf() {
        val neu = Mitgliedsstatus.neu(probe, " Aktiv ", "passive", 1000)
        assertEquals("Diesen Namen gibt es schon.", Mitgliedsstatus.pruefen(probe + neu)["name.${neu.id}"])
        assertTrue(Mitgliedsstatus.neu(probe + neu, "Y", "active", 1000).id != neu.id)
        assertEquals(probe, Mitgliedsstatus.lesen(JsonObject(mapOf(Mitgliedsstatus.SCHLUESSEL to Mitgliedsstatus.json(probe)))))
        // Genau so schreibt es der Desktop
        assertEquals("""{"id":"status-probe","name":"Probemitglied","basis":"active"}""", Mitgliedsstatus.json(probe)[1].toString())
        assertEquals("status-pause", Mitgliedsstatus.ausText(probe, " elternzeit ")); assertNull(Mitgliedsstatus.ausText(probe, "irgendwas"))
    }

    @Test fun formularUndDokument() {
        val m = mitglied("1", "active")
        val f = MemberRules.setStatus(MemberRules.von(Member.from(m)), "status-pause", heute, statusListe = probe)
        val d = MemberDocument.build(f, m, jetzt)
        assertEquals(listOf("suspended", "status-pause", "bleibt"), listOf("status", "statusId", "fremd").map { (d[it] as JsonPrimitive).content })
        assertEquals("120", f.fee)
        val zurueck = MemberDocument.build(MemberRules.setStatus(MemberRules.von(Member.from(d)), "active", heute, statusListe = probe), d, jetzt)
        assertFalse("statusId" in zurueck)
        assertEquals("", MemberRules.setType(f, "ausgetreten", heute).statusId)
        assertEquals("" to "active", MemberRules.setStatus(f, "terminated", heute, statusListe = probe).let { MemberRules.setType(it, "full", heute) }.let { it.statusId to it.status })
    }

    @Test fun filterSortierungUndImport() {
        val ms = listOf(mitglied("1", "active", "status-probe"), mitglied("2", "active"), mitglied("3", "suspended", "status-pause")).map { Member.from(it) }
        assertEquals(listOf("1"), MemberList.filter(ms, MemberFilter(status = "status-probe"), probe).map { it.id })
        assertEquals(listOf("2"), MemberList.filter(ms, MemberFilter(status = "active"), probe).map { it.id })
        assertEquals(listOf("2", "3", "1"), MemberList.sort(ms, SortKey.STATUS, statusListe = probe).map { it.id })
        val t = MemberCsv.parse("Vorname;Nachname;Status\nA;B;Elternzeit\nC;D;passiv\n")
        val z = MemberCsv.umwandeln(t.rows, MemberCsv.erkenneSpalten(t.headers), emptyList(), listOf("X"), null, heute, statusListe = probe)
        assertEquals(listOf("suspended" to "status-pause", "passive" to ""), z.map { it.form.status to it.form.statusId })
    }

    @Test fun speichernVerschiebtMitHistorie() {
        val s = InMemoryDocumentStore()
        s.put(Vereinsdaten.BEREICH, Vereinsdaten.ID, JsonObject(mapOf("clubName" to JsonPrimitive("V"), Mitgliedsstatus.SCHLUESSEL to Mitgliedsstatus.json(probe))))
        listOf(mitglied("1", "active", "status-probe"), mitglied("2", "active"), mitglied("3", "suspended", "status-pause")).forEach { s.put(MemberStore.AREA, (it["id"] as JsonPrimitive).content, it) }
        val neu = Mitgliedsstatus.loeschen(Mitgliedsstatus.loeschen(probe, "status-probe"), "status-pause")
        Mitgliedsstatus.speichern(s, neu, mapOf("status-probe" to "passive"), jetzt)
        val a = s.get(MemberStore.AREA, "1")!!
        assertEquals("passive", (a["status"] as JsonPrimitive).content); assertFalse("statusId" in a)
        assertEquals("120", (a["feeAmount"] as JsonPrimitive).content)
        assertEquals("status-pause", (s.get(MemberStore.AREA, "3")!!["statusId"] as JsonPrimitive).content)
        assertEquals("V", (s.get(Vereinsdaten.BEREICH, Vereinsdaten.ID)!!["clubName"] as JsonPrimitive).content)
        fun aenderung(id: String) = s.all(MemberStore.LOG).filter { (it["memberId"] as JsonPrimitive).content == id }.flatMap { it["changes"] as JsonArray }
            .map { it.jsonObject }.filter { (it["field"] as JsonPrimitive).content == "status" }.map { (it["oldValue"] as JsonPrimitive).content to (it["newValue"] as JsonPrimitive).content }
        assertEquals(listOf("Probemitglied (gelöscht)" to "Passiv"), aenderung("1"))
        assertEquals(emptyList<Pair<String, String>>(), aenderung("2"))
        assertEquals(listOf("Elternzeit" to "Elternzeit (gelöscht)"), aenderung("3"))
    }

    @Test fun exportierterNameEinesGeloeschtenStatusWirdWiederErkannt() {
        val weg = Mitgliedsstatus.loeschen(probe, "status-pause")
        assertEquals("status-pause", Mitgliedsstatus.ausText(weg, Mitgliedsstatus.nameVon(weg, "status-pause")))
        assertNull(Mitgliedsstatus.ausText(weg, "Elternzeit"))
    }

    @Test fun kachelnZaehlenGenauDenStatusAusgetretenBehaeltDenEigenen() {
        val ms = listOf(mitglied("1", "active", "status-probe"), mitglied("2", "active")).map { Member.from(it) }
        assertEquals(1, MemberList.stats(ms, emptyList(), probe).active)
        val raus = probe + MitgliedsStatus("status-tot", "Verstorben", "terminated")
        val f = MemberRules.setStatus(MemberRules.von(ms[1]), "status-tot", heute, statusListe = raus)
        assertEquals("status-tot", MemberRules.setType(f, "ausgetreten", heute).statusId)
    }

    @Test fun verschiebeKetteEndetBeimLetztenZiel() {
        val s = InMemoryDocumentStore()
        s.put(Vereinsdaten.BEREICH, Vereinsdaten.ID, JsonObject(mapOf(Mitgliedsstatus.SCHLUESSEL to Mitgliedsstatus.json(probe))))
        s.put(MemberStore.AREA, "1", mitglied("1", "active", "status-probe"))
        val neu = Mitgliedsstatus.loeschen(Mitgliedsstatus.loeschen(probe, "status-probe"), "status-pause")
        Mitgliedsstatus.speichern(s, neu, mapOf("status-probe" to "status-pause", "status-pause" to "passive"), jetzt)
        assertEquals("passive" to "", Member.from(s.get(MemberStore.AREA, "1")!!).let { it.status to it.statusId })
    }

    @Test fun ergaenzenNimmtStatusDazuUndKeineFremdeUnterschriftOhneNamen() {
        val datei = obj("""{"membershipStatuses":[{"id":"active","name":"Anders","basis":"active"},{"id":"status-neu","name":"Neu","basis":"passive"}],
            "signature":{"aspect":3,"strokes":[[[0,0],[1,1]]]},"boardMembers":[{"id":"x","role":"R","name":"N","signatureFor":["donation"]}]}""")
        val hier = obj("""{"membershipStatuses":[{"id":"active","name":"Aktiv","basis":"active"}],"boardMembers":[{"id":"y","role":"R","name":"Hier"}]}""")
        val e = de.vereinsmanager.core.backup.BackupMerge.ergaenzeStammdaten(datei, hier, JsonObject(emptyMap()))!!
        assertEquals(listOf("active" to "Aktiv", "status-neu" to "Neu"), Mitgliedsstatus.lesen(e).take(2).map { it.id to it.name })
        assertFalse("signature" in e)
        assertTrue("signature" in de.vereinsmanager.core.backup.BackupMerge.ergaenzeStammdaten(datei, obj("""{"id":"main"}"""), JsonObject(emptyMap()))!!)
    }
}
