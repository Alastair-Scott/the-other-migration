// The ARM scan stores visibility in red and perceptual roughness in green.
// Shade the high-frequency relief relative to the baked light on the mesh.
vec3 scanned(vec2 coords, vec2 keyDir) {
    vec3 pigment=texture(scan,coords).rgb/meanColor;
    vec3 n=texture(relief,coords).rgb*2.-1.;
    vec2 aoRough=texture(packed_surface,coords).rg;
    float shade=clamp(n.z+dot(n.xy,keyDir)*1.53,.27,1.69);
    float visibility=.39+.61*aoRough.r;
    float micro=1.-aoRough.g;
    float glints=pow(max(0.,dot(n.xy,keyDir)+.28),3.)*micro*micro;
    return clamp(pigment*pigment*visibility*(shade+.43*glints),vec3(.11),vec3(2.8));
}
vec3 triplanar(vec3 pos) {
    vec3 axis=abs(cross(dFdx(pos),dFdy(pos)));
    axis/=max(.0000001,max(axis.x,max(axis.y,axis.z)));
    axis*=axis;axis*=axis;
    axis/=max(.00001,dot(axis,vec3(1.)));
    return axis.x*scanned(pos.zy,vec2(-.5,.72))
          +axis.y*scanned(pos.xz,vec2(.48,-.5))
          +axis.z*scanned(pos.xy,vec2(.48,.72));
}
