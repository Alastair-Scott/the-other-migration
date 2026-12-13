vec3 lightPetal(vec3 base, vec3 tissue, float growth, vec3 viewPos) {
    vec3 face=cross(dFdx(viewPos),dFdy(viewPos));
    float facing=abs(dot(face,normalize(viewPos)))/max(length(face),1.e-12);
    float rim=pow(1.-min(facing,1.),3.);
    float glow=tissue.g*(.56+.4*growth)+1.25*tissue.b;
    return base*(.42+.84*tissue.r+glow)+vec3(.82,.96,1.)*(.063+.17*rim)*glow;
}
