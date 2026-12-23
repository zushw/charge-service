package io.github.zushw.charge.domain;

/** A charge request that breaks a rule. The message is safe to show to the client. */
public class InvalidChargeException extends RuntimeException {

    public InvalidChargeException(String message) {
        super(message);
    }
}
