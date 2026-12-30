package com.moddue.app;

import android.accounts.Account;
import android.app.Activity;
import android.os.Bundle;
import android.text.TextUtils;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONException;

/**
 * Google authorization helpers: forget one access token Google rejected (without revoking consent), get a fresh token
 * silently for an account that already allowed access, never showing Google's screens, and pick files from the account's
 * Google Drive in Google's own picker.
 */
@CapacitorPlugin(name = "GoogleAuthorization")
public class GoogleAuthorizationPlugin extends Plugin {
    private static final String DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private ActivityResultLauncher<IntentSenderRequest> pickerLauncher;
    private PluginCall pickerCall;

    @Override
    public void load() {
        pickerLauncher = bridge.registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(), this::finishPicking);
    }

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

    /** Resolves with the picked files' IDs, none when the user leaves the picker. Its token stays here, unused. */
    @PluginMethod
    public void pickDriveFiles(PluginCall call) {
        String email = call.getString("email");
        JSArray typeValues = call.getArray("mimeTypes");
        if (email == null || email.trim().isEmpty() || typeValues == null || pickerCall != null) {
            call.reject("Missing account or file types, or a picker is already open", "FAILED");
            return;
        }
        List<String> mimeTypes = new ArrayList<>();
        try {
            for (Object value : typeValues.toList()) mimeTypes.add(String.valueOf(value));
        } catch (JSONException error) {
            call.reject("Invalid file types", "FAILED");
            return;
        }
        // Google's picker accepts only the file scope, and must always be shown, even with access already given.
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE_SCOPE)))
            .setAccount(new Account(email, "com.google"))
            .setOptOutIncludingGrantedScopes(true)
            .setPrompt(AuthorizationRequest.Prompt.CONSENT)
            .addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_OAUTH_TRIGGER, "true")
            .addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_ALLOW_MULTIPLE, "true")
            .addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_MIMETYPES, TextUtils.join(",", mimeTypes))
            .build();
        pickerCall = call;
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution() || result.getPendingIntent() == null) {
                    settlePicking(result);
                    return;
                }
                pickerLauncher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
            })
            .addOnFailureListener(error -> failPicking());
    }

    private void finishPicking(ActivityResult activityResult) {
        // Android may have ended the app while the picker was open, and the page that asked with it.
        if (pickerCall == null) return;
        if (activityResult.getResultCode() != Activity.RESULT_OK || activityResult.getData() == null) {
            settlePicking(null);
            return;
        }
        try {
            settlePicking(Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(activityResult.getData()));
        } catch (ApiException error) {
            failPicking();
        }
    }

    private void settlePicking(AuthorizationResult result) {
        Bundle params = result == null ? null : result.getTokenResponseParams();
        String ids = params == null ? null : params.getString("picked_file_ids");
        JSArray fileIds = new JSArray();
        if (ids != null) for (String id : ids.split(",")) if (!id.trim().isEmpty()) fileIds.put(id.trim());
        JSObject response = new JSObject();
        response.put("fileIds", fileIds);
        pickerCall.resolve(response);
        pickerCall = null;
    }

    private void failPicking() {
        pickerCall.reject("Google Drive picker failed", "FAILED");
        pickerCall = null;
    }
}
