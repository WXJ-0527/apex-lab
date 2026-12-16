import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeModel, normalizeModel, evaluate, historyCSV } from '../src/models.js'
import { TRACKS, createTrack } from '../src/tracks.js'
import { CHAMPION } from '../src/champion.js'

test('a JSON round trip preserves steering weights and the custom circuit', () => {
  const track = createTrack({controlPoints:TRACKS[0].controlPoints, width:TRACKS[0].width})
  const model = makeModel('  车手  ', Float64Array.from(CHAMPION.genome), track)
  const copy = normalizeModel(JSON.parse(JSON.stringify(model)))
  assert.equal(copy.name, '车手')
  assert.deepEqual(copy.genome, CHAMPION.genome)
  assert.deepEqual(copy.course.controlPoints, track.controlPoints)
  assert.deepEqual(evaluate(copy.genome, [track]), evaluate(CHAMPION.genome,[createTrack(copy.course)]))
})

test('rejects incompatible files, nonfinite weights and malformed tracks', () => {
  const m = makeModel('champ', CHAMPION.genome)
  for (const bad of [null, {}, {...m, format:'unknown'}, {...m, genome:[1,2]},
    {...m, genome:[Infinity,...m.genome.slice(1)]}, {...m, course:{controlPoints:[]}}]) {
    assert.throws(() => normalizeModel(bad))
  }
})

test('exports completed generations with percentage units', () => {
  const csv = historyCSV([{generation:4, best:1, mean:0.425}])
  assert.equal(csv, 'generation,best_percent,mean_percent\r\n4,100.0000,42.5000\r\n')
})
