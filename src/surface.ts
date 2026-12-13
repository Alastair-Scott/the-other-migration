import * as T from 'three'
import { random } from './journey'
import reliefShader from './relief.glsl?raw'

// A seamless field of fine grain, broad stains and ridges shared by all the
// surfaces. Sampled in world space so neighbouring pieces of rock line up.
function grain() {
  const n = 512,
    bytes = new Uint8Array(n * n * 4),
    r = random(931)
  for (let octave = 0; octave < 8; octave++) {
    const size = 4 << octave,
      mask = size - 1
    const grid = Float32Array.from({ length: size * size }, r)
    const at = (x: number, y: number) => grid[(y & mask) * size + (x & mask)]
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i * size) / n,
          y = (j * size) / n,
          u = x % 1,
          v = y % 1,
          ix = x | 0,
          iy = y | 0
        const sx = u * u * (3 - 2 * u),
          sy = v * v * (3 - 2 * v)
        const val =
          (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) +
          (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy
        const k = 4 * (j * n + i)
        bytes[k] += val * [68, 53, 41, 31, 23, 18, 12, 8][octave]
        if (octave === 2) bytes[k + 1] = 255 * val
        if (octave === 5) bytes[k + 2] = 255 * val
        if (octave === 7) bytes[k + 3] = 255 * val
      }
  }
  const tex = new T.DataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
export const noiseMap = grain()

// Store the colour as a ratio to the scan's mean, so each biome keeps its
// own light and soil palette. The same maps are shared by all loaded worlds.
const loader = new T.TextureLoader()
async function scan(name: string, mean: number[]) {
  const [albedo, relief, arm] = await Promise.all(
    ['diff', 'nor_gl', 'arm'].map(async (kind) => {
      const url = `${import.meta.env.BASE_URL}materials/${name}_${kind}_1k.jpg`
      // Keep the procedural treatment playable if a scan fails to download.
      const map = await loader.loadAsync(url).catch(() => {
        const flat = new T.DataTexture(
          new Uint8Array([
            ...(kind === 'diff' ? mean : kind === 'arm' ? [255, 220, 0] : [128, 128, 255]),
            255,
          ]),
          1,
          1,
        )
        flat.needsUpdate = true
        return flat
      })
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.anisotropy = 4
      return map
    }),
  )
  return { albedo, relief, arm, mean: new T.Vector3().fromArray(mean).divideScalar(255) }
}
async function panorama(name: string) {
  const map = await loader
    .loadAsync(import.meta.env.BASE_URL + 'materials/' + name + '.png')
    .catch(() => noiseMap)
  map.wrapS = T.RepeatWrapping
  return map
}
const [soil, bark, stone, daylight, starlight] = await Promise.all([
  scan('red_laterite_soil_stones', [102, 63, 47]),
  scan('fever_tree_bark', [83, 87, 60]),
  scan('rock_boulder_dry', [165, 153, 140]),
  panorama('kloppenheim_06_puresky'),
  panorama('qwantani_night_puresky'),
])
export const panoramas = { daylight, starlight }
export const materials = { soil, bark, stone, passage: stone }
const detail = `
  uniform sampler2D scan,relief,packed_surface;
  uniform vec3 meanColor;
  ${reliefShader}
`
const treatments = {
  soil: `
    vec4 grit=texture(grain,worldPos.xz*.17);
    vec2 uv=worldPos.xz*.48+grit.r*.055;
    baseColor*=mix(scanned(uv,vec2(.68,-.74)),scanned(uv.yx*.67,vec2(-.74,.68)),smoothstep(.47,.75,grit.g));
    vec4 dust=texture(grain,worldPos.xz*.59+grit.r*.05);
    baseColor*=.42+grit.r*.66+grit.b*.2+dust.a*.32;
    baseColor*=1.-.32*smoothstep(.78,.93,dust.b);
    baseColor+=.13*baseColor*smoothstep(.82,.95,grit.g);
  `,
  bark: `
    baseColor*=mix(vec3(1.),triplanar(worldPos*.53),.91);
    vec2 p=vec2(worldPos.x+worldPos.z*.76, worldPos.y+.23*worldPos.z);
    vec4 knots=texture(grain,p*.12);
    vec4 fibers=texture(grain,p*vec2(.56,.095)+knots.r*.21);
    baseColor*=.38+.7*knots.r+.38*fibers.g+.27*fibers.a;
    baseColor*=.72+.28*smoothstep(.13,.36,fibers.b);
  `,
  stone: `
    baseColor*=triplanar(worldPos*.39);
    vec2 p=worldPos.xy+worldPos.z*vec2(.64,.27);
    vec4 m=texture(grain,p*.125);
    vec4 r=texture(grain,p*.38+m.r*.18);
    float seam=abs(m.g-.47+(r.r-.5)*.25);
    float lichen=smoothstep(.58,.79,m.r+r.b*.15)*smoothstep(.36,.75,r.g);
    baseColor*=.33+.68*m.r+.43*r.r+.3*r.a;
    baseColor*=.56+.44*smoothstep(.002,.021,seam);
    baseColor=mix(baseColor,vec3(.32,.34,.15),lichen*.42);
  `,
  passage: `
    baseColor*=triplanar(worldPos*.31);
    vec2 p=vec2(worldPos.x+worldPos.z*.81,worldPos.y+worldPos.x*.45);
    vec4 g=texture(grain,p*.14);
    vec4 r=texture(grain,p*.42+g.r*.21);
    float line=abs(g.g-.52+.19*(r.r-.5));
    vec3 veinLight=mix(entrance,exitLight,smoothstep(0.,32.,-worldPos.z));
    float veins=(1.-smoothstep(.001,.009,line))*smoothstep(.57,.83,g.r+.25*r.b);
    baseColor*=.26+.8*g.r+.47*r.b+.29*r.a;
    baseColor*=.58+.42*smoothstep(.001,.022,line);
    baseColor+=veinLight*(veins*.65+pow(max(0.,g.r-.35),3.)*.47);
    baseColor+=veinLight*.055*pow(.5+.5*sin(worldPos.z*1.7+worldPos.x*.8),5.)*exp(-abs(worldPos.y-1.));
  `,
}
export interface ArchFinish {
  mask: T.Texture
  light: T.Color
  fog: T.Color
}
export function surface(type: keyof typeof treatments, from = 0xffffff, to = 0xffffff, arch?: ArchFinish) {
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  mat.name = type
  const entrance = new T.Color(from),
    exitLight = new T.Color(to)
  mat.userData = { entrance, exitLight, arch }
  mat.fog = !arch
  mat.customProgramCacheKey = () => (arch ? 'arch' : type)
  mat.onBeforeCompile = (shader) => {
    const maps = materials[type]
    shader.uniforms.scan = { value: maps.albedo }
    shader.uniforms.packed_surface = { value: maps.arm }
    shader.uniforms.relief = { value: maps.relief }
    shader.uniforms.meanColor = { value: maps.mean }
    shader.uniforms.grain = { value: noiseMap }
    shader.uniforms.entrance = { value: entrance }
    shader.uniforms.exitLight = { value: exitLight }
    shader.vertexShader =
      'varying vec3 worldPos;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n worldPos=position;')
    shader.fragmentShader =
      detail +
      'varying vec3 worldPos; uniform sampler2D grain; uniform vec3 entrance,exitLight;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n vec3 baseColor=diffuseColor.rgb;\n' +
          treatments[type] +
          '\n diffuseColor.rgb=baseColor;',
      )
    if (arch) {
      shader.uniforms.marks = { value: arch.mask }
      shader.uniforms.lumens = { value: arch.light }
      shader.uniforms.haze = { value: arch.fog }
      shader.vertexShader =
        'varying vec2 carving; varying float rangeToGate;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n carving=uv; rangeToGate=-mvPosition.z;',
        )
      shader.fragmentShader =
        'varying vec2 carving; varying float rangeToGate; uniform sampler2D marks; uniform vec3 lumens,haze;\n' +
        shader.fragmentShader.replace(
          'diffuseColor.rgb=baseColor;',
          `
        vec3 mask=texture2D(marks,carving).rgb;
        vec3 carved=baseColor*(1.-mask.r*.84)+lumens*(mask.g+mask.b*.7);
        diffuseColor.rgb=mix(carved,haze,smoothstep(12.,76.,rangeToGate));
      `,
        )
    }
  }
  return mat
}
