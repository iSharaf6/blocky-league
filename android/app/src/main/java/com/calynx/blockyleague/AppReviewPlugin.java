package com.calynx.blockyleague;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

/**
 * Google Play's own rating sheet, for src/platform/review.ts (which decides when: rarely, and after a win). Play decides
 * whether it shows and never says what was given. { asked: false } when Play could not be reached.
 */
@CapacitorPlugin(name = "AppReview")
public class AppReviewPlugin extends Plugin {

    @PluginMethod
    public void request(PluginCall call) {
        ReviewManager manager = ReviewManagerFactory.create(getContext());
        manager
            .requestReviewFlow()
            .addOnCompleteListener((asked) -> {
                if (!asked.isSuccessful() || getActivity() == null) {
                    answer(call, false);
                    return;
                }
                manager.launchReviewFlow(getActivity(), asked.getResult()).addOnCompleteListener((done) -> answer(call, true));
            });
    }

    private void answer(PluginCall call, boolean asked) {
        JSObject o = new JSObject();
        o.put("asked", asked);
        call.resolve(o);
    }
}
