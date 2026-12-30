package de.vereinsmanager.android

import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import de.vereinsmanager.android.data.SqliteDocumentStore
import de.vereinsmanager.core.backup.BackupFile
import de.vereinsmanager.core.backup.ImportMode
import de.vereinsmanager.core.backup.PaketImport
import de.vereinsmanager.core.contacts.Kontakt
import de.vereinsmanager.core.contacts.Kontakte
import de.vereinsmanager.core.files.DirFileStore
import de.vereinsmanager.core.finance.Finance
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.math.BigDecimal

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

    // ---------------------------------------------------------------- Werkzeuge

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
        regel.onNodeWithContentDescription("Alle Bereiche").performClick()
        // Das Raster ist selbst anklickbar und zieht seinen Text deshalb an sich; je nach Compose-Fassung steht er am Raster oder darunter.
        val ueberschrift = hasText("Alle Bereiche")
        val imRaster = hasAnyAncestor(hasScrollAction() and (ueberschrift or hasAnyDescendant(ueberschrift)))
        warteBis("Kachel „$kachel“") { regel.onAllNodes(hasText(kachel) and hasClickAction() and imRaster).fetchSemanticsNodes().size > nr }
        regel.onAllNodes(hasText(kachel) and hasClickAction() and imRaster)[nr].performScrollTo().performClick()
        regel.waitForIdle()
    }

    private fun tippe(text: String, scrollen: Boolean = true) {
        val knopf = hasText(text) and hasClickAction()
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

    private fun feld(beschriftung: String, nr: Int = 0): SemanticsNodeInteraction =
        regel.onAllNodes(hasText(beschriftung) and hasSetTextAction())[nr]

    private fun schreibe(beschriftung: String, wert: String) {
        feld(beschriftung).performScrollTo().performTextReplacement(wert)
        // Die Tastatur kommt verzögert, beim ersten Mal um Sekunden. Erst weiter, wenn sie da ist; ohne Bildschirmtastatur geht es nach der Wartezeit weiter.
        val bis = System.currentTimeMillis() + 10_000
        while (!tastaturOffen() && System.currentTimeMillis() < bis) Thread.sleep(200)
        regel.waitForIdle()
    }

    private fun warte(text: String) {
        warteBis("Text „$text“") { regel.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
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
