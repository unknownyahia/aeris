package aeris.testing;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;

/** Pictures to test with: white, with a red, a green, a blue and a yellow block in the corners. */
public final class Pictures {
    private Pictures() {}

    public static byte[] jpeg(int width, int height) {
        return made(width, height, "jpeg");
    }

    public static byte[] png(int width, int height) {
        return made(width, height, "png");
    }

    private static byte[] made(int width, int height, String format) {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var brush = image.createGraphics();
        brush.setColor(Color.WHITE);
        brush.fillRect(0, 0, width, height);
        int w = width / 3;
        int h = height * 2 / 5;
        brush.setColor(new Color(220, 20, 20));
        brush.fillRect(0, 0, w, h);
        brush.setColor(new Color(20, 160, 40));
        brush.fillRect(width - w, 0, w, h);
        brush.setColor(new Color(30, 40, 220));
        brush.fillRect(0, height - h, w, h);
        brush.setColor(new Color(230, 210, 20));
        brush.fillRect(width - w, height - h, w, h);
        brush.dispose();
        try (var out = new ByteArrayOutputStream()) {
            ImageIO.write(image, format, out);
            return out.toByteArray();
        } catch (IOException impossible) {
            throw new UncheckedIOException(impossible);
        }
    }

    public static String name(int red, int green, int blue) {
        if (red > 200 && green > 200 && blue > 200) return "white";
        if (red > 180 && green > 150 && blue < 100) return "yellow";
        if (red > 180) return "red";
        if (green > 120 && red < 100) return "green";
        return blue > 180 ? "blue" : red + "," + green + "," + blue;
    }

    /** What a phone writes in front of a photo: how it was held, the camera, and on request the place. */
    public static byte[] withExif(byte[] jpeg, int orientation, boolean place) {
        byte[] camera = "Secret Camera Works\0".getBytes(StandardCharsets.US_ASCII);
        int entries = place ? 3 : 2;
        int after = 8 + 2 + entries * 12 + 4;
        ByteBuffer exif =
                ByteBuffer.allocate(after + camera.length + (place ? 2 + 2 * 12 + 4 + 24 : 0));
        exif.put("MM".getBytes(StandardCharsets.US_ASCII)).putShort((short) 42).putInt(8);
        exif.putShort((short) entries);
        exif.putShort((short) 0x010F).putShort((short) 2).putInt(camera.length).putInt(after);
        exif.putShort((short) 0x0112)
                .putShort((short) 3)
                .putInt(1)
                .putShort((short) orientation)
                .putShort((short) 0);
        if (place)
            exif.putShort((short) 0x8825)
                    .putShort((short) 4)
                    .putInt(1)
                    .putInt(after + camera.length);
        exif.putInt(0).put(camera);
        if (place) {
            int numbers = after + camera.length + 2 + 2 * 12 + 4;
            exif.putShort((short) 2);
            exif.putShort((short) 1).putShort((short) 2).putInt(2).put(new byte[] {'N', 0, 0, 0});
            exif.putShort((short) 2).putShort((short) 5).putInt(3).putInt(numbers).putInt(0);
            for (int n : new int[] {25, 1, 17, 1, 12, 1}) exif.putInt(n);
        }
        byte[] mark = "Exif\0\0".getBytes(StandardCharsets.US_ASCII);
        return ByteBuffer.allocate(jpeg.length + 4 + mark.length + exif.capacity())
                .put(jpeg, 0, 2)
                .putShort((short) 0xFFE1)
                .putShort((short) (2 + mark.length + exif.capacity()))
                .put(mark)
                .put(exif.array())
                .put(jpeg, 2, jpeg.length - 2)
                .array();
    }
}
