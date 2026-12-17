package io.github.zushw.provider;

import java.io.IOException;
import java.util.EnumMap;

/** Runs the provider by itself; every setting has a default, this being a fake. */
public final class Main {

    public static void main(String[] args) throws IOException {
        var shares = new EnumMap<Fault, Double>(Fault.class);
        shares.put(Fault.ERROR, setting("PROVIDER_ERROR_SHARE", "0.1"));
        shares.put(Fault.LOST_ANSWER, setting("PROVIDER_LOST_ANSWER_SHARE", "0.1"));
        shares.put(Fault.SLOW, setting("PROVIDER_SLOW_SHARE", "0.05"));
        shares.put(Fault.DECLINE, setting("PROVIDER_DECLINE_SHARE", "0.1"));
        var provider = FakeProvider.start((int) setting("PROVIDER_PORT", "8081"), shares);
        System.out.println("fake provider on port " + provider.port() + ", failures " + shares);
    }

    private static double setting(String name, String fallback) {
        return Double.parseDouble(System.getenv().getOrDefault(name, fallback));
    }
}
