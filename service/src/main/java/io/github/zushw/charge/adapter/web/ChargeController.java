package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.InvalidChargeException;
import io.github.zushw.charge.domain.Money;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/v1/charges")
class ChargeController {

    private final ChargeService charges;

    ChargeController(ChargeService charges) {
        this.charges = charges;
    }

    @PostMapping
    ResponseEntity<ChargeResponse> create(
            @RequestAttribute(ApiKeyFilter.CLIENT_ID) UUID clientId,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody ChargeRequest request) {
        var money = Money.of(text(request.amount(), "amount"), text(request.currency(), "currency"));
        var charge = charges.create(clientId, idempotencyKey, money, text(request.description(), "description"));
        return ResponseEntity.created(URI.create("/v1/charges/" + charge.id())).body(ChargeResponse.of(charge));
    }

    @GetMapping("/{id}")
    ChargeResponse read(@RequestAttribute(ApiKeyFilter.CLIENT_ID) UUID clientId, @PathVariable UUID id) {
        return charges.find(clientId, id)
                .map(ChargeResponse::of)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "no such charge"));
    }

    /** JSON strings only: a number would already have been rounded by whoever wrote it. */
    private static String text(Object value, String field) {
        if (value == null || value instanceof String) {
            return (String) value;
        }
        throw new InvalidChargeException(field + " must be a string");
    }

    record ChargeRequest(Object amount, Object currency, Object description) {
    }

    record ChargeResponse(
            UUID id, String status, String amount, String currency, String description, Instant createdAt) {

        static ChargeResponse of(Charge charge) {
            return new ChargeResponse(charge.id(), charge.status().name(), charge.money().amount().toPlainString(),
                    charge.money().currency().getCurrencyCode(), charge.description(), charge.createdAt());
        }
    }
}
