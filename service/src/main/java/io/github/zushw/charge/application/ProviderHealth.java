package io.github.zushw.charge.application;

/** Whether the provider is failing so much that calling it is pointless. */
public interface ProviderHealth {

    /** True while calls are being refused without reaching the provider. */
    boolean isDown();
}
