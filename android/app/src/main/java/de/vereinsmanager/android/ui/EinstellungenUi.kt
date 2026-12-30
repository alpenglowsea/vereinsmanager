package de.vereinsmanager.android.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import de.vereinsmanager.android.AppModel
import de.vereinsmanager.core.members.Mitgliedsstatus
import de.vereinsmanager.core.settings.VereinsForm
import de.vereinsmanager.core.settings.Vereinsdaten
import de.vereinsmanager.core.settings.Vorstand

/**
 * Einstellungen: Allgemein, Verein (Vorstand, Unterschriften, Status, Sparten), Finanzen (SEPA, Steuer, Kontenrahmen),
 * Datensicherung und Fehlerbericht. Die Vereinsdaten stehen im selben Dokument wie am Desktop und gehen mit der Sicherung mit.
 * Verein und Finanzen gelten erst mit „Speichern“; Sparten, Schnappschüsse und Löschen wirken sofort.
 */
@Composable
fun EinstellungenScreen(model: AppModel, modifier: Modifier = Modifier) {
    var f by remember(model.vereinsdaten) { mutableStateOf(model.vereinsdaten) }
    var vorstand by remember(model.vorstand) { mutableStateOf(model.vorstand) }
    var zeigeFehler by remember { mutableStateOf(false) }
    var meldung by remember { mutableStateOf<String?>(null) }
    // Frühere Unterschrift ohne Namen, Mitgliedschaftsstatus und beim Löschen eines Status vorgemerkte Umzüge (von → nach)
    var ohneNamen by remember(model.unterschriftOhneNamen) { mutableStateOf(model.unterschriftOhneNamen) }
    var status by remember(model.statusListe) { mutableStateOf(model.statusListe) }
    var statusUmzuege by remember(model.statusListe) { mutableStateOf(emptyMap<String, String>()) }
    var sicherungAnfrage by remember { mutableStateOf(false) }
    val fehler = Vereinsdaten.pruefen(f)
    fun fehlerFuer(k: String) = if (zeigeFehler) fehler[k] else null
    val vorstandFehler = Vorstand.pruefen(vorstand)
    val statusFehler = Mitgliedsstatus.pruefen(status)
    val vorstandGeaendert = vorstand != model.vorstand || ohneNamen != model.unterschriftOhneNamen
    val finanzenGeaendert = mitFinanzen(model.vereinsdaten, f) != model.vereinsdaten
    val geaendert = f != model.vereinsdaten || vorstandGeaendert || status != model.statusListe
    val vereinGeaendert = vorstandGeaendert || status != model.statusListe || mitFinanzen(f, model.vereinsdaten) != model.vereinsdaten
    val antrag = rememberAntragEntwurf(model)
    fun vereinSpeichern() {
        // Die Meldung nennt den Reiter: Verein und Finanzen werden zusammen gespeichert
        val imVerein = vorstandFehler.isNotEmpty() || statusFehler.isNotEmpty() || "name" in fehler
        if (imVerein || fehler.isNotEmpty()) { zeigeFehler = true; meldung = "Bitte die markierten Felder im Reiter „${if (imVerein) "Verein" else "Finanzen"}“ prüfen." }
        else model.vereinSpeichern(
            f, vorstand.takeIf { vorstandGeaendert }, ohneNamenBehalten = ohneNamen != null,
            status = status.takeIf { it != model.statusListe }, statusUmzuege = statusUmzuege,
        ) { e -> meldung = e ?: "Gespeichert." }
    }

    var tab by rememberSaveable { mutableIntStateOf(0) }
    // Sprung aus dem Beitragslauf: zum Reiter „Finanzen“ wechseln; das gesuchte Feld holt sich selbst den Cursor.
    val sprung = model.einstellungenFokus
    androidx.compose.runtime.LaunchedEffect(sprung) {
        if (sprung != null) {
            tab = 2
            kotlinx.coroutines.delay(1500)
            model.einstellungenFokus = null
        }
    }
    // Jeder Reiter wird beim ersten Besuch aufgebaut und danach behalten (nur unsichtbar), statt bei jedem Wechsel neu.
    // „Allgemein“ und „Verein“ haben je rund 20 Eingabefelder; das Aufbauen dauert spürbar. So geschieht es einmal je
    // Öffnen der Einstellungen. Den ersten Aufbau schieben wir um ein Bild nach hinten, damit der angetippte Reiter sofort
    // als gewählt erscheint und erst danach der Inhalt kommt.
    val besucht = remember { androidx.compose.runtime.mutableStateListOf<Int>() }
    val rollen = remember { List(5) { androidx.compose.foundation.ScrollState(0) } }
    androidx.compose.runtime.LaunchedEffect(tab) {
        if (tab !in besucht) {
            androidx.compose.runtime.withFrameNanos { }
            besucht.add(tab)
        }
    }
    val fokusVerwalter = androidx.compose.ui.platform.LocalFocusManager.current
    val tabs = listOf("Allgemein" + if (antrag.geaendert) " •" else "", "Verein" + if (vereinGeaendert) " •" else "", "Finanzen" + if (finanzenGeaendert) " •" else "", "Datensicherung", "Fehler melden")
    Column(modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // Beim Wechsel den Cursor aus dem alten Reiter nehmen, sonst bliebe er in einem unsichtbaren Feld (Tastatur offen).
            tabs.forEachIndexed { i, t -> TabChip(t, tab == i, { if (tab != i) { fokusVerwalter.clearFocus(); tab = i } }) }
        }
        androidx.compose.foundation.layout.Box(Modifier.fillMaxWidth().weight(1f)) {
            besucht.forEach { reiter ->
                androidx.compose.runtime.key(reiter) {
                    Column(
                        Modifier.nurSichtbarWenn(reiter == tab).fillMaxSize().verticalScroll(rollen[reiter]).padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        when (reiter) {
                            0 -> {
                            LeisteAnpassenKarte(model)
                            BriefpapierKarte(model)
                            AntragEinstellungenKarten(model, antrag)
                                SchutzKarte()
                                VersionKarte()
                            }
                            1 -> {
                            WieseKarte(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Verein", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary)
                                    Feld("Vereinsname *", f.name, { f = f.copy(name = it) }, error = fehlerFuer("name"))
                                    Feld("Straße", f.strasse, { f = f.copy(strasse = it) })
                                    Feld("Hausnummer", f.hausnummer, { f = f.copy(hausnummer = it) })
                                    Feld("PLZ", f.plz, { f = f.copy(plz = it) })
                                    Feld("Ort", f.ort, { f = f.copy(ort = it) })
                                    Feld("E-Mail", f.email, { f = f.copy(email = it) }, keyboard = androidx.compose.ui.text.input.KeyboardType.Email, hinweis = "Steht im Briefkopf der Rechnungen")
                                    Feld("Telefon", f.telefon, { f = f.copy(telefon = it) }, keyboard = androidx.compose.ui.text.input.KeyboardType.Phone, hinweis = "Wird nur hier gepflegt (wie am Desktop), die App druckt es nirgends")
                                    Feld("Webseite", f.webseite, { f = f.copy(webseite = it) }, keyboard = androidx.compose.ui.text.input.KeyboardType.Uri, hinweis = "Wird nur hier gepflegt (wie am Desktop), die App druckt es nirgends")
                                }
                            }
                            VorstandKarte(vorstand, { vorstand = it }, if (zeigeFehler) vorstandFehler else emptyMap())
                            VorstandsUnterschriftenKarte(vorstand, { vorstand = it }, ohneNamen, { ohneNamen = it })
                            SpartenKarte(model)
                            MitgliedsstatusKarte(model, status, { status = it }, if (zeigeFehler) statusFehler else emptyMap(), statusUmzuege, { statusUmzuege = it })
                            }
                            2 -> {
                            WieseKarte(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Lastschrifteinzug (SEPA)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary)
                                    Feld("Gläubiger-ID", f.glaeubigerId, { f = f.copy(glaeubigerId = it) }, fokus = sprung == "creditorId" && tab == 2, hinweis = "z. B. DE98ZZZ09999999999 – bekommt man bei der Bundesbank")
                                    Feld("Vereinskonto IBAN", f.iban, { f = f.copy(iban = it) }, error = fehlerFuer("iban"), fokus = sprung == "creditorIban" && tab == 2)
                                    Feld("Vereinskonto BIC", f.bic, { f = f.copy(bic = it) }, error = fehlerFuer("bic"), fokus = sprung == "creditorBic" && tab == 2)
                                    val fehlt = model.lastschriftFehlt
                                    if (fehlt != null) Text("Für den Beitragslauf noch nötig: $fehlt", style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            WieseKarte(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Steuerliche Angaben", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary)
                                    Text("Stehen auf Spendenbescheinigungen und Rechnungen.", style = MaterialTheme.typography.bodySmall)
                                    Feld("Vereinsregister-Nr.", f.registernummer, { f = f.copy(registernummer = it) }, hinweis = "z. B. VR 12345 – steht in der Fußzeile der Rechnungen")
                                    Feld("Finanzamt", f.finanzamt, { f = f.copy(finanzamt = it) })
                                    Feld("Steuernummer", f.steuernummer, { f = f.copy(steuernummer = it) })
                                    DatumFeld("Freistellungsbescheid vom", f.freistellungsDatum, optional = true) { f = f.copy(freistellungsDatum = it) }
                                    DatumFeld("Feststellung der Satzungszwecke vom", f.feststellungsDatum, optional = true) { f = f.copy(feststellungsDatum = it) }
                                    Feld("Veranlagungszeitraum", f.veranlagungszeitraum, { f = f.copy(veranlagungszeitraum = it) }, hinweis = "z. B. 2022 bis 2024")
                                    Feld("Gemeinnützige Zwecke", f.zweck, { f = f.copy(zweck = it) }, singleLine = false, hinweis = "Steht so auf der Bestätigung")
                                }
                            }
                            KontenrahmenKarte(model)
                            }
                            3 -> {
                                SicherungKarte(model, exportAnfrage = sicherungAnfrage, onExportAnfrage = { sicherungAnfrage = false })
                                JahresarchivKarte(model)
                                SchnappschussKarte(model)
                                LoeschenKarte(model, onSicherung = { sicherungAnfrage = true })
                            }
                            else -> FehlerMeldenKarte()
                        }
                    }
                }
            }
        }
        // Feste Leiste unten: erscheint, sobald im Reiter etwas geändert ist, und bleibt beim Blättern stehen.
        // Danach kurz die Meldung („Gespeichert.“ oder Fehler).
        when (tab) {
            0 -> SpeichernLeiste(antrag.geaendert, antrag.meldung, !model.busy, { antrag.meldung = null }) { antrag.speichern(model) }
            1, 2 -> SpeichernLeiste(geaendert, meldung, !model.busy, { meldung = null }) { vereinSpeichern() }
        }
    }
}

/** [x] mit den Feldern des Reiters „Finanzen“ aus [aus]; so lässt sich erkennen, ob im Reiter „Verein“ etwas geändert ist. */
private fun mitFinanzen(x: VereinsForm, aus: VereinsForm) = x.copy(
    glaeubigerId = aus.glaeubigerId, iban = aus.iban, bic = aus.bic, finanzamt = aus.finanzamt, steuernummer = aus.steuernummer,
    freistellungsDatum = aus.freistellungsDatum, feststellungsDatum = aus.feststellungsDatum, veranlagungszeitraum = aus.veranlagungszeitraum,
    zweck = aus.zweck, registernummer = aus.registernummer,
)

/** Leiste am unteren Rand der Einstellungen: „Ungespeicherte Änderungen“ mit Speichern, oder die letzte Meldung. */
@Composable
private fun SpeichernLeiste(geaendert: Boolean, meldung: String?, aktiv: Boolean, onMeldungWeg: () -> Unit, onSpeichern: () -> Unit) {
    if (!geaendert && meldung == null) return
    val sc = MaterialTheme.colorScheme
    androidx.compose.material3.Surface(color = sc.surfaceContainerHigh, tonalElevation = 3.dp, shadowElevation = 6.dp, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            val ok = meldung == "Gespeichert."
            Text(
                meldung ?: "Ungespeicherte Änderungen",
                style = MaterialTheme.typography.bodyMedium,
                color = when { meldung == null -> sc.onSurface; ok -> sc.primary; else -> sc.error },
                modifier = Modifier.weight(1f),
            )
            if (geaendert) Button(onClick = onSpeichern, enabled = aktiv) { Text("Speichern") }
            else androidx.compose.material3.TextButton(onClick = onMeldungWeg) { Text("OK") }
        }
    }
}

/**
 * Für die behaltenen Reiter: Der unsichtbare wird zwar vermessen (das merkt sich Compose, solange sich nichts ändert),
 * aber nicht gezeigt und nimmt keinen Platz ein. So bleibt er aufgebaut, mit allen Eingaben und der Bildlaufposition.
 */
private fun Modifier.nurSichtbarWenn(sichtbar: Boolean): Modifier = this.then(
    Modifier.layout { messbar, grenzen ->
        val p = messbar.measure(grenzen)
        if (sichtbar) layout(p.width, p.height) { p.place(0, 0) } else layout(0, 0) {}
    }
)
