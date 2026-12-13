import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { smooth } from './journey'

type Adult = 'gnu' | 'giraffe' | 'gazelle' | 'elephant'
export type Species = Adult | 'calf' | 'elephantCalf'
const loader = new GLTFLoader()
const textures = new T.TextureLoader()
const root = import.meta.env.BASE_URL + 'wildlife/'

async function load(kind: Adult) {
  const url = root + kind
  const [model, coat, normal] = await Promise.all([
    loader.loadAsync(url + '.glb'),
    textures.loadAsync(url + '.jpg'),
    textures.loadAsync(url + '-normal.jpg'),
  ])
  coat.colorSpace = T.SRGBColorSpace
  coat.flipY = false
  coat.anisotropy = 4
  normal.flipY = false
  function geometry(name: string) {
    const mesh = model.scene.getObjectByName(name)
    if (!(mesh instanceof T.Mesh)) throw Error('Missing wildlife mesh ' + name)
    const geo: T.BufferGeometry = mesh.geometry
    bind(geo, kind)
    return geo
  }
  const near = geometry(kind)
  const distant = kind === 'elephant' ? near : geometry(kind + 'Far')
  return { near, distant, coat, normal }
}

// The GLBs are in metres, facing +X. Assign the same anatomical pivots to
// both LODs. The second channel blends a joint into its surrounding skin.
function bind(geo: T.BufferGeometry, kind: Adult) {
  const pos = geo.getAttribute('position'),
    uv = geo.getAttribute('uv')
  const part = new T.BufferAttribute(new Float32Array(2 * pos.count), 2)
  const tall = kind === 'giraffe',
    gazelle = kind === 'gazelle'
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    if (kind === 'elephant') {
      if (uv.getX(i) > 1.5) continue
      if (x > 1.64 && y < 2.39 && Math.abs(z) < 0.37)
        part.setXY(i, 9, smooth((2.36 - y) / 1.38) * smooth((x - 1.64) / 0.54))
      else if (x > 0.18 && y > 1.72 && Math.abs(z) > 0.55)
        part.setXY(i, 10, smooth((Math.abs(z) - 0.55) / 0.7) * smooth((y - 1.72) / 0.48))
      else if (x < -1.73 && y < 2.05) part.setXY(i, 3, 1)
      continue
    }
    const neck = tall
      ? smooth((y - 3.02) / 1.22)
      : gazelle
        ? smooth((x - 0.4 + (y - 1.25) * 0.34) / 0.54)
        : smooth((x - 0.59) / 0.72)
    const ear = tall
      ? y > 4.68 && x < 1.84 && Math.abs(z) > 0.3
      : gazelle
        ? x > 0.77 && x < 1.08 && y > 1.55 && y < 1.83 && Math.abs(z) > 0.135
        : x > 1.22 && x < 1.56 && y > 1.15 && y < 1.49 && Math.abs(z) > 0.25
    const eye = tall
      ? x > 1.94 && y > 4.67 && y < 4.91
      : gazelle
        ? x > 1.01 && y > 1.43 && y < 1.59
        : x > 1.58 && y > 1.11 && y < 1.28
    if (tall ? x < -1.18 : x < -0.82 && z > 0.38) part.setXY(i, 3, 1)
    else if (neck > 0 && y > (tall ? 3 : gazelle ? 1 : 0.72)) part.setXY(i, ear ? 6 : eye ? 7 : 5, neck)
    else if (y < (tall ? 2.34 : gazelle ? 1.02 : 1.14) && Math.abs(x) > 0.24) {
      const front = x > 0 ? 1 : -1
      part.setXY(i, front * (z > 0 ? 1 : 2), 1)
    }
  }
  geo.setAttribute('part', part)
}

const [gnu, giraffe, gazelle, elephant] = await Promise.all([
  load('gnu'),
  load('giraffe'),
  load('gazelle'),
  load('elephant'),
])
export const beasts = { gnu, giraffe, gazelle, elephant }

export function herdMesh(kind: Species) {
  const adult = kind === 'calf' ? 'giraffe' : kind === 'elephantCalf' ? 'elephant' : kind
  const source = beasts[adult]
  const near = source.near.clone()
  if (kind === 'elephantCalf') {
    // Leave off the adult tusks, enlarge the brow and shorten the face.
    const pos = near.getAttribute('position'),
      uv = near.getAttribute('uv')
    const faces = Array.from(near.index!.array).filter((i) => uv.getX(i) !== 2)
    near.setIndex(faces)
    for (let i = 0; i < pos.count; i++) {
      const head = smooth((pos.getX(i) - 0.53) / 1.3)
      pos.setXYZ(
        i,
        pos.getX(i) * (1 - head * 0.077),
        pos.getY(i) * (1 + 0.086 * head),
        pos.getZ(i) * (1 + 0.15 * head),
      )
    }
  }
  if (kind === 'calf') {
    // Fold the legs beneath the resting calf, with the head still free to turn.
    const pos = near.getAttribute('position'),
      part = near.getAttribute('part')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i)
      const t = Math.max(0, 1.85 - y)
      const fold = Math.sin(t * 1.74) * 0.48
      pos.setXYZ(i, x - Math.sign(x) * fold, Math.max(0.035, y - 1.67) + 0.09 * t, pos.getZ(i))
      if (Math.abs(part.getX(i)) < 3) part.setXY(i, 0, 0)
    }
    near.computeVertexNormals()
  }
  return {
    near,
    distant: kind === adult && adult !== 'elephant' ? source.distant.clone() : near,
    coat: source.coat,
    normal: source.normal,
    adult,
  }
}
