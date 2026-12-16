import { INPUTS, HIDDEN } from './engine.js'

const lime = '#bcf86d', blue = '#89acff'
const font = '11px "Segoe UI","Microsoft YaHei",sans-serif'

function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  const ratio = Math.min(devicePixelRatio || 1, 2.5)
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.font = font
  ctx.textBaseline = 'middle'
  return { ctx, w, h }
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

export function drawNetwork(canvas, car) {
  const { ctx, w, h } = surface(canvas)
  if (w < 20 || h < 40) return
  const layers = [car.inputs, car.hidden, car.outputs]
  const x = [w * .114, w * .5, w * .886]
  const y = (layer, i) => (h - 16) / 2 + (i - (layers[layer].length - 1) / 2) *
    (h - 41) / [7, 5.7, 2.6][layer]
  for (let l = 0; l < 2; l++) {
    for (let i = 0; i < layers[l].length; i++) {
      for (let j = 0; j < layers[l+1].length; j++) {
        const offset = l === 0 ? 0 : (INPUTS + 1) * HIDDEN
        const weight = car.genome[offset + j * (layers[l].length + 1) + i]
        const influence = Math.min(1, Math.abs(weight * layers[l][i]) * 1.6)
        ctx.strokeStyle = weight >= 0 ? lime : blue
        ctx.globalAlpha = .13 + .64 * influence
        ctx.lineWidth = .7 + 1.1 * influence
        ctx.beginPath()
        ctx.moveTo(x[l], y(l,i))
        ctx.lineTo(x[l+1], y(l+1,j))
        ctx.stroke()
      }
    }
  }
  ctx.textAlign = 'center'
  layers.forEach((layer, l) => {
    layer.forEach((value, i) => {
      const color = l === 0 ? blue : (value < 0 ? blue : lime)
      const r = [4.5, 5.1, 6.7][l]
      ctx.globalAlpha = 1
      dot(ctx, x[l], y(l,i), r, color)
      dot(ctx, x[l], y(l,i), r - 1.3, '#10191d')
      ctx.globalAlpha = .1 + Math.min(1, Math.abs(value)) * .9
      dot(ctx, x[l], y(l,i), r - 1.4, color)
    })
    ctx.globalAlpha = 1
    ctx.fillStyle = '#a5afb7'
    ctx.fillText(['输入层', '隐藏层', '输出层'][l], x[l], h - 7)
  })
}

export function drawHistory(canvas, sim, hoverX, tooltip) {
  const { ctx, w, h } = surface(canvas)
  if (h < 40 || w < 80) return
  const rows = sim.history.slice(-49)
  rows.push({
    generation: sim.generation,
    best: Math.max(...sim.cars.map(c => c.progress)),
    mean: sim.cars.reduce((v,c) => v + c.progress, 0) / sim.population
  })
  const left = 37, right = w - 11, top = 10, bottom = h - 22
  const columns = Math.max(rows.length - 1, 4)
  const x = i => left + i / columns * (right - left)
  const y = v => bottom - (bottom - top) * v
  ctx.fillStyle = '#8c989f'
  ctx.textAlign = 'right'
  ctx.strokeStyle = '#303639'
  ctx.lineWidth = 1
  ctx.setLineDash([3,4])
  for (let i = 0; i <= 4; i++) {
    const py = y(i / 4)
    ctx.fillText(i * 25 + '%', left - 9, py)
    ctx.beginPath()
    ctx.moveTo(left,py)
    ctx.lineTo(right,py)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.textAlign = 'center'
  for (let i = 0; i <= 4; i++) {
    const k = Math.round(i * columns / 4)
    ctx.fillText(String(rows[0].generation + k), x(k), h - 6)
  }
  for (const [key, color] of [['best',lime],['mean',blue]]) {
    const last = rows.length - 1
    const path = new Path2D()
    path.moveTo(x(0),y(rows[0][key]))
    for (let i = 1; i < last; i++) path.lineTo(x(i),y(rows[i][key]))
    ctx.strokeStyle = color
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2
    ctx.stroke(path)
    // The latest point is still racing. Avoid depicting a temporary drop as a final score.
    if (last) {
      ctx.setLineDash([3, 4])
      ctx.beginPath()
      ctx.moveTo(x(last-1), y(rows[last-1][key]))
      ctx.lineTo(x(last), y(rows[last][key]))
      ctx.stroke()
      ctx.setLineDash([])
      path.lineTo(x(last),y(rows[last][key]))
    }
    path.lineTo(x(last),bottom)
    path.lineTo(left,bottom)
    const fill = ctx.createLinearGradient(0,top,0,bottom)
    fill.addColorStop(0, color + '25')
    fill.addColorStop(1, color + '00')
    ctx.fillStyle = fill
    ctx.fill(path)
    dot(ctx, x(last), y(rows[last][key]), 3.3, color)
  }
  tooltip.hidden = hoverX == null
  if (hoverX != null) {
    const i = Math.min(rows.length-1, Math.max(0, Math.round((hoverX-left)/(right-left)*columns)))
    const r = rows[i]
    ctx.strokeStyle = '#ffffff40'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x(i),top)
    ctx.lineTo(x(i),bottom)
    ctx.stroke()
    tooltip.style.left = Math.max(0, Math.min(w - 116,x(i) + (x(i)>w*.6?-120:8))) + 'px'
    tooltip.style.top = '5px'
    tooltip.textContent = `第 ${r.generation} ${sim.population === 1 ? '次' : '代'}${i===rows.length-1?' · 实时':''}\n最佳  ${(r.best*100).toFixed(1)}%\n平均  ${(r.mean*100).toFixed(1)}%`
  }
}
