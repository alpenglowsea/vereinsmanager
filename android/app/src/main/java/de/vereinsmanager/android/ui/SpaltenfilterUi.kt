package de.vereinsmanager.android.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.vereinsmanager.android.AppModel
import de.vereinsmanager.core.filter.Feld
import de.vereinsmanager.core.filter.FeldArt
import de.vereinsmanager.core.filter.FeldFilter
import de.vereinsmanager.core.filter.Spaltenfilter

/**
 * Spaltenfilter am Handy (Vorschlag, freigegeben 8.12.2026; Regeln `core/filter/Spaltenfilter.kt`, wie am Desktop).
 * Statt Trichter im Spaltenkopf: Knopf „Filtern“ in der Filterreihe öffnet ein Blatt von unten mit den Feldern der
 * Liste; ein Feld antippen → Werte abhaken bzw. von/bis. Gesetzte Filter stehen als Chips in derselben Reihe
 * („Nummernkreis: 40000 ✕“). Gemerkt im AppModel wie die übrigen Filter; „↺ Filter zurücksetzen“ nimmt sie mit.
 *
 * Benutzung:
 *   val felder = remember(…) { listOf(Feld.text<Buchung>("partner", "Zahlungspartner") { it.partner }, …) }
 *   val sf = rememberSpaltenfilter(model, "buchungen", vorgefiltert, felder)
 *   … sf.zeilen statt vorgefiltert; in der Filterreihe SpaltenfilterKnopf(sf)
 */
class SpaltenfilterZustand<T> internal constructor(
    val felder: List<Feld<T>>,
    internal val basis: List<T>,
    internal val zustand: MutableState<Map<String, FeldFilter>>,
    /** Offenes Blatt: null = zu, "" = Feldliste, sonst die Feld-ID. */
    internal val offen: MutableState<String?>,
    val zeilen: List<T>,
) {
    val aktiv get() = zustand.value.isNotEmpty()
}

@Composable
internal fun <T> rememberSpaltenfilter(model: AppModel, liste: String, zeilen: List<T>, felder: List<Feld<T>>): SpaltenfilterZustand<T> {
    val zustand = model.gemerkt<Map<String, FeldFilter>>(liste, "spaltenfilter", emptyMap())
    val offen = remember { mutableStateOf<String?>(null) }
    val gefiltert = remember(zeilen, felder, zustand.value) { Spaltenfilter.filtere(zeilen, felder, zustand.value) }
    return SpaltenfilterZustand(felder, zeilen, zustand, offen, gefiltert)
}

/** „Filtern“ und die Chips der gesetzten Filter; gehört in die waagerecht rollende Filterreihe der Liste. */
@Composable
internal fun <T> SpaltenfilterKnopf(sf: SpaltenfilterZustand<T>) {
    val z = sf.zustand.value
    AssistChip(
        onClick = { sf.offen.value = "" },
        label = { Text(if (z.isEmpty()) "Filtern" else "Filtern (${z.size})", maxLines = 1, softWrap = false) },
        leadingIcon = { Text("⚲", fontWeight = FontWeight.Bold) },
    )
    for (feld in sf.felder) {
        val f = z[feld.id] ?: continue
        InputChip(
            selected = true,
            onClick = { sf.offen.value = feld.id },
            label = { Text(Spaltenfilter.chipText(feld, f), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 220.dp)) },
            trailingIcon = {
                Text(
                    "✕",
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.clickable { sf.zustand.value = Spaltenfilter.mit(sf.zustand.value, feld.id, null) }.padding(4.dp),
                )
            },
        )
    }
    if (sf.offen.value != null) SpaltenfilterBlatt(sf)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> SpaltenfilterBlatt(sf: SpaltenfilterZustand<T>) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = { sf.offen.value = null }, sheetState = sheet) {
        val id = sf.offen.value.orEmpty()
        val feld = sf.felder.firstOrNull { it.id == id }
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
            if (feld == null) FeldListe(sf) else FeldSeite(sf, feld)
        }
    }
}

@Composable
private fun <T> FeldListe(sf: SpaltenfilterZustand<T>) {
    val z = sf.zustand.value
    Text("Filtern nach …", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
    Text(
        "Wie die Spaltenfilter am Desktop. Alle gesetzten Filter gelten zugleich, zusätzlich zu Suche und Filtern oben.",
        style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp),
    )
    LazyColumn(Modifier.heightIn(max = 480.dp)) {
        items(sf.felder, key = { it.id }) { feld ->
            Row(
                Modifier.fillMaxWidth().clickable { sf.offen.value = feld.id }.padding(vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(feld.titel, style = MaterialTheme.typography.bodyLarge, fontWeight = if (z[feld.id] != null) FontWeight.Bold else FontWeight.Normal)
                    z[feld.id]?.let { Text(Spaltenfilter.chipText(feld, it), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                }
                Text("›", style = MaterialTheme.typography.titleLarge)
            }
            HorizontalDivider()
        }
    }
    Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(onClick = { sf.zustand.value = emptyMap() }, enabled = z.isNotEmpty(), modifier = Modifier.weight(1f)) { Text("Alle entfernen") }
        Button(onClick = { sf.offen.value = null }, modifier = Modifier.weight(1f)) { Text("Fertig") }
    }
}

/** „1.2.2026“ oder „2026-02-01“ → „2026-02-01“; sonst null. */
internal fun datumAlsIso(t: String): String? {
    val s = t.trim()
    if (s.isEmpty()) return ""
    Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(s)?.let { return s }
    val m = Regex("^(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})$").matchEntire(s) ?: return null
    val (d, mo, j) = m.destructured
    return "%s-%02d-%02d".format(j, mo.toInt(), d.toInt())
}

private fun isoAlsDeutsch(t: String): String =
    Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(t.trim())?.destructured?.let { (j, m, d) -> "$d.$m.$j" } ?: t

@Composable
private fun <T> FeldSeite(sf: SpaltenfilterZustand<T>, feld: Feld<T>) {
    val gesetzt = sf.zustand.value[feld.id]
    TextButton(onClick = { sf.offen.value = "" }) { Text("‹ Alle Felder") }
    Text(feld.titel, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
    if (feld.art == FeldArt.TEXT) {
        // Werte aus den Einträgen, die die übrigen Filter bestehen (wie Excel)
        val werte = remember(sf.basis, sf.felder, sf.zustand.value, feld.id) {
            Spaltenfilter.werteListe(Spaltenfilter.filtere(sf.basis, sf.felder, sf.zustand.value, ausser = feld.id), feld)
        }
        var auswahl by remember(feld.id) { mutableStateOf((gesetzt as? FeldFilter.Werte)?.werte ?: werte.map { it.first }.toSet()) }
        var suche by remember(feld.id) { mutableStateOf("") }
        val q = suche.trim().lowercase()
        val sichtbar = if (q.isEmpty()) werte else werte.filter { it.first.lowercase().contains(q) }
        OutlinedTextField(
            suche, { suche = it }, placeholder = { Text("${feld.titel} suchen …") }, singleLine = true,
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        )
        val alleSichtbar = sichtbar.isNotEmpty() && sichtbar.all { it.first in auswahl }
        Row(
            Modifier.fillMaxWidth().clickable {
                auswahl = if (alleSichtbar) auswahl - sichtbar.map { it.first }.toSet() else auswahl + sichtbar.map { it.first }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(alleSichtbar, null)
            Text(if (q.isEmpty()) "(Alle auswählen)" else "(Alle Treffer auswählen)", fontWeight = FontWeight.Bold)
        }
        HorizontalDivider()
        LazyColumn(Modifier.heightIn(max = 360.dp)) {
            items(sichtbar.take(500), key = { it.first }) { (wert, anzahl) ->
                Row(
                    Modifier.fillMaxWidth().clickable { auswahl = if (wert in auswahl) auswahl - wert else auswahl + wert },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(wert in auswahl, null)
                    Text(
                        wert, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis,
                        fontStyle = if (wert == Spaltenfilter.LEER) FontStyle.Italic else FontStyle.Normal,
                    )
                    Text("$anzahl", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (sichtbar.isEmpty()) item { Text("Keine Werte.", Modifier.padding(8.dp)) }
            if (sichtbar.size > 500) item { Text("${sichtbar.size - 500} weitere Werte – bitte die Suche eingrenzen.", style = MaterialTheme.typography.bodySmall) }
        }
        if (auswahl.isEmpty()) Text("Nichts abgehakt: Die Liste wird leer.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        FeldKnoepfe(sf, feld) {
            // alles gewählt = kein Filter
            if (werte.all { it.first in auswahl }) null else FeldFilter.Werte(auswahl)
        }
    } else {
        val b = gesetzt as? FeldFilter.Bereich
        val datum = feld.art == FeldArt.DATUM
        var von by remember(feld.id) { mutableStateOf(b?.von?.let { if (datum) isoAlsDeutsch(it) else it }.orEmpty()) }
        var bis by remember(feld.id) { mutableStateOf(b?.bis?.let { if (datum) isoAlsDeutsch(it) else it }.orEmpty()) }
        var fehler by remember(feld.id) { mutableStateOf<String?>(null) }
        val tastatur = KeyboardOptions(keyboardType = if (datum) KeyboardType.Number else KeyboardType.Decimal)
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(von, { von = it; fehler = null }, label = { Text("von") }, placeholder = { Text(if (datum) "TT.MM.JJJJ" else "") },
                singleLine = true, keyboardOptions = tastatur, modifier = Modifier.weight(1f))
            OutlinedTextField(bis, { bis = it; fehler = null }, label = { Text("bis") }, placeholder = { Text(if (datum) "TT.MM.JJJJ" else "") },
                singleLine = true, keyboardOptions = tastatur, modifier = Modifier.weight(1f))
        }
        Text(
            fehler ?: if (datum) "Beide Tage zählen mit. Ein Feld darf leer bleiben." else "Grenzen zählen mit. Ein Feld darf leer bleiben.",
            style = MaterialTheme.typography.bodySmall,
            color = if (fehler != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 4.dp),
        )
        FeldKnoepfe(sf, feld, onFehler = { fehler = it }) {
            if (datum) {
                val a = datumAlsIso(von); val e = datumAlsIso(bis)
                if (a == null || e == null) throw IllegalArgumentException("Bitte das Datum als TT.MM.JJJJ eingeben.")
                FeldFilter.Bereich(a, e)
            } else {
                if ((von.isNotBlank() && Spaltenfilter.alsZahl(von) == null) || (bis.isNotBlank() && Spaltenfilter.alsZahl(bis) == null)) {
                    throw IllegalArgumentException("Bitte eine Zahl eingeben, z. B. 12,50.")
                }
                FeldFilter.Bereich(von.trim(), bis.trim())
            }
        }
    }
}

/** „Feld zurücksetzen“ und „Übernehmen“; [neu] liefert den Filter (null = keiner) oder wirft mit einer Meldung. */
@Composable
private fun <T> FeldKnoepfe(sf: SpaltenfilterZustand<T>, feld: Feld<T>, onFehler: (String) -> Unit = {}, neu: () -> FeldFilter?) {
    Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(
            onClick = { sf.zustand.value = Spaltenfilter.mit(sf.zustand.value, feld.id, null); sf.offen.value = "" },
            enabled = sf.zustand.value[feld.id] != null, modifier = Modifier.weight(1f),
        ) { Text("Feld zurücksetzen", maxLines = 1) }
        Button(onClick = {
            try {
                sf.zustand.value = Spaltenfilter.mit(sf.zustand.value, feld.id, neu())
                sf.offen.value = ""
            } catch (e: IllegalArgumentException) {
                onFehler(e.message.orEmpty())
            }
        }, modifier = Modifier.weight(1f)) { Text("Übernehmen") }
    }
}
