package com.moddue.app;

import android.accounts.Account;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/**
 * Google authorization helpers: forget one access token Google rejected (without revoking consent),
 * and get a fresh token silently for an account that already allowed access, never showing Google's screens.
 */
@CapacitorPlugin(name = "GoogleAuthorization")
public class GoogleAuthorizationPlugin extends Plugin {
    @PluginMethod
    public void clear(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.trim().isEmpty()) {
            call.reject("Missing rejected access token", "FAILED");
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error -> call.reject("Rejected-token cache cleanup failed", "FAILED"));
    }

    @PluginMethod
    public void authorizeSilently(PluginCall call) {
        String email = call.getString("email");
        JSArray scopeValues = call.getArray("scopes");
        if (email == null || email.trim().isEmpty() || scopeValues == null) {
            call.reject("Missing account or scopes", "FAILED");
            return;
        }
        List<Scope> scopes = new ArrayList<>();
        try {
            for (Object value : scopeValues.toList()) scopes.add(new Scope(String.valueOf(value)));
        } catch (JSONException error) {
            call.reject("Invalid scopes", "FAILED");
            return;
        }
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(scopes)
            .setAccount(new Account(email, "com.google"))
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> {
                // A resolution means Google wants to show a screen; silent renewal never launches it.
                if (result.hasResolution()) {
                    call.reject("Google needs the user to sign in again", "NEEDS_CONSENT");
                    return;
                }
                String token = result.getAccessToken();
                if (token == null || token.isEmpty()) {
                    call.reject("No access token", "FAILED");
                    return;
                }
                JSObject response = new JSObject();
                response.put("accessToken", token);
                call.resolve(response);
            })
            .addOnFailureListener(error -> call.reject("Silent authorization failed", "FAILED"));
    }
}
