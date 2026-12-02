package com.mohit.jojo;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** One look at the hub: devices, live status, schedules and (for chosen devices) history. All reads are best effort. */
final class Snap {
    boolean configured, ok;
    JSONArray devices = new JSONArray();
    JSONObject status = new JSONObject();
    JSONArray schedules;                       // null when the hub does not serve them (away, or not updated)
    final Map<String, JSONObject> history = new HashMap<>();

    static Snap load(Context c, Set<String> historyIds) {
        Snap s = new Snap();
        HubClient h = new HubClient(c);
        s.configured = h.configured();
        if (!s.configured) return s;
        try { s.devices = h.devicesJson(); s.status = h.statusJson(); s.ok = true; } catch (Exception e) { return s; }
        try { s.schedules = h.schedulesJson(); } catch (Exception ignored) { }
        for (String id : historyIds) { try { s.history.put(id, h.historyJson(id)); } catch (Exception ignored) { } }
        return s;
    }

    JSONObject device(String id) {
        for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i);
            if (d != null && id.equals(d.optString("id"))) return d;
        }
        return null;
    }

    String name(String id) { JSONObject d = device(id); return d != null ? d.optString("name", id) : Devices.name(id); }
    boolean isTuya(String id) { JSONObject d = device(id); return d != null && "tuya".equals(d.optString("type")); }

    boolean hasAction(String id, String action) {
        JSONObject d = device(id);
        if (d == null) return false;
        JSONArray a = d.optJSONArray("actions");
        for (int i = 0; a != null && i < a.length(); i++) if (action.equals(a.optString(i))) return true;
        return false;
    }

    JSONObject st(String id) { return status.optJSONObject(id); }
    boolean reachable(String id) { JSONObject s = st(id); return s != null && s.optBoolean("reachable"); }
    boolean on(String id) { JSONObject s = st(id); return s != null && s.optBoolean("reachable") && s.optBoolean("state"); }
    int dimming(String id) { JSONObject s = st(id); return s == null || s.isNull("dimming") ? -1 : s.optInt("dimming", -1); }
    /** Seconds until the hub's auto-off timer switches the device off, or -1. */
    int offIn(String id) { JSONObject s = st(id); return s == null || s.isNull("off_in") ? -1 : s.optInt("off_in", -1); }
}
