package com.moddue.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;

/** Forgets one access token that Google rejected, so the next sign-in gets a fresh one. Does not revoke consent. */
@CapacitorPlugin(name = "GoogleTokenCache")
public class GoogleTokenCachePlugin extends Plugin {
    @PluginMethod
    public void clear(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.trim().isEmpty()) {
            call.reject("Missing rejected access token");
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error -> call.reject("Rejected-token cache cleanup failed"));
    }
}
