package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.Replays;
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
class OperatorController {

    private final Replays replays;

    OperatorController(Replays replays) {
        this.replays = replays;
    }

    @GetMapping
    List<ParkedCharges.Parked> list() {
        return replays.list();
    }

    @PostMapping("/{chargeId}/replay")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void replay(@PathVariable UUID chargeId) {
        if (!replays.replay(chargeId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "this charge is not parked");
        }
    }

    @PostMapping("/replay")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Replayed replayAll() {
        return new Replayed(replays.replayAll());
    }

    record Replayed(int replayed) {
    }
}
