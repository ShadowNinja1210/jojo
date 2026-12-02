package com.mohit.jojo;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Talks to the home hub for the home-screen widgets. Reads the same settings the app saves
 * (Capacitor Preferences): hubHome (LAN, no token), hubAway (https only), hubToken.
 * Tries home first, then away with the x-hub-token header, like the app does.
 */
final class HubClient {
    private final SharedPreferences prefs;

    HubClient(Context c) { prefs = c.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE); }

    private String get(String key) { return prefs.getString(key, ""); }

    boolean configured() { return !get("hubHome").isEmpty() || !get("hubAway").isEmpty(); }

    /** Raw request. Returns the response body, or throws if neither address answers. */
    String request(String method, String path, String json) throws IOException {
        String home = get("hubHome"), away = get("hubAway"), token = get("hubToken");
        IOException last = new IOException("Hub address is not set. Open Jojo and set it up.");
        if (!home.isEmpty()) {
            try { return send(home, path, method, json, null, 1500); } catch (IOException e) { last = e; }
        }
        if (!away.isEmpty() && away.startsWith("https://") && !token.isEmpty()) {
            try { return send(away, path, method, json, token, 5000); } catch (IOException e) { last = e; }
        }
        throw last;
    }

    private static String send(String base, String path, String method, String json, String token, int connectMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base.replaceAll("/+$", "") + path).openConnection();
        try {
            c.setRequestMethod(method);
            c.setConnectTimeout(connectMs);
            c.setReadTimeout(5000);
            if (token != null) c.setRequestProperty("x-hub-token", token);
            if (json != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = c.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = c.getResponseCode();
            if (code < 200 || code >= 300) throw new IOException("Hub answered " + code);
            try (InputStream in = c.getInputStream(); java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                return out.toString("UTF-8");
            }
        } finally { c.disconnect(); }
    }

    /** Device ids the hub lists (GET /devices). */
    List<String> deviceIds() throws IOException {
        try {
            JSONArray a = new JSONArray(request("GET", "/devices", null));
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < a.length(); i++) ids.add(a.getJSONObject(i).getString("id"));
            return ids;
        } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }

    /** Device ids and names the hub lists, as id -> name in hub order. */
    Map<String, String> deviceNames() throws IOException {
        try {
            JSONArray a = new JSONArray(request("GET", "/devices", null));
            Map<String, String> m = new LinkedHashMap<>();
            for (int i = 0; i < a.length(); i++) m.put(a.getJSONObject(i).getString("id"), a.getJSONObject(i).getString("name"));
            return m;
        } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }

    private boolean isOn(JSONObject status, String id) {
        JSONObject s = status.optJSONObject(id);
        return s != null && s.optBoolean("reachable") && s.optBoolean("state");
    }

    private void act(String id, boolean on) throws IOException {
        try {
            request("POST", "/device", new JSONObject().put("device", id).put("action", on ? "on" : "off").toString());
        } catch (JSONException e) { throw new IOException(e.getMessage()); }
    }

    private void setMany(List<String> ids, boolean on) throws IOException {
        IOException first = null;
        for (String id : ids) { try { act(id, on); } catch (IOException e) { if (first == null) first = e; } }
        if (first != null) throw first;
    }

    /** Switches the given devices on or off. */
    void setDevices(List<String> ids, boolean on) throws IOException { setMany(ids, on); }

    /** Turns the devices off if any of them is on, otherwise on (same rule as the app's room switch). */
    void toggleDevices(List<String> ids) throws IOException {
        if (ids.isEmpty()) throw new IOException("Nothing selected");
        JSONObject st = statusJson();
        boolean any = false;
        for (String id : ids) any |= isOn(st, id);
        setMany(ids, !any);
    }

    void toggleDevice(String deviceId) throws IOException {
        act(deviceId, !isOn(statusJson(), deviceId));
    }

    /** Brightness 10-100 (the hub clamps it); also switches the light on. */
    void setBrightness(String id, int pct) throws IOException {
        try {
            request("POST", "/device", new JSONObject().put("device", id).put("action", "brightness").put("value", pct).toString());
        } catch (JSONException e) { throw new IOException(e.getMessage()); }
    }

    // ---- reads used by the widgets ----
    JSONArray devicesJson() throws IOException {
        try { return new JSONArray(request("GET", "/devices", null)); } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }

    JSONObject statusJson() throws IOException {
        try { return new JSONObject(request("GET", "/status", null)); } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }

    /** Schedules saved on the hub (home Wi-Fi only; the hub does not serve them on the away address). */
    JSONArray schedulesJson() throws IOException {
        try { return new JSONArray(request("GET", "/schedules", null)); } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }

    /** On/off history of a device that keeps one (the geyser). */
    JSONObject historyJson(String id) throws IOException {
        try { return new JSONObject(request("GET", "/history/" + id + "?days=3", null)); } catch (JSONException e) { throw new IOException("Unexpected answer from the hub"); }
    }
}
