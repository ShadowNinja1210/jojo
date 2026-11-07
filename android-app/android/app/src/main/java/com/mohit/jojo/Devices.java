package com.mohit.jojo;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Room grouping used by the Lights widget. It mirrors ROOM_DEFS in app.html (the hub has no rooms yet),
 * and device ids are the keys in the hub's devices.json.
 */
final class Devices {
    static List<String> room(String roomId) {
        switch (roomId) {
            case "bedroom": return Arrays.asList("bedroom_light");
            case "living": return Arrays.asList("living_room_light", "center_bulb");
            default: return Collections.emptyList();
        }
    }

    /** Fallback names for the single-device picker when the hub cannot be reached. */
    static final String[] IDS = { "bedroom_light", "living_room_light", "center_bulb" };
    static final String[] NAMES = { "Bedroom Light", "Living Room Light", "Center Bulb" };

    static String name(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return NAMES[i];
        return id;
    }
}
