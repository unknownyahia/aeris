package aeris.flight.application;

import aeris.evidence.api.EvidenceGateway;
import aeris.evidence.api.EvidenceValue;
import aeris.flight.api.Leg;
import aeris.flight.application.FlightService.Landed;
import aeris.identity.api.ActorScope;
import aeris.shared.Refusal;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * After every simulated flight, the battery keeps a summary of it: how long it was in the air, and how much charge that
 * took. It goes through the same door as every other value, and is always marked as simulated.
 */
@Component
class FlightSummary {
    private static final Logger LOG = LoggerFactory.getLogger(FlightSummary.class);
    private final EvidenceGateway gateway;
    private final ActorScope scope;

    FlightSummary(EvidenceGateway gateway, ActorScope scope) {
        this.gateway = gateway;
        this.scope = scope;
    }

    /** The landing is saved already, and writing the summary begins afresh, in the name of the pilot. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(Landed flight) {
        Thread.ofVirtual().name("summary").start(() -> write(flight));
    }

    private void write(Landed flight) {
        Leg landed = flight.last();
        Duration time = Duration.between(flight.first().since(), landed.since());
        BigDecimal before = percent(flight.first().charge());
        BigDecimal left = percent(landed.charge());
        List<EvidenceValue> values =
                List.of(
                        new EvidenceValue(
                                "FLIGHT_TIME",
                                BigDecimal.valueOf(time.toMillis())
                                        .divide(
                                                BigDecimal.valueOf(60_000),
                                                2,
                                                RoundingMode.HALF_UP),
                                "min",
                                null),
                        new EvidenceValue("CHARGE_USED", before.subtract(left), "%", null),
                        new EvidenceValue("STATE_OF_CHARGE", left, "%", null));
        for (UUID battery : flight.batteries())
            try {
                scope.asPerson(
                        flight.pilot(),
                        flight.drone(),
                        () ->
                                gateway.addSimulatedFlight(
                                        battery,
                                        "flight " + flight.flight() + " " + battery,
                                        landed.since(),
                                        values));
            } catch (Refusal refusal) {
                LOG.warn("A simulated flight has no summary: {}", refusal.getMessage());
            }
    }

    private static BigDecimal percent(double value) {
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP);
    }
}
