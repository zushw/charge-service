package io.github.zushw.charge.domain;

public enum ChargeStatus {
    PENDING,
    PROCESSING,
    SUCCEEDED,
    FAILED;

    /** A final status never changes. */
    public boolean isFinal() {
        return this == SUCCEEDED || this == FAILED;
    }
}
