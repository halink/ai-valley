// Original Eastern storybook gouache shader for Gu Ling & Spirit Shrine.
// Matte mineral-pigment diffuse with soft paper-lantern inner warmth; no plastic specular.
shader_type spatial;
render_mode diffuse_burley, specular_disabled;

uniform float lantern_glow = 0.42;
uniform vec4 lantern_tint : source_color = vec4(0.95, 0.84, 0.56, 1.0);
uniform vec4 rim_tint : source_color = vec4(0.92, 0.90, 0.80, 1.0);
uniform float rim_strength = 0.16;

varying vec3 local_pos;

float hash21(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float wash(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), f.x),
		mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0, 1.0)), f.x),
		f.y
	);
}

void vertex() {
	local_pos = VERTEX;
}

void fragment() {
	float dye = UV2.x;
	vec3 paint = COLOR.rgb;
	vec2 grain_uv = local_pos.xy * 6.5 + local_pos.zy * 4.2;
	float brush = (wash(grain_uv) - 0.5) * 0.075 + (wash(grain_uv * 2.7) - 0.5) * 0.032;
	paint += vec3(brush);

	float ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float edge = pow(1.0 - ndotv, 2.2);

	vec3 glow = vec3(0.0);
	if (dye > 0.5 && dye < 1.5) {
		// Celadon-jade & rice-paper mist silk: gentle painterly edge highlight.
		paint = mix(paint, rim_tint.rgb, edge * rim_strength);
		glow = paint * (0.06 + edge * 0.08 * max(lantern_glow, 0.25));
	} else if (dye > 1.5 && dye < 2.5) {
		// Warm oiled rice-paper lantern core.
		float paper = 0.92 + 0.08 * wash(local_pos.xy * 11.0);
		paint = mix(paint, lantern_tint.rgb, 0.45) * paper;
		glow = lantern_tint.rgb * (0.48 + 0.52 * ndotv) * lantern_glow;
	} else if (dye > 2.5) {
		// Matte-gold / jade halo accent: soft ink-gold lustre without neon bloom.
		paint = mix(paint, lantern_tint.rgb, edge * 0.25);
		glow = lantern_tint.rgb * (0.14 + edge * 0.14) * lantern_glow;
	}

	ALBEDO = clamp(paint, vec3(0.0), vec3(1.0));
	EMISSION = glow;
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
}
