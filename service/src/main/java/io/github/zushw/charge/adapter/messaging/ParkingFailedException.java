package io.github.zushw.charge.adapter.messaging;

/**
 * Recording a parked charge failed, for instance because the database is away. The dead letter
 * message stays where it is and is tried again every second, instead of in a tight loop.
 */
class ParkingFailedException extends RuntimeException {

    ParkingFailedException(Throwable cause) {
        super("a charge could not be recorded as parked", cause);
    }
}
