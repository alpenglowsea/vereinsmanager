package de.vereinsmanager.android

import android.graphics.Bitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import de.vereinsmanager.android.data.SqliteDocumentStore
import de.vereinsmanager.core.backup.BackupFile
import de.vereinsmanager.core.backup.ImportMode
import de.vereinsmanager.core.backup.PaketImport
import de.vereinsmanager.core.contacts.Kontakt
import de.vereinsmanager.core.contacts.Kontakte
import de.vereinsmanager.core.donation.Unterschriften
import de.vereinsmanager.core.files.DirFileStore
import de.vereinsmanager.core.finance.Finance
import de.vereinsmanager.core.meeting.Sitzungen
import de.vereinsmanager.core.members.Member
import de.vereinsmanager.core.members.MemberStore
import de.vereinsmanager.core.members.Mitgliedsstatus
import de.vereinsmanager.core.settings.Vorstand
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.math.BigDecimal
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * Prüfagent für die Handy-App: bedient sie im Emulator mit dem Testverein.
 *
 * Läuft auf GitHub (Actions → „Handy-App prüfen“). ACHTUNG: Vor jeder Prüfung wird der Bestand der App auf dem Gerät
 * durch den Testverein ersetzt. Deshalb nie auf dem eigenen Handy starten; [vorbereiten] bricht dort ab.
 */
@RunWith(AndroidJUnit4::class)
class HandyBedienungTest {
    @get:Rule
    val regel = createEmptyComposeRule()

    private val app = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var szene: ActivityScenario<MainActivity>

    @Before
    fun vorbereiten() {
        val argumente = InstrumentationRegistry.getArguments()
        check(argumente.getString("testverein") == "ja") {
            "Diese Prüfung ersetzt den Bestand der App durch den Testverein und läuft nur mit dem Schalter testverein=ja (auf GitHub gesetzt)."
        }
        // „Pixel Launcher reagiert nicht“ gehört zum Emulator und verdeckte die Bilder; ein Absturz der eigenen App lässt die Prüfung weiter scheitern
        for (befehl in listOf("settings put global hide_error_dialogs 1", "am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS")) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(befehl).close()
        }
        val text = InstrumentationRegistry.getInstrumentation().context.assets.open("Testverein.json").use { it.readBytes().toString(Charsets.UTF_8) }
        val store = SqliteDocumentStore(app)
        try {
            val bericht = PaketImport.alt(BackupFile.parse(text), store, DirFileStore(File(app.filesDir, "dateien")), ImportMode.REPLACE)
            assertTrue("Testverein nicht vollständig eingespielt: ${bericht.import.failed}", bericht.import.ok)
        } finally {
            store.close()
        }
        szene = ActivityScenario.launch(MainActivity::class.java)
        warte("Dashboard")
    }

    @After
    fun beenden() {
        if (::szene.isInitialized) szene.close()
    }

    // ---------------------------------------------------------------- Prüfungen

    @Test
    fun alleBereicheOeffnen() {
        // Name der Kachel, welche davon (die „Auswertung“ gibt es zweimal), Überschrift der Seite
        val bereiche = listOf(
            Triple("Mitglieder", 0, "Mitgliederverwaltung"), Triple("Auswertung", 0, "Mitglieder-Auswertung"),
            Triple("Buchungen & Journal", 0, "Buchungen & Journal"), Triple("Beitragslauf", 0, "Beitragslauf"),
            Triple("EÜR / GuV", 0, "EÜR / GuV"), Triple("Rechnungen", 0, "Rechnungen"), Triple("Spenden", 0, "Spenden"),
            Triple("Auswertung", 1, "Finanz-Auswertungen"), Triple("Kontakte", 0, "Kontakte"), Triple("Kalender", 0, "Kalender"),
            Triple("Sitzungen", 0, "Sitzungen"), Triple("Inventar", 0, "Inventar"), Triple("Dokumente", 0, "Dokumente"),
            Triple("Einstellungen", 0, "Einstellungen"), Triple("Dashboard", 0, "Dashboard"),
        )
        bereiche.forEachIndexed { i, (kachel, nr, titel) ->
            oeffne(kachel, nr)
            warte(titel)
            val kaputt = regel.onAllNodes(SemanticsMatcher("Text NaN, null oder Infinity") { n ->
                n.config.getOrNull(SemanticsProperties.Text).orEmpty().any { Regex("\\b(NaN|null|Infinity)\\b").containsMatchIn(it.text) }
            }).fetchSemanticsNodes()
            assertTrue("$titel: Text mit NaN, null oder Infinity", kaputt.isEmpty())
            bild("bereich-${(i + 1).toString().padStart(2, '0')}")
        }
    }

    @Test
    fun buchungMitNeuemKontakt() {
        oeffne("Buchungen & Journal")
        tippe("Neue Buchung")
        schreibe("Betrag (€) *", "123,45")
        schreibe("Buchungstext *", "Agentenbuchung Handy")
        schreibe("Zahlungspartner *", "Agent Handy Buchung")
        val k = kontaktAnlegen("Agent Handy Buchung")
        assertEquals(listOf("supplier"), k.typen) // Vorgabe ist eine Ausgabe
        tippe("Speichern")
        val b = warteAufDaten("Buchung") { s -> Finance.buchungen(s).firstOrNull { it.text == "Agentenbuchung Handy" } }
        assertEquals(0, BigDecimal("-123.45").compareTo(b.betrag))
        assertEquals("Agent Handy Buchung", b.partner)
    }

    @Test
    fun splittbuchungUebernimmtBetrag() {
        oeffne("Buchungen & Journal")
        tippe("Neue Buchung")
        schreibe("Betrag (€) *", "100")
        schreibe("Buchungstext *", "Agentensplitt Handy")
        schreibe("Zahlungspartner *", "Agent Handy Splitt")
        tippe("Weiter")
        regel.onNode(isToggleable()).performScrollTo().performClick()
        schreibe("Teilbetrag (€)", "60,50")
        bild("splitt")
        tippe("Speichern")
        val b = warteAufDaten("Splittbuchung") { s -> Finance.buchungen(s).firstOrNull { it.text == "Agentensplitt Handy" } }
        assertEquals(listOf("60.5", "39.5"), b.teile.map { it.betrag.stripTrailingZeros().toPlainString() })
        assertEquals("68500", b.teile[1].skrKonto)
    }

    @Test
    fun kontaktAusRechnung() {
        oeffne("Rechnungen")
        tippe("Neue Rechnung")
        schreibe("Name *", "Agent Handy Rechnung")
        assertEquals(listOf("sponsor"), kontaktAnlegen("Agent Handy Rechnung").typen)
        bild("rechnung-kontakt")
    }

    @Test
    fun kontaktAusSpende() {
        oeffne("Spenden")
        tippe("Neue Bestätigung")
        schreibe("Name *", "Agent Handy Spende")
        assertEquals(listOf("donor"), kontaktAnlegen("Agent Handy Spende").typen)
        bild("spende-kontakt")
    }

    // ---- Filter (T-489 bis T-492)

    @Test
    fun filterBuchungen() {
        oeffne("Buchungen & Journal")
        val alle = angezeigt("Buchungen")
        // Nummernkreis: alles ab, 40000 suchen und abhaken
        blatt("Nummernkreis")
        tippe("(Alle auswählen)")
        warte("Nichts abgehakt: Die Liste wird leer.")
        schreibe("Nummernkreis suchen …", "40000")
        val buchungen = daten { Finance.buchungen(it) }
        val kreis = buchungen.first { it.teile.isEmpty() && it.nummernkreis.startsWith("40000") }.nummernkreis
        val erwartet = buchungen.filter { b -> kreis in if (b.teile.isEmpty()) listOf(b.nummernkreis) else b.teile.map { it.nummernkreis.ifEmpty { b.nummernkreis } } }
        wert(kreis)
        uebernehmen()
        wartePerAnzahl("Buchungen", erwartet.size)
        regel.onNode(hasText("Nummernkreis:", substring = true) and hasClickAction()).assertExists()
        bild("filter-nummernkreis")

        // Betrag dazu, dann ein falsches und ein richtiges Datum
        blatt("Betrag (€, Ausgaben negativ)", gesetzt = 1)
        schreibe("von", "50")
        uebernehmen()
        val ab50 = erwartet.count { it.betrag >= BigDecimal(50) }
        wartePerAnzahl("Buchungen", ab50)
        blatt("Datum", gesetzt = 2)
        schreibe("von", "32.1")
        tippe("Übernehmen")
        warte("Bitte das Datum als TT.MM.JJJJ eingeben.")
        bild("filter-falsches-datum")
        schreibe("von", "01.01.2025")
        schreibe("bis", "31.12.2025")
        uebernehmen()
        val in2025 = erwartet.count { it.betrag >= BigDecimal(50) && it.datum.startsWith("2025") }
        assertTrue("Der Testverein hat 2025 keine passende Buchung", in2025 in 1 until ab50)
        wartePerAnzahl("Buchungen", in2025)
        da("Filtern (3)")
        // Die Filterreihe lässt sich wischen: Der letzte Chip ist erreichbar (T-492)
        regel.onNode(hasText("Betrag (€, Ausgaben negativ):", substring = true) and hasClickAction()).performScrollTo().assertIsDisplayed()
        bild("filter-drei")

        // Bereich wechseln und zurück: Die Filter stehen noch
        oeffne("Kontakte")
        warte("Kontakte")
        oeffne("Buchungen & Journal")
        wartePerAnzahl("Buchungen", in2025)
        // Chip antippen öffnet das Feld, „Feld zurücksetzen“ nimmt nur diesen Filter weg
        regel.onNode(hasText("Nummernkreis:", substring = true) and hasClickAction()).performScrollTo().performClick()
        tippe("Feld zurücksetzen", scrollen = false)
        tippe("Fertig", scrollen = false)
        da("Filtern (2)")
        tippe("Filter zurücksetzen")
        wartePerAnzahl("Buchungen", alle)
        da("Filtern")
    }

    /** In jeder Liste einmal alle Haken entfernen: Warnung, leere Liste, zurücksetzen. */
    @Test
    fun filterInAllenListen() {
        data class Liste(val kachel: String, val feld: String, val einheit: String?, val nr: Int = 0)
        for (l in listOf(
            Liste("Mitglieder", "Sparte", "angezeigt"), Liste("Kontakte", "Name / Firma", "Kontakten"), Liste("Spenden", "Spender", "Bestätigungen"),
            Liste("Inventar", "Gegenstand", "Gegenständen"), Liste("Rechnungen", "Empfänger", "Rechnungen"),
        )) {
            oeffne(l.kachel, l.nr)
            val vorher = angezeigt(l.einheit!!)
            leeren(l.feld)
            wartePerAnzahl(l.einheit, 0)
            bild("filter-${l.kachel.lowercase()}")
            tippe("Filter zurücksetzen")
            wartePerAnzahl(l.einheit, vorher)
        }
    }

    @Test
    fun filterSitzungenDokumenteStatistikBeitragslauf() {
        oeffne("Sitzungen")
        // Im Reiter „Sitzungen“ gibt es keinen Spaltenfilter
        assertTrue("„Filtern“ steht auch bei den Sitzungen", regel.onAllNodes(hasText("Filtern") and hasClickAction()).fetchSemanticsNodes().isEmpty())
        val reiter = hasText("Beschlussbuch", substring = true) and hasClickAction()
        warteBis("Reiter „Beschlussbuch“") { regel.onAllNodes(reiter).fetchSemanticsNodes().isNotEmpty() }
        regel.onAllNodes(reiter)[0].performScrollTo().performClick()
        leeren("Ergebnis")
        warte("Keine Beschlüsse gefunden.")
        bild("filter-beschlussbuch")
        tippe("Filter zurücksetzen")

        oeffne("Dokumente")
        warte("Dokumente")
        // Auf der obersten Ebene stehen nur Ordner; die Suche holt Dokumente aus allen Ordnern
        schreibe("Dokument suchen …", "Rechnung")
        warteBis("Suchergebnis") { regel.onAllNodes(hasText(" gefunden", substring = true)).fetchSemanticsNodes().isNotEmpty() }
        leeren("Dokument")
        da("Filtern (1)")
        warte("Keine Treffer.")
        bild("filter-dokumente")
        tippe("Filter zurücksetzen")

        oeffne("Auswertung", 0)
        // Der Filter steht weit unten in einer seitlich rollenden Reihe: erst zum Suchfeld darüber, dann ein Stück weiter wischen
        warteBis("Suchfeld der Statistik") { regel.onAllNodes(hasText("Suchen (Name, Nr., Sparte)")).fetchSemanticsNodes().isNotEmpty() }
        regel.onAllNodes(hasText("Suchen (Name, Nr., Sparte)"))[0].performScrollTo()
        regel.onAllNodes(isRoot())[0].performTouchInput { swipeUp(startY = height * 0.7f, endY = height * 0.4f) }
        leeren("Ereignis")
        warte("Keine Ereignisse.")
        bild("filter-statistik")
        tippe("Filter zurücksetzen")

        oeffne("Beitragslauf")
        // Alle zahlen im Testverein jährlich
        tippe("Monatlich, 1. des Monats")
        tippe("Jahr", scrollen = false)
        regel.onAllNodes(hasScrollToNodeAction())[0].performScrollToNode(hasText("Mitglied suchen …"))
        leeren("Mitglied")
        da("Filtern (1)")
        bild("filter-beitragslauf")
        tippe("Filter zurücksetzen")
    }

    // ---- Paket vom 30.12.2026

    @Test
    fun einstellungenReiterUndFinanzen() {
        oeffne("Einstellungen")
        for (r in listOf("Allgemein", "Verein", "Finanzen", "Datensicherung", "Fehler melden")) regel.onNode(hasText(r) and hasClickAction()).assertExists()
        assertTrue("Reiter „Unterstützen“ ist noch da", regel.onAllNodesWithText("Unterstützen").fetchSemanticsNodes().isEmpty())
        tippe("Finanzen")
        for (t in listOf("Lastschrifteinzug (SEPA)", "Steuerliche Angaben")) { warteAufTeil(t); bild("finanzen-${t.take(6).lowercase()}") }
        schreibe("Finanzamt", "Finanzamt Agentenstadt")
        warte("Finanzen •")
        da("Verein") // ohne Punkt: dort ist nichts geändert
        tippe("Speichern")
        warte("Gespeichert.")
        assertEquals("Finanzamt Agentenstadt", daten { text(einstellungen(it), "taxOffice") })
    }

    @Test
    fun eigenerMitgliedsstatus() {
        oeffne("Einstellungen")
        tippe("Verein")
        warteAufTeil("Mitgliedschaftsstatus")
        schreibe("Neuer Status, z. B. Probemitglied", "Elternzeit")
        tippe("wie Aktiv")
        tippe("wie Ruhend", scrollen = false)
        tippe("Status hinzufügen")
        bild("status-karte")
        tippe("Speichern")
        warte("Gespeichert.")
        val eigen = daten { Mitgliedsstatus.lesen(it) }.last()
        assertEquals(listOf("Elternzeit", "suspended"), listOf(eigen.name, eigen.basis))

        // Ein aktives Mitglied bekommt den neuen Status; Beitrag und Zahlart bleiben
        val m = daten { s -> s.all(MemberStore.AREA).map { Member.from(it) }.first { it.status == "active" && it.paymentMethod == "sepa" } }
        oeffne("Mitglieder")
        warte("Mitgliederverwaltung")
        regel.onAllNodes(hasSetTextAction())[0].performTextReplacement(m.number)
        wartePerAnzahl("angezeigt", 1)
        val zeile = hasText(m.number, substring = true) and hasClickAction() and !hasSetTextAction()
        regel.onAllNodes(zeile)[0].performScrollTo().performClick()
        tippe("Bearbeiten")
        tippe("Weiter")
        tippe("Weiter")
        tippe("Aktiv")
        bild("status-auswahl")
        tippe("Elternzeit", scrollen = false)
        tippe("Speichern")
        val neu = warteAufDaten("Mitglied mit eigenem Status") { s -> s.get(MemberStore.AREA, m.id)?.let { Member.from(it) }?.takeIf { it.statusId == eigen.id } }
        assertEquals(listOf("suspended", "sepa"), listOf(neu.status, neu.paymentMethod))
        assertEquals(0, m.fee.compareTo(neu.fee))
        warte("Elternzeit")
        bild("status-mitglied")

        // Der Filter über der Liste kennt den Status
        oeffne("Mitglieder")
        tippe("Filter zurücksetzen")
        blatt("Status")
        tippe("(Alle auswählen)")
        wert("Elternzeit")
        uebernehmen()
        wartePerAnzahl("angezeigt", 1)
    }

    @Test
    fun austrittZuruecknehmen() {
        val m = daten { s -> s.all(MemberStore.AREA).map { Member.from(it) }.first { it.status == "active" && it.paymentMethod == "sepa" && it.fee.signum() > 0 && it.exitDate.isEmpty() } }
        fun jetzt(s: SqliteDocumentStore) = s.get(MemberStore.AREA, m.id)?.let { Member.from(it) }
        oeffne("Mitglieder")
        warte("Mitgliederverwaltung")
        regel.onAllNodes(hasSetTextAction())[0].performTextReplacement(m.number)
        wartePerAnzahl("angezeigt", 1)
        regel.onAllNodes(hasText(m.number, substring = true) and hasClickAction() and !hasSetTextAction())[0].performScrollTo().performClick()
        fun status(von: String, nach: String) {
            tippe("Bearbeiten")
            tippe("Weiter")
            tippe("Weiter")
            tippe(von)
            tippe(nach, scrollen = false)
        }
        status("Aktiv", "Gekündigt")
        tippe("Speichern")
        val raus = warteAufDaten("Austritt") { s -> jetzt(s)?.takeIf { it.status == "terminated" } }
        assertEquals(listOf("none", "exempt"), listOf(raus.feePeriod, raus.paymentMethod))
        assertTrue("Austrittsdatum fehlt", raus.exitDate.isNotEmpty())

        status("Gekündigt", "Aktiv")
        warteAufTeil("Austritt zurückgenommen: Beitrag und Zahlungsart sind wieder wie vor dem Austritt. Bitte kurz prüfen.")
        bild("austritt-zurueck")
        tippe("Speichern")
        val da = warteAufDaten("Zurückgenommener Austritt") { s -> jetzt(s)?.takeIf { it.status == "active" } }
        assertEquals(listOf(m.type, m.feePeriod, m.paymentMethod, ""), listOf(da.type, da.feePeriod, da.paymentMethod, da.exitDate))
        assertEquals(0, m.fee.compareTo(da.fee))
    }

    @Test
    fun unterschriftenDesVorstands() {
        val alt = daten { Unterschriften.lesen(it) }!!
        oeffne("Einstellungen")
        tippe("Verein")
        warteAufTeil("Unterschriften der Vorstandsmitglieder")
        tippe("Zuordnen")
        tippe("Franz Lang", scrollen = false)
        tippe("Sitzungsprotokoll")
        bild("unterschriften-karte")
        // Zweite Person zeichnet selbst
        tippe("Unterschreiben")
        warte("Bitte mit dem Finger in das weiße Feld unterschreiben.")
        regel.onNode(hasContentDescription("Unterschriftsfeld")).performTouchInput {
            down(Offset(width * 0.1f, height * 0.7f))
            for (i in 1..10) moveTo(Offset(width * (0.1f + i * 0.07f), height * (if (i % 2 == 0) 0.7f else 0.3f)))
            up()
        }
        bild("unterschrift-zeichnen")
        tippe("Übernehmen", scrollen = false)
        // Rechnung steht jetzt zweimal: bei Franz Lang und bei der zweiten Person
        regel.onAllNodes(hasText("Rechnung") and isToggleable())[1].performScrollTo().performClick()
        tippe("Speichern")
        warte("Gespeichert.")
        val v = daten { Vorstand.lesen(it) }
        assertEquals(listOf("donation", "protocol"), v[0].dokumente)
        assertEquals(alt, v[0].unterschrift)
        assertEquals(listOf("invoice"), v[1].dokumente)
        assertEquals(alt, daten { Unterschriften.lesen(it) })

        // Protokoll: Nur bei der Leitung (Franz Lang) erscheint der Knopf
        oeffne("Sitzungen")
        val titel = "Abteilungsversammlung Tennis 2024"
        warteBis("Liste der Sitzungen") { regel.onAllNodes(hasScrollToNodeAction()).fetchSemanticsNodes().isNotEmpty() }
        regel.onAllNodes(hasScrollToNodeAction())[0].performScrollToNode(hasText(titel))
        regel.onAllNodes(hasText(titel) and hasClickAction())[0].performClick()
        tippe("Hinterlegte Unterschrift einsetzen")
        val s = warteAufDaten("Unterschrift im Protokoll") { st -> Sitzungen.alle(st).firstOrNull { it.titel == titel && it.signaturen.isNotEmpty() } }
        assertEquals(1, s.signaturen.size)
        assertEquals(alt.striche.size, s.signaturen[0].unterschrift!!.striche.size)
        warte("Unterschrift gespeichert.")
        bild("protokoll-unterschrift")
    }

    @Test
    fun kontaktUebernimmtAnschrift() {
        oeffne("Rechnungen")
        tippe("Neue Rechnung")
        // Ein Mitglied braucht keinen Kontakt
        val m = daten { s -> Member.from(s.all(MemberStore.AREA).first()) }
        schreibe("Name *", "${m.firstName} ${m.lastName}")
        assertTrue("„Als Kontakt anlegen“ erscheint bei einem Mitglied", regel.onAllNodesWithText("Als Kontakt anlegen").fetchSemanticsNodes().isEmpty())
        schreibe("Name *", "Agent Handy Anschrift")
        schreibe("Straße", "Agentenweg")
        schreibe("Hausnummer", "7b")
        schreibe("PLZ", "98765")
        schreibe("Ort", "Prüfstadt")
        tippe("Als Kontakt anlegen")
        warte("Anschrift wird übernommen: Agentenweg 7b, 98765 Prüfstadt")
        bild("kontakt-anschrift")
        tippe("Anlegen", scrollen = false)
        val k = warteAufDaten("Kontakt") { s -> Kontakte.alle(s).firstOrNull { it.anzeigeName == "Agent Handy Anschrift" } }
        assertEquals(listOf("Agentenweg", "7b", "98765", "Prüfstadt"), Kontakte.von(k).let { listOf(it.strasse, it.hausnummer, it.plz, it.ort) })
    }

    @Test
    fun splittbuchungWechseltArt() {
        oeffne("Buchungen & Journal")
        tippe("Neue Buchung")
        schreibe("Betrag (€) *", "80")
        schreibe("Buchungstext *", "Agent Artwechsel Handy")
        schreibe("Zahlungspartner *", "Agent Handy Splitt")
        tippe("Weiter")
        regel.onNode(isToggleable()).performScrollTo().performClick()
        tippe("Zurück")
        tippe("Einnahme")
        tippe("Weiter")
        schreibe("Teilbetrag (€)", "50")
        bild("splitt-artwechsel")
        tippe("Speichern")
        val b = warteAufDaten("Splittbuchung") { s -> Finance.buchungen(s).firstOrNull { it.text == "Agent Artwechsel Handy" } }
        assertEquals("income", b.art)
        // Vorgabe des Kontenrahmens: Der erste Einnahme-Nummernkreis beginnt mit 4
        assertTrue("Teil 1 steht noch auf dem Ausgabenkonto ${b.teile[0].skrKonto}", b.teile[0].skrKonto.startsWith("4"))
        assertEquals("68500", b.teile[1].skrKonto)
    }

    // ---------------------------------------------------------------- Werkzeuge

    /** Öffnet das Filterblatt und darin [feld]; [gesetzt] = Zahl der schon gesetzten Filter. */
    private fun blatt(feld: String, gesetzt: Int = 0) {
        tippe(if (gesetzt == 0) "Filtern" else "Filtern ($gesetzt)")
        warte("Filtern nach …")
        // Die Zeile im Blatt trägt neben dem Namen einen Pfeil; so ist sie von gleichnamigen Knöpfen der Liste dahinter zu unterscheiden
        val zeile = hasText(feld) and hasText("›") and hasClickAction()
        // Die Feldliste ist länger als das Blatt; Zeilen weiter unten gibt es erst nach dem Rollen
        val liste = regel.onAllNodes(hasScrollToNodeAction() and hasAnyDescendant(hasText("›") and hasClickAction()))
        liste[liste.fetchSemanticsNodes().size - 1].performScrollToNode(zeile)
        warteBis("Feld „$feld“ im Filterblatt") { regel.onAllNodes(zeile).fetchSemanticsNodes().isNotEmpty() }
        val n = regel.onAllNodes(zeile)[0]
        stillstand(n, feld, true)
        n.performClick()
        warte("‹ Alle Felder")
    }

    /** Hakt [wert] im Filterblatt an oder ab. Die Zeile besteht aus Wert und Anzahl; so wird keine Zeile der Liste dahinter getroffen. */
    private fun wert(wert: String) {
        val zeile = SemanticsMatcher("Wert „$wert“ im Filterblatt") { n ->
            val t = n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text }
            t.size == 2 && t[0] == wert && t[1].toIntOrNull() != null
        } and hasClickAction()
        warteBis("Wert „$wert“") { regel.onAllNodes(zeile).fetchSemanticsNodes().isNotEmpty() }
        stillstand(regel.onAllNodes(zeile)[0], wert, true)
        regel.onAllNodes(zeile)[0].performClick()
        regel.waitForIdle()
    }

    /** Wie [warte], aber der Text darf seitlich aus der Filterreihe gerollt sein. */
    private fun da(text: String) = warteBis("Text „$text“") { regel.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }

    private fun uebernehmen() {
        tippe("Übernehmen", scrollen = false)
        tippe("Fertig", scrollen = false)
        warteBis("Filterblatt schließt sich") { regel.onAllNodesWithText("Filtern nach …").fetchSemanticsNodes().isEmpty() }
    }

    private fun leeren(feld: String) {
        blatt(feld)
        tippe("(Alle auswählen)")
        warte("Nichts abgehakt: Die Liste wird leer.")
        uebernehmen()
        da("Filtern (1)")
    }

    private fun zaehler(einheit: String) = SemanticsMatcher("Anzahl $einheit") { n ->
        n.config.getOrNull(SemanticsProperties.Text).orEmpty().any { Regex("^\\d+ von \\d+ $einheit.*", RegexOption.DOT_MATCHES_ALL).matches(it.text) }
    }

    /** Liest „12 von 50 Kontakten“ über der Liste. */
    private fun angezeigt(einheit: String): Int {
        warteBis("Anzahl der $einheit") { regel.onAllNodes(zaehler(einheit)).fetchSemanticsNodes().isNotEmpty() }
        return regel.onAllNodes(zaehler(einheit))[0].fetchSemanticsNode().config[SemanticsProperties.Text].firstNotNullOf { Regex("^\\d+").find(it.text) }.value.toInt()
    }

    private fun wartePerAnzahl(einheit: String, soll: Int) = warteBis("$soll $einheit angezeigt") { angezeigtOderNull(einheit) == soll }

    private fun angezeigtOderNull(einheit: String): Int? = regel.onAllNodes(zaehler(einheit)).fetchSemanticsNodes().firstOrNull()
        ?.config?.getOrNull(SemanticsProperties.Text)?.firstNotNullOfOrNull { Regex("^\\d+").find(it.text) }?.value?.toInt()

    /** Wartet auf [text] und rollt hin. */
    private fun warteAufTeil(text: String) {
        warteBis("Karte „$text“") { regel.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
        regel.onAllNodesWithText(text)[0].performScrollTo().assertIsDisplayed()
    }

    private fun <T> daten(lesen: (SqliteDocumentStore) -> T): T {
        val store = SqliteDocumentStore(app)
        return try { lesen(store) } finally { store.close() }
    }

    private fun einstellungen(s: SqliteDocumentStore) = s.get("settings", "main")!!
    private fun text(o: JsonObject, k: String) = (o[k] as? JsonPrimitive)?.contentOrNull

    /** Als Privatperson anlegen; danach darf der Hinweis nicht mehr dastehen und das Formular muss offen geblieben sein. */
    private fun kontaktAnlegen(name: String): Kontakt {
        tippe("Als Kontakt anlegen")
        tippe("Privatperson", scrollen = false)
        tippe("Anlegen", scrollen = false)
        val k = warteAufDaten("Kontakt $name") { s -> Kontakte.alle(s).firstOrNull { "${it.vorname} ${it.nachname}" == name } }
        assertEquals("natural", k.art)
        warteBis("Hinweis „Als Kontakt anlegen“ verschwindet") { regel.onAllNodesWithText("Als Kontakt anlegen").fetchSemanticsNodes().isEmpty() }
        regel.onNode(hasText(name) and hasSetTextAction()).assertExists()
        return k
    }

    private fun oeffne(kachel: String, nr: Int = 0) {
        tastaturZu()
        regel.onNodeWithContentDescription("Alle Bereiche").performClick()
        // Das Raster ist selbst anklickbar und zieht seinen Text deshalb an sich; je nach Compose-Fassung steht er am Raster oder darunter.
        val ueberschrift = hasText("Alle Bereiche")
        val imRaster = hasAnyAncestor(hasScrollAction() and (ueberschrift or hasAnyDescendant(ueberschrift)))
        warteBis("Kachel „$kachel“") { regel.onAllNodes(hasText(kachel) and hasClickAction() and imRaster).fetchSemanticsNodes().size > nr }
        regel.onAllNodes(hasText(kachel) and hasClickAction() and imRaster)[nr].performScrollTo().performClick()
        regel.waitForIdle()
    }

    private fun tippe(text: String, scrollen: Boolean = true) {
        // Auch Eingabefelder sind antippbar und tragen ihren Inhalt als Text; gemeint ist hier nie ein Feld
        val knopf = hasText(text) and hasClickAction() and !hasSetTextAction()
        warteBis("Knopf „$text“") { regel.onAllNodes(knopf).fetchSemanticsNodes().isNotEmpty() }
        val inListe = scrollen && regel.onAllNodes(knopf and hasAnyAncestor(hasScrollAction())).fetchSemanticsNodes().isNotEmpty()
        val n = regel.onAllNodes(knopf)[0]
        stillstand(n, text, inListe)
        n.performClick()
        regel.waitForIdle()
    }

    /**
     * Wartet, bis [n] zu sehen ist und sich gut eine Sekunde lang nicht bewegt. Nach dem Tippen klappt die Tastatur auf und
     * verkleinert die Seite; davon weiß Compose nichts und meldet schon „fertig“. Ein Tipp in diesem Augenblick geht daneben.
     */
    private fun stillstand(n: SemanticsNodeInteraction, was: String, scrollen: Boolean) {
        var vorher: Any? = null
        var ruhig = 0
        val bis = System.currentTimeMillis() + FRIST
        while (ruhig < 5) {
            if (System.currentTimeMillis() > bis) {
                bild("verdeckt-${System.currentTimeMillis()}")
                throw AssertionError("Knopf „$was“ ist nach ${FRIST / 1000} Sekunden verdeckt oder in Bewegung (Tastatur offen: ${tastaturOffen()})")
            }
            if (scrollen) n.performScrollTo()
            regel.waitForIdle()
            val jetzt = n.fetchSemanticsNode().positionInRoot
            val sichtbar = try { n.assertIsDisplayed(); true } catch (e: AssertionError) { false }
            ruhig = if (sichtbar && jetzt == vorher) ruhig + 1 else 0
            vorher = jetzt
            Thread.sleep(250)
        }
    }

    private fun tastaturOffen(): Boolean {
        var offen = false
        szene.onActivity { a ->
            offen = ViewCompat.getRootWindowInsets(a.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
        }
        return offen
    }

    /** Bei offener Tastatur verdeckt sie die Leiste unten. */
    private fun tastaturZu() {
        if (!tastaturOffen()) return
        szene.onActivity { a -> WindowInsetsControllerCompat(a.window, a.window.decorView).hide(WindowInsetsCompat.Type.ime()) }
        warteBis("Tastatur schließt sich") { !tastaturOffen() }
    }

    private fun feld(beschriftung: String, nr: Int = 0): SemanticsNodeInteraction =
        regel.onAllNodes(hasText(beschriftung) and hasSetTextAction())[nr]

    private fun schreibe(beschriftung: String, wert: String) {
        val inListe = hasText(beschriftung) and hasSetTextAction() and hasAnyAncestor(hasScrollAction())
        warteBis("Feld „$beschriftung“") { regel.onAllNodes(hasText(beschriftung) and hasSetTextAction()).fetchSemanticsNodes().isNotEmpty() }
        if (regel.onAllNodes(inListe).fetchSemanticsNodes().isNotEmpty()) feld(beschriftung).performScrollTo()
        feld(beschriftung).performTextReplacement(wert)
        // Die Tastatur kommt verzögert, beim ersten Mal um Sekunden. Erst weiter, wenn sie da ist; ohne Bildschirmtastatur geht es nach der Wartezeit weiter.
        val bis = System.currentTimeMillis() + 10_000
        while (!tastaturOffen() && System.currentTimeMillis() < bis) Thread.sleep(200)
        regel.waitForIdle()
    }

    private fun warte(text: String) {
        warteBis("Text „$text“") { regel.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
        // Kurz Zeit lassen: Die Seite rollt eine Meldung unter Umständen erst ins Bild. Zu sehen sein muss sie am Ende immer.
        val bis = System.currentTimeMillis() + 5_000
        while (System.currentTimeMillis() < bis) {
            regel.waitForIdle()
            if (try { regel.onAllNodesWithText(text)[0].assertIsDisplayed(); true } catch (e: AssertionError) { false }) return
            Thread.sleep(200)
        }
        regel.onAllNodesWithText(text)[0].assertIsDisplayed()
    }

    /** Wartet auf [bedingung]; bei Zeitüberschreitung gibt es ein Bild und eine Meldung, die sagt, was fehlte. */
    private fun warteBis(was: String, bedingung: () -> Boolean) {
        try {
            regel.waitUntil(FRIST, bedingung)
        } catch (e: Throwable) {
            try { bild("fehlt-${System.currentTimeMillis()}") } catch (b: Throwable) { /* die eigentliche Meldung zählt */ }
            throw AssertionError("$was: nicht innerhalb von ${FRIST / 1000} Sekunden (${e.message?.lineSequence()?.firstOrNull()})", e)
        }
    }

    /** Liest wiederholt direkt aus der Datenbank der App, bis [suche] etwas findet. */
    private fun <T : Any> warteAufDaten(was: String, suche: (SqliteDocumentStore) -> T?): T {
        val store = SqliteDocumentStore(app)
        try {
            val bis = System.currentTimeMillis() + FRIST
            while (System.currentTimeMillis() < bis) {
                regel.waitForIdle()
                suche(store)?.let { return it }
                Thread.sleep(200)
            }
        } finally {
            store.close()
        }
        bild("fehlt-${System.currentTimeMillis()}")
        throw AssertionError("$was steht nach ${FRIST / 1000} Sekunden nicht in der Datenbank")
    }

    /** Bild ablegen; der Android-Bau holt den Ordner nach dem Lauf vom Emulator. */
    private fun bild(name: String) {
        val ziel = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir") ?: return
        regel.waitForIdle()
        val b = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot() ?: return
        File(ziel).mkdirs()
        File(ziel, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private companion object {
        const val FRIST = 30_000L
    }
}
