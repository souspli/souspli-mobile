package org.souspli.spike

import android.Manifest
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONArray
import org.souspli.container.Layer
import org.souspli.container.LetterContainer
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors

/** Asks scripts/battery.mjs for one letter at a time, opens it, reports back. */
class MainActivity : ComponentActivity() {
    private val main = Handler(Looper.getMainLooper())
    private val net = Executors.newSingleThreadExecutor()
    private lateinit var address: EditText
    private lateinit var status: TextView
    private lateinit var stage: FrameLayout
    private val askLocalNetwork = registerForActivityResult(ActivityResultContracts.RequestPermission()) { begin() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val prefs = getPreferences(MODE_PRIVATE)
        address = EditText(this).apply {
            hint = "192.168.1.20:4201"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setText(intent.getStringExtra("runner") ?: prefs.getString("runner", ""))
        }
        status = TextView(this).apply { textSize = 14f }
        stage = FrameLayout(this)
        val start = Button(this).apply {
            text = "Run the battery"
            setOnClickListener {
                prefs.edit().putString("runner", address.text.toString().trim()).apply()
                askLocalNetwork.launch(Manifest.permission.ACCESS_LOCAL_NETWORK)
            }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setOnApplyWindowInsetsListener { v, insets ->
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(b.left + 32, b.top + 16, b.right + 32, b.bottom + 16)
                insets
            }
            addView(address, MATCH_PARENT, WRAP_CONTENT)
            addView(start, MATCH_PARENT, WRAP_CONTENT)
            addView(status, MATCH_PARENT, WRAP_CONTENT)
            addView(stage, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        })
        val removed = LetterContainer.deleteOldProfiles()
        status.text = "WebView ${Layer.version(this)}. Removed $removed old profiles."
        if (intent.hasExtra("runner")) begin()
    }

    private fun begin() {
        val hello = JSONObject()
            .put("platform", "android")
            .put("engine", "WebView ${Layer.version(this)}, Android ${android.os.Build.VERSION.RELEASE}")
            .put("scheme", "https")
            .put("layers", JSONArray(Layer.entries.map { it.id }))
            .put("missing", JSONArray(Layer.missing(this)))
        call("POST", "/hello", hello) { r ->
            val ids = r.getJSONArray("runs")
            next(List(ids.length()) { ids.getString(it) }, 0)
        }
    }

    private fun next(ids: List<String>, i: Int) {
        if (i == ids.size) {
            return call("POST", "/done", JSONObject()) { status.text = "Finished. The results are on the computer." }
        }
        status.text = "${i + 1} of ${ids.size}: ${ids[i]}"
        call("GET", "/run?id=" + URLEncoder.encode(ids[i], "UTF-8"), null) { run ->
            val on = run.getJSONArray("layers").let { a -> List(a.length()) { a.getString(it) } }
            val layers = Layer.entries.filter { it.id in on }.toSet()
            LetterContainer.setDeadProxy(Layer.PROXY in layers, this) { open(run, layers) { next(ids, i + 1) } }
        }
    }

    private fun open(run: JSONObject, layers: Set<Layer>, then: () -> Unit) {
        val emits = JSONArray()
        var loaded = false
        var finished = false
        lateinit var container: LetterContainer
        val finish = Runnable {
            if (finished) return@Runnable
            finished = true
            val result = JSONObject()
                .put("id", run.getString("id"))
                .put("loaded", loaded)
                .put("emits", emits)
                .put("events", JSONArray(synchronized(container.events) { container.events.toList() }))
            // The letter stays open while the canary's silence is measured.
            call("POST", "/result", result) {
                stage.removeAllViews()
                container.close()
                then()
            }
        }
        container = LetterContainer(
            this, run.getString("html").toByteArray(), "JSON.parse(${JSONObject.quote(run.getJSONObject("args").toString())})", emptyMap(), layers,
            onEmit = { channel, data ->
                emits.put(JSONObject().put("channel", channel).put("data", data ?: JSONObject.NULL))
                if (channel == run.getString("channel")) main.postDelayed(finish, 300)
            },
            onLoaded = { loaded = true }
        )
        stage.addView(container.view, MATCH_PARENT, MATCH_PARENT)
        container.open()
        // A letter that navigated away (the control does) never reports.
        main.postDelayed(finish, 8_000)
    }

    /** Native, so the proxy set for WebViews does not apply to it. */
    private fun call(method: String, path: String, body: JSONObject?, then: (JSONObject) -> Unit) {
        val base = "http://${address.text.toString().trim()}"
        net.execute {
            val r = runCatching {
                val c = URL(base + path).openConnection() as HttpURLConnection
                c.requestMethod = method
                c.connectTimeout = 5_000
                c.readTimeout = 15_000
                if (body != null) {
                    c.doOutput = true
                    c.setRequestProperty("content-type", "application/json")
                    c.outputStream.use { it.write(body.toString().toByteArray()) }
                }
                if (c.responseCode != 200) error("the runner answered ${c.responseCode}")
                JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            }
            main.post { r.onSuccess(then).onFailure { status.text = "Stopped at $path: ${it.message}" } }
        }
    }
}
