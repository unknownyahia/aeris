package aeris.evidence.internal;

import aeris.evidence.domain.FileType;
import java.awt.geom.AffineTransform;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * How a phone was held. It writes that into the photo as a number from 1 to 8 (EXIF) and leaves the turning to whoever
 * shows it.
 */
record Orientation(int number) {
    static final Orientation UPRIGHT = new Orientation(1);

    static Orientation of(FileType type, byte[] content) {
        try {
            ByteBuffer exif = exif(type, ByteBuffer.wrap(content));
            int number = exif == null ? 1 : number(exif);
            return number < 1 || number > 8 ? UPRIGHT : new Orientation(number);
        } catch (RuntimeException broken) {
            return UPRIGHT; // the picture itself may still be fine
        }
    }

    /** From 5 on, the picture lies on its side. */
    boolean sideways() {
        return number >= 5;
    }

    /** Moves a picture of this size so that it stands upright in the corner of its new canvas. */
    AffineTransform move(int width, int height) {
        return switch (number) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, width, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, width, height);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, height);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, height, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, height, width);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, width);
            default -> new AffineTransform();
        };
    }

    /** The part of the file that holds what the camera wrote, or nothing. */
    private static ByteBuffer exif(FileType type, ByteBuffer file) {
        return switch (type) {
            case JPEG -> inJpeg(file);
            case PNG -> inChunks(file, 8, "eXIf", ByteOrder.BIG_ENDIAN, 4);
            case WEBP -> inChunks(file, 12, "EXIF", ByteOrder.LITTLE_ENDIAN, 0);
            default -> null;
        };
    }

    private static ByteBuffer inJpeg(ByteBuffer file) {
        int at = 2;
        while (at + 4 <= file.limit() && (file.get(at) & 0xFF) == 0xFF) {
            int kind = file.get(at + 1) & 0xFF;
            if (kind == 0xDA || kind == 0xD9) return null; // the picture itself begins
            int length = file.getShort(at + 2) & 0xFFFF;
            if (kind == 0xE1 && word(file, at + 4, 6).equals("Exif\0\0"))
                return file.slice(at + 10, length - 8);
            at += 2 + length;
        }
        return null;
    }

    /** PNG writes length, name, content and a check sum. WebP writes name, length, content and an even end. */
    private static ByteBuffer inChunks(
            ByteBuffer file, int from, String wanted, ByteOrder order, int after) {
        file.order(order);
        boolean nameFirst = after == 0;
        int at = from;
        while (at + 8 <= file.limit()) {
            int length = file.getInt(nameFirst ? at + 4 : at);
            if (length < 0) return null;
            if (word(file, nameFirst ? at : at + 4, 4).equals(wanted)) {
                ByteBuffer found = file.slice(at + 8, length);
                return length >= 6 && word(found, 0, 6).equals("Exif\0\0")
                        ? found.slice(6, length - 6)
                        : found;
            }
            at =
                    Math.addExact(
                            at,
                            Math.addExact(8 + after, nameFirst ? length + (length & 1) : length));
        }
        return null;
    }

    private static String word(ByteBuffer from, int at, int length) {
        byte[] bytes = new byte[length];
        from.get(at, bytes);
        return new String(bytes, StandardCharsets.ISO_8859_1);
    }

    /** Looks for the entry 0x0112 in the first list. */
    private static int number(ByteBuffer exif) {
        exif.order(exif.get(0) == 'I' ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN);
        int list = exif.getInt(4);
        int entries = exif.getShort(list) & 0xFFFF;
        for (int i = 0; i < entries; i++) {
            int entry = list + 2 + 12 * i;
            if ((exif.getShort(entry) & 0xFFFF) == 0x0112) return exif.getShort(entry + 8) & 0xFFFF;
        }
        return 1;
    }
}
