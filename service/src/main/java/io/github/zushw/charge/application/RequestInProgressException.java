package io.github.zushw.charge.application;

public class RequestInProgressException extends RuntimeException {

    public RequestInProgressException() {
        super("a request with this Idempotency-Key is still being processed; try again");
    }
}
