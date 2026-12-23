package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.api.Import.Decimal;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class FileNumbersTest {
    private static void reads(String cell, String number, Decimal says) {
        assertEquals(new BigDecimal(number), FileNumbers.read(cell, null), cell);
        assertEquals(says, FileNumbers.says(cell), cell);
        assertFalse(FileNumbers.isOpen(cell), cell);
    }

    @Test
    void mostNumbersSayWhatTheyMean() {
        reads("34", "34", null);
        reads("34.2", "34.2", Decimal.DOT);
        reads("34,2", "34.2", Decimal.COMMA);
        reads("-5,5", "-5.5", Decimal.COMMA);
        reads("\u22125.5", "-5.5", Decimal.DOT);
        reads(".5", "0.5", Decimal.DOT);
        reads("0,250", "0.250", Decimal.COMMA);
        reads("1234.500", "1234.500", Decimal.DOT);
        reads("1,234.5", "1234.5", Decimal.DOT);
        reads("1.234,5", "1234.5", Decimal.COMMA);
        reads("1,234,567", "1234567", Decimal.DOT);
        reads("1.234.567", "1234567", Decimal.COMMA);
        reads("1 234,5", "1234.5", Decimal.COMMA);
        reads("1\u00A0234", "1234", null);
        reads("1\u2019234.5", "1234.5", Decimal.DOT);
    }

    @Test
    void someCanMeanTwoThings() {
        for (String cell : List.of("34,250", "34.250", "1,234", "-1.234")) {
            assertTrue(FileNumbers.isOpen(cell), cell);
            assertNull(FileNumbers.says(cell), cell);
        }
        assertEquals(new BigDecimal("34.250"), FileNumbers.read("34,250", Decimal.COMMA));
        assertEquals(new BigDecimal("34250"), FileNumbers.read("34,250", Decimal.DOT));
        assertEquals(new BigDecimal("34250"), FileNumbers.read("34.250", Decimal.COMMA));
    }

    @Test
    void whatIsNoNumberStaysOne() {
        for (String cell :
                List.of(
                        "",
                        "abc",
                        "34.2 Ah",
                        "1,23,456",
                        "1.234.5",
                        "1,234,56",
                        "3.4.5",
                        "--5",
                        "5-",
                        "1e3",
                        "NaN",
                        "0x10",
                        "٣٤")) assertNull(FileNumbers.read(cell, Decimal.DOT), cell);
    }
}
