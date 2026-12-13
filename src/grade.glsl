// The light in each biome is authored in linear RGB. Apply the same gentle
// contrast curve and split tone to every material, including the fog.
vec3 develop(vec3 rgb) {
    vec3 c = max(rgb, vec3(0.));
    float luma = dot(c, vec3(.2126,.7152,.0722));
    float shade = 1.-smoothstep(.015,.24,luma);
    float highlight = smoothstep(.42,1.,luma);
    vec3 balance = vec3(1.) + shade*vec3(-.085,.006,.087) + highlight*vec3(.014,.003,-.017);
    vec3 film = mix(vec3(luma),c,1.025-.11*highlight)*balance;
    film *= .87+.185*smoothstep(.0,.17,luma);
    vec3 over = max(film-.76,vec3(0.));
    return max(vec3(0.), min(film,vec3(.76)) + over/(1.+over*1.05));
}
