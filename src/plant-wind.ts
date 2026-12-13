import * as T from 'three'

// Deflect from the root in world space. Plants of different scales and
// rotations respond to the same gust without sliding across the soil.
const fieldWind = `
vec4 sway(vec3 pos, mat4 basis, vec3 eye, float time) {
    vec3 stem=basis[3].xyz;
    float h=max(0.,pos.y*length(basis[1].xyz));
    float gust=sin(stem.x*.65+stem.z*.44+time*1.21);
    float tremor=sin(pos.x*7.+pos.z*5.+stem.z*2.+time*2.31);
    vec2 breeze=vec2(.086*gust+.026*tremor,.032*gust)*h*min(h,1.);
    vec3 moved=pos;
    moved.x+=dot(basis[0].xz,breeze)/max(.001,dot(basis[0].xyz,basis[0].xyz));
    moved.z+=dot(basis[2].xz,breeze)/max(.001,dot(basis[2].xyz,basis[2].xyz));
    float sun=pow(max(0.,dot(normalize(stem-eye),vec3(.18,.21,-.96))),5.);
    return vec4(moved,.91+(.22+.54*sun)*smoothstep(.02,.71,h));
}
`
export function fieldPlant(material: T.MeshBasicMaterial, clock: T.Uniform<number>) {
  material.name = 'fieldPlant'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      'uniform float clock;\n' +
      fieldWind +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        vec4 plant=sway(position,instanceMatrix,cameraPosition,clock);
        vec3 transformed=plant.xyz;
        vColor.rgb*=plant.w;`,
      )
  }
}
