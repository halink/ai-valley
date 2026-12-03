// Matte gouache foliage decal with gentle mountain-breeze sway (frozen when paused).
shader_type spatial;
render_mode diffuse_burley, specular_disabled, cull_disabled;

uniform sampler2D leaf_texture : source_color, filter_linear_mipmap, repeat_disable;
uniform vec4 tint : source_color = vec4(1.0);
uniform float alpha_cutoff = 0.42;
uniform bool mirrored = false;
uniform float wind_phase = 0.0;
uniform float wind_strength = 0.024;

void vertex() {
	vec3 world_origin = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float canopy = clamp(VERTEX.y + 0.45, 0.0, 1.0);
	float wave = sin(wind_phase + world_origin.x * 0.43 + world_origin.z * 0.37);
	float gust = cos(wind_phase * 0.67 - world_origin.x * 0.29 + world_origin.z * 0.51) * 0.4;
	VERTEX.x += (wave + gust) * wind_strength * canopy;
	VERTEX.y += sin(wind_phase * 0.85 + world_origin.z * 0.6) * wind_strength * 0.22 * canopy;
}

void fragment() {
	vec2 uv = UV;
	if (mirrored) {
		uv.x = 1.0 - uv.x;
	}
	vec4 tex = texture(leaf_texture, uv);
	if (tex.a < alpha_cutoff) {
		discard;
	}
	ALBEDO = clamp(tex.rgb * tint.rgb, vec3(0.0), vec3(1.0));
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
}
