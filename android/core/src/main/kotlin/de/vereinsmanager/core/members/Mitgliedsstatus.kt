package de.vereinsmanager.core.members

import de.vereinsmanager.core.settings.Vereinsdaten
import de.vereinsmanager.core.store.DocumentStore
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import java.time.ZonedDateTime
import java.util.Locale

/** Ein Mitgliedschaftsstatus. [basis] ist sein Verhalten: zählt wie „active“, „passive“, „suspended“ oder „terminated“. */
data class MitgliedsStatus(val id: String, val name: String, val basis: String, val geloescht: Boolean = false)

/**
 * Mitgliedschaftsstatus, vom Verein bearbeitbar (Wunsch Johannes, 30.12.2026). Gespeichert in den Vereinsdaten unter
 * `membershipStatuses`, gleiches Dokument und gleiche Regeln wie Desktop `mitgliedsstatus.ts`: Am Mitglied steht in `status`
 * immer das Verhalten (dieselben vier Werte wie bisher), ein eigener Status zusätzlich in `statusId`. So rechnen Beitragslauf,
 * Statistik und ältere Fassungen unverändert richtig. Passt `statusId` nicht (mehr) zu `status`, gilt `status`.
 */
object Mitgliedsstatus {
    const val SCHLUESSEL = "membershipStatuses"
    private const val MAX_NAME = 40
    private val DE = Locale.GERMANY

    val STANDARD: List<MitgliedsStatus> = listOf(
        MitgliedsStatus("active", "Aktiv", "active"),
        MitgliedsStatus("passive", "Passiv", "passive"),
        MitgliedsStatus("suspended", "Ruhend", "suspended"),
        MitgliedsStatus("terminated", "Gekündigt", "terminated"),
    )

    /** Verhalten zur Auswahl: Kennung → Name. */
    val VERHALTEN = linkedMapOf("active" to "wie Aktiv", "passive" to "wie Passiv", "suspended" to "wie Ruhend", "terminated" to "wie Gekündigt")
    val ERKLAERUNG = mapOf(
        "active" to "zählt als aktives Mitglied, Beitrag wird eingezogen",
        "passive" to "zählt als passives Mitglied, Beitrag wird eingezogen",
        "suspended" to "bleibt Mitglied, Beitrag wird nicht eingezogen",
        "terminated" to "zählt als ausgetreten, kein Beitrag",
    )

    fun istStandard(id: String) = id in VERHALTEN
    /** „Aktiv“ und „Gekündigt“ setzt die App selbst; sie lassen sich umbenennen, aber nicht löschen. */
    fun istPflicht(id: String) = id == "active" || id == "terminated"

    private fun s(o: JsonObject, k: String) = (o[k] as? JsonPrimitive)?.contentOrNull?.trim().orEmpty()

    /** Liest die Liste; Unbrauchbares und doppelte Kennungen fallen weg, fehlende Standardstatus kommen hinten dazu. */
    fun lesen(settings: JsonObject?): List<MitgliedsStatus> {
        val gesehen = HashSet<String>()
        val liste = (settings?.get(SCHLUESSEL) as? JsonArray).orEmpty().mapNotNull { e ->
            val o = e as? JsonObject ?: return@mapNotNull null
            val id = s(o, "id")
            val basis = if (istStandard(id)) id else s(o, "basis")
            if (id.isEmpty() || !istStandard(basis) || !gesehen.add(id)) return@mapNotNull null
            MitgliedsStatus(
                id, s(o, "name").take(MAX_NAME).ifEmpty { id }, basis,
                geloescht = (o["geloescht"] as? JsonPrimitive)?.booleanOrNull == true && !istPflicht(id),
            )
        }
        return liste + STANDARD.filter { it.id !in gesehen }
    }

    fun lesen(store: DocumentStore): List<MitgliedsStatus> = lesen(store.get(Vereinsdaten.BEREICH, Vereinsdaten.ID))

    fun json(liste: List<MitgliedsStatus>): JsonArray = JsonArray(liste.map { x ->
        val m = linkedMapOf<String, JsonElement>("id" to JsonPrimitive(x.id), "name" to JsonPrimitive(x.name.trim()), "basis" to JsonPrimitive(x.basis))
        if (x.geloescht) m["geloescht"] = JsonPrimitive(true)
        JsonObject(m)
    })

    fun aktive(liste: List<MitgliedsStatus>) = liste.filter { !it.geloescht }
    fun finde(liste: List<MitgliedsStatus>, id: String?) = liste.firstOrNull { it.id == id }

    /** Kennung des Status, der gilt: der eigene, wenn es ihn gibt und er zum Verhalten passt, sonst das Verhalten. */
    fun kennung(liste: List<MitgliedsStatus>, status: String, statusId: String): String =
        finde(liste, statusId.ifEmpty { null })?.takeIf { it.basis == status }?.id ?: status.ifEmpty { "active" }
    fun kennung(liste: List<MitgliedsStatus>, m: Member) = kennung(liste, m.status, m.statusId)
    fun kennung(liste: List<MitgliedsStatus>, o: JsonObject) = kennung(liste, s(o, "status"), s(o, "statusId"))

    /** Anzeigename zu einer Kennung; gelöschte mit „(gelöscht)“, unbekannte mit ihrer Kennung. */
    fun nameVon(liste: List<MitgliedsStatus>, kennung: String): String {
        val x = finde(liste, kennung) ?: return kennung
        return if (x.geloescht) "${x.name} (gelöscht)" else x.name
    }
    fun name(liste: List<MitgliedsStatus>, m: Member) = nameVon(liste, kennung(liste, m))

    /** Felder am Mitglied (`status`, `statusId`) für die gewählte Kennung; `statusId` nur bei eigenen Status. */
    fun felder(liste: List<MitgliedsStatus>, kennung: String): Pair<String, String> {
        val x = finde(liste, kennung) ?: return "active" to ""
        return x.basis to if (istStandard(x.id)) "" else x.id
    }

    /** Fehler vor dem Speichern, Schlüssel `name.<id>`. Gleiche Texte wie am Desktop. */
    fun pruefen(liste: List<MitgliedsStatus>): Map<String, String> {
        val f = LinkedHashMap<String, String>()
        val namen = HashSet<String>()
        for (x in aktive(liste)) {
            val n = x.name.trim()
            when {
                n.isEmpty() -> f["name.${x.id}"] = "Bitte einen Namen eingeben."
                n.length > MAX_NAME -> f["name.${x.id}"] = "Höchstens $MAX_NAME Zeichen."
                !namen.add(n.lowercase(DE)) -> f["name.${x.id}"] = "Diesen Namen gibt es schon."
            }
        }
        return f
    }

    fun neu(liste: List<MitgliedsStatus>, name: String, basis: String, jetzt: Long = System.currentTimeMillis()): MitgliedsStatus {
        val anfang = "status-${jetzt.toString(36)}"
        var id = anfang
        var i = 2
        while (liste.any { it.id == id }) id = "$anfang-${i++}"
        return MitgliedsStatus(id, name.trim(), basis)
    }

    fun loeschen(liste: List<MitgliedsStatus>, id: String) = liste.map { if (it.id == id && !istPflicht(id)) it.copy(geloescht = true) else it }
    fun wiederherstellen(liste: List<MitgliedsStatus>, id: String) = liste.map { if (it.id == id) it.copy(geloescht = false) else it }
    fun anzahl(liste: List<MitgliedsStatus>, members: List<Member>, id: String) = members.count { kennung(liste, it) == id }

    /** Auswahl fürs Formular und den Filter: alle nicht gelöschten, dazu der aktuelle, auch wenn er gelöscht ist. */
    fun auswahl(liste: List<MitgliedsStatus>, aktuell: String? = null): Map<String, String> =
        liste.filter { !it.geloescht || it.id == aktuell }.associate { it.id to nameVon(liste, it.id) }

    /** Status aus einem Import-Text, wenn er genau so heißt wie einer der Liste (auch „… (gelöscht)“, so steht es im Export); sonst null (dann gelten die Stichwörter). */
    fun ausText(liste: List<MitgliedsStatus>, text: String?): String? {
        val l = text.orEmpty().trim().lowercase(DE)
        return if (l.isEmpty()) null else liste.firstOrNull { nameVon(liste, it.id).lowercase(DE) == l }?.id
    }

    /**
     * Speichert die Liste und führt danach die beim Löschen vorgemerkten Umzüge aus (von → nach, Ketten aufgelöst), über die
     * Sammelbearbeitung und damit mit Eintrag in der Historie. Auch das Löschen ohne Verschieben und das Wiederherstellen stehen dort.
     */
    fun speichern(store: DocumentStore, liste: List<MitgliedsStatus>, umzuege: Map<String, String> = emptyMap(), now: ZonedDateTime = ZonedDateTime.now()) {
        pruefen(liste).values.firstOrNull()?.let { throw IllegalArgumentException(it) }
        store.transaction {
            val vorher = lesen(store)
            val m = LinkedHashMap<String, JsonElement>(store.get(Vereinsdaten.BEREICH, Vereinsdaten.ID) ?: JsonObject(emptyMap()))
            m["id"] = JsonPrimitive(Vereinsdaten.ID)
            m[SCHLUESSEL] = json(liste)
            m["updatedAt"] = JsonPrimitive(Zeit.stempel(now))
            store.put(Vereinsdaten.BEREICH, Vereinsdaten.ID, JsonObject(m))

            for (x in liste) {
                val v = finde(vorher, x.id) ?: continue
                val name = x.name.trim()
                val (summary, alt, neu) = when {
                    x.geloescht && !v.geloescht && x.id !in umzuege -> Triple("Mitgliedsstatus „$name“ gelöscht (ohne Verschieben)", v.name, "$name (gelöscht)")
                    !x.geloescht && v.geloescht -> Triple("Mitgliedsstatus „$name“ wiederhergestellt", "${v.name} (gelöscht)", name)
                    else -> continue
                }
                for (doc in store.all(MemberStore.AREA)) if (kennung(liste, doc) == x.id) {
                    val l = MemberAudit.mitgliedsstatus(doc, now, summary, alt, neu)
                    store.put(MemberStore.LOG, (l["id"] as JsonPrimitive).content, l)
                }
            }
            for ((von, nach) in umzuege) {
                var ziel = nach
                repeat(umzuege.size) { umzuege[ziel]?.let { ziel = it } }
                val ids = store.all(MemberStore.AREA).filter { kennung(liste, it) == von }.map { (it["id"] as JsonPrimitive).content }
                if (ids.isNotEmpty()) MemberStore.sammelAendern(store, ids, BulkEdit(status = ziel), now)
            }
        }
    }
}
