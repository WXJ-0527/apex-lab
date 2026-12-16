import { Simulation, validateGenome } from './engine.js'
import { createTrack, TRACKS } from './tracks.js'

export function normalizeModel(data) {
  if (data?.format !== 'apex-lab/1' || !validateGenome(data.genome)) {
    throw new Error('模型格式不正确，需要 Apex Lab v1 的 68 个有效参数。')
  }
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 32) : '导入的车手'
  const model = { format: data.format, name, genome: Array.from(data.genome) }
  if (data.course) {
    const track = createTrack({ controlPoints: data.course.controlPoints, width: data.course.width })
    model.course = { controlPoints: track.controlPoints, width: track.width }
  }
  return model
}

export function makeModel(name, genome, track) {
  const course = track?.id === 'custom' ? { controlPoints: track.controlPoints, width: track.width } : undefined
  return normalizeModel({ format: 'apex-lab/1', name, genome, course })
}

// One frozen policy per track. Stop before a second generation is evaluated.
export function evaluate(genome, tracks = TRACKS) {
  return tracks.map(track => {
    const sim = new Simulation(track, { population: 1, genome })
    while (sim.generation === 1) sim.step()
    return { name: track.name, time: sim.best.time, progress: sim.best.progress }
  })
}

export function historyCSV(history) {
  const rows = history.map(({ generation, best, mean }) =>
    [generation, (100 * best).toFixed(4), (100 * mean).toFixed(4)].join(','))
  return ['generation,best_percent,mean_percent', ...rows, ''].join('\r\n')
}
