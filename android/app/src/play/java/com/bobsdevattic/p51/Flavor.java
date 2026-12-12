package com.bobsdevattic.p51;

import com.getcapacitor.Plugin;
import java.util.Collections;
import java.util.List;

/** The Google Play build: Play updates it, so there is no updater (and no install permission). */
final class Flavor {
    static final List<Class<? extends Plugin>> PLUGINS = Collections.emptyList();
    private Flavor() {}
}
