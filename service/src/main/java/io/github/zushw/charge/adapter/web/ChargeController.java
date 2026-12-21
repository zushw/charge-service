package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.InvalidChargeException;
import io.github.zushw.charge.domain.Money;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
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
@Tag(name = "Charges", description = "Creating and reading the charges of one client")
@SecurityRequirement(name = OpenApiConfiguration.CLIENT_KEY)
class ChargeController {

    private final ChargeService charges;

    ChargeController(ChargeService charges) {
        this.charges = charges;
    }

    @PostMapping
    @Operation(summary = "Create a charge", description = """
            Records the charge as PENDING and answers at once; the provider is charged afterwards. \
            Sending the same key with the same body again answers with the charge already created and \
            charges nothing.""")
    @ApiResponse(responseCode = "201", description = "Created now, or already created with this key",
            headers = @Header(name = "Location", description = "Where to read the charge",
                    schema = @Schema(type = "string")),
            content = @Content(mediaType = "application/json",
                    schema = @Schema(implementation = ChargeResponse.class)))
    @ApiResponse(responseCode = "400", description = "A missing or invalid header or field",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ApiResponse(responseCode = "409", description = "A request with this key is still being processed",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ApiResponse(responseCode = "415", description = "The body is not sent as application/json",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ApiResponse(responseCode = "422", description = "This key was already used with another body",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    ResponseEntity<ChargeResponse> create(
            @RequestAttribute(ApiKeyFilter.CLIENT_ID) UUID clientId,
            @Parameter(required = true, example = "order-1042",
                    description = "1 to 255 characters, one for each charge the client means to make")
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody ChargeRequest request) {
        var money = Money.of(text(request.amount(), "amount"), text(request.currency(), "currency"));
        var charge = charges.create(clientId, idempotencyKey, money, text(request.description(), "description"));
        return ResponseEntity.created(URI.create("/v1/charges/" + charge.id())).body(ChargeResponse.of(charge));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read a charge", description = "Only the client that created the charge sees it.")
    @ApiResponse(responseCode = "200", description = "The charge and its current status",
            content = @Content(mediaType = "application/json",
                    schema = @Schema(implementation = ChargeResponse.class)))
    @ApiResponse(responseCode = "400", description = "The identifier is not a UUID",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ApiResponse(responseCode = "404", description = "No such charge for this client",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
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

    record ChargeRequest(
            @Schema(implementation = String.class, requiredMode = Schema.RequiredMode.REQUIRED, example = "10.50",
                    description = "Greater than zero, with no more decimal places than the currency has")
            Object amount,
            @Schema(implementation = String.class, requiredMode = Schema.RequiredMode.REQUIRED, example = "BRL",
                    description = "ISO 4217 code")
            Object currency,
            @Schema(implementation = String.class, example = "order 1042", description = "Up to 200 characters")
            Object description) {
    }

    record ChargeResponse(
            UUID id,
            @Schema(allowableValues = {"PENDING", "PROCESSING", "SUCCEEDED", "FAILED"}) String status,
            @Schema(example = "10.50") String amount,
            @Schema(example = "BRL") String currency,
            @Schema(example = "order 1042", description = "null when none was given") String description,
            Instant createdAt) {

        static ChargeResponse of(Charge charge) {
            return new ChargeResponse(charge.id(), charge.status().name(), charge.money().amount().toPlainString(),
                    charge.money().currency().getCurrencyCode(), charge.description(), charge.createdAt());
        }
    }
}
