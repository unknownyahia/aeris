package aeris.shared.web;

import aeris.shared.DatabaseRefusal;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.apache.catalina.connector.ClientAbortException;
import org.apache.tomcat.util.http.InvalidParameterException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.core.Ordered;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DatabindException;

/** Turns everything that goes wrong under /api/v3 into a Problem. */
@Component
class ProblemResolver implements HandlerExceptionResolver, Ordered {
    private static final Logger LOG = LoggerFactory.getLogger(ProblemResolver.class);
    private final ProblemWriter problems;

    ProblemResolver(ProblemWriter problems) {
        this.problems = problems;
    }

    @Override
    public int getOrder() {
        return HIGHEST_PRECEDENCE;
    }

    @Override
    public ModelAndView resolveException(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler,
            Exception exception) {
        if (!request.getRequestURI().startsWith("/api/v3")) return null;
        Refusal refusal =
                callerIsGone(exception)
                        ? Refusal.of(
                                ErrorCode.BAD_REQUEST,
                                "The connection ended before everything had arrived.")
                        : translate(exception);
        if (refusal.code() == ErrorCode.UNEXPECTED)
            LOG.error("Unexpected problem at {}", request.getMethod(), exception);
        try {
            problems.write(request, response, refusal);
        } catch (IOException gone) {
            LOG.debug("The caller did not wait for the answer");
        }
        return new ModelAndView();
    }

    /** A phone without a signal, or a page that somebody closed, is no mistake of AERIS. Nobody needs an alert because of it. */
    private static boolean callerIsGone(Throwable problem) {
        for (Throwable one = problem; one != null; one = one.getCause())
            if (one instanceof ClientAbortException
                    || one instanceof AsyncRequestNotUsableException) return true;
        return false;
    }

    private static Refusal translate(Exception exception) {
        return switch (exception) {
            case Refusal refusal -> refusal;
            case MethodArgumentNotValidException wrong -> mistakes(wrong);
            case HandlerMethodValidationException wrong -> mistakes(wrong);
            case HttpMessageNotReadableException unreadable -> unreadable(unreadable);
            case MissingRequestHeaderException missing -> missing(missing.getHeaderName());
            case MissingServletRequestParameterException missing ->
                    Refusal.of(
                            ErrorCode.BAD_REQUEST, missing.getParameterName(), "This is missing.");
            case InvalidParameterException broken ->
                    Refusal.of(
                            ErrorCode.BAD_REQUEST, "The address has signs that nobody can read.");
            case MethodArgumentTypeMismatchException wrong ->
                    Refusal.of(ErrorCode.BAD_REQUEST, wrong.getName(), "This does not look right.");
            case MaxUploadSizeExceededException large ->
                    Refusal.of(ErrorCode.FILE_TOO_LARGE, "Files can have 25 MB at most.");
            case HttpMediaTypeException format ->
                    Refusal.of(ErrorCode.BAD_REQUEST, "This format is not understood. Use JSON.");
            case NoResourceFoundException nothing -> Refusal.notFound("This address");
            case HttpRequestMethodNotSupportedException method ->
                    Refusal.notFound("This address with " + method.getMethod());
            case AccessDeniedException denied ->
                    Refusal.of(ErrorCode.PERMISSION_MISSING, "Your role does not allow this.");
            default ->
                    DatabaseRefusal.in(exception)
                            .orElseGet(() ->
                                    Refusal.of(
                                            ErrorCode.UNEXPECTED,
                                            "This was not expected, and nothing was saved."
                                                    + " Try again. If it happens twice, tell support the number below."));
        };
    }

    private static Refusal missing(String header) {
        if ("If-Match".equalsIgnoreCase(header))
            return Refusal.of(
                    ErrorCode.VERSION_REQUIRED,
                    "Send the version you have seen in the header If-Match, so no change gets lost.");
        if ("Idempotency-Key".equalsIgnoreCase(header))
            return Refusal.of(
                    ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
                    "Send a new random value in the header Idempotency-Key, so nothing is created twice.");
        return Refusal.of(ErrorCode.BAD_REQUEST, header, "This header is missing.");
    }

    private static Refusal mistakes(MethodArgumentNotValidException wrong) {
        List<Refusal.Mistake> list = new ArrayList<>();
        for (FieldError error : wrong.getBindingResult().getFieldErrors())
            list.add(new Refusal.Mistake(error.getField(), ErrorCode.BAD_REQUEST, sentence(error)));
        return list.isEmpty()
                ? Refusal.of(ErrorCode.BAD_REQUEST, "The values do not fit together.")
                : Refusal.of(list);
    }

    private static Refusal mistakes(HandlerMethodValidationException wrong) {
        List<Refusal.Mistake> list = new ArrayList<>();
        wrong.getParameterValidationResults()
                .forEach(result ->
                        result.getResolvableErrors()
                                .forEach(error ->
                                        list.add(
                                                new Refusal.Mistake(
                                                        error instanceof FieldError inside
                                                                ? inside.getField()
                                                                : result.getMethodParameter()
                                                                        .getParameterName(),
                                                        ErrorCode.BAD_REQUEST,
                                                        sentence(error)))));
        return Refusal.of(list);
    }

    /** "must not be blank" becomes a sentence that starts with a capital letter and ends with a full stop. */
    private static String sentence(MessageSourceResolvable error) {
        String text = error.getDefaultMessage();
        if (text == null || text.isBlank()) return "This does not look right.";
        String first = Character.toUpperCase(text.charAt(0)) + text.substring(1);
        return first.endsWith(".") ? first : first + ".";
    }

    private static Refusal unreadable(HttpMessageNotReadableException problem) {
        if (problem.getCause() instanceof DatabindException where && !where.getPath().isEmpty()) {
            String field =
                    where.getPath().stream()
                            .map(ProblemResolver::step)
                            .collect(Collectors.joining("."));
            return Refusal.of(
                    ErrorCode.BAD_REQUEST, field, "This value is unknown or has the wrong form.");
        }
        return Refusal.of(ErrorCode.BAD_REQUEST, "The body is missing or is not valid JSON.");
    }

    private static String step(JacksonException.Reference step) {
        return step.getPropertyName() != null
                ? step.getPropertyName()
                : String.valueOf(step.getIndex());
    }
}
