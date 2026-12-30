package de.vereinsmanager.core.members

import de.vereinsmanager.core.antrag.BeitragsVorgabe
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.math.BigDecimal
import java.time.LocalDate

class AustrittTest {
    private val heute = LocalDate.of(2026, 12, 30)
    private val arten = Mitgliedsarten.STANDARD
    private val vorgaben = mapOf("full" to BeitragsVorgabe("120", "yearly"), "youth" to BeitragsVorgabe("5,50", "monthly"))
    private val aktiv = MemberForm(id = "m1", number = "1", entryDate = "2020-01-01", type = "family", fee = "84,5", feePeriod = "half_yearly", paymentMethod = "transfer")

    private fun log(zeit: String, vararg w: Triple<String, String, String>) = Json.parseToJsonElement(
        """{"memberId":"m1","timestamp":"$zeit","changes":[${w.joinToString { """{"field":"${it.first}","oldValue":"${it.second}","newValue":"${it.third}"}""" }}]}""",
    ).jsonObject
    private val austritt = log(
        "2026-05-01T10:00:00Z", Triple("membershipType", "Familie", "Ausgetreten"), Triple("feeAmount", "1.234,50\u00a0€", "–"),
        Triple("feePeriod", "halbjährlich", "beitragsfrei"), Triple("paymentMethod", "Überweisung", "Beitragsfrei"),
    )

    @Test
    fun protokollLesen() {
        assertEquals(Austritt.Stand("family", BigDecimal("1234.50"), "half_yearly", "transfer"), Austritt.ausProtokoll(listOf(austritt), "m1", arten))
        assertNull(Austritt.ausProtokoll(listOf(austritt), "m2", arten))
        // Neuester Austritt gilt; ältere Einträge des Desktops stehen mit Kennungen im Protokoll
        val neu = log("2026-06-01T10:00:00Z", Triple("membershipType", "full", "ausgetreten"), Triple("feeAmount", "60", "0"), Triple("feePeriod", "yearly", "none"), Triple("paymentMethod", "sepa", "exempt"))
        assertEquals(Austritt.Stand("full", BigDecimal("60"), "yearly", "sepa"), Austritt.ausProtokoll(listOf(neu, austritt), "m1", arten))
    }

    @Test
    fun zuruecknehmenMitFrueheremBeitrag() {
        val raus = MemberRules.setStatus(aktiv, "terminated", heute)
        assertEquals(listOf("0", "none", "exempt", "2026-12-30"), listOf(raus.fee, raus.feePeriod, raus.paymentMethod, raus.exitDate))
        assertEquals(aktiv, MemberRules.setStatus(raus, "active", heute, vorher = Austritt.stand(aktiv), vorgaben = vorgaben))
        val r = MemberBulk.anwenden(raus, BulkEdit(status = "passive"), heute, vorher = Austritt.ausProtokoll(listOf(austritt), "m1", arten), vorgaben = vorgaben).form
        assertEquals(listOf("passive", "family", "1234,5", "half_yearly", "transfer", ""), listOf(r.status, r.type, r.fee, r.feePeriod, r.paymentMethod, r.exitDate))
    }

    @Test
    fun ohneProtokollGiltDieVorgabe() {
        val raus = MemberRules.setStatus(aktiv, "terminated", heute)
        val (f, h) = Austritt.zuruecknehmen(raus, null, "youth", arten, vorgaben)
        assertEquals(listOf("youth", "5,5", "monthly", "transfer", ""), listOf(f.type, f.fee, f.feePeriod, f.paymentMethod, f.exitDate))
        assertEquals(Austritt.Herkunft.VORGABE, h)
        assertEquals("sepa", Austritt.zuruecknehmen(raus.copy(iban = "DE1"), null, "youth", arten, vorgaben).first.paymentMethod)
    }

    @Test
    fun beitragsfreieBleibenBeitragsfrei() {
        val raus = MemberRules.setStatus(aktiv, "terminated", heute)
        assertEquals("none", MemberRules.setType(raus, "honorary", heute, vorher = Austritt.stand(aktiv), vorgaben = vorgaben).feePeriod)
        val frei = Austritt.ausProtokoll(listOf(log("2026-05-01T10:00:00Z", Triple("membershipType", "Vollmitglied", "Ausgetreten"))), "m1", arten)
        assertEquals("exempt", MemberRules.setStatus(raus, "active", heute, vorher = frei, vorgaben = vorgaben).paymentMethod)
    }

    @Test
    fun kuenftigesAustrittsdatumBleibtBeimStatuswechsel() {
        assertEquals("2027-06-30", MemberRules.setStatus(aktiv.copy(exitDate = "2027-06-30"), "passive", heute).exitDate)
    }
}
