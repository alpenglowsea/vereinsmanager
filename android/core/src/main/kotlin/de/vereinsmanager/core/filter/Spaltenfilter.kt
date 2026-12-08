package de.vereinsmanager.core.filter

import java.text.Collator
import java.util.Locale

/**
 * Spaltenfilter wie in Excel (Wunsch Johannes, 7.12.2026), Regeln wie am Desktop (`utils/spaltenfilter.ts`). Am Handy
 * gibt es keine Spaltenköpfe; die Felder öffnen sich über „Filtern“ in einem Blatt von unten (Vorschlag, freigegeben
 * 8.12.2026). Jede Liste beschreibt ihre Felder; alle gesetzten Felder gelten zugleich (UND).
 *  - TEXT: Werte zum Abhaken; ein Feld darf je Eintrag mehrere Werte liefern (aufgeteilte Buchung), der Eintrag bleibt,
 *    wenn einer davon abgehakt ist.
 *  - ZAHL: von/bis einschließlich.
 *  - DATUM: von/bis als JJJJ-MM-TT einschließlich.
 */
enum class FeldArt { TEXT, ZAHL, DATUM }

class Feld<T>(
    val id: String,
    val titel: String,
    val art: FeldArt,
    private val texte: (T) -> List<String?> = { emptyList() },
    private val zahl: (T) -> Double? = { null },
    private val datum: (T) -> String? = { null },
) {
    fun textWerte(z: T): List<String> {
        val w = LinkedHashSet<String>()
        for (v in texte(z)) w.add(v?.trim()?.takeIf { it.isNotEmpty() } ?: Spaltenfilter.LEER)
        if (w.isEmpty()) w.add(Spaltenfilter.LEER)
        return w.toList()
    }
    fun zahlWert(z: T) = zahl(z)
    fun datumWert(z: T) = datum(z)?.trim()?.take(10).orEmpty()

    companion object {
        fun <T> text(id: String, titel: String, wert: (T) -> String?) = Feld<T>(id, titel, FeldArt.TEXT, texte = { listOf(wert(it)) })
        fun <T> texte(id: String, titel: String, werte: (T) -> List<String?>) = Feld<T>(id, titel, FeldArt.TEXT, texte = werte)
        fun <T> zahl(id: String, titel: String, wert: (T) -> Number?) = Feld<T>(id, titel, FeldArt.ZAHL, zahl = { wert(it)?.toDouble() })
        fun <T> datum(id: String, titel: String, wert: (T) -> String?) = Feld<T>(id, titel, FeldArt.DATUM, datum = wert)
    }
}

sealed interface FeldFilter {
    data class Werte(val werte: Set<String>) : FeldFilter
    data class Bereich(val von: String = "", val bis: String = "") : FeldFilter
}

object Spaltenfilter {
    /** So heißt ein leerer Wert in der Liste (wie Excel). */
    const val LEER = "(Leer)"

    /** Zahl aus Eingabe; akzeptiert „1.234,50“, „1234,5“ und „1234.5“. */
    fun alsZahl(t: String?): Double? {
        val s = t?.trim().orEmpty()
        if (s.isEmpty()) return null
        val norm = if (s.contains(',')) s.replace(".", "").replace(',', '.') else s
        return norm.toDoubleOrNull()
    }

    fun gesetzt(f: FeldFilter?): Boolean = when (f) {
        null -> false
        is FeldFilter.Werte -> true
        is FeldFilter.Bereich -> f.von.isNotBlank() || f.bis.isNotBlank()
    }

    fun <T> passt(z: T, feld: Feld<T>, f: FeldFilter?): Boolean {
        if (!gesetzt(f)) return true
        return when (f) {
            is FeldFilter.Werte -> feld.textWerte(z).any { it in f.werte }
            is FeldFilter.Bereich -> when (feld.art) {
                FeldArt.ZAHL -> {
                    val n = feld.zahlWert(z) ?: return false
                    val a = alsZahl(f.von); val b = alsZahl(f.bis)
                    (a == null || n >= a) && (b == null || n <= b)
                }
                else -> {
                    val d = feld.datumWert(z)
                    if (d.isEmpty()) return false
                    (f.von.isBlank() || d >= f.von.trim()) && (f.bis.isBlank() || d <= f.bis.trim())
                }
            }
            null -> true
        }
    }

    /** Einträge, die alle gesetzten Felder bestehen; [ausser]: dieses Feld nicht prüfen (für dessen Werteliste). */
    fun <T> filtere(zeilen: List<T>, felder: List<Feld<T>>, zustand: Map<String, FeldFilter>, ausser: String? = null): List<T> {
        val aktiv = felder.filter { it.id != ausser && gesetzt(zustand[it.id]) }
        if (aktiv.isEmpty()) return zeilen
        return zeilen.filter { z -> aktiv.all { passt(z, it, zustand[it.id]) } }
    }

    private val vergleich: Collator = Collator.getInstance(Locale.GERMAN).apply { strength = Collator.SECONDARY }
    private fun zahlbewusst(a: String, b: String): Int {
        // „Konto 2“ vor „Konto 10“, wie am Desktop (Intl.Collator numeric)
        val ra = Regex("\\d+|\\D+").findAll(a).map { it.value }.toList()
        val rb = Regex("\\d+|\\D+").findAll(b).map { it.value }.toList()
        for (i in 0 until minOf(ra.size, rb.size)) {
            val x = ra[i]; val y = rb[i]
            val c = if (x[0].isDigit() && y[0].isDigit()) (x.toBigInteger()).compareTo(y.toBigInteger()) else vergleich.compare(x, y)
            if (c != 0) return c
        }
        return ra.size - rb.size
    }

    /** Werte eines Textfelds mit Anzahl, sortiert, „(Leer)“ am Ende. */
    fun <T> werteListe(zeilen: List<T>, feld: Feld<T>): List<Pair<String, Int>> {
        val m = LinkedHashMap<String, Int>()
        for (z in zeilen) for (w in feld.textWerte(z)) m[w] = (m[w] ?: 0) + 1
        return m.entries.map { it.key to it.value }.sortedWith { a, b ->
            when {
                a.first == LEER -> 1
                b.first == LEER -> -1
                else -> zahlbewusst(a.first, b.first)
            }
        }
    }

    /** Neuer Zustand mit dem Filter eines Felds (null oder unwirksam = entfernen); ohne Filter eine leere Map. */
    fun mit(zustand: Map<String, FeldFilter>, id: String, f: FeldFilter?): Map<String, FeldFilter> =
        if (f != null && gesetzt(f)) zustand + (id to f) else zustand - id

    /** Kurztext eines Felds für den Chip, z. B. „Nummernkreis: 2 Werte“ oder „Betrag: ab 10“. */
    fun <T> chipText(feld: Feld<T>, f: FeldFilter): String = when (f) {
        is FeldFilter.Werte -> "${feld.titel}: ${if (f.werte.size == 1) f.werte.first() else "${f.werte.size} Werte"}"
        is FeldFilter.Bereich -> {
            fun fmt(v: String) = if (feld.art == FeldArt.DATUM) v.trim().split("-").reversed().joinToString(".") else v.trim()
            "${feld.titel}: " + listOfNotNull(f.von.takeIf { it.isNotBlank() }?.let { "ab ${fmt(it)}" }, f.bis.takeIf { it.isNotBlank() }?.let { "bis ${fmt(it)}" }).joinToString(" ")
        }
    }
}
