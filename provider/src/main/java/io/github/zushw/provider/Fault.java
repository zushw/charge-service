package io.github.zushw.provider;

/** A way the provider can let its caller down. */
public enum Fault {
    /** Answers 503 and takes nothing. */
    ERROR,
    /** Takes the money and drops the connection without answering. */
    LOST_ANSWER,
    /** Takes the money and answers only after a while. */
    SLOW,
    /** Refuses the payment. */
    DECLINE
}
