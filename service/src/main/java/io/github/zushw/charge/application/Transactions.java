package io.github.zushw.charge.application;

import java.util.function.Supplier;

/** Runs work as one database transaction. */
public interface Transactions {

    <T> T run(Supplier<T> work);
}
