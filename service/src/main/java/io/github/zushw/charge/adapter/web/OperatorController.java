package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.Replays;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Reads across all clients, on purpose: only the operator key reaches it. */
@RestController
@RequestMapping("/v1/operator/parked")
@Tag(name = "Operator", description = "Charges the service gave up on, of every client")
@SecurityRequirement(name = OpenApiConfiguration.OPERATOR_KEY)
class OperatorController {

    private final Replays replays;

    OperatorController(Replays replays) {
        this.replays = replays;
    }

    @GetMapping
    @Operation(summary = "List parked charges", description = "The longest parked first.")
    @ApiResponse(responseCode = "200", description = "The parked charges",
            content = @Content(mediaType = "application/json",
                    array = @ArraySchema(schema = @Schema(implementation = ParkedCharges.Parked.class))))
    List<ParkedCharges.Parked> list() {
        return replays.list();
    }

    @PostMapping("/{chargeId}/replay")
    @Operation(summary = "Replay one parked charge", description = "Takes it off the list and announces it again.")
    @ApiResponse(responseCode = "202", description = "Announced again")
    @ApiResponse(responseCode = "400", description = "The identifier is not a UUID",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ApiResponse(responseCode = "404", description = "This charge is not parked",
            content = @Content(mediaType = OpenApiConfiguration.PROBLEM,
                    schema = @Schema(ref = OpenApiConfiguration.PROBLEM_SCHEMA)))
    @ResponseStatus(HttpStatus.ACCEPTED)
    void replay(@PathVariable UUID chargeId) {
        if (!replays.replay(chargeId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "this charge is not parked");
        }
    }

    @PostMapping("/replay")
    @Operation(summary = "Replay parked charges", description = "Up to 1000 in one call.")
    @ApiResponse(responseCode = "202", description = "How many were announced again",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = Replayed.class)))
    @ResponseStatus(HttpStatus.ACCEPTED)
    Replayed replayAll() {
        return new Replayed(replays.replayAll());
    }

    record Replayed(int replayed) {
    }
}
