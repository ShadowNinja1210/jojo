package com.mohit.jojo;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Rooms for the widgets. The app saves its room list (Capacitor Preferences key "jojoRooms") every time it learns
 * the rooms, so the widgets follow whatever the app shows. Until the app has run, the built-in list is used.
 */
final class Devices {
    static final class Room {
        final String id, name;
        final List<String> devs;
        Room(String id, String name, List<String> devs) { this.id = id; this.name = name; this.devs = devs; }
    }

    static List<Room> defaults() {
        return Arrays.asList(
            new Room("bedroom", "Bedroom", Arrays.asList("bedroom_light")),
            new Room("living", "Living room", Arrays.asList("living_room_light")),
            new Room("hallway", "Hallway", Arrays.asList("center_bulb")));
    }

    static List<Room> rooms(Context c) {
        try {
            String raw = c.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE).getString("jojoRooms", "");
            if (!raw.isEmpty()) {
                JSONArray a = new JSONArray(raw);
                List<Room> out = new ArrayList<>();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.getJSONObject(i);
                    JSONArray d = o.getJSONArray("devs");
                    List<String> devs = new ArrayList<>();
                    for (int j = 0; j < d.length(); j++) devs.add(d.getString(j));
                    out.add(new Room(o.getString("id"), o.getString("name"), devs));
                }
                if (!out.isEmpty()) return out;
            }
        } catch (Exception ignored) { /* use the built-in list */ }
        return defaults();
    }

    /** "room:bedroom" gives that room's devices, "dev:center_bulb" gives that device. */
    static List<String> expand(Context c, String item) {
        List<String> out = new ArrayList<>();
        if (item.startsWith("room:")) {
            for (Room r : rooms(c)) if (r.id.equals(item.substring(5))) out.addAll(r.devs);
        } else if (item.startsWith("dev:")) {
            out.add(item.substring(4));
        }
        return out;
    }

    static String label(Context c, String item, Snap snap) {
        if (item.startsWith("room:")) {
            for (Room r : rooms(c)) if (r.id.equals(item.substring(5))) return r.name;
            return item.substring(5);
        }
        return snap != null ? snap.name(item.substring(4)) : name(item.substring(4));
    }

    /** Fallback names for the pickers when the hub cannot be reached. */
    static final String[] IDS = { "bedroom_light", "living_room_light", "center_bulb" };
    static final String[] NAMES = { "Bedroom Light", "Living Room Light", "Center Bulb" };

    static String name(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return NAMES[i];
        return id;
    }
}
