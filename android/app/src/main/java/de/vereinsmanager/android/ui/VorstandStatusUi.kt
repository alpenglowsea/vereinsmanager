package de.vereinsmanager.android.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import de.vereinsmanager.android.AppModel
import de.vereinsmanager.core.donation.Unterschrift
import de.vereinsmanager.core.members.MitgliedsStatus
import de.vereinsmanager.core.members.Mitgliedsstatus
import de.vereinsmanager.core.settings.VorstandsUnterschriften
import de.vereinsmanager.core.settings.Vorstandsmitglied

/**
 * Unterschriften der Vorstandsmitglieder und in welche Dokumente sie kommen (Wunsch Johannes, 30.12.2026), wie am Desktop.
 * Gilt erst mit „Speichern“ in der Leiste unten. [ohneNamen]: frühere Unterschrift, die noch niemandem zugeordnet ist.
 */
@Composable
fun VorstandsUnterschriftenKarte(
    vorstand: List<Vorstandsmitglied>, onVorstand: (List<Vorstandsmitglied>) -> Unit, ohneNamen: Unterschrift?, onOhneNamen: (Unterschrift?) -> Unit,
) {
    val sc = MaterialTheme.colorScheme
    val personen = vorstand.filter { it.name.isNotBlank() }
    // Nur Personen ohne eigene Unterschrift, damit „Zuordnen“ keine überschreibt
    val freie = personen.filter { it.unterschrift == null }
    var zeichnet by remember { mutableStateOf<String?>(null) }
    var zuordnen by remember { mutableStateOf(false) }
    WieseKarte(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            KartenTitel("Unterschriften der Vorstandsmitglieder")
            Text(
                "Jede Person kann hier unterschreiben und festlegen, in welche Dokumente die Unterschrift kommt. Spendenbescheinigung, Einladung und Rechnung " +
                    "haben Platz für eine Unterschrift; bei einer anderen Person wechselt das Häkchen. Ein Protokoll wird nie von selbst unterschrieben: " +
                    "Dort erscheint der Knopf „Hinterlegte Unterschrift einsetzen“. Die Unterschriften stehen auch in jeder Datensicherung.",
                style = MaterialTheme.typography.bodySmall,
            )
            // Hat jemand „Spendenbescheinigung“ angehakt, ersetzt das die frühere Unterschrift; nimmt man das Häkchen weg, ist sie wieder da
            if (ohneNamen != null && VorstandsUnterschriften.fuer(vorstand, VorstandsUnterschriften.SPENDE) == null) {
                Text("Diese Unterschrift wurde früher ohne Namen hinterlegt. Sie gilt weiter für Spendenbescheinigungen. Wem gehört sie?", style = MaterialTheme.typography.bodyMedium)
                UnterschriftVorschau(ohneNamen)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (freie.isNotEmpty()) OutlinedButton(onClick = { zuordnen = true }) { Text("Zuordnen") }
                    TextButton(onClick = { onOhneNamen(null) }) { Text("Entfernen") }
                }
            }
            if (personen.isEmpty()) Text("Tragen Sie zuerst oben unter „Vorstand“ eine Person mit Namen ein.", style = MaterialTheme.typography.bodyMedium, color = sc.onSurfaceVariant)
            personen.forEach { p ->
                HorizontalDivider(Modifier.padding(vertical = 4.dp))
                Text(p.name, fontWeight = FontWeight.Bold)
                if (p.funktion.isNotBlank()) Text(p.funktion, style = MaterialTheme.typography.bodySmall, color = sc.onSurfaceVariant)
                val u = p.unterschrift
                if (u != null) UnterschriftVorschau(u) else Text("Keine Unterschrift hinterlegt.", style = MaterialTheme.typography.bodySmall, color = sc.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { zeichnet = p.id }) { Text(if (u == null) "Unterschreiben" else "Neu unterschreiben") }
                    if (u != null) TextButton(onClick = { onVorstand(VorstandsUnterschriften.setzeUnterschrift(vorstand, p.id, null)) }) { Text("Entfernen") }
                }
                if (u != null) VorstandsUnterschriften.DOKUMENTE.forEach { (dok, titel) ->
                    val an = dok in p.dokumente
                    // Die ganze Zeile ist antippbar, nicht nur das Kästchen
                    Row(Modifier.fillMaxWidth().toggleable(an, role = Role.Checkbox) { onVorstand(VorstandsUnterschriften.setze(vorstand, p.id, dok, !an)) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(an, null)
                        Text(titel, Modifier.padding(start = 12.dp))
                    }
                }
            }
        }
    }
    zeichnet?.let { id ->
        UnterschriftDialog(onDismiss = { zeichnet = null }) { u ->
            zeichnet = null
            onVorstand(VorstandsUnterschriften.setzeUnterschrift(vorstand, id, u))
        }
    }
    if (zuordnen && ohneNamen != null) {
        AlertDialog(
            onDismissRequest = { zuordnen = false }, title = { Text("Wem gehört die Unterschrift?") },
            text = {
                Column {
                    freie.forEach { p ->
                        Text(p.name, Modifier.fillMaxWidth().clickable {
                            onVorstand(VorstandsUnterschriften.ordneZu(vorstand, p.id, ohneNamen)); onOhneNamen(null); zuordnen = false
                        }.padding(vertical = 14.dp))
                    }
                }
            },
            confirmButton = {}, dismissButton = { TextButton(onClick = { zuordnen = false }) { Text("Abbrechen") } },
        )
    }
}

/** Mitgliedschaftsstatus bearbeiten (Wunsch Johannes, 30.12.2026), wie am Desktop. Gilt erst mit „Speichern“ in der Leiste unten. */
@Composable
fun MitgliedsstatusKarte(
    model: AppModel, liste: List<MitgliedsStatus>, onListe: (List<MitgliedsStatus>) -> Unit, fehler: Map<String, String>,
    umzuege: Map<String, String>, onUmzuege: (Map<String, String>) -> Unit,
) {
    val sc = MaterialTheme.colorScheme
    var neuName by remember { mutableStateOf("") }
    var neuBasis by remember { mutableStateOf("active") }
    var frage by remember { mutableStateOf<Pair<String, String>?>(null) } // Status, Ziel
    val aktiv = Mitgliedsstatus.aktive(liste)
    fun mitglieder(n: Int) = if (n == 1) "1 Mitglied" else "$n Mitglieder"
    fun anzahl(id: String): Int {
        var n = if (id in umzuege) 0 else Mitgliedsstatus.anzahl(liste, model.members, id)
        for ((von, nach) in umzuege) if (nach == id) n += Mitgliedsstatus.anzahl(liste, model.members, von)
        return n
    }
    fun loeschen(id: String, ziel: String?) {
        onListe(Mitgliedsstatus.loeschen(liste, id))
        if (ziel != null) onUmzuege(umzuege + (id to ziel))
        frage = null
    }
    WieseKarte(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            KartenTitel("Mitgliedschaftsstatus")
            Text(
                "Legen Sie eigene Status an, z. B. „Probemitglied“ oder „Elternzeit“. Das Verhalten bestimmt, wie die App damit rechnet, etwa ob der Beitrag " +
                    "eingezogen wird. „Aktiv“ und „Gekündigt“ braucht die App selbst; sie lassen sich umbenennen, aber nicht löschen.",
                style = MaterialTheme.typography.bodySmall,
            )
            aktiv.forEach { x ->
                val n = anzahl(x.id)
                HorizontalDivider(Modifier.padding(vertical = 6.dp))
                Feld("Status", x.name, { t -> onListe(liste.map { if (it.id == x.id) it.copy(name = t.take(40)) else it }) }, error = fehler["name.${x.id}"])
                Text("${Mitgliedsstatus.VERHALTEN[x.basis]} · ${mitglieder(n)}", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                Text(Mitgliedsstatus.ERKLAERUNG[x.basis].orEmpty(), style = MaterialTheme.typography.bodySmall, color = sc.onSurfaceVariant)
                if (!Mitgliedsstatus.istPflicht(x.id)) TextButton(onClick = {
                    if (n == 0) loeschen(x.id, null)
                    else frage = x.id to (aktiv.firstOrNull { it.id != x.id && it.basis == x.basis }?.id ?: "active")
                }) { Text("Löschen", color = sc.error) }
            }
            HorizontalDivider(Modifier.padding(vertical = 6.dp))
            Feld("Neuer Status, z. B. Probemitglied", neuName, { neuName = it.take(40) })
            Auswahl("Verhalten", Mitgliedsstatus.VERHALTEN, neuBasis) { neuBasis = it }
            Text(Mitgliedsstatus.ERKLAERUNG[neuBasis].orEmpty(), style = MaterialTheme.typography.bodySmall, color = sc.onSurfaceVariant)
            OutlinedButton(onClick = { onListe(liste + Mitgliedsstatus.neu(liste, neuName, neuBasis)); neuName = "" }, enabled = neuName.isNotBlank()) { Text("Status hinzufügen") }
            val geloeschte = liste.filter { it.geloescht }
            if (geloeschte.isNotEmpty()) Text("Gelöschte Status", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
            geloeschte.forEach { x ->
                val n = Mitgliedsstatus.anzahl(liste, model.members, x.id)
                val ziel = umzuege[x.id]
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        x.name + when {
                            ziel != null -> " – ${mitglieder(n)}: beim Speichern nach „${Mitgliedsstatus.nameVon(liste, ziel)}“"
                            n > 0 -> " – ${mitglieder(n)} noch so eingetragen"
                            else -> ""
                        },
                        style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { onListe(Mitgliedsstatus.wiederherstellen(liste, x.id)); onUmzuege(umzuege - x.id) }) { Text("Wiederherstellen") }
                }
            }
        }
    }
    frage?.let { (id, ziel) ->
        val x = Mitgliedsstatus.finde(liste, id) ?: return@let
        AlertDialog(
            onDismissRequest = { frage = null }, title = { Text("Status „${x.name}“ löschen?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${mitglieder(anzahl(id))} mit diesem Status. Welchen Status sollen sie bekommen? Ohne Verschieben behalten sie ihn; er heißt dann „${x.name} (gelöscht)“.")
                    Auswahl("Verschieben nach", aktiv.filter { it.id != id }.associate { it.id to it.name }, ziel) { frage = id to it }
                }
            },
            confirmButton = { TextButton(onClick = { loeschen(id, ziel) }) { Text("Verschieben und löschen") } },
            dismissButton = {
                Row {
                    TextButton(onClick = { frage = null }) { Text("Abbrechen") }
                    TextButton(onClick = { loeschen(id, null) }) { Text("Ohne Verschieben") }
                }
            },
        )
    }
}
