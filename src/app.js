import { Simulation } from './engine.js'
import { TRACKS } from './tracks.js'
import { renderRace } from './raceart.js'
import { drawNetwork, drawHistory } from './charts.js'
import { mountIcons, icon } from './icons.js'
import { historyCSV } from './models.js'
import { setupDialogs } from './dialogs.js'

mountIcons()
const $ = id => document.getElementById(id)
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el => [el.id, el]))
const session = { track: TRACKS[0], sim: new Simulation(TRACKS[0]), seed: 42, replay: false }
const options = { sensors: true, trails: true }
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
let speed = 2
let hover = null
let toastTimer, last = 0, accumulator = 0, lastPanel = 0

function notify(message) {
  clearTimeout(toastTimer)
  ui.toast.textContent = message
  ui.toast.hidden = false
  toastTimer = setTimeout(() => { ui.toast.hidden = true }, 3400)
}

function download(data, name, type) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([data], { type }))
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function setText(el, value) {
  if (el.textContent !== String(value)) el.textContent = value
}

function updatePanels() {
  const sim = session.sim
  const car = sim.leader
  setText(ui.generation, sim.generation)
  setText(ui.alive, sim.alive)
  setText(ui.population, ' / ' + sim.population)
  setText(ui.best, ((sim.best?.progress || 0) * 100).toFixed(1) + '%')
  setText(ui.lap, sim.best?.progress === 1 ? sim.best.time.toFixed(2) + 's' : '--.--')
  setText(ui.gas, Math.round(car.throttle * 100) + '%')
  const turn = Math.round(car.steer * 100)
  setText(ui.steer, (turn > 0 ? '右 ' : turn < 0 ? '左 ' : '') + Math.abs(turn) + '%')
  ui.gasBar.style.width = car.throttle * 100 + '%'
  ui.steerBar.style.left = 50 + Math.min(0, turn / 2) + '%'
  ui.steerBar.style.width = Math.abs(turn / 2) + '%'
  drawNetwork(ui.net, car)
  drawHistory(ui.chart, sim, hover, ui.tooltip)
}

function render() {
  renderRace(ui.race, session.track, session.sim, options)
  updatePanels()
}

function updateState() {
  const operation = session.replay ? '回放' : '训练'
  ui.toggle.innerHTML = icon(paused ? 'play' : 'pause') + (paused ? '继续' : '暂停') + operation
  ui.status.textContent = paused ? '已暂停' : operation + '中'
  ui.status.classList.toggle('paused', paused)
  ui.genLabel.textContent = session.replay ? '试跑次数' : '进化代数'
  ui.curveLabel.textContent = session.replay ? '试跑进度' : '进化曲线'
  ui.range.textContent = session.replay ? '最近 50 次' : '最近 50 代'
  ui.trackName.textContent = session.track.name
  ui.map.setAttribute('d', 'M' + session.track.points.map(p => p.x + ',' + p.y).join('L') + 'Z')
  ui.reset.title = ui.reset.ariaLabel = session.replay ? '结束回放，重新训练' : '重置训练'
  last = 0
  render()
}

function start(track, genome = null, replay = false, seed = 42) {
  const sim = new Simulation(track, { seed, population: replay ? 1 : 48, genome })
  Object.assign(session, { track, sim, seed, replay })
  accumulator = 0
  paused = false
  hover = null
  ui.dialog.close()
  updateState()
  notify(replay ? '固定模型循环试跑，参数不会更新' : genome ? '已保留原模型，并生成 47 个变异车手' : '从第 1 代开始训练')
}

function setSpeed(value) {
  speed = value
  document.querySelectorAll('[data-speed]').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === value))
  })
}
document.querySelectorAll('[data-speed]').forEach(btn => btn.onclick = () => setSpeed(Number(btn.dataset.speed)))

ui.toggle.onclick = () => { paused = !paused; updateState() }
for (const key of Object.keys(options)) {
  ui[key].onclick = () => {
    options[key] = !options[key]
    ui[key].setAttribute('aria-pressed', String(options[key]))
    render()
  }
}
ui.fullscreen.onclick = () => {
  const zoomed = document.body.classList.toggle('zoomed')
  ui.fullscreen.innerHTML = icon(zoomed ? 'shrink' : 'expand')
  ui.fullscreen.title = ui.fullscreen.ariaLabel = zoomed ? '还原赛道' : '放大赛道'
  render()
}
ui.home.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' })
ui.csv.onclick = () => {
  const history = session.sim.history
  if (!history.length) return notify('第 1 代结束后即可下载训练数据')
  download(historyCSV(history), 'apex-' + session.track.id + '-G' + history.length + '.csv', 'text/csv;charset=utf-8')
  notify('已导出前 ' + history.length + ' 代的完整数据')
}
ui.chart.onpointermove = e => {
  hover = e.clientX - ui.chart.getBoundingClientRect().left
  drawHistory(ui.chart, session.sim, hover, ui.tooltip)
}
ui.chart.onpointerleave = () => { hover = null; drawHistory(ui.chart, session.sim, hover, ui.tooltip) }
document.addEventListener('keydown', e => {
  if (ui.dialog.open || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
  if (e.code === 'Space' && !e.target.matches('button:focus-visible,a:focus-visible')) {
    e.preventDefault()
    ui.toggle.click()
  }
  if (['1','2','3','4'].includes(e.key)) setSpeed(2 ** (Number(e.key) - 1))
  if (e.code === 'KeyF' || (e.key === 'Escape' && document.body.classList.contains('zoomed'))) ui.fullscreen.click()
})

setupDialogs({ $, session, start, download, notify, resume: () => { last = 0 } })
document.addEventListener('visibilitychange', () => { last = 0 })
new ResizeObserver(render).observe(ui.field)
new ResizeObserver(updatePanels).observe(ui.net)
new ResizeObserver(updatePanels).observe(ui.chart)

function frame(now) {
  if (!paused && !ui.dialog.open && !document.hidden) {
    // Drop long scheduling gaps instead of running a large backlog after tab switches.
    const dt = last ? Math.min((now - last) / 1000, .1) : 0
    accumulator += dt * speed * 60
    while (accumulator >= 1) {
      session.sim.step()
      accumulator--
    }
    renderRace(ui.race, session.track, session.sim, options)
    if (now - lastPanel >= 50) {
      updatePanels()
      lastPanel = now
    }
  }
  last = now
  requestAnimationFrame(frame)
}

updateState()
requestAnimationFrame(frame)
