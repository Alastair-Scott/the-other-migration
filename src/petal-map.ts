import { CanvasTexture, MeshBasicMaterial, DoubleSide } from 'three'
import petalShader from './petal.glsl?raw'
import { random } from './journey'

// One linear mask atlas, shared by both zones. R is tissue shading, G is
// light carried by the veins, B marks individual nectar glands. The gutter
// is a neutral sample for the stalk, pollen and filaments.
function tissue() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const rand = random(62139)
  canvas.width = canvas.height = 1024
  ctx.fillStyle = '#b00000'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.lineCap = 'round'

  for (const leaf of [false, true]) {
    ctx.save()
    ctx.translate(leaf ? 768 : 256, 0)
    ctx.beginPath()
    ctx.rect(-242, 0, 484, 1024)
    ctx.clip()
    const gradient = ctx.createLinearGradient(-236, 0, 236, 0)
    for (const s of [-1, 1]) {
      gradient.addColorStop(0.5 + s * 0.5, leaf ? '#b04c00' : '#f9c500')
      gradient.addColorStop(0.5 + s * 0.48, '#771400')
      gradient.addColorStop(0.5 + s * 0.29, leaf ? '#890300' : '#af0500')
      gradient.addColorStop(0.5 + s * 0.08, '#8d1100')
      gradient.addColorStop(0.5 + s * 0.026, '#591b00')
      gradient.addColorStop(0.5 + s * 0.009, '#e79a00')
    }
    gradient.addColorStop(0.5, '#faf600')
    ctx.fillStyle = gradient
    ctx.fillRect(-242, 0, 484, 1024)

    // Fine parallel fibres break up the flat sheets between the larger veins.
    for (let i = 0; i < 1160; i++) {
      const x = rand() * 470 - 235,
        y = rand() * 1250 - 245
      const length = 60 + rand() * 290
      const bend = leaf ? Math.sign(x) * length * 0.42 : 11 * Math.sin(x * 0.03)
      ctx.strokeStyle = i % 2 ? '#1d000028' : '#ff54001e'
      ctx.lineWidth = 0.4 + rand() * 2.8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + bend * 0.68 + rand() * 13 - 6, y + length * 0.25, x + bend, y + length)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'lighter'
    for (const side of [-1, 1]) {
      const count = leaf ? 19 : 12
      for (let i = -4; i < count; i++) {
        const y0 = ((i + rand() * 0.45) * 1024) / count
        const span = (leaf ? 0.8 : 0.48) + rand() * 0.38
        const rise = (leaf ? 182 : 301) + rand() * 112
        const dx = side * 211 * span
        const vein = new Path2D()
        vein.moveTo(0, y0)
        for (let j = 1; j <= 20; j++) {
          const t = j / 20
          const x = dx * t * (1 + 0.4 * (1 - t)) + rand() * 2
          const y = y0 + rise * t * (1 - 0.46 * (1 - t))
          vein.lineTo(x, y)
          if (j % 3 === 1) {
            const reach = (1 - t) * (0.2 + 0.46 * rand())
            ctx.beginPath()
            ctx.moveTo(x, y)
            ctx.quadraticCurveTo(x + dx * reach * 0.69, y + 12, x + dx * reach, y + reach * rise * 0.82)
            ctx.strokeStyle = leaf ? '#191b00' : '#204800'
            ctx.lineWidth = 1.4
            ctx.stroke()
          }
          if (!leaf && rand() < 0.16) {
            // A scatter of small glands beside a vein, with a larger core.
            for (let k = 0; k < 4; k++) {
              ctx.beginPath()
              const radius = k === 0 ? 2.7 + 3 * rand() : 0.75 + 1.3 * rand()
              ctx.ellipse(
                x + 18 * rand() - 9,
                y + 25 * rand() - 12,
                radius,
                radius * 1.38,
                0.16 * side,
                0,
                Math.PI * 2,
              )
              ctx.fillStyle = k === 0 ? '#4f89fc' : '#324489'
              ctx.fill()
            }
          }
        }
        ctx.strokeStyle = '#151d00'
        ctx.lineWidth = 10
        ctx.stroke(vein)
        ctx.strokeStyle = leaf ? '#293800' : '#419600'
        ctx.lineWidth = 1.35 + rand() * 2.6
        ctx.stroke(vein)
      }
    }
    ctx.restore()
  }
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

export const petalMap = tissue()

// Static petals and tunnel fronds use the same tissue as the wind-driven flowers.
export function petalMaterial(){
  const material = new MeshBasicMaterial({ side: DoubleSide, vertexColors: true })
  material.name = 'cup'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tissueMap = { value: petalMap }
    shader.vertexShader =
      'varying vec2 tissueUV; varying vec3 viewTissue;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n tissueUV=uv;viewTissue=mvPosition.xyz;',
      )
    shader.fragmentShader =
      'varying vec2 tissueUV; varying vec3 viewTissue; uniform sampler2D tissueMap;\n' +
      petalShader +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb=lightPetal(diffuseColor.rgb,texture2D(tissueMap,tissueUV).rgb,.84,viewTissue);',
      )
  }
  return material
}
