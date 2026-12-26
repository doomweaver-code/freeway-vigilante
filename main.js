import * as T from 'three'
import initJolt from 'jolt-physics/wasm'
import wasmURL from 'jolt-physics/jolt-physics.wasm.wasm?url'
import { createPhysics } from './physics.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { landscape } from './desert.js'
import { cameraX, elevation, fork, forkYaw, grade, halfWidth, heading, onWater, spacing, target, viewBounds, worldX } from './route.js'
import { advance, capacity, maxHealth, missileTarget, start, stationNotice } from './drive.js'
import { damagedBody, drawDamage, effects, encounters, hitFlash, paint, roadRivals, pixelShots } from './fleet.js'
import { wrecks } from './wrecks.js'
import { radio } from './radio.js'
import { weather } from './weather.js'

const $ = selector => document.querySelector(selector)
const button = $('footer button')
const phone = matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 900px) and (max-height: 490px)')
const renderer = new T.WebGLRenderer({ canvas: $('#world') })
const scene = new T.Scene()
const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 120)
camera.rotation.x = -Math.PI / 2
function resize() {
  const aspect = innerWidth / innerHeight
  // Ease out in portrait, retaining the minimum road width on very tall screens.
  camera.top = Math.max(13/aspect,27.5+Math.min(16.5,30*Math.max(0,1-aspect)))
  run.view = viewBounds(camera.top,run.view.rise)
  camera.bottom = -camera.top
  camera.right = camera.top * aspect
  run.viewWidth = camera.right
  camera.left = -camera.right
  camera.updateProjectionMatrix()
  const height = Math.min(480, innerHeight)
  renderer.setSize(Math.round(height * aspect), height, false)
}
addEventListener('resize', resize)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.BasicShadowMap
const fill = new T.HemisphereLight(0xffebe9, 0xff9966, 1.35)
scene.add(fill)
const light = new T.DirectionalLight(0xffe9be, 2.62)
const sky = weather(scene,light,fill)
light.castShadow = true
light.shadow.mapSize.set(1536, 1536)
Object.assign(light.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 210 })
light.shadow.camera.updateProjectionMatrix()
light.shadow.normalBias = .045
light.shadow.bias = -.00025
scene.add(light, light.target)
const free = $('input[value="free"]')
free.checked = new URLSearchParams(location.search).get('playtest') === '1'
if (!free.checked) $('input[value="signal"]').checked = true
function selectMode() {
  document.title = `Freeway Vigilante • ${free.checked ? 'Free Drive' : 'Signal'}`
  $('#signal').hidden = free.checked
}
$('fieldset').onchange = selectMode
selectMode()
let run = start(free.checked)
resize()
let physics
let sparks
let particles
let crashes
run.phase = 'ready'
const keys = new Set()
const pointers = new Map()
const actions = new Set()
function release(code) {
  if (!pressed(code) && run.phase==='running' && ['KeyQ','KeyE'].includes(code)) actions.add(code)
}
const pressed = code => keys.has(code) || pointers.has(code)
let audio
let muted = false
const music = $('#music')
music.onclick = () => {
  muted = !muted
  $('#musicState').textContent = muted ? 'off' : 'on'
  music.setAttribute('aria-pressed', String(!muted))
  audio?.mute(muted)
  music.blur()
}

function place(car, x, d) {
  car.position.set(worldX(x,d),elevation(x,d),-d)
  car.rotation.set(grade(x,d),heading(d)+forkYaw(x,d),0,'YXZ')
}

const menuTitle = $('h1').innerHTML
function showMenu() {
  const won = run.phase === 'won'
  const ready = run.phase === 'ready'
  $('main').hidden = false
  $('#hud').hidden = $('nav').hidden = $('aside').hidden = $('#menu').hidden = true
  $('#notice').textContent = ''
  $('#spur').hidden = true
  $('h1').classList.toggle('title',ready)
  $('h1').innerHTML = ready ? menuTitle : won ? 'ON <em>AIR</em>' : run.phase==='wrecked' ? '<em>WRECKED</em>' : 'SIGNAL <em>LOST</em>'
  $('p').hidden = ready
  $('p').textContent = `Stage ${run.stage+1} • ${run.links} / ${target} relays linked • ${Math.floor(run.completedDistance+run.distance)} m`
  button.textContent = ready ? 'Start run' : 'Run again'
  $('input:checked').focus()
}

function resetRun() {
  physics.reset()
  crashes.reset()
  actions.clear()
  pointers.clear()
  run = start(free.checked)
  run.view = viewBounds(camera.top)
  run.viewWidth = camera.right
}
function returnToMenu() {
  if (run.phase!=='running') return
  keys.clear()
  resetRun()
  run.phase = 'ready'
  showMenu()
}
$('#menu').onclick = returnToMenu

function begin() {
  if (button.disabled) return
  audio ??= radio(!muted)
  audio.resume()
  resetRun()
  for (const code of ['KeyQ','KeyE','KeyX','KeyC','ShiftLeft','ShiftRight']) {
    keys.delete(code)
  }
  instruments()
  $('main').hidden = true
  $('#hud').hidden = $('nav').hidden = $('aside').hidden = $('#menu').hidden = false
}
button.onclick = begin
addEventListener('keydown', e => {
  if (e.code==='Escape') return returnToMenu()
  if (e.target instanceof HTMLButtonElement && !e.target.hasAttribute('data-key') && ['Space','Enter'].includes(e.code)) return
  if (e.target instanceof HTMLInputElement && e.code==='Space') return
  if (run.phase!=='running' && ['ArrowLeft','ArrowRight'].includes(e.code)) {
    e.preventDefault()
    const choice = e.code==='ArrowLeft' ? $('input[value="signal"]') : free
    choice.focus()
    choice.click()
    return
  }
  if (e.target instanceof HTMLInputElement && ['ArrowUp','ArrowDown'].includes(e.code)) return
  const fire = e.code === 'Space' || e.code === 'KeyF'
  if (fire) e.preventDefault()
  if (e.repeat) {
    if (fire) keys.add(e.code)
    return
  }
  if (e.code === 'KeyM') return music.click()
  keys.add(e.code)
  if (e.code==='KeyX' || e.code==='KeyC') actions.add(e.code)
  if (e.code === 'KeyR' || (run.phase !== 'running' &&
    ['Space', 'KeyF', 'Enter', 'ArrowUp', 'KeyW'].includes(e.code))) begin()
  if (fire) actions.add('Space')
})
addEventListener('keyup', e => {
  if (keys.delete(e.code)) release(e.code)
})
addEventListener('blur', () => {
  keys.clear()
  pointers.clear()
  actions.clear()
})
for (const control of document.querySelectorAll('[data-key]')) {
  control.onpointerdown = e => {
    control.setPointerCapture(e.pointerId)
    pointers.set(control.dataset.key,e.pointerId)
    if (['KeyX','KeyC','Space'].includes(control.dataset.key)) actions.add(control.dataset.key)
  }
  control.onpointerup = e => {
    const code = control.dataset.key
    if (pointers.get(code)!==e.pointerId) return
    pointers.delete(code)
    release(code)
  }
  control.onlostpointercapture = e => {
    if (pointers.get(control.dataset.key)===e.pointerId) pointers.delete(control.dataset.key)
  }
}
const held = (letter, arrow) => pressed(`Key${letter}`) || pressed(`Arrow${arrow}`)

// Draw the scale once. Only the needle and the digital window move during play.
function gauge(selector, maximum, divisions, labels) {
  const face = $(selector)
  const angle = value => -108 + 216 * value / maximum
  const ticks = Array.from({ length: divisions+1 }, (_,i) => {
    const value = i * maximum / divisions
    const major = labels.has(value)
    const rotation = angle(value)
    const mark = `<path d="M0 -44v${major ? 7 : 4}" stroke-width="${major ? 2.4 : 1.2}"/>`
    const label = major ? `<text transform="translate(0 -29) rotate(${-rotation})">${labels.get(value)}</text>` : ''
    return `<g transform="rotate(${rotation})">${mark}${label}</g>`
  })
  face.insertAdjacentHTML('afterbegin',`<svg viewBox="-50 -50 100 100" aria-hidden="true">
    <circle r="46" fill="none" stroke-width="1.5"/>
    ${ticks.join('')}
    <path class="needle" d="M-2.4 6 L0 -22 L2.4 6 Z M-2 -36 L0 -45 L2 -36 Z"/>
    <circle r="4" fill="currentColor" stroke="#191714" stroke-width="1.5"/>
  </svg>`)
  const needle = face.querySelector('.needle')
  return value => needle.setAttribute('transform',`rotate(${angle(Math.min(value,maximum))})`)
}
const speedometer = gauge('.speed',260,26,new Map([0,50,100,150,200,250].map(n=>[n,n])))
const tank = gauge('.tank',1,12,new Map([[0,'E'],[.5,'1/2'],[1,'F']]))

function instruments() {
  const spur = $('#spur')
  spur.textContent = stationNotice(run)
  spur.hidden = !spur.textContent
  spur.classList.toggle('servicing',!!run.service)
  spur.classList.toggle('later',spur.textContent==='24 hours later')
  const mph = run.speed * 2.237
  speedometer(mph)
  $('#speed').textContent = String(Math.round(mph)).padStart(3, '0')
  $('#health').style.width = `${100*run.health/maxHealth}%`
  $('#hp').textContent = `${run.health}/${maxHealth}`
  $('#life').classList.toggle('danger',run.health<=5)
  tank(run.nitro)
  $('#fuel').textContent = `${Math.round(run.nitro*100)}%`
  $('.tank').classList.toggle('danger',run.depleted)
  $('#boost').textContent = run.depleted ? 'Refill' : run.boosting ? 'Boost' : run.nitro<1 ? 'Charging' : 'Ready'
  const missile = $('[data-key="KeyX"]')
  const compact = phone.matches
  const targetInRange = missileTarget(run)
  missile.querySelector('small').textContent = run.reload ? `${run.reload.toFixed(1)}s` : targetInRange ? 'Ready' : compact ? 'No lock' : 'No target'
  missile.classList.toggle('cooling',!!run.reload || !targetInRange)
  if (run.playtest) {
    $('#relay').textContent = `Free Drive / ${run.stage+1}`
    $('#range').textContent = `${((run.completedDistance+run.distance)/1000).toFixed(2)} km`
  } else {
    $('#relay').textContent = `S${run.stage+1} ${run.boat ? 'Boat' : 'Relay'} ${run.links + 1}/${target}`
    $('#range').textContent = `${Math.ceil((run.links + 1) * spacing - run.distance)} m`
    $('#seconds').textContent = `${run.signal.toFixed(1)}s`
    $('#charge').style.width = `${100 * run.signal / capacity}%`
    $('#charge').style.background = run.signal < 4 ? '#ff583b' : ''
  }
  for (const [key, type] of [['Q', 'oil'], ['E', 'smoke'], ['C','spikes']]) {
    const control = $(`[data-key="Key${key}"]`)
    const locked = type!=='smoke' && (run.boat || (type==='spikes' && onWater(run.distance-4)))
    const power = run.charge[type] ?? 0
    const status = locked ? (compact ? 'Land' : 'Land only') : run[type] ? `${run[type].toFixed(1)}s`
      : power===1 ? (compact ? 'Release' : 'Release!') : power ? `${Math.floor(100*power)}%` : 'Ready'
    control.querySelector('small').textContent = status
    control.style.setProperty('--power',`${100*power}%`)
    control.classList.toggle('cooling', locked || !!run[type])
  }
  $('#notice').textContent = run.service || run.parkedAt ? '' : run.recovery ? 'Wreck / Restoring HP' : run.wreck ? 'Rollover / Recovering' : run.hit > .55 ? (run.playtest ? 'Impact' : 'Impact / -1s')
    : run.distance>fork[0]-95 && run.distance<fork[0] ? 'Left: bridge / Right: low road'
    : run.flash ? run.message
    : run.health<=5 ? 'Low health!'
    : run.heavy?.kind==='heavy' && !run.heavy.retreat && !run.heavy.wreck ? 'Heavy rival / Hold Space'
    : run.pursuit && !run.pursuit.retreat && !run.pursuit.wreck ? 'Pursuit / Q oil'
    : Math.abs(run.x) > halfWidth(run.distance)-1 ? 'Soft shoulder' : run.speed < 34 && !held('W', 'Up') ? 'Hold gas to accelerate' : ''
}

async function load() {
  const [{ scene: model }, Jolt] = await Promise.all([
    new GLTFLoader().loadAsync('/fleet.glb'),
    initJolt({ locateFile: () => wasmURL }),
    new Promise((resolve, reject) => window.effekseer.initRuntime('/effekseer/effekseer.wasm', resolve, reject))
  ])
  particles = window.effekseer.createContext()
  particles.init(renderer.getContext())
  await new Promise((resolve, reject) => {
    sparks = particles.loadEffect('/sparks.efk', 1, resolve, reject)
  })
  renderer.resetState()
  physics = createPhysics(Jolt)
  crashes = wrecks(scene, particles, sparks)
  if (import.meta.hot) import.meta.hot.dispose(() => {
    renderer.setAnimationLoop(null)
    physics.dispose()
    audio?.dispose()
    particles.releaseEffect(sparks)
    window.effekseer.releaseContext(particles)
  })
  for (const mesh of model.children) {
    mesh.castShadow = true
    mesh.material = new T.MeshLambertMaterial({ map: mesh.material.map })
  }
  function vehicle(name) {
    const body = model.getObjectByName(name).clone()
    sky.vehicleLights(body,name,paint[name])
    scene.add(body)
    return body
  }
  const drawLandscape = landscape(scene,vehicle,sky)
  const player = vehicle('Courier')
  const damaged = new WeakMap()
  const orientation = new T.Quaternion()
  function drawWreck(mesh, car) {
    if (!mesh.visible || !car?.wreck) return
    if (!damaged.has(mesh)) damaged.set(mesh, new Map())
    const variants = damaged.get(mesh)
    if (!variants.has(car.wreck.front)) {
      const variant = damagedBody(mesh, car.wreck.front, car.kind==='bike')
      variants.set(car.wreck.front,variant)
      scene.add(variant)
    }
    const body = variants.get(car.wreck.front)
    body.visible = true
    mesh.visible = false
    body.rotation.set(0,0,0)
    place(body,car.x,car.distance)
    body.position.y += car.wreck.height
    body.quaternion.multiply(orientation.fromArray(car.wreck.rotation))
    if (car.kind==='bike') body.rotateZ(.35*Math.sin(car.wreck.age*24)*Math.exp(-car.wreck.age*3))
    if (car.wreck.burning) crashes.burn(body,car.wreck)
    debris.push(body)
  }
  const debris = []
  const boat = vehicle('Skimmer')
  const rival = vehicle('Patrol')
  const drawRivals = roadRivals(scene,vehicle)
  const drawShots = pixelShots(scene, player, boat)
  const heli = vehicle('Kestrel')
  const updateEffects = effects(scene,heli,player)
  const drawEncounter = encounters(scene,vehicle,heli)
  const paints = [0xf8dfa6,0x9dbac4,0xc29e67,0xa7aa75,0xbe7356,0xf8f3de,0x74aca3,0xaa865d]
  const traffic = run.traffic.map(car => {
    if (car.kind === 'civilian') {
      const body = vehicle(car.model)
      body.material = body.material.clone()
      return body
    }
    return vehicle('Rider')
  })
  button.disabled = false
  button.textContent = 'Start run'
  let last = performance.now()
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.1, (now - last) / 1000)
    last = now
    if (run.phase === 'running') {
      const input = {
        steer: Number(held('D', 'Right')) - Number(held('A', 'Left')),
        gas: held('W', 'Up'), brake: held('S', 'Down'),
        charging:{oil:pressed('KeyQ'),smoke:pressed('KeyE')},
        nitro:pressed('ShiftLeft') || pressed('ShiftRight')
      }
      const steps = Math.ceil(dt * 90)
      const before = run.completedDistance
      for (let i = 0; i < steps; i++) {
        input.fire = actions.delete('Space') || pressed('Space') || pressed('KeyF')
        input.oil = actions.delete('KeyQ')
        input.smoke = actions.delete('KeyE')
        input.missile = actions.delete('KeyX')
        input.spikes = actions.delete('KeyC')
        advance(run, input, dt / steps, physics)
      }
      if (run.completedDistance!==before) crashes.shiftRoad(run.completedDistance-before)
      if (run.phase === 'running') instruments()
      else showMenu()
    }
    const d = run.distance
    for (const body of debris) body.visible = false
    debris.length = 0
    place(player, run.x, d)
    player.rotation.z = -run.drift * .006
    player.visible = !run.boat
    boat.visible = run.boat
    player.rotation.y -= run.yaw || 0
    drawWreck(player,run)
    if (run.boat) {
      place(boat, run.x, d)
      boat.rotation.y -= run.drift * .025
    }
    drawDamage(player,run,run)
    drawDamage(boat,run,run)
    rival.visible = !!run.pursuit
    if (run.pursuit) {
      hitFlash(rival,run.pursuit,run.time)
      place(rival, run.pursuit.x, run.pursuit.distance)
      rival.rotation.y -= run.pursuit.yaw || 0
      drawDamage(rival,run.pursuit,run)
      drawWreck(rival,run.pursuit)
    }
    updateEffects(run, place)
    drawEncounter(run,place)
    drawShots(run, place)
    drawRivals(run,place,drawWreck)
    drawLandscape(run,player)
    run.traffic.forEach((car, i) => {
      traffic[i].visible = car.distance-d < run.view.ahead && d-car.distance < run.view.behind
      if (traffic[i].visible) {
        if (car.kind==='civilian') hitFlash(traffic[i],car,run.time)
        if (car.kind==='civilian' && car.paint===undefined) {
          car.paint = paints[Math.floor(Math.random()*paints.length)]
          traffic[i].material.color.setHex(car.paint)
        }
        let distance = car.distance
        if (run.service && !car.wreck) {
          const span = run.view.ahead+run.view.behind
          const laps = T.MathUtils.smoothstep(run.service.age,.25,5.4)*6
          distance = d-run.view.behind+(distance-d+run.view.behind+laps*span)%span
        }
        place(traffic[i], car.x, distance)
        traffic[i].rotation.y -= car.yaw || 0
        drawDamage(traffic[i],car,run)
        drawWreck(traffic[i],car)
        if (car.kind === 'bike') {
          const lean = Math.max(-.32, Math.min(.32, car.steer*.052))
          traffic[i].rotation.set(traffic[i].rotation.x, traffic[i].rotation.y-lean*.58, -lean, 'YXZ')
        }
      }
    })
    camera.position.set(cameraX(run), 85, -d - (run.view.forward-camera.top))
    if (run.service) {
      const {age,stop} = run.service
      const pan = T.MathUtils.smoothstep(age,0,1)-T.MathUtils.smoothstep(age,4.65,5.6)
      camera.position.x += 7*pan
      camera.position.z = T.MathUtils.lerp(camera.position.z,-stop-7,pan)
    }
    light.target.position.set(Math.round(camera.position.x), 0, Math.round(camera.position.z))
    sky.update(run,camera,run.boat ? boat : player)
    for (const event of run.events) {
      if (event.type === 'shot') audio.shot()
      else if (Math.abs(event.distance-d) < Math.max(40,run.view.forward)) {
        audio.impact(crashes.burst(event, run.time,run.speed), event.severity,event.player,event.water)
      }
    }
    audio?.engine(run)
    run.events.length = 0
    crashes.draw(run, dt)
    renderer.render(scene, camera)
    particles.setProjectionMatrix(camera.projectionMatrix.elements)
    particles.setCameraMatrix(camera.matrixWorldInverse.elements)
    particles.update(dt * 60)
    particles.draw()
    renderer.resetState()
  })
}
load().catch(error => {
  button.textContent = 'Load failed • Refresh'
  console.error(error)
})
