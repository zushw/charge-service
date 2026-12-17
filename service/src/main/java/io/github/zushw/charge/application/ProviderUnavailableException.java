package io.github.zushw.charge.application;

/** The provider was not called, being taken as down: no attempt was made. */
public class ProviderUnavailableException extends RuntimeException {

    public ProviderUnavailableException(Throwable cause) {
        super("the provider is taken as down", cause);
    }
}
