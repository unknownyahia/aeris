package aeris.evidence.internal;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.domain.FileType;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.testing.Pictures;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A photo comes out upright, without what the phone wrote into it, and nothing in it can hurt the server. */
class PhotosTest {
    private final Photos photos = new Photos();

    private static BufferedImage picture(byte[] content) throws Exception {
        return ImageIO.read(new ByteArrayInputStream(content));
    }

    /** The colour of the block in a corner: "red", "green", "blue", "yellow" or "white". */
    private static String corner(BufferedImage image, String where) {
        int x = where.endsWith("left") ? 6 : image.getWidth() - 7;
        int y = where.startsWith("top") ? 6 : image.getHeight() - 7;
        int rgb = image.getRGB(x, y);
        return Pictures.name((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF);
    }

    /** The picture is stored with red at the beginning of the first line and green at its end. */
    @ParameterizedTest
    @CsvSource({
        "1, top left, top right",
        "2, top right, top left",
        "3, bottom right, bottom left",
        "4, bottom left, bottom right",
        "5, top left, bottom left",
        "6, top right, bottom right",
        "7, bottom right, top right",
        "8, bottom left, top left"
    })
    void everyWayToHoldAPhoneEndsUpright(int number, String red, String green) throws Exception {
        var clean =
                photos.clean(
                        FileType.JPEG, Pictures.withExif(Pictures.jpeg(64, 40), number, false));
        BufferedImage image = picture(clean.content());
        assertEquals(number < 5 ? "64x40" : "40x64", image.getWidth() + "x" + image.getHeight());
        assertEquals("red", corner(image, red));
        assertEquals("green", corner(image, green));
    }

    @Test
    void placeAndCameraAreGone() {
        byte[] secret = Pictures.withExif(Pictures.jpeg(64, 40), 1, true);
        assertTrue(text(secret).contains("Secret Camera Works"));
        var clean = photos.clean(FileType.JPEG, secret);
        for (byte[] one : new byte[][] {clean.content(), clean.small()}) {
            assertFalse(text(one).contains("Exif"));
            assertFalse(text(one).contains("Secret"));
        }
    }

    private static String text(byte[] content) {
        return new String(content, StandardCharsets.ISO_8859_1);
    }

    /** Behind the end of a picture there is room for anything, for example an archive with a program. */
    @Test
    void whatHidesBehindThePictureIsGone() {
        byte[] picture = Pictures.jpeg(64, 40);
        byte[] hidden =
                ByteBuffer.allocate(picture.length + 9)
                        .put(picture)
                        .put("PK-HIDDEN".getBytes())
                        .array();
        assertFalse(text(photos.clean(FileType.JPEG, hidden).content()).contains("PK-HIDDEN"));
    }

    @Test
    void aLargePhotoGetsSmallerAndAlwaysHasAVersionForLists() throws Exception {
        var clean = photos.clean(FileType.JPEG, Pictures.jpeg(6000, 3000));
        assertEquals(4096, picture(clean.content()).getWidth());
        assertEquals(2048, picture(clean.content()).getHeight());
        assertEquals(480, picture(clean.small()).getWidth());
        assertEquals("yellow", corner(picture(clean.small()), "bottom right"));
        assertTrue(clean.small().length < 40_000);
    }

    @Test
    void aDrawingStaysADrawing() throws Exception {
        var clean = photos.clean(FileType.PNG, Pictures.png(200, 100));
        assertEquals(FileType.PNG, clean.type());
        assertEquals(200, picture(clean.content()).getWidth());
    }

    @Test
    void webPBecomesJpeg() throws Exception {
        Path folder = Path.of("src/test/resources/fixtures");
        var turned =
                photos.clean(
                        FileType.WEBP,
                        Files.readAllBytes(folder.resolve("turned-with-place.webp")));
        assertEquals(FileType.JPEG, turned.type());
        assertEquals("red", corner(picture(turned.content()), "top right"));
        assertEquals("green", corner(picture(turned.content()), "bottom right"));
        assertFalse(text(turned.content()).contains("Secret"));
        var clear =
                photos.clean(FileType.WEBP, Files.readAllBytes(folder.resolve("see-through.webp")));
        BufferedImage onWhite = picture(clear.content());
        assertTrue(
                (onWhite.getRGB(32, 8) & 0xFF) > 240, "what was see-through is white, not black");
    }

    /** The same number of points needs three times the memory when a JPEG gets sharp step by step. */
    @Test
    void aPictureThatNeedsTooMuchMemoryIsRefusedToo() {
        byte[] atOnce = sized(Pictures.jpeg(64, 40), 0xC0, 6000, 4000);
        byte[] stepByStep =
                sized(
                        photos.clean(FileType.JPEG, Pictures.jpeg(64, 40)).content(),
                        0xC2,
                        6000,
                        4000);
        assertDoesNotThrow(() -> photos.clean(FileType.JPEG, atOnce));
        assertDoesNotThrow(() -> photos.clean(FileType.JPEG, stepByStep), "half of the colours");
        byte[] fullColours = stepByStep.clone();
        fullColours[start(fullColours, 0xC2) + 11] = 0x11;
        assertEquals(ErrorCode.PHOTO_TOO_LARGE, refused(FileType.JPEG, fullColours));
        assertEquals(
                ErrorCode.PHOTO_TOO_LARGE, refused(FileType.JPEG, sized(atOnce, 0xC0, 8000, 7000)));
    }

    private static int start(byte[] jpeg, int kind) {
        for (int at = 2; ; at += 2 + (ByteBuffer.wrap(jpeg).getShort(at + 2) & 0xFFFF))
            if ((jpeg[at + 1] & 0xFF) == kind) return at;
    }

    /** Only the beginning says so. What is missing stays grey. */
    private static byte[] sized(byte[] jpeg, int kind, int width, int height) {
        byte[] other = jpeg.clone();
        ByteBuffer.wrap(other)
                .putShort(start(jpeg, kind) + 5, (short) height)
                .putShort(start(jpeg, kind) + 7, (short) width);
        return other;
    }

    /** A few bytes that say "I am a picture with 400 million points". */
    @Test
    void aHugePictureIsRefusedBeforeItUnfolds() {
        byte[] bomb = Pictures.png(10, 10);
        ByteBuffer.wrap(bomb).putInt(16, 20_000).putInt(20, 20_000);
        CRC32 sum = new CRC32();
        sum.update(bomb, 12, 17);
        ByteBuffer.wrap(bomb).putInt(29, (int) sum.getValue());
        assertEquals(ErrorCode.PHOTO_TOO_LARGE, refused(FileType.PNG, bomb));
    }

    @Test
    void brokenPicturesAreRefused() {
        byte[] half = java.util.Arrays.copyOf(Pictures.png(200, 100), 60);
        assertEquals(ErrorCode.FILE_TYPE_NOT_ALLOWED, refused(FileType.PNG, half));
        for (var type :
                Map.of(FileType.JPEG, "\u00ff\u00d8\u00ff", FileType.WEBP, "RIFF\0\0\0\0WEBP")
                        .entrySet())
            assertEquals(
                    ErrorCode.FILE_TYPE_NOT_ALLOWED,
                    refused(
                            type.getKey(),
                            (type.getValue() + "nothing that makes sense")
                                    .getBytes(StandardCharsets.ISO_8859_1)));
    }

    private ErrorCode refused(FileType type, byte[] content) {
        return assertThrows(Refusal.class, () -> photos.clean(type, content)).code();
    }
}
