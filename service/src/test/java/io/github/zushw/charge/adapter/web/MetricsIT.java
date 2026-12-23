package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.adapter.persistence.DatabaseNumbers;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.OutboxPublisher;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** What the service says about its charges, read the way Prometheus reads it. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(Containers.class)
class MetricsIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    MeterRegistry registry;

    @Autowired
    ChargeService service;

    @Autowired
    Charges charges;

    @Autowired
    ParkedCharges parked;

    @Autowired
    OutboxPublisher publisher;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    DatabaseNumbers numbers;

    @Test
    void countsACreatedChargeAndShowsItWithoutAnyKey() throws Exception {
        double before = count("charge.accepted", null);
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());

        service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null);

        assertThat(count("charge.accepted", null) - before).isEqualTo(1);
        var page = mvc.perform(get("/actuator/prometheus")).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
        assertThat(page).contains("charge_accepted_total");
    }

    @Test
    void showsNoChargeNorClientInTheNumbers() throws Exception {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var id = service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null).id();
        charges.markProcessing(id);
        charges.finish(id, ChargeStatus.SUCCEEDED, "p-1", null);

        var page = mvc.perform(get("/actuator/prometheus")).andReturn().getResponse().getContentAsString();

        assertThat(page).contains("charge_finished_total").doesNotContain(id.toString())
                .doesNotContain(client.toString());
    }

    @Test
    void countsACreatedChargeOnceWhenTheSameRequestIsRepeated() {
        double before = count("charge.accepted", null);
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var key = "key-" + UUID.randomUUID();

        service.create(client, key, Money.of("5.00", "BRL"), null);
        service.create(client, key, Money.of("5.00", "BRL"), null);

        assertThat(count("charge.accepted", null) - before).isEqualTo(1);
    }

    @Test
    void countsEachEndOfAChargeByItsStatus() {
        double succeeded = count("charge.finished", "SUCCEEDED");
        double failed = count("charge.finished", "FAILED");
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var paid = service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null).id();
        var declined = service.create(client, "key-" + UUID.randomUUID(), Money.of("6.00", "BRL"), null).id();
        charges.markProcessing(paid);
        charges.markProcessing(declined);

        charges.finish(paid, ChargeStatus.SUCCEEDED, "p-1", null);
        charges.finish(declined, ChargeStatus.FAILED, "p-2", "insufficient funds");
        // A final status never changes, and the second try is not an end.
        charges.finish(paid, ChargeStatus.FAILED, "p-3", "again");

        assertThat(count("charge.finished", "SUCCEEDED") - succeeded).isEqualTo(1);
        assertThat(count("charge.finished", "FAILED") - failed).isEqualTo(1);
    }

    @Test
    void showsHowManyChargesAreParkedAndCountsEachParking() {
        double total = count("charge.parked.total", null);
        double before = gauge("charge.parked");
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var id = service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null).id();

        parked.park(id, "the provider kept failing", Instant.now());

        assertThat(gauge("charge.parked") - before).isEqualTo(1);
        assertThat(count("charge.parked.total", null) - total).isEqualTo(1);
        parked.remove(id);
        assertThat(gauge("charge.parked") - before).isZero();
    }

    @Test
    void doesNotCountAParkingThatWroteNothing() {
        double total = count("charge.parked.total", null);
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var id = service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null).id();
        charges.markProcessing(id);
        charges.finish(id, ChargeStatus.SUCCEEDED, "p-1", null);

        parked.park(id, "late", Instant.now());

        assertThat(count("charge.parked.total", null) - total).isZero();
    }

    @Test
    void showsHowManyEventsWaitToBeSent() {
        // Other test classes share this database and some leave events that were never sent.
        jdbc.sql("delete from outbox").update();
        double before = gauge("charge.outbox.pending");
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());

        service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null);

        assertThat(gauge("charge.outbox.pending") - before).isEqualTo(1);
        publisher.publishPending();
        assertThat(gauge("charge.outbox.pending")).isZero();
    }

    private double gauge(String name) {
        numbers.refresh();
        return registry.get(name).gauge().value();
    }

    private double count(String name, String status) {
        var search = registry.find(name);
        if (status != null) {
            search = search.tag("status", status);
        }
        var counter = search.counter();
        return counter == null ? 0 : counter.count();
    }
}
