package aeris.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Lets jobs run by the clock. Each job has its own switch. */
@Configuration
@EnableScheduling
class SchedulingConfiguration {}
