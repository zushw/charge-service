package io.github.zushw.charge.application;

/** The provider is taken as down or on trial: this says nothing about the charge. */
public class ProviderUnavailableException extends RuntimeException {

    public ProviderUnavailableException(Throwable cause) {
        super("the provider is taken as down", cause);
    }
}
