package aeris.parts.domain;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;

class LabelTokenTest {
    private static final String CODE = "7Q2M9XKD4RTV8NBH3WCE6YJF5A";

    @Test
    void tenThousandLabelsAreAllDifferentAndNoSignComesMoreOften() {
        Set<String> seen = new HashSet<>();
        int[] signs = new int[128];
        for (int n = 0; n < 10_000; n++) {
            String token = LabelToken.generate();
            assertTrue(token.matches("[0-9A-HJKMNP-TV-Z]{26}"), token);
            assertTrue(seen.add(token), "twice: " + token);
            token.chars().forEach(sign -> signs[sign]++);
        }
        // 260,000 signs of 32 kinds: 8,125 of each, give or take a few hundred by chance.
        for (char sign : "0123456789ABCDEFGHJKMNPQRSTVWXYZ".toCharArray())
            assertEquals(8_125, signs[sign], 600, "how often " + sign + " comes");
    }

    @Test
    void whatSomebodyScansOrTypesIsUnderstood() {
        for (String text :
                List.of(
                        "https://aeris.example/p/" + CODE,
                        "HTTPS://AERIS.EXAMPLE/P/" + CODE,
                        "http://localhost:3206/p/" + CODE + "/",
                        "  " + CODE.toLowerCase() + "\n",
                        CODE)) assertEquals(Optional.of(CODE), LabelToken.read(text), text);
        for (String text : List.of("7Q2M9XKD 4RTV8NBH", "7q2m9xkd-4rtv8nbh", "7Q2M9XKD4RTV8NBH"))
            assertEquals(Optional.of("7Q2M9XKD4RTV8NBH"), LabelToken.read(text), text);
        assertEquals(
                Optional.of("0123456701234511"),
                LabelToken.read("O1234567 OI2345LI"),
                "there is no O, I and L on a label, so they are 0 and 1");
    }

    @Test
    void whatCannotBeALabelIsNone() {
        for (String text :
                List.of(
                        "",
                        "BAT-0142",
                        CODE.substring(1),
                        CODE + "A",
                        "7Q2M9XKD4RTV8NBU",
                        "https://aeris.example/p/",
                        "7Q2M9XKD4RTV8NB%"))
            assertEquals(Optional.empty(), LabelToken.read(text), text);
    }
}
