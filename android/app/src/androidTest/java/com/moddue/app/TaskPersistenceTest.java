package com.moddue.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class TaskPersistenceTest {
    @Test
    public void bundledTaskFormSavesAndRetainsCountAfterActivityRelaunch() throws Exception {
        String savedCount;
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitValue(app, "Boolean(document.querySelector('form input'))", "true");
            assertEquals("https://localhost", evaluate(app, "location.origin"));
            evaluate(app,
                "(() => { const input = document.querySelector('form input');"
                + "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Android persistence test');"
                + "input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"
            );
            awaitValue(app, "document.querySelector('form input').value", "Android persistence test");
            evaluate(app, "document.querySelector('form').requestSubmit(); true");
            awaitValue(app,
                "Boolean(document.querySelector('[role=status]').textContent.startsWith('Saved on this device.'))",
                "true"
            );
            savedCount = evaluate(app, "document.querySelector('[role=status]').textContent.match(/\\d+/)[0]");
            assertTrue(Integer.parseInt(savedCount) > 0);
            assertEquals("", evaluate(app, "document.querySelector('form input').value"));
        }

        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitValue(app,
                "document.querySelector('[role=status]')?.textContent.match(/^\\d+/)?.[0] ?? ''",
                savedCount
            );
        }
    }

    private void awaitValue(ActivityScenario<MainActivity> app, String script, String expected) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 15000;
        String actual;
        do {
            actual = evaluate(app, script);
            if (expected.equals(actual)) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        assertEquals(expected, actual);
    }

    private String evaluate(ActivityScenario<MainActivity> app, String script) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch complete = new CountDownLatch(1);
        app.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(script, value -> {
            result.set(value);
            complete.countDown();
        }));
        assertTrue("WebView script did not complete", complete.await(5, TimeUnit.SECONDS));
        return String.valueOf(new JSONTokener(result.get()).nextValue());
    }
}
