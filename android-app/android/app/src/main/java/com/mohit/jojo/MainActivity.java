package com.mohit.jojo;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JojoHaptics.class);
        registerPlugin(JojoWidgets.class);
        super.onCreate(savedInstanceState);
    }
}
