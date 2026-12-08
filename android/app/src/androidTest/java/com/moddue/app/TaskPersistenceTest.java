package com.moddue.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class TaskPersistenceTest {
    private static final String DATABASE = "moddue";
    private static final String FORM = "form[aria-label=\"Create task\"]";

    @Test
    public void addTaskFormSavesTaskThatSurvivesActivityRelaunch() throws Exception {
        String title = "Android persistence " + UUID.randomUUID();
        String quotedTitle = JSONObject.quote(title);
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitValue(app, "document.readyState", "complete");
            assertEquals("https://localhost", evaluate(app, "location.origin"));
            evaluate(app, "history.pushState(null, '', '/add-task'); dispatchEvent(new PopStateEvent('popstate')); true");
            awaitValue(app, "Boolean(document.querySelector('" + FORM + " input[name=\"title\"]'))", "true");
            evaluate(app,
                "(() => { const input = document.querySelector('" + FORM + " input[name=\"title\"]');"
                + "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, " + quotedTitle + ");"
                + "input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"
            );
            awaitValue(app, "document.querySelector('" + FORM + " input[name=\"title\"]').value", title);
            // The deadline is on by default and needs a date; turn it off to save an undated task.
            evaluate(app, "document.querySelector('" + FORM + " [role=\"switch\"]').click(); true");
            awaitValue(app, "String(document.querySelector('" + FORM + " [role=\"switch\"]').checked)", "false");
            evaluate(app, "document.querySelector('" + FORM + "').requestSubmit(); true");
            awaitValue(app,
                "String(document.querySelector('[role=status]')?.textContent.includes('Task saved on this device.') ?? false)",
                "true"
            );
            assertEquals("1", countTasks(app, quotedTitle));
        }
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitValue(app, "document.readyState", "complete");
            assertEquals("1", countTasks(app, quotedTitle));
        }
    }

    /**
     * Counts saved tasks with this title through the SQLite plugin. The repository may not yet have opened the database,
     * so after a relaunch the check opens its own connection and closes it again.
     */
    private String countTasks(ActivityScenario<MainActivity> app, String quotedTitle) throws Exception {
        evaluate(app,
            "(() => { window.__moddueCount = undefined;"
            + "const sqlite = Capacitor.Plugins.CapacitorSQLite; const database = " + JSONObject.quote(DATABASE) + ";"
            + "const query = () => sqlite.query({ database, readonly: false, statement: \"SELECT COUNT(*) AS n FROM sync_record_views v JOIN sync_record_documents d USING(app_data_id,generation,entity_type,entity_id) JOIN sync_record_uploads u USING(app_data_id,generation,entity_type,entity_id) WHERE v.entity_type='task' AND v.deleted=0 AND json_extract(v.record_json,'$.title') = ? AND EXISTS (SELECT 1 FROM sync_record_receipts r WHERE r.app_data_id=v.app_data_id AND r.generation=v.generation AND r.entity_type=v.entity_type AND r.entity_id=v.entity_id)\", values: [" + quotedTitle + "] });"
            + "query().catch(async () => {"
            + "  await sqlite.createConnection({ database, encrypted: false, mode: 'no-encryption', version: 1, readonly: false });"
            + "  await sqlite.open({ database, readonly: false });"
            + "  try { return await query(); } finally { await sqlite.closeConnection({ database, readonly: false }); }"
            + "}).then(result => { window.__moddueCount = String(result.values[0].n); }, () => { window.__moddueCount = 'error'; });"
            + "return true; })()"
        );
        awaitValue(app, "window.__moddueCount === undefined ? 'pending' : window.__moddueCount", null);
        return evaluate(app, "window.__moddueCount");
    }

    /** Waits until the script returns the expected value, or anything other than "pending" when expected is null. */
    private void awaitValue(ActivityScenario<MainActivity> app, String script, String expected) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 15000;
        String actual;
        do {
            actual = evaluate(app, script);
            if (expected == null ? !"pending".equals(actual) : expected.equals(actual)) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        if (expected == null) throw new AssertionError("Timed out waiting for: " + script);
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
