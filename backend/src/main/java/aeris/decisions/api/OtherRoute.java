package aeris.decisions.api;

/** What was possible too, and why the person did not choose it. */
public record OtherRoute(Route route, String whyNot) {}
