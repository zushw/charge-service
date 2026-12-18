package io.github.zushw.charge.adapter.messaging;

/** A message no retry would ever make readable. */
class UnreadableMessageException extends RuntimeException {

    UnreadableMessageException(Throwable cause) {
        super("the message cannot be read", cause);
    }
}
