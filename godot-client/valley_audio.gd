class_name ValleyAudio
extends Node

# Pure procedural Eastern storybook soundscape using AudioStreamGenerator.
# Zero external audio assets; WebAudio-safe lazy unlock only on first user gesture.

const SAMPLE_RATE := 22050.0
const BUFFER_SECONDS := 0.14
const MAX_FILL_FRAMES := 1024
const PREFS_KEY := "ai-valley-audio-prefs-v1"

# D-major Chinese pentatonic harmonics (宫商角徵羽)
const NOTE_D4 := 293.66
const NOTE_A4 := 440.00
const NOTE_D5 := 587.33
const NOTE_E5 := 659.25
const NOTE_FS5 := 739.99
const NOTE_A5 := 880.00
const NOTE_B5 := 987.77
const NOTE_D6 := 1174.66

var enabled := true
var master_volume := 0.45
var unlocked := false

var player: AudioStreamPlayer
var stream: AudioStreamGenerator
var playback: AudioStreamGeneratorPlayback

# Environment state (smoothed per sample to avoid clicks/pops)
var env_connected := false
var env_paused := false
var env_indoor := false
var env_weather := "sun"
var env_wind := 0.2
var env_zoom_close := 0.5

var current_master := 0.0
var current_creek := 0.0
var current_rain := 0.0
var current_breeze := 0.0
var current_indoor := 0.0

# Deterministic lightweight PRNG & filter states
var rng_state: int = 0x51a7c3d9
var lp_creek_a := 0.0
var lp_creek_b := 0.0
var lp_creek_hi := 0.0
var lp_rain_a := 0.0
var lp_rain_b := 0.0
var lp_breeze := 0.0
var phase_lfo_a := 0.0
var phase_lfo_b := 0.0
var phase_breeze := 0.0
var drop_env := 0.0
var drop_phase := 0.0
var drop_freq := 1400.0

# Polyphonic pentatonic chime / guqin voices
var voices: Array[Dictionary] = []
var last_cue_ms := {}

func _ready() -> void:
	_load_preferences()
	stream = AudioStreamGenerator.new()
	stream.mix_rate = SAMPLE_RATE
	stream.buffer_length = BUFFER_SECONDS
	player = AudioStreamPlayer.new()
	player.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
	player.stream = stream
	player.volume_db = 0.0
	add_child(player)

func _load_preferences() -> void:
	if not OS.has_feature("web"): return
	var raw: Variant = JavaScriptBridge.eval("(function(){try{return localStorage.getItem(" + JSON.stringify(PREFS_KEY) + ")||''}catch(_e){return ''}})()")
	if not raw is String or raw.is_empty() or raw.length() > 256: return
	var parsed: Variant = JSON.parse_string(raw)
	if not parsed is Dictionary: return
	if parsed.get("enabled") is bool:
		enabled = parsed.enabled
	var vol: Variant = parsed.get("volume")
	if (vol is int or vol is float) and is_finite(vol):
		master_volume = clampf(float(vol), 0.0, 1.0)

func _save_preferences() -> void:
	if not OS.has_feature("web"): return
	var payload := JSON.stringify({"enabled": enabled, "volume": snappedf(master_volume, 0.01)})
	JavaScriptBridge.eval("(function(){try{localStorage.setItem(" + JSON.stringify(PREFS_KEY) + "," + JSON.stringify(payload) + ")}catch(_e){}})()")

func unlock() -> void:
	if unlocked: return
	unlocked = true
	if enabled:
		_ensure_playing()

func unlock_on_gesture() -> void:
	unlock()

func _ensure_playing() -> void:
	if not unlocked or not enabled or player == null: return
	if not player.playing:
		player.play()
	playback = player.get_stream_playback() as AudioStreamGeneratorPlayback

func set_enabled(on: bool) -> void:
	if enabled == on: return
	enabled = on
	_save_preferences()
	if enabled:
		_ensure_playing()
	else:
		voices.clear()
		if player != null and player.playing:
			player.stop()
		playback = null
		current_master = 0.0

func set_volume(linear: float) -> void:
	var clamped := clampf(linear, 0.0, 1.0)
	if is_equal_approx(master_volume, clamped): return
	master_volume = clamped
	_save_preferences()

func update_environment(weather: String, indoor: bool, paused: bool, zoom_size: float, wind := 0.2) -> void:
	env_connected = not paused
	env_paused = paused
	env_indoor = indoor
	env_weather = weather if weather in ["sun", "cloud", "rain", "snow", "mixed"] else "sun"
	env_wind = clampf(wind, 0.0, 1.0)
	env_zoom_close = clampf(inverse_lerp(36.0, 9.0, zoom_size), 0.0, 1.0)

func play_chime(kind: String) -> void:
	if kind == "select_spirit":
		play_spirit_select()
	elif kind == "counsel":
		play_counsel()
	elif kind == "witness":
		play_witness()
	elif kind == "craft":
		play_craft()
	elif kind.begins_with("miracle:"):
		play_miracle(kind.trim_prefix("miracle:"))
	elif kind == "miracle":
		play_miracle("")

func _can_trigger(cue: String, cooldown_ms: int) -> bool:
	if not enabled or not unlocked or master_volume <= 0.005: return false
	var now := Time.get_ticks_msec()
	var prev: int = last_cue_ms.get(cue, 0)
	if now - prev < cooldown_ms: return false
	last_cue_ms[cue] = now
	return true

func _queue_note(freq: float, amp: float, delay_sec: float, decay_sec: float, warm := false) -> void:
	if voices.size() >= 8:
		voices.pop_front()
	voices.append({
		"freq": freq,
		"amp": amp,
		"delay": maxf(0.0, delay_sec),
		"age": 0.0,
		"decay": maxf(0.15, decay_sec),
		"phase": 0.0,
		"warm": warm,
	})

func play_spirit_select() -> void:
	if not _can_trigger("spirit_select", 320): return
	_queue_note(NOTE_A4, 0.16, 0.0, 1.05, true)
	_queue_note(NOTE_E5, 0.14, 0.075, 1.25, false)

func play_counsel() -> void:
	if not _can_trigger("counsel", 1800): return
	_queue_note(NOTE_D5, 0.14, 0.0, 1.15, true)
	_queue_note(NOTE_FS5, 0.13, 0.11, 1.30, false)
	_queue_note(NOTE_A5, 0.12, 0.22, 1.55, false)

func play_miracle(kind: String) -> void:
	if not _can_trigger("miracle", 700): return
	if kind == "weather.set":
		_queue_note(NOTE_E5, 0.14, 0.0, 1.25, false)
		_queue_note(NOTE_A5, 0.13, 0.10, 1.45, false)
		_queue_note(NOTE_B5, 0.11, 0.21, 1.65, false)
	elif kind == "soil.water":
		_queue_note(NOTE_FS5, 0.14, 0.0, 1.15, false)
		_queue_note(NOTE_B5, 0.12, 0.09, 1.40, false)
	elif kind == "guardian":
		_queue_note(NOTE_D4, 0.16, 0.0, 1.45, true)
		_queue_note(NOTE_A4, 0.14, 0.09, 1.50, true)
		_queue_note(NOTE_D5, 0.12, 0.19, 1.65, false)
	else:
		_queue_note(NOTE_D5, 0.14, 0.0, 1.20, true)
		_queue_note(NOTE_A5, 0.13, 0.09, 1.45, false)
		_queue_note(NOTE_FS5, 0.11, 0.19, 1.55, false)

func play_witness() -> void:
	if not _can_trigger("witness", 1400): return
	_queue_note(NOTE_D6, 0.09, 0.0, 1.10, false)

func play_craft() -> void:
	if not _can_trigger("craft", 900): return
	_queue_note(196.0, 0.12, 0.0, 0.28, true)
	_queue_note(NOTE_A4, 0.09, 0.05, 0.85, true)

func _next_noise() -> float:
	rng_state = (rng_state * 1664525 + 1013904223) & 0x7fffffff
	return (float(rng_state) / 1073741823.5) - 1.0

func _process(_delta: float) -> void:
	if not unlocked or not enabled:
		return
	if playback == null:
		_ensure_playing()
		if playback == null: return
	var available := playback.get_frames_available()
	if available <= 0: return
	var count := mini(available, MAX_FILL_FRAMES)

	var active := env_connected and not env_paused
	var target_master := master_volume if enabled else 0.0
	var target_indoor := 1.0 if env_indoor else 0.0
	var target_creek := (0.042 + env_zoom_close * 0.036) if active else 0.0
	var is_rain := env_weather in ["rain", "mixed"]
	var is_snow := env_weather in ["snow", "mixed"]
	var target_rain := (0.056 if env_weather == "rain" else 0.038) if (active and is_rain) else 0.0
	var target_breeze := ((0.028 if is_snow else 0.016) + env_wind * 0.024) if active else 0.0

	var dt := 1.0 / SAMPLE_RATE
	var smooth := 1.0 - exp(-6.0 * dt)
	var frames := PackedVector2Array()
	frames.resize(count)

	for i in range(count):
		current_master += (target_master - current_master) * smooth
		current_indoor += (target_indoor - current_indoor) * smooth
		current_creek += (target_creek - current_creek) * smooth
		current_rain += (target_rain - current_rain) * smooth
		current_breeze += (target_breeze - current_breeze) * smooth

		var n := _next_noise()
		# Creek murmur: soft dual-stage lowpass with slow organic babble LFO
		lp_creek_a += (n - lp_creek_a) * 0.12
		lp_creek_b += (lp_creek_a - lp_creek_b) * 0.09
		lp_creek_hi += ((lp_creek_a - lp_creek_b) - lp_creek_hi) * 0.24
		phase_lfo_a = fposmod(phase_lfo_a + dt * 0.29 * TAU, TAU)
		phase_lfo_b = fposmod(phase_lfo_b + dt * 0.47 * TAU, TAU)
		var babble := 0.72 + 0.18 * sin(phase_lfo_a) + 0.10 * sin(phase_lfo_b)
		var outdoor_creek := (lp_creek_b * 0.85 + lp_creek_hi * 0.55) * babble
		var creek_muffle := lerpf(1.0, 0.24, current_indoor)
		var creek_sig := outdoor_creek * current_creek * creek_muffle

		# Rain & soft breeze layer
		lp_rain_a += (n - lp_rain_a) * lerpf(0.28, 0.11, current_indoor)
		lp_rain_b += (lp_rain_a - lp_rain_b) * 0.06
		var rain_band := lp_rain_a - lp_rain_b * 0.55
		if current_rain > 0.002:
			if drop_env < 0.001 and absf(n) > 0.9965:
				drop_env = 0.08 * lerpf(1.0, 0.25, current_indoor)
				drop_freq = 1150.0 + absf(n) * 900.0
				drop_phase = 0.0
			drop_env *= 0.994
			drop_phase += dt * drop_freq * TAU
		else:
			drop_env = 0.0
		var drop_sig := sin(drop_phase) * drop_env * (1.0 if current_rain > 0.002 else 0.0)
		var rain_sig := (rain_band * lerpf(1.0, 0.42, current_indoor) + drop_sig) * current_rain

		lp_breeze += (n - lp_breeze) * 0.032
		phase_breeze = fposmod(phase_breeze + dt * 0.13 * TAU, TAU)
		var breeze_sig := lp_breeze * (0.65 + 0.35 * sin(phase_breeze)) * current_breeze * lerpf(1.0, 0.18, current_indoor)

		# Pentatonic jade-chime / guqin voices
		var chime_l := 0.0
		var chime_r := 0.0
		for v_idx in range(voices.size() - 1, -1, -1):
			var v: Dictionary = voices[v_idx]
			if v.delay > 0.0:
				v.delay -= dt
				continue
			var age: float = v.age
			v.age = age + dt
			var env := minf(age / 0.009, 1.0) * exp(-age / v.decay)
			if env < 0.0005 and age > 0.02:
				voices.remove_at(v_idx)
				continue
			var ph: float = v.phase + dt * v.freq * TAU
			if ph > TAU: ph -= TAU
			v.phase = ph
			var tone := sin(ph)
			var h2_decay := exp(-age / (v.decay * 0.42))
			tone += sin(ph * 2.0) * (0.26 if v.warm else 0.18) * h2_decay
			tone += sin(ph * 3.0) * (0.05 if v.warm else 0.08) * h2_decay
			var sample: float = tone * env * v.amp
			var pan := 0.08 * sin(float(v_idx) * 1.3)
			chime_l += sample * (1.0 - pan)
			chime_r += sample * (1.0 + pan)

		var amb := creek_sig + rain_sig + breeze_sig
		var stereo_l := (amb + lp_creek_hi * current_creek * 0.12 * creek_muffle + chime_l) * current_master
		var stereo_r := (amb - lp_creek_hi * current_creek * 0.12 * creek_muffle + chime_r) * current_master
		# Soft saturation limiter to prevent any harsh clipping
		frames[i] = Vector2(tanh(stereo_l * 1.25), tanh(stereo_r * 1.25))

	playback.push_buffer(frames)
