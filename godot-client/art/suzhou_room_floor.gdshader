shader_type spatial;
render_mode diffuse_burley, specular_disabled;
uniform vec4 stone : source_color = vec4(0.56,0.57,0.52,1.0);
uniform vec4 joint : source_color = vec4(0.42,0.43,0.40,1.0);
uniform vec2 block_size = vec2(0.76,0.40);
varying vec2 floor_at;
void vertex() {
    floor_at = (MODEL_MATRIX * vec4(VERTEX,1.0)).xz;
}
void fragment() {
    vec2 p = floor_at / block_size;
    p.x += 0.5 * mod(floor(p.y),2.0);
    vec2 cell = floor(p);
    vec2 edge = min(fract(p),1.0-fract(p))*block_size;
    vec2 aa = max(fwidth(floor_at)*0.65,vec2(0.004));
    float seam = min(smoothstep(0.005,0.013+aa.x,edge.x),smoothstep(0.005,0.013+aa.y,edge.y));
    float shade = fract(sin(dot(cell,vec2(23.7,56.8)))*4273.15)-0.5;
    ALBEDO = mix(joint.rgb,stone.rgb*(1.0+shade*0.13),seam);
    ROUGHNESS = 1.0;
}
