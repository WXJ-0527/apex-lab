import { TRACKS, createTrack } from './tracks.js'
import { CHAMPION } from './champion.js'
import { makeModel, normalizeModel, evaluate } from './models.js'
import { icon } from './icons.js'

const MODEL_KEY = 'apex-lab.models.v1'
const TRACK_KEY = 'apex-lab.course.v1'
const champion = makeModel(CHAMPION.name, CHAMPION.genome)
const controls = (id, text, style = 'secondary', glyph = '') =>
  `<button id="${id}" class="${style}">${glyph ? icon(glyph) : ''}${text}</button>`

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}

function saveLocal(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch { return false }
}

function miniMap(track) {
  const path = track.points.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join('L')
  return `<svg viewBox="0 0 1000 620" aria-hidden="true"><path d="M${path}Z" fill="none" stroke="currentColor" stroke-width="35" stroke-linejoin="round"/></svg>`
}

export function setupDialogs({ $, session, start, download, notify, resume }) {
  const modal = $('dialog'), body = $('body')
  let custom = null
  const stored = read(TRACK_KEY)
  if (stored) {
    try { custom = createTrack({ controlPoints: stored.controlPoints, width: stored.width }) } catch { /* Ignore obsolete drafts. */ }
  }
  const models = []
  const saved = read(MODEL_KEY)
  if (Array.isArray(saved)) {
    for (const item of saved) {
      try { models.push(normalizeModel(item)) } catch { /* Leave valid slots usable. */ }
    }
  }

  function show(title, markup, wide = false) {
    $('modalTitle').textContent = title
    modal.classList.toggle('wide', wide)
    body.innerHTML = markup
    if (!modal.open) modal.showModal()
    modal.scrollTop = 0
    $('close').focus({ preventScroll: true })
  }
  function hide() { modal.close() }
  $('close').onclick = hide
  modal.onclose = resume
  modal.onclick = e => {
    if (e.target !== modal) return
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hide()
  }

  $('guide').onclick = () => {
    show('赛车是怎么学会转弯的？', `
      <p>每辆车都有自己的神经网络。它看不到地图，也不知道下一个弯在哪里。试试关闭「轨迹」，专心看领跑车的七束绿色测距线。</p>
      <h3>01　感知路面</h3>
      <p>七个方向到路肩的距离，加上当前车速，组成 8 个输入。经 6 个隐藏节点计算，得到转向和油门。连线颜色表示权重的正负，亮度表示当前输入贡献的大小。</p>
      <h3>02　让表现好的车手留下来</h3>
      <p>一代有 48 辆车，彼此不会相撞。出界、停滞、超时或完成一圈后就结束本次试跑。按行驶进度排名，进度相同时用时更短的优先。前 3 名直接保留，其他位置主要由前 12 名的变异后代补齐，偶尔加入随机车手。</p>
      <h3>03　换条赛道试试</h3>
      <p>保存模型后，在「模型库」里点「测试」，查看同一组参数在各条赛道的成绩。也可以带着最佳模型换一条赛道，观察它能否适应更急的弯。</p>
      <p class="note">曲线最右侧的虚线表示本代实时进度，实线表示已完成的代数。进度按中心线距离计算，圈速使用模拟时间。切换倍速不改变每秒 60 步的物理计算。</p>
      <div class="actions">${controls('gotIt','回到训练场','primary')}</div>`)
    $('gotIt').onclick = hide
  }

  $('reset').onclick = () => {
    show('从头开始训练？', `<p>当前赛道保持不变，未保存的训练进度和曲线将被清空。使用相同种子可重现从零开始的训练。</p>
      <h3><label for="seed">随机种子</label></h3><input id="seed" inputmode="numeric" type="text" maxlength="10">
      <p id="seedError" class="error"></p>
      <div class="actions">${controls('cancel','取消')}${controls('confirm','重新训练','primary')}</div>`)
    $('seed').value = session.seed
    $('cancel').onclick = hide
    $('confirm').onclick = () => {
      const seed = $('seed').value.trim()
      if (!/^\d+$/.test(seed) || Number(seed) > 4294967295) {
        $('seedError').textContent = '请输入 0 至 4294967295 之间的整数。'
        return
      }
      start(session.track, null, false, Number(seed))
    }
  }

  function choose() {
    const tracks = custom ? [...TRACKS, custom] : TRACKS
    show('选择赛道', `
      <p>切换后本次训练曲线将清空。可以从零训练，也可以带上目前表现最好的车手。</p>
      <div class="courses">${tracks.map((t,i) =>
        `<button class="course" data-course="${i}" aria-pressed="${session.track === t}">${miniMap(t)}${t.name}<small>${['入门','进阶','挑战','自定义'][i]} · 路宽 ${t.width}</small></button>`).join('')}</div>
      <div class="actions">${controls('draw','绘制赛道','secondary','edit')}${controls('fresh','从零训练')}${controls('transfer','带模型训练','primary')}</div>`, true)
    let track = session.track
    body.querySelectorAll('[data-course]').forEach(b => b.onclick = () => {
      track = tracks[Number(b.dataset.course)]
      body.querySelectorAll('[data-course]').forEach(el => el.setAttribute('aria-pressed',String(b === el)))
    })
    $('draw').onclick = editTrack
    $('fresh').onclick = () => start(track, null, false, session.seed)
    $('transfer').disabled = !session.sim.best
    $('transfer').onclick = () => start(track, session.sim.best.genome, false, session.seed)
  }
  $('choose').onclick = choose

  function editTrack() {
    show('绘制赛道', `
      <p>沿行驶方向依次点击至少 4 个点，赛道会自动平滑闭合。弯道之间留出一条路的宽度，避免路线交叉。</p>
      <canvas id="editor" width="1000" height="620" aria-label="点击放置赛道控制点"></canvas>
      <p id="editInfo" class="note" role="status"></p>
      <div class="actions">${controls('back','返回')}${controls('undo','撤销')}${controls('clear','清空')}${controls('build','使用赛道','primary')}</div>`,true)
    const canvas = $('editor'), ctx = canvas.getContext('2d')
    let points = custom ? custom.controlPoints.slice() : []
    let preview = null
    function refresh() {
      preview = null
      let message = '还需 ' + (4 - points.length) + ' 个点'
      if (points.length >= 4) {
        try {
          preview = createTrack({ controlPoints: points })
          message = '可用 · ' + points.length + ' 个点 · 绿色圆点为起点'
        } catch (e) { message = e.message }
      }
      $('editInfo').textContent = message
      $('build').disabled = !preview
      $('undo').disabled = $('clear').disabled = !points.length
      ctx.clearRect(0, 0, 1000, 620)
      ctx.fillStyle = '#343e41'
      for (let x = 20; x < 1000; x += 30) for (let y = 10; y < 620; y += 30) ctx.fillRect(x, y, 2.5, 2.5)
      if (preview) {
        ctx.beginPath()
        for (const p of preview.points) ctx.lineTo(p.x, p.y)
        ctx.closePath()
        ctx.strokeStyle = '#364348'
        ctx.lineWidth = preview.width
        ctx.stroke()
        ctx.strokeStyle = '#baf46f'
        ctx.lineWidth = 3
        ctx.stroke()
      }
      ctx.beginPath()
      for (const p of points) ctx.lineTo(p.x, p.y)
      if (points.length >= 4) ctx.closePath()
      ctx.strokeStyle = '#a7b7c7'
      ctx.lineWidth = 2
      ctx.setLineDash([6,8])
      ctx.stroke()
      ctx.setLineDash([])
      for (const p of points) {
        ctx.fillStyle = '#c7deff'
        ctx.beginPath()
        ctx.arc(p.x,p.y,7,0,Math.PI*2)
        ctx.fill()
      }
      if (preview) {
        ctx.fillStyle = '#bcf86d'
        ctx.beginPath()
        ctx.arc(preview.start.x,preview.start.y,12,0,Math.PI*2)
        ctx.fill()
      }
    }
    canvas.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary || points.length >= 128) return
      const r = canvas.getBoundingClientRect()
      points.push({ x:Math.round((e.clientX-r.left)*1000/r.width), y:Math.round((e.clientY-r.top)*620/r.height) })
      refresh()
    }
    $('undo').onclick = () => { points.pop(); refresh() }
    $('clear').onclick = () => { points = []; refresh() }
    $('back').onclick = choose
    $('build').onclick = () => {
      custom = preview
      saveLocal(TRACK_KEY, { controlPoints: custom.controlPoints, width: custom.width })
      choose()
      body.querySelector('[data-course="3"]').click()
    }
    refresh()
  }

  function exportModel(model) {
    download(JSON.stringify(model,null,2), 'apex-driver.json', 'application/json')
  }
  function keep(model) {
    const stored = saveLocal(MODEL_KEY,[model,...models])
    if (stored) models.unshift(model)
    return stored
  }

  $('save').onclick = () => {
    const best = session.sim.best
    if (!best) return notify('请先开始模拟，等待车手驶离起点')
    show('保存最佳模型', `<p>第 ${best.generation} 代 · 进度 ${(best.progress*100).toFixed(1)}%${best.progress === 1 ? ' · ' + best.time.toFixed(2) + ' 秒' : ''}</p>
      <h3><label for="driver">车手名称</label></h3>
      <input id="driver" type="text" maxlength="32">
      <p class="note">模型库保存在当前浏览器。下载 JSON 可跨设备使用，手绘赛道会随模型一起导出。</p>
      <p class="error" id="saveError"></p>
      <div class="actions">${controls('export','下载 JSON','secondary','download')}${controls('store','存入模型库','primary')}</div>`)
    $('driver').value = session.track.name + ' · G' + best.generation
    const model = () => makeModel($('driver').value.trim() || '我的车手',best.genome,session.track)
    $('export').onclick = () => exportModel(model())
    $('store').onclick = () => {
      if (!keep(model())) {
        $('saveError').textContent = '浏览器存储空间不可用，请下载 JSON 备份。'
        return
      }
      hide()
      notify('已存入模型库，可随时回放或测试')
    }
  }

  function testModel(model) {
    const courses = [...TRACKS]
    if (model.course) courses.push(createTrack(model.course))
    else if (custom) courses.push(custom)
    const results = evaluate(model.genome, courses)
    show('跨赛道测试', `<p id="testName"></p><p class="note">每条赛道独立试跑一圈。测试期间不更新权重，显示模拟时间或出局前的最远进度。</p>
      ${results.map((r,i) => `<div class="row"><div><strong>${r.name}</strong><small>${r.progress === 1?'已完赛':'未完赛'}</small></div>
        <div class="toolset"><strong class="${r.progress === 1?'accent':''}">${r.progress === 1?r.time.toFixed(2)+' 秒':(r.progress*100).toFixed(1)+'%'}</strong>
        <button class="outline" data-replay="${i}">试跑</button></div></div>`).join('')}
      <div class="actions">${controls('return','返回模型库')}${controls('train','在当前赛道续训','primary')}</div>`)
    $('testName').textContent = model.name
    $('return').onclick = library
    $('train').onclick = () => start(session.track, model.genome, false, session.seed)
    body.querySelectorAll('[data-replay]').forEach(btn => btn.onclick = () => {
      const course = courses[Number(btn.dataset.replay)]
      if (course.id === 'custom') custom = course
      start(course, model.genome, true)
    })
  }

  function library() {
    const all = [champion, ...models]
    show('模型库', `<p>测试同一个车手在不同赛道上的表现，或用它作为下一轮训练的起点。</p>
      <div id="modelList"></div>
      <p class="note">本地模型仅保存在本浏览器。清除网站数据前，请先下载备份。</p>
      <p class="error" id="importError"></p>
      <div class="actions">${controls('import','导入 JSON','secondary','upload')}${controls('done','返回训练场','primary')}</div>`, true)
    all.forEach((model,i) => {
      const row = document.createElement('div')
      row.className = 'row'
      row.innerHTML = `<div><strong></strong><small>${i===0?'内置 · 赤岩峡谷训练 13 代':model.course?'本地 · 含手绘赛道':'本地 · 68 个参数'}</small></div>
        <div class="toolset">
          <button class="mini" data-download title="下载 JSON" aria-label="下载 JSON">${icon('download')}</button>
          ${i?'<button class="mini" data-delete title="删除" aria-label="删除模型">'+icon('trash')+'</button>':''}
          <button class="outline" data-test>测试</button><button class="primary" data-train>续训</button>
        </div>`
      row.querySelector('strong').textContent = model.name
      row.querySelector('[data-test]').onclick = () => testModel(model)
      row.querySelector('[data-train]').onclick = () => start(session.track, model.genome, false, session.seed)
      row.querySelector('[data-download]').onclick = () => exportModel(model)
      if (i) row.querySelector('[data-delete]').onclick = () => {
        show('删除本地模型？', `<p id="deleting"></p><div class="actions">${controls('cancel','取消')}${controls('remove','确认删除','primary')}</div>`)
        $('deleting').textContent = model.name + ' 将从本浏览器移除。'
        $('cancel').onclick = library
        $('remove').onclick = () => {
          const updated = models.filter(m => m !== model)
          if (saveLocal(MODEL_KEY,updated)) models.splice(i-1,1)
          else return $('deleting').textContent = '浏览器存储不可用，未删除模型。'
          library()
        }
      }
      $('modelList').append(row)
    })
    $('import').onclick = () => $('upload').click()
    $('done').onclick = hide
  }
  $('library').onclick = library
  $('upload').onchange = async e => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 65536) throw new Error('文件过大，请选择小于 64 KB 的模型文件。')
      const model = normalizeModel(JSON.parse(await file.text()))
      if (!keep(model)) throw new Error('浏览器存储不可用，无法导入。')
      library()
    } catch (error) {
      const output = $('importError')
      if (output) output.textContent = error instanceof SyntaxError ? '文件不是有效的 JSON。' : error.message
    }
  }
}
