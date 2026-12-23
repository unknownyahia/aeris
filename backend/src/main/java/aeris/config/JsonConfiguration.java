package aeris.config;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.function.Predicate;
import org.springframework.boot.jackson.autoconfigure.JsonMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.deser.jdk.StringDeserializer;
import tools.jackson.databind.deser.std.StdScalarDeserializer;
import tools.jackson.databind.ext.javatime.deser.InstantDeserializer;
import tools.jackson.databind.ext.javatime.deser.LocalDateDeserializer;
import tools.jackson.databind.module.SimpleModule;

@Configuration
class JsonConfiguration {
    /** A number stays exactly as somebody wrote it, also where a program passes it on without knowing its kind. */
    @Bean
    JsonMapperBuilderCustomizer exactNumbers() {
        return json -> json.enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    }

    /**
     * What no database can keep is refused where it comes in, with the name of its place. A sign that ends a text inside of
     * a computer (U+0000) or one half of a sign that needs two is no writing, and the year 169,104,628 is no time.
     */
    @Bean
    JsonMapperBuilderCustomizer onlyWhatCanBeKept() {
        return json ->
                json.addModule(
                        new SimpleModule()
                                .addDeserializer(
                                        String.class,
                                        new Checked<>(
                                                String.class,
                                                StringDeserializer.instance,
                                                JsonConfiguration::isWriting))
                                .addDeserializer(
                                        Instant.class,
                                        new Checked<>(
                                                Instant.class,
                                                InstantDeserializer.INSTANT,
                                                at ->
                                                        isYear(
                                                                at.atOffset(ZoneOffset.UTC)
                                                                        .getYear())))
                                .addDeserializer(
                                        LocalDate.class,
                                        new Checked<>(
                                                LocalDate.class,
                                                LocalDateDeserializer.INSTANCE,
                                                day -> isYear(day.getYear()))));
    }

    private static boolean isWriting(String text) {
        return text.indexOf('\0') < 0 && StandardCharsets.UTF_8.newEncoder().canEncode(text);
    }

    private static boolean isYear(int year) {
        return year >= 1 && year <= 9999;
    }

    private static final class Checked<T> extends StdScalarDeserializer<T> {
        private final ValueDeserializer<T> usual;
        private final Predicate<T> good;

        Checked(Class<T> kind, ValueDeserializer<T> usual, Predicate<T> good) {
            super(kind);
            this.usual = usual;
            this.good = good;
        }

        @Override
        public T deserialize(JsonParser parser, DeserializationContext context) {
            T value = usual.deserialize(parser, context);
            if (value != null && !good.test(value))
                throw context.weirdStringException(
                        parser.getString(), handledType(), "nobody can keep this");
            return value;
        }
    }
}
