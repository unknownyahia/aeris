package aeris.shared;

/** Every error a program can rely on, exactly as in docs/api/openapi.yaml. The number is the HTTP status. */
public enum ErrorCode {
    BAD_REQUEST(400, "The request cannot be read"),
    ORGANISATION_REQUIRED(400, "An organisation is needed"),
    IDEMPOTENCY_KEY_REQUIRED(400, "The header Idempotency-Key is missing"),
    SIGN_IN_REQUIRED(401, "Sign in first"),
    PERMISSION_MISSING(403, "This role does not allow it"),
    NOT_FOUND(404, "It does not exist"),
    ALREADY_EXISTS(409, "It exists already"),
    IDEMPOTENCY_CONFLICT(409, "The same key was used for something else"),
    SLOT_TAKEN(409, "There is already a part in this place"),
    PART_NOT_AVAILABLE(409, "The part is not available"),
    PART_IS_INSTALLED(409, "The part is in a drone"),
    DRONE_CANNOT(409, "The drone cannot do that now"),
    LAST_OWNER(409, "An organisation needs an owner"),
    ALREADY_CORRECTED(409, "It was corrected before"),
    NUMBER_ALREADY_USED(409, "Another part has this number"),
    FILE_NOT_CHECKED_YET(409, "The file is still being checked"),
    FILE_BLOCKED(409, "The file is blocked"),
    FILE_CHANGED(409, "The file is not what it was"),
    VERSION_CHANGED(412, "Somebody changed it in the meantime"),
    FILE_TOO_LARGE(413, "The file is too large"),
    PHOTO_TOO_LARGE(413, "The photo has too many points"),
    WRONG_PART_CATEGORY(422, "This part does not belong here"),
    INVITATION_NOT_VALID(422, "This invitation is not valid"),
    SOURCE_REQUIRED(422, "A test device is needed"),
    SOURCE_MISMATCH(422, "This test device cannot be used here"),
    SOURCE_SWITCHED_OFF(422, "This test device is switched off"),
    FUTURE_OBSERVATION(422, "The test lies in the future"),
    BEFORE_PART_EXISTED(422, "The test is older than the part"),
    UNKNOWN_PROPERTY(422, "This kind of value is unknown"),
    UNIT_MISMATCH(422, "The unit does not fit"),
    OUT_OF_RANGE(422, "The value is out of range"),
    PROTOCOL_REQUIRED(422, "A test protocol is needed"),
    VALUE_MISSING(422, "A value is missing"),
    UNCERTAINTY_REQUIRED(422, "It is not said how exact the value is"),
    CORRECTION_NOT_ALLOWED(422, "This test cannot be corrected"),
    FILE_TYPE_NOT_ALLOWED(422, "This kind of file is not allowed"),
    IMPORT_NOT_READABLE(422, "The file cannot be read"),
    FLEET_OF_OTHER_ORGANISATION(422, "This fleet belongs to another organisation"),
    VERSION_REQUIRED(428, "The header If-Match is missing"),
    REQUEST_TOO_LARGE(413, "The request is too large"),
    TOO_MANY_REQUESTS(429, "Too many requests"),
    UNEXPECTED(500, "Something went wrong");

    private final int status;
    private final String title;

    ErrorCode(int status, String title) {
        this.status = status;
        this.title = title;
    }

    public int status() {
        return status;
    }

    public String title() {
        return title;
    }
}
