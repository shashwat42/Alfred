package com.alfred.assistant

import android.content.Context
import android.media.AudioManager
import org.json.JSONArray
import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.sqrt

/** Explicit, bounded speech capture for a visible assistant session. No files or background service. */
class AssistantVoiceCapture(context: Context) {
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    fun inputDevices(): JSONObject = JSONObject().put("devices", JSONArray().apply {
        audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS).forEach { device ->
            put(JSONObject().put("id", device.id.toString()).put("label", device.productName.toString()))
        }
    })
    private val executor = Executors.newSingleThreadExecutor()
    private val generation = AtomicInteger()
    private val recordingTurn = AtomicInteger(-1)
    private val submittedTurn = AtomicInteger(-1)
    @Volatile private var recordingStartedAt = 0L
    fun finish(): Boolean {
        val turn = recordingTurn.get()
        if (turn < 0 || turn != generation.get() || SystemClock.elapsedRealtime() - recordingStartedAt < 250) return false
        submittedTurn.set(turn)
        return true
    }
    private val main = Handler(Looper.getMainLooper())

    fun cancel() { generation.incrementAndGet() }
    fun close() { cancel(); executor.shutdownNow() }

    @SuppressLint("MissingPermission") // Session checks RECORD_AUDIO before invoking capture.
    fun record(silenceMs: Int, deviceId: String?, complete: (JSONObject) -> Unit, onLevel: (Double) -> Unit = {}) {
        val turn = generation.incrementAndGet()
        executor.execute {
            var recorder: AudioRecord? = null
            var result: JSONObject
            try {
                val minimum = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
                check(minimum > 0) { "Microphone does not support speech capture on this device." }
                recorder = AudioRecord.Builder()
                    .setAudioSource(SOURCE)
                    .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                    .setBufferSizeInBytes(maxOf(minimum * 2, 6400)).build()
                check(recorder.state == AudioRecord.STATE_INITIALIZED) { "Could not initialize the microphone. Please retry." }
                val preferred = if (deviceId.isNullOrBlank() || deviceId == "default") null else {
                    audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS).find { it.id.toString() == deviceId }
                        ?: error("The selected microphone is unavailable. Choose another input device.")
                }
                if (preferred != null) check(recorder.setPreferredDevice(preferred)) {
                    "Android could not select that microphone. Choose another input device."
                }
                recorder.startRecording()
                check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Could not start the microphone. Please retry." }
                val started = SystemClock.elapsedRealtime()
                recordingStartedAt = started
                recordingTurn.set(turn)
                val detector = SpeechTurnDetector(silenceMs.coerceIn(1000, 2500))
                val output = ByteArrayOutputStream()
                val samples = ShortArray(320)
                var lastLevelAt = 0L
                var checkedRoute = false
                while (turn == generation.get() && submittedTurn.get() != turn && !Thread.currentThread().isInterrupted) {
                    val elapsed = SystemClock.elapsedRealtime() - started
                    check(elapsed < 30000) { "Recording reached its limit. Please try a shorter question." }
                    val count = recorder.read(samples, 0, samples.size, AudioRecord.READ_NON_BLOCKING)
                    check(count >= 0) { "Microphone capture was interrupted. Please retry." }
                    if (count == 0) { Thread.sleep(10); continue }
                    if (!checkedRoute && preferred != null) {
                        val routed = recorder.routedDevice
                        check(routed == null || routed.id == preferred.id) { "Android could not route audio from the selected microphone. Choose another input device." }
                        checkedRoute = true
                    }
                    var power = 0.0
                    for (index in 0 until count) {
                        val sample = samples[index].toInt()
                        output.write(sample and 255); output.write((sample shr 8) and 255)
                        power += (sample / 32768.0) * (sample / 32768.0)
                    }
                    val rms = sqrt(power / count)
                    if (elapsed - lastLevelAt >= 80) {
                        lastLevelAt = elapsed
                        val level = (rms * 4).coerceIn(0.0, 1.0)
                        main.post { if (turn == generation.get()) onLevel(level) }
                    }
                    if (detector.update(rms, count * 1000.0 / RATE, elapsed)) break
                    check(detector.heardSpeech || elapsed < 12000) {
                        "No speech reached Alfred. Check microphone access or another app using the mic, then retry."
                    }
                }
                check(turn == generation.get()) { "Voice capture cancelled." }
                check(detector.heardSpeech || (submittedTurn.get() == turn && output.size() >= RATE / 2)) { "No speech was detected. Please retry." }
                result = JSONObject().put("pcm", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)).put("sampleRate", RATE)
            } catch (error: Exception) {
                result = JSONObject().put("error", error.message ?: "Voice capture failed. Please retry.")
            } finally {
                recordingTurn.compareAndSet(turn, -1)
                try { recorder?.stop() } catch (_: Exception) { }
                recorder?.release()
            }
            main.post { complete(result) }
        }
    }

    companion object {
        const val RATE = 16000
        // WebRTC uses VOICE_COMMUNICATION, which Android can silence for a
        // background assistant. The selected assistant uses speech recognition.
        const val SOURCE = MediaRecorder.AudioSource.VOICE_RECOGNITION
    }
}

internal class SpeechTurnDetector(private val silenceMs: Int) {
    private var speechMs = 0.0
    private var lastSpeechAt = 0L
    val heardSpeech get() = speechMs >= 120
    fun update(rms: Double, frameMs: Double, elapsedMs: Long): Boolean {
        if (rms >= 0.015) { speechMs += frameMs; lastSpeechAt = elapsedMs }
        if (speechMs > 0 && elapsedMs - lastSpeechAt >= silenceMs) {
            if (heardSpeech) return true
            speechMs = 0.0 // Discard isolated noise before listening for the next word.
        }
        return false
    }
}
