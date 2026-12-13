// waterUV holds depth and distance from the bank in metres.
vec2 p = world.xz;
vec3 incident = normalize(world - eyePosition);
float zone = lakeData.x;
float depth = max(.002,waterUV.x);
float shore = max(0.,waterUV.y);
float openWater = smoothstep(.0,.72,shore);
float t = clock;
vec4 drift = texture(waves,p*vec2(.076,.134) + t*vec2(.012,-.024));
vec4 detail = texture(waves,p.yx*vec2(.27,.17) + t*vec2(-.036,.019));
vec2 slope = (drift.rg + detail.gr*.48 - .74)*lakeData.y*(.34+.66*openWater);
float ripple = 0.;
for (int i=0;i<6;i++) {
    float age = clock-wakes[i].z;
    vec2 delta = p-wakes[i].xy;
    float radius = length(delta);
    float front = radius-age*1.38;
    float ring = exp(-abs(front)*8.)*(1.-smoothstep(.15,2.5,age));
    ripple += ring;
    slope += delta/max(radius,.01)*sin(front*29.)*ring*.15;
}
vec3 normalWater = normalize(vec3(slope.x,1.,slope.y));
vec3 bounce = reflect(incident,normalWater);
float facing = clamp(dot(-incident,normalWater),0.,1.);
float fresnel = pow(1.-facing,5.);
vec2 distortion = clamp(slope*vec2(.133,.29),vec2(-.05,-.08),vec2(.05,.08));
vec2 refUV = clamp(projected + distortion, vec2(.002), vec2(.998));
vec3 live = texture(linked,refUV).rgb;
vec3 skyLight = mix(haze,zenith,smoothstep(.0,.87,abs(bounce.y)));
vec3 environment = mix(skyLight, pow(max(live,vec3(0.)),vec3(transfer)),lakeData.z);

// Refract into a textured shallow bed. Optical path length controls absorption.
vec3 refracted = refract(incident,normalWater,.752);
vec2 floorPos = p + refracted.xz*depth/max(-refracted.y,.25);
vec3 gravel = texture(scan,floorPos*.48).rgb;
float grit = dot(gravel,vec3(.9,1.3,.9));
float path = depth/(.36+.64*facing);
float caustic = min(texture(waves,floorPos*.19+drift.rg*.071+t*.007).b,
                     texture(waves,floorPos.yx*.14+detail.rg*.049-t*.005).b);
vec3 bed = shallow*(.19+.79*grit*grit+caustic*1.4);
vec3 waterColor = mix(deep,bed,exp(-path*2.65));
float reflectance = mix(lakeData.w,.94,fresnel)*(.51+.49*openWater);
c = mix(waterColor,environment,reflectance);
float solar = max(0.,dot(bounce,normalize(vec3(.19,.232,-1.))));
float lunar = max(0.,dot(bounce,normalize(vec3(-.24,.36,-1.))));
float edge = (1.-smoothstep(.0,.19,shore))*(.4+.6*drift.a);
c += shallow*edge + gleam*ripple*(.14+pulse)*openWater;
if (zone==0. || zone==10.) {
    c += vec3(1.,.65,.27)*(pow(solar,1300.)*2.+pow(solar,120.)*.22);
    vec2 starsUV = bounce.xz/max(.09,bounce.y)*12.;
    float star = fract(sin(dot(floor(starsUV),vec2(12.31,7.34)))*12653.3);
    c += vec3(.65,.83,1.)*step(.946,star)*(1.-smoothstep(.01,.15,length(fract(starsUV)-.5)))*openWater;
} else if (zone==2.) {
    // Two eyes appear in the reflection only when the surface settles.
    vec2 eyes = p-vec2(6.4+1.7*sin(t*.43),-31.1)+slope*8.;
    eyes.x = abs(eyes.x)-.22;
    float blink = 1.-smoothstep(.94,1.,cos(t*1.54));
    float iris = length(eyes*vec2(1.,max(.28,1.45*facing)));
    c += vec3(1.,.53,.14)*pulse*blink*(1.45*exp(-iris*18.)+.085*exp(-iris*4.));
} else if (zone==4.) {
    c += gleam * (.44*pow(lunar,125.) + caustic*.25 + pow(detail.a,24.)*.36);
} else if (zone==8.) {
    vec2 rootUV = p*.095+drift.gr*.086+detail.rg*.028;
    float vein = pow(texture(waves,rootUV).b,2.);
    // A broad silhouette swims beneath the pulse, passing every 19 seconds.
    vec2 fin = floorPos-vec2(-5.6+mod(t*1.4,27.)-13.5,-91.+.8*sin(t));
    fin.x += abs(fin.y)*.59-.23*sin(t*2.+fin.y*1.5);
    float shadow=1.-smoothstep(.75,1.25,length(fin*vec2(.86,.31)));
    float beat = pow(max(0.,sin(t*4.2 - length(p-vec2(-11.,-91.))*2.)),5.);
    c += gleam*vein*(.074+.68*beat+ripple*.61);
    c *= 1.-.83*shadow*openWater;
}
if (memory_mix.y>0.) {
    vec2 memoryUV=vec2(.5+incident.x*.51,.16-incident.y*.88)+distortion;
    vec3 memoryColor=mix(texture(past_view,memoryUV).rgb,texture(next_view,memoryUV).rgb,memory_mix.x);
    c=mix(c,pow(max(memoryColor,vec3(0.)),vec3(transfer)),memory_mix.y*openWater*.95);
}
