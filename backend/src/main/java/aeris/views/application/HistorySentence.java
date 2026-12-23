package aeris.views.application;

import java.util.Locale;

/** Says in one plain sentence what happened, in the language of whoever reads it. */
sealed interface HistorySentence permits EnglishHistory, ArabicHistory {
    /** `ofDrone` tells whose history it is: a drone names its parts, a part names its drones. */
    String of(String type, HistoryFacts facts, boolean ofDrone);

    /** The newest change of a drone, in two or three words. `place` is the name of a place, such as "Motor 3, back left". */
    String inShort(String event, String place);

    /** English, unless somebody asks for Arabic. */
    static HistorySentence in(Locale language) {
        return "ar".equals(language.getLanguage()) ? new ArabicHistory() : new EnglishHistory();
    }

    /** "Motor 3, back left" is long enough as "Motor 3" in a sentence. */
    static String shortPlace(String place) {
        return place.split(",")[0];
    }
}
