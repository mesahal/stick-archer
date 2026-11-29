package com.mdsahal.stickarcher;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.StandardIntegrityManager;
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest;

/**
 * Anti-cheat v2: Standard Play Integrity tokens. Warms the provider at load (Google recommends
 * preparing early); token() binds a token to the request hash the game computed.
 * The Cloud project number is the google-services `gcm_defaultSenderId` string.
 */
@CapacitorPlugin(name = "Integrity")
public class IntegrityPlugin extends Plugin {
  private StandardIntegrityTokenProvider provider;

  @Override
  public void load() {
    prepare(null);
  }

  private void prepare(Runnable then) {
    int id = getContext().getResources().getIdentifier("gcm_defaultSenderId", "string", getContext().getPackageName());
    if (id == 0) {
      if (then != null) then.run();
      return;
    }
    long project = Long.parseLong(getContext().getString(id));
    StandardIntegrityManager mgr = IntegrityManagerFactory.createStandard(getContext());
    mgr.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build())
      .addOnSuccessListener(p -> {
        provider = p;
        if (then != null) then.run();
      })
      .addOnFailureListener(e -> {
        if (then != null) then.run();
      });
  }

  @PluginMethod
  public void token(PluginCall call) {
    String hash = call.getString("hash");
    if (hash == null) {
      call.reject("hash required");
      return;
    }
    if (provider == null) {
      prepare(() -> request(call, hash));
      return;
    }
    request(call, hash);
  }

  private void request(PluginCall call, String hash) {
    if (provider == null) {
      call.reject("integrity unavailable");
      return;
    }
    provider.request(StandardIntegrityTokenRequest.builder().setRequestHash(hash).build())
      .addOnSuccessListener(r -> {
        JSObject out = new JSObject();
        out.put("token", r.token());
        call.resolve(out);
      })
      .addOnFailureListener(e -> {
        provider = null; // expired provider: prepare again next time
        call.reject("integrity failed", e);
      });
  }
}
