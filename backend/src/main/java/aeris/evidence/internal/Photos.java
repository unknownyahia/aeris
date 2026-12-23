package aeris.evidence.internal;

import aeris.evidence.domain.FileType;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.util.Iterator;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import org.springframework.stereotype.Component;

/**
 * Paints every photo anew: upright, without the place and the camera that phones write into it, and without anything
 * else that somebody may have hidden between the pictures. A small version comes along for lists.
 */
@Component
public class Photos {
    /** Phones take up to 50 megapixels. */
    static final long MOST_PIXELS = 52_000_000;

    /** What one photo may need in memory while it is read. A small file can unfold into a hundred times its size. */
    static final long MOST_MEMORY = 200_000_000;

    /** Enough to read a serial number on a photo of the whole battery. */
    static final int LONGEST_SIDE = 4096;

    static final int SMALL_SIDE = 480;

    /** A larger one is a photo and no drawing, and as JPEG it needs a tenth. */
    private static final int LARGEST_PNG = 8 * 1024 * 1024;

    public record Photo(FileType type, byte[] content, byte[] small) {}

    static {
        ImageIO.setUseCache(false); // no pictures of customers on the disk
    }

    /** One at a time, because a large photo needs a few hundred megabytes while it is painted. */
    public synchronized Photo clean(FileType type, byte[] content) {
        BufferedImage upright;
        try {
            upright = paint(read(type, content), Orientation.of(type, content), LONGEST_SIDE);
        } catch (IOException | RuntimeException broken) {
            if (broken instanceof Refusal refusal) throw refusal;
            throw Refusal.of(
                    ErrorCode.FILE_TYPE_NOT_ALLOWED,
                    "file",
                    "This photo cannot be read. Save it again as JPEG or PNG.");
        }
        byte[] small = jpeg(paint(upright, Orientation.UPRIGHT, SMALL_SIDE), 0.8f);
        if (type == FileType.PNG) {
            byte[] png = png(upright);
            if (png.length <= LARGEST_PNG) return new Photo(FileType.PNG, png, small);
        }
        return new Photo(FileType.JPEG, jpeg(upright, 0.88f), small);
    }

    private static BufferedImage read(FileType type, byte[] content) throws IOException {
        Iterator<ImageReader> readers = ImageIO.getImageReadersByMIMEType(type.mediaType());
        if (!readers.hasNext()) throw new IOException("No reader for " + type);
        ImageReader reader = readers.next();
        try (ImageInputStream input =
                ImageIO.createImageInputStream(new ByteArrayInputStream(content))) {
            reader.setInput(input, true, true);
            // The size stands at the beginning, so nothing has to unfold to know it.
            long pixels = (long) reader.getWidth(0) * reader.getHeight(0);
            if (pixels > MOST_PIXELS || pixels * bytes(type, content, reader) > MOST_MEMORY)
                throw Refusal.of(
                        ErrorCode.PHOTO_TOO_LARGE,
                        "file",
                        "This photo has too many points. Save it with fewer than 20 megapixels.");
            return reader.read(0, reader.getDefaultReadParam());
        } finally {
            reader.dispose();
        }
    }

    /** What each point of a picture needs while it is read. */
    private static int bytes(FileType type, byte[] content, ImageReader reader) throws IOException {
        return switch (type) {
            case JPEG -> 3 + bytesUntilTheEnd(content);
            case WEBP -> 8;
            default -> Math.max(1, reader.getRawImageType(0).getColorModel().getPixelSize() / 8);
        };
    }

    /**
     * Some JPEGs get sharp step by step. Then all numbers of the picture stay in memory until the last step, outside
     * the memory that Java watches: two bytes for each, and up to three numbers per point.
     */
    private static int bytesUntilTheEnd(byte[] jpeg) {
        ByteBuffer file = ByteBuffer.wrap(jpeg);
        for (int at = 2; at + 10 <= jpeg.length; at += 2 + (file.getShort(at + 2) & 0xFFFF)) {
            int kind = jpeg[at + 1] & 0xFF;
            if (kind == 0xC0 || kind == 0xC1 || kind == 0xDA) return 0;
            if (kind != 0xC2) continue;
            int numbers = 0;
            int first = 0;
            for (int i = 0; i < jpeg[at + 9] && at + 11 + 3 * i < jpeg.length; i++) {
                int share = (jpeg[at + 11 + 3 * i] >> 4 & 0xF) * (jpeg[at + 11 + 3 * i] & 0xF);
                if (i == 0) first = Math.max(1, share);
                numbers += share;
            }
            return Math.ceilDiv(2 * numbers, Math.max(1, first));
        }
        return 0;
    }

    /** Turned upright, on white, in the colours of a screen, and never larger than before. */
    private static BufferedImage paint(BufferedImage from, Orientation turn, int longest) {
        double size = Math.min(1, (double) longest / Math.max(from.getWidth(), from.getHeight()));
        int width = Math.max(1, (int) Math.round(from.getWidth() * size));
        int height = Math.max(1, (int) Math.round(from.getHeight() * size));
        BufferedImage smaller = from;
        // In halves, so every point of the original counts and thin lines stay.
        while (smaller.getWidth() > 2 * width && smaller.getHeight() > 2 * height)
            smaller =
                    draw(
                            smaller,
                            new AffineTransform(),
                            smaller.getWidth() / 2,
                            smaller.getHeight() / 2,
                            smaller.getWidth() / 2,
                            smaller.getHeight() / 2);
        return draw(
                smaller,
                turn.move(width, height),
                turn.sideways() ? height : width,
                turn.sideways() ? width : height,
                width,
                height);
    }

    private static BufferedImage draw(
            BufferedImage from,
            AffineTransform move,
            int canvasWidth,
            int canvasHeight,
            int width,
            int height) {
        BufferedImage canvas =
                new BufferedImage(canvasWidth, canvasHeight, BufferedImage.TYPE_3BYTE_BGR);
        Graphics2D brush = canvas.createGraphics();
        try {
            brush.setColor(Color.WHITE);
            brush.fillRect(0, 0, canvasWidth, canvasHeight);
            brush.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            brush.transform(move);
            brush.drawImage(from, 0, 0, width, height, null);
        } finally {
            brush.dispose();
        }
        return canvas;
    }

    private static byte[] jpeg(BufferedImage image, float quality) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try (var out = new ByteArrayOutputStream();
                var stream = ImageIO.createImageOutputStream(out)) {
            ImageWriteParam how = writer.getDefaultWriteParam();
            how.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            how.setCompressionQuality(quality);
            how.setProgressiveMode(ImageWriteParam.MODE_DEFAULT); // appears at once, then sharp
            writer.setOutput(stream);
            writer.write(null, new IIOImage(image, null, null), how);
            stream.flush();
            return out.toByteArray();
        } catch (IOException impossible) {
            throw new UncheckedIOException(impossible);
        } finally {
            writer.dispose();
        }
    }

    private static byte[] png(BufferedImage image) {
        try (var out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException impossible) {
            throw new UncheckedIOException(impossible);
        }
    }
}
