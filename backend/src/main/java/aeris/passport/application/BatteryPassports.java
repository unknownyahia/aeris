package aeris.passport.application;

import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.parts.api.BatteryModel.Audience;
import aeris.parts.api.Label;
import aeris.parts.api.Labels;
import aeris.parts.api.ModelFacts;
import aeris.parts.api.ModelFacts.EuField;
import aeris.parts.api.PartFacts;
import aeris.parts.api.Parts;
import aeris.passport.domain.BatteryFacts;
import aeris.passport.domain.BatteryFields;
import aeris.passport.domain.BatteryFields.Value;
import aeris.passport.domain.OfficialForm.Filled;
import aeris.passport.domain.OfficialPassport;
import aeris.passport.domain.PassportFile;
import aeris.passport.internal.PassportStore;
import aeris.passport.internal.PassportStore.Unit;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/** The passport of one battery: what the EU asks, what AERIS knows of it, and the official forms with it. */
@Service
public class BatteryPassports {
    /** Does a field describe every battery of this model, or this one? */
    public enum About {
        MODEL,
        BATTERY
    }

    /** `values` only for facts about the battery. Those of the model stand on its own page. */
    public record Fact(
            int number,
            String key,
            Audience access,
            About about,
            boolean needed,
            boolean known,
            List<Value> values) {}

    /** How far one of the official forms is filled in. `missing` names what it wants and nobody knows. */
    public record Form(int part, String name, int known, int needed, List<String> missing) {}

    /** @param needed whether the EU wants a passport for batteries of this class */
    public record Passport(
            UUID partId,
            String code,
            UUID typeId,
            String address,
            boolean needed,
            List<Fact> facts,
            List<Form> forms) {}

    public enum Language {
        AAS,
        JSON_LD
    }

    public record File(String name, Language language, JsonNode content) {}

    private final Access access;
    private final Parts parts;
    private final Labels labels;
    private final ModelFacts models;
    private final Standings standings;
    private final PassportStore store;

    BatteryPassports(
            Access access,
            Parts parts,
            Labels labels,
            ModelFacts models,
            Standings standings,
            PassportStore store) {
        this.access = access;
        this.parts = parts;
        this.labels = labels;
        this.models = models;
        this.standings = standings;
        this.store = store;
    }

    @Transactional(readOnly = true)
    public Passport of(UUID part) {
        access.require(Permission.READ);
        BatteryFacts battery = battery(part);
        List<EuField> model = models.euFields(battery.type().id());
        boolean asked = model.stream().anyMatch(EuField::needed);
        List<Fact> facts =
                Stream.concat(
                                model.stream()
                                        .map(f ->
                                                new Fact(
                                                        f.number(),
                                                        f.key(),
                                                        f.access(),
                                                        About.MODEL,
                                                        f.needed(),
                                                        f.known(),
                                                        List.of())),
                                BatteryFields.of(battery, asked).stream()
                                        .map(f ->
                                                new Fact(
                                                        f.number(),
                                                        f.key(),
                                                        f.access(),
                                                        About.BATTERY,
                                                        f.needed(),
                                                        !f.values().isEmpty(),
                                                        f.values())))
                        .sorted(Comparator.comparingInt(Fact::number))
                        .toList();
        List<Filled> forms = OfficialPassport.of(battery);
        return new Passport(
                battery.id(),
                battery.code(),
                battery.type().id(),
                battery.address(),
                asked,
                facts,
                forms.stream()
                        .map(f ->
                                new Form(
                                        forms.indexOf(f) + 1,
                                        f.name(),
                                        f.known(),
                                        f.known() + f.missing().size(),
                                        f.missing()))
                        .toList());
    }

    @Transactional(readOnly = true)
    public File file(UUID part, Language language) {
        access.require(Permission.EXPORT);
        BatteryFacts battery = battery(part);
        List<Filled> forms = OfficialPassport.of(battery);
        return switch (language) {
            case AAS ->
                    new File(
                            battery.code() + "-passport-aas.json",
                            language,
                            PassportFile.shell(battery.address(), forms));
            case JSON_LD ->
                    new File(
                            battery.code() + "-passport.jsonld",
                            language,
                            PassportFile.linkedData(battery.address(), forms));
        };
    }

    /** A passport goes with the battery. Whoever had it before sees neither its label nor its passport any more. */
    private BatteryFacts battery(UUID part) {
        PartFacts found = parts.get(part);
        if (!found.category().equals("BATTERY"))
            throw Refusal.of(ErrorCode.WRONG_PART_CATEGORY, "Only a battery has a passport.");
        String address =
                labels.of(part).stream()
                        .map(Label::url)
                        .findFirst()
                        .orElseThrow(() -> Refusal.notFound("The passport of this part"));
        Unit unit = store.unit(part);
        Standing standing = standings.of(part);
        return new BatteryFacts(
                part,
                found.code(),
                address,
                models.type(found.typeId()),
                unit.numbers(),
                unit.madeIn(),
                unit.madeAt(),
                unit.batch(),
                unit.firstUse(),
                unit.status(),
                unit.inspections(),
                store.newest(part),
                store.first(part),
                standing.health(),
                standing.testId(),
                store.documents(found.typeId()));
    }
}
