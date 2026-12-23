package aeris.evidence.api;

/** From now on this organisation trusts the protocol, so earlier tests with it can be calculated again. */
public record ProtocolSwitchedOn(ProtocolName protocol) {}
