package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.Pictures;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** What a file is, its text and its name. Nobody trusts what it says about itself. */
class FileTypeTest {
    private static byte[] latin(String text) {
        return text.getBytes(StandardCharsets.ISO_8859_1);
    }

    @Test
    void whatStandsInsideDecides() {
        assertEquals(Optional.of(FileType.JPEG), FileType.of(Pictures.jpeg(8, 8)));
        assertEquals(Optional.of(FileType.PNG), FileType.of(Pictures.png(8, 8)));
        assertEquals(Optional.of(FileType.WEBP), FileType.of(latin("RIFF\1\2\3\4WEBPVP8 ")));
        assertEquals(Optional.of(FileType.PDF), FileType.of(latin("%PDF-1.7\n%\u00e2\u00e3")));
        assertEquals(Optional.of(FileType.JSON), FileType.of(latin(" { \"capacityAh\": 34.0 }\n")));
        assertEquals(
                Optional.of(FileType.CSV),
                FileType.of(latin("battery;capacity\r\nBAT-1;34,0\r\n")));
        assertEquals(
                Optional.of(FileType.CSV),
                FileType.of(latin("Tester 5\n\nTime\tVoltage\n0\t58.8\n")));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "", // empty
                "\n \n",
                "MZ\u0090\0\3\0\0\0\4\0\0\0", // a program for Windows
                "\u007fELF\2\1\1\0",
                "PK\3\4\24\0", // an archive, also a Word or Excel file
                "GIF89a\1\0\1\0",
                "<!DOCTYPE html><script>alert(1, 2)</script>",
                "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1,2)\"/>",
                "  <?xml version=\"1.0\"?><a>1,2</a>",
                "{ \"capacityAh\": 34.0, ", // half a JSON
                "{\"a\":1} and more",
                "just some words",
                "a,b\u0000c"
            })
    void everythingElseIsRefused(String content) {
        assertEquals(Optional.empty(), FileType.of(latin(content)));
    }

    @Test
    void textIsReadInAllTheWaysThatTestersWriteIt() {
        String words = "Zelle;Temperatur °C\r\nBatterie Nº 7;22,5\r\n";
        assertEquals(Optional.of(words), TextFile.read(words.getBytes(StandardCharsets.UTF_8)));
        assertEquals(
                Optional.of(words),
                TextFile.read(("\ufeff" + words).getBytes(StandardCharsets.UTF_8)));
        assertEquals(
                Optional.of(words),
                TextFile.read(("\ufeff" + words).getBytes(StandardCharsets.UTF_16LE)));
        assertEquals(
                Optional.of(words),
                TextFile.read(("\ufeff" + words).getBytes(StandardCharsets.UTF_16BE)));
        assertEquals(
                Optional.of(words), TextFile.read(words.getBytes(Charset.forName("windows-1252"))));
        assertEquals(Optional.empty(), TextFile.read(new byte[] {1, 2, 3}));
        assertEquals(Optional.empty(), TextFile.read(new byte[] {(byte) 0xFF, (byte) 0xFE, 1}));
    }

    @ParameterizedTest
    @CsvSource({
        "photo.jpg, JPEG, photo.jpg",
        "IMG 0042.JPEG, JPEG, IMG 0042.jpeg",
        "photo.webp, JPEG, photo.jpg", // painted anew
        "IMG_1.HEIC, JPEG, IMG_1.jpg",
        "invoice.exe, PDF, invoice.exe.pdf",
        "report.jpg, PDF, report.pdf",
        "../../etc/passwd, CSV, passwd.csv",
        "'C:\\Users\\sami\\Desktop\\log.txt', CSV, log.txt",
        "تقرير البطارية.pdf, PDF, تقرير البطارية.pdf",
        "'a<b>:\"c\"|?*.pdf', PDF, a b c.pdf",
        "..., PNG, photo.png",
        "'', JSON, file.json",
        "v1.2 final, PDF, v1.2 final.pdf",
        ".pdf, PDF, file.pdf"
    })
    void theNameTellsWhatIsInside(String given, FileType type, String name) {
        assertEquals(name, FileName.of(given, type));
    }

    /** The sign U+202E writes the rest of a line backwards: "photo" + "gpj.exe" would look like "photoexe.jpg". */
    @Test
    void invisibleSignsAreGone() {
        assertEquals("photo gpj.exe.pdf", FileName.of("photo\u202Egpj.exe", FileType.PDF));
        assertEquals("a b.pdf", FileName.of("a\r\nb.pdf", FileType.PDF));
        String long_ = FileName.of("ü".repeat(400) + ".pdf", FileType.PDF);
        assertEquals(124, long_.length());
        assertTrue(long_.endsWith("ü.pdf"));
    }
}
