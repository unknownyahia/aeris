package aeris.evidence.domain;

import java.util.UUID;

/**
 * Who brings a test: a person, a device with an account of its own, or the simulator. A person cannot speak for a
 * device that sends its values itself, and a device cannot speak for another one.
 *
 * @param device the source to which the account belongs, only for a device
 */
public record Sender(UUID device, boolean simulator) {
    public static final Sender PERSON = new Sender(null, false);
    public static final Sender SIMULATOR = new Sender(null, true);

    public static Sender device(UUID source) {
        return new Sender(source, false);
    }

    /** Whether values of this source can come this way. */
    boolean speaksFor(Source source) {
        if (device != null) return device.equals(source.id());
        return simulator
                ? source.kind() == Source.Kind.SIMULATOR
                : source.kind() != Source.Kind.SIMULATOR && source.kind() != Source.Kind.LIVE_LINK;
    }
}
