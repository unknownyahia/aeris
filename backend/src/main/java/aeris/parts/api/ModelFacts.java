package aeris.parts.api;

import aeris.parts.api.BatteryModel.Audience;
import java.util.List;
import java.util.UUID;

/** What is known about a model of battery, for the module that makes passports. */
public interface ModelFacts {
    /**
     * One thing that the EU asks of a model.
     *
     * @param number as in docs/battery-passport-fields.md
     * @param key its name in the API
     * @param needed whether batteries of this class need it at all
     */
    record EuField(int number, String key, Audience access, boolean needed, boolean known) {}

    /** The model with everything that whoever asks may see. */
    PartType type(UUID id);

    /** All of them, in the order of the law. Empty when nobody has entered the facts of this model. */
    List<EuField> euFields(UUID type);
}
