package aeris.shared.typed;

import static java.lang.annotation.ElementType.*;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import jakarta.validation.ReportAsSingleViolation;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Degrees Celsius, as cold and as hot as a battery can get. */
@DecimalMin("-100")
@DecimalMax("200")
@Digits(integer = 3, fraction = 1)
@ReportAsSingleViolation
@Constraint(validatedBy = {})
@Target({FIELD, METHOD, PARAMETER, ANNOTATION_TYPE, TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface Temperature {
    String message() default "must be a temperature in °C";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
