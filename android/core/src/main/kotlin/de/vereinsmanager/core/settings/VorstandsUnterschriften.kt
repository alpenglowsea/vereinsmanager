package de.vereinsmanager.core.settings

import de.vereinsmanager.core.donation.Unterschrift
import de.vereinsmanager.core.donation.Unterschriften
import kotlinx.serialization.json.JsonObject
import java.util.Locale

/**
 * Unterschriften der Vorstandsmitglieder (Wunsch Johannes, 30.12.2026): Jede Person kann ihre Unterschrift hinterlegen
 * ([Vorstandsmitglied.unterschrift], JSON `signature`) und festlegen, in welche Dokumente sie kommt (`signatureFor`).
 * Gleiche Regeln wie Desktop `vorstandsUnterschriften.ts`: Spendenbescheinigung, Einladung und Rechnung haben Platz für eine
 * Person, ein Protokoll für mehrere; ins Protokoll kommt die Unterschrift erst auf Knopfdruck.
 *
 * `settings.signature` (bis 30.12.2026 die einzige Unterschrift, ohne Namen) enthält weiter immer die Unterschrift für
 * Spendenbescheinigungen; dafür sorgt [Vorstand.speichern].
 */
object VorstandsUnterschriften {
    const val SPENDE = "donation"
    const val PROTOKOLL = "protocol"
    const val EINLADUNG = "invitation"
    const val RECHNUNG = "invoice"
    val DOKUMENTE = linkedMapOf(SPENDE to "Spendenbescheinigung", PROTOKOLL to "Sitzungsprotokoll", EINLADUNG to "Einladung zur Sitzung", RECHNUNG to "Rechnung")

    data class Hinterlegt(val name: String, val funktion: String, val u: Unterschrift)

    private fun gilt(m: Vorstandsmitglied, dok: String) = dok in m.dokumente && m.unterschrift?.leer == false

    /** Schaltet ein Dokument für eine Person. Wo nur eine Unterschrift Platz hat, verliert sie die bisherige Person. */
    fun setze(liste: List<Vorstandsmitglied>, id: String, dok: String, an: Boolean): List<Vorstandsmitglied> = liste.map { m ->
        val ohne = m.dokumente - dok
        when {
            m.id == id -> m.copy(dokumente = if (an) ohne + dok else ohne)
            an && dok != PROTOKOLL -> m.copy(dokumente = ohne)
            else -> m
        }
    }

    /** Setzt oder entfernt die Unterschrift; ohne Unterschrift gibt es auch keine Dokumente mehr. */
    fun setzeUnterschrift(liste: List<Vorstandsmitglied>, id: String, u: Unterschrift?): List<Vorstandsmitglied> =
        liste.map { if (it.id != id) it else if (u == null || u.leer) it.copy(unterschrift = null, dokumente = emptyList()) else it.copy(unterschrift = u) }

    /** Wessen Unterschrift kommt in dieses Dokument? null, wenn keine festgelegt ist. */
    fun fuer(liste: List<Vorstandsmitglied>, dok: String): Hinterlegt? =
        liste.firstOrNull { gilt(it, dok) }?.let { Hinterlegt(it.name.trim(), it.funktion.trim(), it.unterschrift!!) }

    private val TITEL = setOf("dr", "prof", "med", "dipl", "ing", "mag", "herr", "frau")

    /** Reihenfolge, Komma, Titel und Großschreibung zählen nicht: „Lang, Franz“ und „Dr. Franz Lang“ sind Franz Lang. */
    private fun vergleich(n: String) = n.lowercase(Locale.GERMANY).split(Regex("[\\s,.]+")).filter { it.isNotEmpty() && it !in TITEL }.sorted().joinToString(" ")

    /** Unterschrift der Person, die ein Protokoll unterschreibt; nur bei gleichem Namen und wenn sie es erlaubt hat. */
    fun fuerProtokoll(liste: List<Vorstandsmitglied>, name: String): Unterschrift? {
        val n = vergleich(name)
        return if (n.isEmpty()) null else liste.firstOrNull { gilt(it, PROTOKOLL) && vergleich(it.name) == n }?.unterschrift
    }

    /** Warum lässt sich im Protokoll keine hinterlegte Unterschrift einsetzen? null, wenn es geht oder gar keine hinterlegt ist. */
    fun protokollHinweis(liste: List<Vorstandsmitglied>, ohneNamen: Boolean, name: String): String? {
        val n = vergleich(name)
        if (n.isEmpty() || fuerProtokoll(liste, name) != null) return null
        val mit = liste.filter { it.unterschrift?.leer == false }
        val wo = "Einstellungen → Verein → Unterschriften der Vorstandsmitglieder"
        return when {
            mit.any { vergleich(it.name) == n } ->
                "Für ${name.trim()} ist eine Unterschrift hinterlegt, aber nicht für Protokolle freigegeben. Bitte dort „Sitzungsprotokoll“ anhaken und speichern: $wo."
            mit.isNotEmpty() ->
                "Für „${name.trim()}“ ist keine Unterschrift hinterlegt, nur für ${mit.joinToString { it.name.trim().ifEmpty { "eine Person ohne Namen" } }}. Der Name in der Sitzung muss derselbe sein wie in den Einstellungen ($wo)."
            ohneNamen -> "Die hinterlegte Unterschrift gehört noch niemandem. Bitte zuerst einer Person zuordnen und „Sitzungsprotokoll“ anhaken: $wo."
            else -> null
        }
    }

    /** Die frühere Unterschrift ohne Namen, solange sie niemandem zugeordnet ist. */
    fun ohneNamen(settings: JsonObject?): Unterschrift? {
        val alt = Unterschriften.aus(settings?.get(Unterschriften.SCHLUESSEL)) ?: return null
        return if (Vorstand.lesen(settings).any { gilt(it, SPENDE) }) null else alt
    }

    /** Ordnet die frühere Unterschrift einer Person zu; sie gilt dort weiter für Spendenbescheinigungen. */
    fun ordneZu(liste: List<Vorstandsmitglied>, id: String, u: Unterschrift) = setze(setzeUnterschrift(liste, id, u), id, SPENDE, true)
}
