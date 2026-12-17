package io.github.zushw.charge.application;

import java.util.function.Consumer;

/** Whether the provider is failing so much that calling it is pointless. */
public interface ProviderHealth {

    /** True while calls are being refused without reaching the provider. */
    boolean isDown();

    /** Told {@code true} when calls stop and {@code false} when they are tried again. */
    void onChange(Consumer<Boolean> down);
}
