// Soft painterly ground shadow and celadon-mist disc for orthographic grounding.
shader_type spatial;
render_mode unshaded, shadows_disabled, depth_draw_never, cull_disabled;

uniform vec4 shadow_color : source_color = vec4(0.24, 0.29, 0.26, 1.0);
uniform vec4 mist_color : source_color = vec4(0.55, 0.69, 0.64, 1.0);
uniform float shadow_alpha = 0.28;
uniform float mist_alpha = 0.24;
uniform float pulse = 0.0;

void fragment() {
	vec2 p = (UV - vec2(0.5)) * 2.0;
	float r = length(p);
	float core = 1.0 - smoothstep(0.08, 0.62, r);
	float ring_radius = 0.68 + 0.04 * pulse;
	float ring = exp(-pow((r - ring_radius) / 0.14, 2.0));
	float outer_fade = 1.0 - smoothstep(0.84, 1.0, r);
	float a_shadow = core * core * shadow_alpha;
	float a_mist = ring * outer_fade * mist_alpha;
	float total = clamp(a_shadow + a_mist, 0.0, 0.65);
	vec3 color = mix(shadow_color.rgb, mist_color.rgb, a_mist / max(total, 0.0001));
	ALBEDO = color;
	ALPHA = total;
}
