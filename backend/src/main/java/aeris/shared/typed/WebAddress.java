package aeris.shared.typed;

import static java.lang.annotation.ElementType.*;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import jakarta.validation.ReportAsSingleViolation;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** The address of a page that a browser can open. Nothing else becomes a link, for example no script. */
@Pattern(regexp = "https?://[^\\s/\"<>]+[^\\s\"<>]*")
@Size(max = 2000)
@ReportAsSingleViolation
@Constraint(validatedBy = {})
@Target({FIELD, METHOD, PARAMETER, ANNOTATION_TYPE, TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface WebAddress {
    String message() default "must be a whole web address that starts with https://";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
