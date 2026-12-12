package com.bobsdevattic.p51;

import com.getcapacitor.Plugin;
import java.util.Arrays;
import java.util.List;

/** The sideloaded build (GitHub releases): it can update itself. */
final class Flavor {
    static final List<Class<? extends Plugin>> PLUGINS = Arrays.asList(AppUpdaterPlugin.class);
    private Flavor() {}
}
