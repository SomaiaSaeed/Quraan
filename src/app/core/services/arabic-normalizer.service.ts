import { Injectable } from '@angular/core';

/**
 * Centralised Arabic text normalisation used by all search components.
 * Having one place ensures all components stay in sync when Unicode rules change.
 *
 * Two normalisation levels:
 *  strip()       – replaces superscript alef (U+0670) with ا  → matches AyaText (الرحمان)
 *  stripSimple() – removes  superscript alef (U+0670) entirely → matches typed الرحمن
 *
 * Both fold the Uthmani spellings onto the modern ones people actually type:
 * ءَامَنُوا۟ → آمنوا, أَرَءَيْتُم → أرأيتم, ٱلصَّلَوٰة → الصلاة. Without that the
 * search silently returns nothing for very common words.
 */
@Injectable({ providedIn: 'root' })
export class ArabicNormalizerService {

  // Pre-compiled – instantiated once, not on every call (performance fix)
  private static readonly RE_TASHKEEL     = /[\u064B-\u065F]/g; // tashkeel: tanwin, kasra, fatha, damma, shadda, sukun … (U+064B–U+065F)
  private static readonly RE_SUP_ALEF     = /\u0670/g;  //  → ا (e.g. ٱلرَّحْمَٰنِ → الرحمان)
  private static readonly RE_HAMZA        = /[\u0623\u0625]/g;   // أ إ → ا  (Issue 24)
  private static readonly RE_ALEF_WASLA   = /\u0671/g;           // ٱ → ا  (Othmani word-start alef)
  private static readonly RE_ALEF_MAQSURA = /\u0649/g;           // ى → ي  (final yeh without dots)
  private static readonly RE_QURAN_MARKS  =
    /[\u06DF\u06E0\u06E2\u06E5\u06E6\u06E8\u06EA\u06EB\u06EC\u06ED\u06DC]/g; // Quranic annotation marks: ۟(06DF) ۠(06E0) ۢ(06E2) ۥ(06E5) ۦ(06E6) ۨ(06E8) ۪(06EA) ۫(06EB) ۬(06EC) ۭ(06ED) ۜ(06DC)
  private static readonly RE_KASHIDA      = /\u0640/g;  // kashida (tatweel) ـ  → removed (Arabic elongation stroke)
  // Uthmani → modern spelling. Order matters: the two-character sequences first.
  private static readonly RE_HAMZA_ALEF   = /\u0621\u0627/g;     // ءا (ءَامَنُوا) → ا, i.e. modern آ
  // وٰ is written ا only before ة or ا (ٱلصَّلَوٰة → الصلاة, ٱلرِّبَوٰا۟ → الربا). Everywhere
  // else it keeps the waw: أَمْوَٰلَكُمْ → أموالكم, ٱلسَّمَٰوَٰتِ → السماوات. Folding every
  // وٰ to ا turned أموالكم into امالكم, so a search for مالك matched it.
  private static readonly RE_WAW_SUP_ALEF = /\u0648\u0670(?=[\u0629\u0627])/g;  // → ا
  private static readonly RE_WAW_SUP_ALEF_REST = /\u0648\u0670/g;               // → وا
  private static readonly RE_ALEF_MADDA   = /\u0622/g;           // آ → ا
  private static readonly RE_HAMZA_LONE   = /\u0621/g;           // ء (أَرَءَيْتُم, شَىْء) → ا
  // ىٰ inside a word (before a suffix) is written ا today: أَتَىٰكَ → أتاك, هَدَىٰهُمْ → هداهم.
  // At the end of a word it stays ى (مُوسَىٰ → موسى), so only fold it when a letter follows.
  private static readonly RE_MAQSURA_SUP_ALEF_MID = /\u0649\u0670(?=[\u0621-\u064A])/g;
  // The Uthmani text joins the vocative to its noun (يَٰمُوسَىٰ, يَٰٓأَيُّهَا, هَٰٓأَنتُمْ),
  // but people type it as a separate word: يا موسى. Join it in the query to match.
  private static readonly RE_VOCATIVE_SPACE = /(^|\s)(\u064A\u0627|\u0647\u0627)\s+/g;

  /** Shared by both levels; everything except how U+0670 is treated. */
  private common(text: string): string {
    return text
      .replace(ArabicNormalizerService.RE_TASHKEEL,     '')
      .replace(ArabicNormalizerService.RE_HAMZA,        '\u0627')
      .replace(ArabicNormalizerService.RE_HAMZA_ALEF,   '\u0627')
      .replace(ArabicNormalizerService.RE_WAW_SUP_ALEF, '\u0627')
      .replace(ArabicNormalizerService.RE_WAW_SUP_ALEF_REST, '\u0648\u0627')
      .replace(ArabicNormalizerService.RE_ALEF_MADDA,   '\u0627')
      .replace(ArabicNormalizerService.RE_HAMZA_LONE,   '\u0627')
      .replace(ArabicNormalizerService.RE_ALEF_WASLA,   '\u0627')
      .replace(ArabicNormalizerService.RE_MAQSURA_SUP_ALEF_MID, '\u0627')
      .replace(ArabicNormalizerService.RE_ALEF_MAQSURA, '\u064A')
      .replace(ArabicNormalizerService.RE_QURAN_MARKS,  '')
      .replace(ArabicNormalizerService.RE_KASHIDA,      '');
  }

  /** Full normalisation: U+0670 → ا  (matches AyaText / Othmani paste). */
  strip(text: string): string {
    return this.common(text).replace(ArabicNormalizerService.RE_SUP_ALEF, '\u0627');
  }

  /** Simple normalisation: U+0670 stripped (matches typed الرحمن, not الرحمان). */
  stripSimple(text: string): string {
    return this.common(text).replace(ArabicNormalizerService.RE_SUP_ALEF, '');
  }

  /**
   * Does this aya contain the query? Both of its texts are tried, because the two
   * columns spell some words differently (الرحمان vs الرحمن). One place, so the
   * popup and the results page can never answer this differently.
   */
  ayaMatches(ayaText: string, ayaOthmani: string, query: string): boolean {
    const q = this.joinVocative(query);
    return this.wordStartRegex(this.strip(q)).test(this.strip(ayaText || ''))
        || this.wordStartRegex(this.stripSimple(q)).test(this.stripSimple((ayaOthmani || '').trim()));
  }

  /**
   * The query has to start a word, after any of the prefixes that attach to the
   * front of a word: و / ف, then ب / ل / ك, then ال, or the vocative يا.
   * A plain "contains" let مالك match أَعْمَٰلُكُمْ; this keeps مَٰلِكِ, وَمَٰلِكِ and
   * يَٰمَٰلِكُ while dropping matches from the middle of another word.
   * Compiled regexes are cached because one search tests all 6,236 ayat.
   */
  private wordStartRegex(normalisedQuery: string): RegExp {
    let re = this._wordStartCache.get(normalisedQuery);
    if (!re) {
      const escaped = normalisedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      re = new RegExp(`(?:^|\\s)(?:[\u0648\u0641])?(?:[\u0628\u0644\u0643])?(?:\u0627\u0644)?(?:\u064A\u0627)?${escaped}`);
      if (this._wordStartCache.size > 50) this._wordStartCache.clear();
      this._wordStartCache.set(normalisedQuery, re);
    }
    return re;
  }
  private readonly _wordStartCache = new Map<string, RegExp>();

  /** Does this aya start with the query? Same two-text rule as ayaMatches. */
  ayaStartsWith(ayaText: string, ayaOthmani: string, query: string): boolean {
    const q = this.joinVocative(query);
    return this.strip((ayaText || '').trim()).startsWith(this.strip(q))
        || this.stripSimple((ayaOthmani || '').trim()).startsWith(this.stripSimple(q));
  }

  /** يا موسى → ياموسى, ها أنتم → هاأنتم: the mushaf writes the vocative joined to its noun. */
  private joinVocative(query: string): string {
    return query.replace(ArabicNormalizerService.RE_VOCATIVE_SPACE, '$1$2');
  }

  /**
   * Is this single word the one searched for? Used for highlighting, where a plain
   * "contains" lights up بِأَنفُسِهِنَّ for the query إن. A leading conjunction is
   * allowed so وإن / فأراد still highlight.
   */
  wordMatches(word: string, queryTerm: string): boolean {
    if (!queryTerm) return false;
    const w = this.stripSimple(word);
    const q = this.stripSimple(queryTerm);
    if (!w || !q) return false;
    return w === q || w.startsWith(q) || w.replace(/^[\u0648\u0641]/, '').startsWith(q);
  }
}
