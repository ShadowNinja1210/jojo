package com.mohit.jojo;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app tell the home-screen widgets that something changed. */
@CapacitorPlugin(name = "JojoWidgets")
public class JojoWidgets extends Plugin {
    @PluginMethod
    public void refresh(PluginCall call) {
        WidgetRefresher.async(getContext());
        call.resolve();
    }
}
