package de.vereinsmanager.core.members

import de.vereinsmanager.core.antrag.BeitragsVorgabe
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.math.BigDecimal

/**
 * Einen Austritt zurücknehmen (30.12.2026), gleiche Regeln wie Desktop `austritt.ts`: Das Austrittsdatum fällt weg; Art, Beitrag,
 * Zahlweise und Zahlungsart kommen aus dem noch offenen Formular, sonst aus dem Änderungsprotokoll, sonst aus der
 * Beitragsvorgabe der Mitgliedsart. Vorher blieb alles auf „ausgetreten, beitragsfrei“ stehen.
 */
object Austritt {
    /** [typ] ist leer, wenn die frühere Art nicht mehr zuzuordnen ist. [exitDate] nur aus dem offenen Formular. */
    data class Stand(val typ: String, val beitrag: BigDecimal, val periode: String, val zahlart: String, val exitDate: String = "")

    enum class Herkunft { VORHER, VORGABE }

    fun ausgetreten(f: MemberForm) = f.status == "terminated" || Mitgliedsarten.istAustritt(f.type)

    fun stand(f: MemberForm) = Stand(f.type, f.feeValue, f.feePeriod, f.paymentMethod, f.exitDate)

    private fun t(o: JsonObject, k: String) = (o[k] as? JsonPrimitive)?.contentOrNull?.trim()

    private fun kennung(texte: Map<String, String>, wert: String?): String? =
        texte.entries.firstOrNull { it.key.equals(wert, ignoreCase = true) || it.value.equals(wert, ignoreCase = true) }?.key

    /** „1.234,50 €“ (neue Einträge) oder „120.5“ (ältere Einträge). */
    private fun betrag(wert: String?): BigDecimal? = wert?.let { w ->
        (if (',' in w) w.filter { it.isDigit() || it == ',' }.replace(',', '.') else w).toBigDecimalOrNull()
    }

    /** Stand vor dem letzten Austritt laut Änderungsprotokoll [logs]; null, wenn dort nichts Brauchbares steht. */
    fun ausProtokoll(logs: List<JsonObject>, memberId: String, arten: List<MitgliedsArt>): Stand? {
        fun aenderungen(l: JsonObject) = (l["changes"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
        val eintrag = logs.filter { t(it, "memberId") == memberId }.sortedByDescending { t(it, "timestamp").orEmpty() }
            .firstOrNull { l -> aenderungen(l).any { t(it, "field") == "membershipType" && t(it, "newValue")?.lowercase() in Mitgliedsarten.AUSTRITT } } ?: return null
        val alt = aenderungen(eintrag).associate { t(it, "field").orEmpty() to t(it, "oldValue") }
        val typ = Mitgliedsarten.aktive(arten).firstOrNull { it.id == alt["membershipType"] || it.name == alt["membershipType"] }?.id.orEmpty()
        // Zahlweise unverändert: Das Mitglied war schon vor dem Austritt beitragsfrei
        if ("feePeriod" !in alt) return Stand(typ, BigDecimal.ZERO, "none", "exempt")
        val periode = kennung(MemberLabels.FEE_PERIOD, alt["feePeriod"]) ?: return null
        return Stand(typ, betrag(alt["feeAmount"]) ?: BigDecimal.ZERO, periode, kennung(MemberLabels.PAYMENT, alt["paymentMethod"]) ?: "sepa")
    }

    /** [neueArt]: die Art, wenn der Austritt durch die Wahl einer Mitgliedsart zurückgenommen wird. Den Status setzt der Aufrufer. */
    fun zuruecknehmen(f: MemberForm, vorher: Stand?, neueArt: String?, arten: List<MitgliedsArt>, vorgaben: Map<String, BeitragsVorgabe>): Pair<MemberForm, Herkunft> {
        val bekannt = vorher?.typ?.takeIf { v -> Mitgliedsarten.aktive(arten).any { it.id == v } }
        val typ = neueArt ?: bekannt ?: Mitgliedsarten.standard(arten)
        val g = f.copy(type = typ, exitDate = vorher?.exitDate.orEmpty())
        val frei = g.copy(fee = "0", feePeriod = "none", paymentMethod = "exempt")
        if (Mitgliedsarten.beitragsfrei(arten, typ)) return frei to Herkunft.VORHER
        if (vorher != null && vorher.periode != "none") {
            return g.copy(fee = MemberRules.formatFee(vorher.beitrag), feePeriod = vorher.periode, paymentMethod = vorher.zahlart) to Herkunft.VORHER
        }
        // Einzeln beitragsfrei gestellt und dieselbe Art: bleibt beitragsfrei
        if (vorher != null && typ == vorher.typ) return frei to Herkunft.VORHER
        val v = vorgaben[typ] ?: return frei to Herkunft.VORGABE
        return g.copy(fee = MemberRules.formatFee(v.wert), feePeriod = v.periode, paymentMethod = if (f.iban.isNotBlank()) "sepa" else "transfer") to Herkunft.VORGABE
    }
}
