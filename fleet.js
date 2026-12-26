import * as T from 'three'
import { cloudPuff } from './clouds.js'
import { frontMount, helicopterPose, hitLimit, maxHealth } from './drive.js'
import { cameraX, craft, craftX, craftYaw, worldX } from './route.js'

const dark = 0x211b31, cream = 0xffefbd
const cube = new T.BoxGeometry()
function block(parent, color, x, y, z, w, h, l) {
  const mesh = new T.Mesh(cube, new T.MeshLambertMaterial({ color }))
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, l)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

// Keep the intact geometry shared. Only build a folded shell on first impact.
export function damagedBody(vehicle, front, bike=false) {
  const group = new T.Group()
  const shell = vehicle.clone(false)
  shell.geometry = vehicle.geometry.clone()
  const vertices = shell.geometry.attributes.position
  for (let i=0;i<vertices.count;i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i)
    const fold = Math.max(0, (front ? -z : z)-1.16)
    vertices.setXYZ(i,x*(1-.17*fold),Math.min(y*.76,.99-.19*x)+fold*(.22+.15*x)-.55,
      z+(front ? 1 : -1)*fold*(.51+.18*x))
  }
  shell.geometry.computeVertexNormals()
  shell.material = vehicle.material.clone()
  shell.material.emissive.setHex(0)
  shell.material.color.setHex(0xe9ba99)
  group.add(shell)
  if (bike) return group
  block(group,0x46384a,0,-.44,0,1.81,.22,3.49)
  block(group,0xd5bfa6,0,-.56,0,.28,.09,3.22)
  block(group,0x896352,0,-.57,-.94,.92,.12,.86)
  for (const s of [-1,1]) {
    block(group,0xb9aea0,0,-.58,s*1.23,1.96,.09,.14)
    for (const x of [-1,1]) block(group,0x171322,x,-.32,s*1.23,.43,.54,.86)
  }
  return group
}

function luminousSprite(rows, width, length) {
  const canvas = document.createElement('canvas')
  canvas.width = rows[0].length
  canvas.height = rows.length
  const ctx = canvas.getContext('2d')
  const palette = { g:'#ff880048', o:'#ff7700aa', k:'#251632', a:'#ff6a10', y:'#ffed37', w:'#ffffff' }
  rows.forEach((row,y) => {
    for (let x=0;x<row.length;x++) {
      if (row[x] === '.') continue
      ctx.fillStyle = palette[row[x]]
      ctx.fillRect(x,y,1,1)
    }
  })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = map.minFilter = T.NearestFilter
  map.generateMipmaps = false
  const geo = new T.PlaneGeometry(width,length)
  geo.rotateX(-Math.PI/2)
  return new T.Mesh(geo, new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false
  }))
}

export function pixelShots(scene, player, boat) {
  const flame = luminousSprite([
    '.aywya.', 'oywwwyo', 'oaywyao', 'gayyyao', '.oayaog', '.gaaaog', '..oao..', '..gog..', '...g...'
  ],.65,1.28)
  flame.geometry.translate(0,0,.64)
  const exhaust = [-1,1].map(side=>{
    block(player,dark,side*.78,.42,2.41,.34,.26,.33)
    const jet = flame.clone()
    jet.position.set(side*.78,.46,2.51)
    player.add(jet)
    return jet
  })
  const tracer = luminousSprite([
    '...ggggg...', '..gokkkog..', '.gokyyykog.', '.gokywykog.',
    'ggkywwwykgg', 'gokywwwykog', 'gokywwwykog', 'gokywwwykog',
    'gokywwwykog', 'gokywwwykog', 'ggkywwwykgg', '.gokywykog.',
    '.gokayakog.', '.gokayakog.', '..gokakog..', '..gokakog..',
    '...gokog...', '...gogog...', '....gog....', '.....g.....'
  ],.84,2.85)
  const flare = luminousSprite([
    '......g......', '.....gog.....', '...g.gag.g...', '.g.ggoaogg.g.',
    '..o.gayag.o..', '..gaoywyoag..', '...aywwwya...',
    'ggoaywwwyaogg', '.gaywwwwwyag.', '..oaywwwyao..', '.g.oyywyyo.g.',
    '...g.aya.g...', '.....gyg.....'
  ],1.95,2.05)
  flare.geometry.translate(0,0,-.86)
  const flashes = []
  for (const vehicle of [player,boat]) {
    const mount = vehicle === boat ? frontMount.boat : frontMount.coupe
    for (const side of [-1,1]) {
      const x = side*mount.x
      block(vehicle,dark,x,1.06,-mount.d+.23,.34,.28,.51)
      block(vehicle,0xab9d8e,x,1.06,-mount.d,.37,.3,.14)
      const flash = flare.clone()
      flash.position.set(x,1.31,-mount.d)
      vehicle.add(flash)
      flashes.push(flash)
    }
  }
  const flashLight = new T.PointLight(0xffad42,0,7)
  scene.add(flashLight)
  const shots = []
  return (run, place) => {
    for (const [i,jet] of exhaust.entries()) {
      jet.visible = run.phase==='running' && run.boosting && !run.depleted && !run.boat && !run.wreck
      if (!jet.visible) continue
      const flicker = Math.sin(run.time*73+i*4)+.6*Math.sin(run.time*47+i)
      jet.scale.set(1+.11*flicker,1,.95+.28*flicker)
    }
    const pulse = run.firedAt<0 ? 0 : Math.exp(-(run.time-run.firedAt)/.047)
    const heat = run.feedback.flash
    const source = run.boat ? boat : player
    source.localToWorld(flashLight.position.set(0,1.8,-3.2))
    flashLight.intensity = 24*heat+22*pulse
    for (const flash of flashes) {
      flash.material.opacity = Math.min(1,.46*heat+.94*pulse)
      flash.visible = flash.material.opacity>.004
      flash.scale.setScalar(.49+.41*heat+.53*pulse)
    }
    while (shots.length < run.shots.length) {
      const shot = tracer.clone()
      shot.renderOrder = 2
      scene.add(shot)
      shots.push(shot)
    }
    shots.forEach((mesh, i) => {
      const shot = run.shots[i]
      mesh.visible = !!shot
      if (shot) {
        place(mesh, shot.x, shot.distance)
        mesh.rotation.y -= shot.angle
        mesh.position.y += 2.45
      }
    })
  }
}

const wear = new WeakMap()
export const paint = {Courier:0xff7013,Patrol:0x34253e,Bruiser:0x502347,Limousine:0x221a39,
  Sawtooth:0x162b48,Solstice:0xee1745}

function damageParts(body) {
  const group = new T.Group()
  body.add(group)
  const name = body.name
  const doors = [], wheels = []
  const air = name==='Kestrel', powered = name==='Skimmer' || name==='Riptide'
  const rowboat = name==='Rowboat'
  const stretch = {Limousine:1.56,Hatch:.81,Landau:1.12}[name] ?? 1
  const width = name==='Bruiser' ? 1.38 : 1.19
  if (!air && !powered && !rowboat) {
    for (const side of [-1,1]) {
      const hinge = new T.Group()
      group.add(hinge)
      hinge.position.set(side*(width-.1),.8,-.91*stretch)
      const panel = block(hinge,0xffffff,0,0,.9,.38,.81,1.8)
      block(hinge,dark,-side*.08,.46,.9,.18,.18,1.7)
      block(hinge,cream,side*.09,.45,1.46,.16,.1,.34)
      doors.push({side,hinge,panel})
      for (const axle of [-1,1]) {
        const wheel = block(group,0x191623,side*width,.44,axle*1.55*stretch,.48,.75,1.07)
        block(wheel,0x98939c,side*.43,0,0,.2,.82,.45)
        wheels.push(wheel)
      }
    }
  }
  const puffs = Array.from({length:9},(_,i)=>cloudPuff(group,i))
  const source = air ? 1.43 : powered ? 2.3 : rowboat ? .52 : -1.91*stretch
  return {group,doors,wheels,puffs,source,air,powered,rowboat}
}

// Attach only to the intact mesh. Wreck shells have their own geometry and lifecycle.
export function drawDamage(body,state,run) {
  const player = state===run
  const lost = player ? 1-run.health/maxHealth : state?.hits ? state.hits/hitLimit(state,body.name) : 0
  let parts = wear.get(body)
  if (lost<.5 || (!player && lost>=1) || state.wreck || state.defeat || state.retiring || !body.visible) {
    if (parts) parts.group.visible = false
    return
  }
  if (!parts) {
    parts = damageParts(body)
    wear.set(body,parts)
  }
  const {group,doors,wheels,puffs,source,air,powered,rowboat} = parts
  const severity = 2*lost-1
  const pace = Math.min(1,Math.abs(state.speed ?? run.speed)/90)
  const phase = body.id*1.71
  const t = run.time
  const bump = player ? Math.max(0,(run.hit-1)*2.85) : Math.max(0,1-(t-(state.hitAt ?? -1))*4)
  const motion = t*5+phase+Math.sin(t*3+phase)*.42
  // A single signed swing closes the old door before the other one opens.
  if (doors.length) {
    const dt = t-(parts.time ?? t)
    const reset = parts.owner!==state || !group.visible || dt<0 || dt>.2
    if (reset) {
      parts.swing = parts.velocity = 0
    }
    parts.owner = state
    parts.time = t
    const yaw = state.yaw || 0
    const turn = Math.sign(yaw)*T.MathUtils.smoothstep(Math.abs(yaw),.014,.16)
    const target = turn*Math.min(1.45,.74+.35*pace+.64*severity+.52*bump)
    const rate = target*parts.swing<=0 ? 27 : 18
    const elapsed = reset ? 0 : dt
    const decay = Math.exp(-rate*elapsed)
    const offset = parts.swing-target
    const step = (parts.velocity+rate*offset)*elapsed
    parts.swing = target+(offset+step)*decay
    parts.velocity = (parts.velocity-rate*step)*decay
    if (!target && Math.abs(parts.swing)<.002) parts.swing = parts.velocity = 0
  }
  group.visible = true
  for (const {side,hinge,panel} of doors) {
    panel.material.color.setHex(paint[body.name] ?? state.paint ?? 0xbda787)
    hinge.rotation.y = side*Math.max(0,side*parts.swing)
  }
  wheels.forEach((wheel,i)=>{
    const wobble = Math.sin(t*13+phase+i*2.3+(state.distance ?? 0)*.23)
    wheel.rotation.y = wobble*(.19+.27*pace+.45*severity)
    wheel.rotation.z = .32*wobble
  })
  if (air || powered || rowboat) {
    body.rotation.z += Math.sin(motion*(air ? 3 : 1.4))*(.09+.19*severity+.1*bump)
    body.rotation.x += .06*Math.cos(motion)
  }
  puffs.forEach((puff,i)=>{
    puff.visible = i<4+severity*6
    if (!puff.visible) return
    const age = (t*(rowboat ? 1.9 : 1.34)+i*.382+phase)%1
    const drift = Math.sin(phase+i*4+t*3)
    const x = air ? -.69 : rowboat ? .82 : body.name==='Riptide' ? .86 : powered ? 0 : -.37
    puff.position.set(x+Math.sign(x)*age*1.25+drift*(.13+.69*age), (air ? 2.6 : rowboat ? .77 : 1.65)+age*1.8,
      source+age*(rowboat ? 1.5 : 1.7+5.5*pace))
    puff.scale.setScalar((.43+.69*age)*(rowboat ? .56 : 1+.78*severity))
    puff.material.color.setHex(rowboat ? 0xc6f0ff : severity>.46 ? 0x554f58 : 0xcac5bd)
    puff.material.opacity = (.82+.15*severity)*(1-age*age)
  })
}

export function hitFlash(body,damage,time) {
  const flashing = damage?.hitAt!==undefined && !damage.wreck && time-damage.hitAt<.09
  body.material.emissive.setHex(flashing ? 0xffb84a : 0)
}

export function roadRivals(scene,vehicle) {
  const models = {
    heavy:vehicle('Bruiser'), limo:vehicle('Limousine'),
    slicer:vehicle('Sawtooth'), spider:vehicle('Solstice')
  }
  const hubs = []
  for (const model of Object.values(models)) model.material = model.material.clone()
  for (const side of [-1,1]) for (const z of [-1.55,1.55]) {
    const hub = luminousSprite([
      '...yk.y...', '.y.wwww.y.', '.wkkkkkww.', 'ywkyyykkw.',
      '.wkywykkwy','ywkyyykkw.', '.wwkkkkww.', '.y.wwww.y.', '...y.ky...'
    ],1.25,1.25)
    hub.position.set(side*1.32,.83,z)
    models.slicer.add(hub)
    hubs.push(hub)
  }
  const cabin = models.spider
  for (const s of [-1,1]) {
    block(cabin,0x72313a,s*.5,1.13,.57,.84,.61,.37)
    block(cabin,s<0 ? 0x24bec3 : 0xf54387,s*.51,1.39,.18,.82,.51,.63)
    block(cabin,0xffaf69,s*.51,1.67,.08,.54,.43,.54)
  }
  block(cabin,cream,-.51,1.91,.15,.64,.24,.62)
  block(cabin,0x18b8be,-.51,2.06,.15,.2,.09,.62)
  block(cabin,dark,-.51,1.91,-.21,.56,.19,.14)
  block(cabin,0xffcf52,.51,1.94,.14,.68,.29,.7)
  block(cabin,0xf38b28,.51,1.89,.68,.36,.27,.69)
  block(cabin,0xfd2863,.51,2.02,.45,.44,.15,.15)
  const arm = new T.Group()
  cabin.add(arm)
  arm.position.set(.55,1.61,-.1)
  block(arm,0xffb476,0,0,-.33,.24,.23,.65)
  block(arm,dark,0,.1,-.81,.22,.25,.52)
  const flash = luminousSprite(['..y..','.ywy.','ywwwy','.ywy.','..y..'],1.2,1.2)
  arm.add(flash)
  flash.position.set(0,.2,-1.18)
  const passenger = new T.Group()
  models.limo.add(passenger)
  block(passenger,0xe34221,0,1.43,0,1.2,.54,1.04)
  block(passenger,0xffc16d,.34,1.69,0,.47,.4,.51)
  block(passenger,dark,.31,1.96,0,.85,.12,.85)
  block(passenger,0xffce79,.31,2.08,0,.65,.21,.65)
  for (const s of [-1,1]) block(passenger,cream,.53,1.56,s*.33,.7,.24,.23)
  const bolt = luminousSprite(['..ooo..','.oywyo.','oywwwyo','.oywyo.','..ooo..'],2.3,1.4)
  scene.add(bolt)
  return (run,place,drawWreck) => {
    const car = run.heavy
    for (const model of Object.values(models)) model.visible = false
    if (car) {
      const body = models[car.kind]
      body.visible = true
      hitFlash(body,car,run.time)
      place(body,car.x,car.distance)
      body.rotation.y -= car.yaw || 0
      drawDamage(body,car,run)
      drawWreck(body,car)
      if (car.kind==='slicer') for (const hub of hubs) hub.rotation.y = run.time*12
      if (car.kind==='spider') {
        arm.rotation.y = -(car.aim ?? .15)
        arm.position.y = 1.64+Math.min(.3,car.ready*.5)
        flash.visible = run.sideShot?.life>.6
      }
    }
    passenger.visible = car?.kind==='limo' && car.warning !== undefined && !car.retreat && !car.wreck
    if (passenger.visible) {
      passenger.scale.x = -car.side
      passenger.position.set(-car.side*(.68+Math.min(.97,(.95-car.warning)*4)),0,.65)
    }
    bolt.visible = !!run.sideShot
    if (bolt.visible) {
      place(bolt,run.sideShot.x,run.sideShot.distance)
      bolt.position.y += 2.5
    }
  }
}

function disc(parent, color, r, opacity) {
  const mesh = new T.Mesh(new T.CircleGeometry(r, 16),
    new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
  mesh.rotation.x = -Math.PI/2
  parent.add(mesh)
  return mesh
}

export function encounters(scene,vehicle,heli) {
  const boats = craft.map(boat => {
    const hull = vehicle(boat.model)
    hull.material = hull.material.clone()
    const ripple = new T.Mesh(new T.RingGeometry(.94,1,24),new T.MeshBasicMaterial({
      color:0xb4fded,transparent:true,depthWrite:false
    }))
    ripple.rotation.x = -Math.PI/2
    scene.add(ripple)
    return { hull,ripple }
  })
  const racer = vehicle('Riptide')
  const orb = luminousSprite([
    '.....kkk.....','...kkwwwkk...','..kyyyyyyyk..','.kywwykyyyak.',
    '.kwyyakyaoak.','kyyaakkkkaaak','kkkkkyyykkkkk','kyaakkykkaakk',
    '.kaaaykyaakk.','.kkaaaaaaakk.','..kkaaaaakk..','...kkkkkkk...','.....kkk.....'
  ],1.95,1.95)
  orb.castShadow = true
  const missile = luminousSprite(['..www..','.wyyyw.','.wyayw.','.waoaw.','wwaaaww','waa.aaw','..yyy..','..gog..','...g...'],1.65,3.5)
  missile.scale.x = 2/3
  const seeker = missile.clone()
  seeker.material = missile.material.clone()
  seeker.material.color.setHex(0x78ffff)
  const tail = disc(seeker,0x61fff4,.44,.8)
  tail.position.z = 2
  tail.scale.y = 2.5
  scene.add(seeker)
  scene.add(orb,missile)
  const trail = Array.from({length:9},()=>disc(scene,cream,.4,.8))
  const target = new T.Vector3()
  return (run,place) => {
    seeker.visible = !!run.seeker
    if (run.seeker) {
      const {x,gap,angle,progress} = run.seeker
      seeker.position.set(cameraX(run)+x,11+4*Math.sin(progress*Math.PI),-run.distance-gap)
      seeker.rotation.y = angle
    }
    boats.forEach(({hull,ripple},i)=>{
      const boat = craft[i]
      const sink = Math.min(1,(run.time-(run.disabledCraft.get(boat) ?? run.time))/.55)
      hull.visible = ripple.visible = sink<1 && Math.abs(boat.distance-run.distance)<run.view.ahead+10
      if (!hull.visible) return
      hitFlash(hull,run.craftDamage.get(boat),run.time)
      const wave = run.time*2.3+i
      place(hull,craftX(boat,run.time),boat.distance)
      hull.position.y = .14+.09*Math.sin(wave)-2.4*sink
      hull.rotation.y -= craftYaw(i,run.time)
      hull.rotation.z = .08*Math.sin(wave)+sink*1.1
      if (boat.model==='Kayak') hull.rotation.z += Math.sin(sink*14)*sink*.42
      drawDamage(hull,run.craftDamage.get(boat),run)
      const t = (wave*.42)%1
      ripple.position.copy(hull.position)
      ripple.position.y = .065
      ripple.scale.set(boat.width+.2+t,2.39+t,1)
      ripple.rotation.z = hull.rotation.y
      ripple.material.opacity = .58*(1-t)
    })
    racer.visible = !!run.racer
    if (racer.visible) {
      place(racer,run.racer.x,run.racer.distance)
      racer.position.y = .13+.09*Math.sin(run.time*14)
      racer.rotation.z = Math.sin(run.time*5)*.09
      drawDamage(racer,run.racer,run)
    }
    const attack = run.attack
    orb.visible = attack?.kind==='lob'
    missile.visible = attack?.kind==='missile' && run.time-attack.time>.8
    for (const puff of trail) puff.visible = missile.visible
    if (!attack) return
    const t = (run.time-attack.time)/attack.delay
    target.set(worldX(attack.x,run.distance),2.6,-run.distance)
    if (orb.visible) {
      orb.position.lerpVectors(heli.position,target,t)
      orb.position.y += Math.sin(t*Math.PI)*9
      orb.rotation.y = t*9
      orb.scale.setScalar(.7+Math.sin(t*Math.PI)*.8)
    } else if (missile.visible) {
      const progress = (run.time-attack.time-.8)/(attack.delay-.8)
      missile.position.lerpVectors(racer.position,target,progress)
      missile.position.z -= 2*(1-progress)
      missile.position.y = 2.8
      trail.forEach((puff,i)=>{
        const age = (i+1)/10
        puff.position.copy(missile.position)
        puff.position.z += age*6
        const size = .54+age
        puff.scale.set(size*missile.scale.x,size,1)
        puff.material.opacity = Math.max(0,1-age)*Math.min(1,progress*8)
      })
    }
  }
}

export function effects(scene, heli, player) {
  const rotor = new T.Group()
  heli.add(rotor)
  for (const s of [-1,1]) {
    block(rotor,dark,0,2.8,s*2.53,.32,.13,5.06)
    block(rotor,cream,0,2.8,s*5.22,.34,.14,.34)
    block(rotor,0xff5523,0,2.8,s*5.56,.34,.14,.34)
  }
  block(heli,0xff5226,0,2.86,0,.7,.39,.7)
  disc(heli,0x443446,5.7,.11).position.y = 2.66
  const wash = Array.from({length:3}, () => {
    const arc = new T.Mesh(new T.RingGeometry(.96,1,18,1,0,3.8),
      new T.MeshBasicMaterial({ transparent:true, depthWrite:false }))
    scene.add(arc)
    return arc
  })
  const oil = []
  const wisps = Array.from({length:16},(_,i)=>cloudPuff(scene,i,0xfff4dd))
  const puffs = []
  const mat = luminousSprite([
    '.w..w..w..w..w..w..w..w.', '.y..y..y..y..y..y..y..y.',
    'kkkkkkkkkkkkkkkkkkkkkkkk', 'yykkyykkyykkyykkyykkyykk', 'kkkkkkkkkkkkkkkkkkkkkkkk'
  ],5.6,1.3)
  mat.renderOrder = 2
  scene.add(mat)
  return (run, place) => {
    mat.visible = !!run.mat
    if (run.mat) {
      place(mat,run.mat.x,run.mat.distance)
      mat.position.y += .19
      mat.material.opacity = Math.min(1,(run.mat.until-run.time)*4)
    }
    const {x,distance,rotation,bank,inbound,turn,remaining} = helicopterPose(run)
    place(heli,x,distance)
    heli.position.y = 7+Math.sin(run.time*3)*.7+bank*4+inbound*3
    heli.rotation.set(0,rotation,
      -.7*Math.sin(Math.PI*turn)+.48*Math.sin(Math.PI*remaining),'YXZ')
    heli.visible = run.approachAt !== null
    hitFlash(heli,run.airDamage,run.time)
    drawDamage(heli,run.departure===null ? run.airDamage : undefined,run)
    rotor.rotation.y = run.time*18
    wash.forEach((arc,i) => {
      arc.visible = heli.visible && bank < 1
      const t = (run.time*1.8+i/3)%1
      arc.position.copy(heli.position)
      arc.position.y = .15
      arc.rotation.set(-Math.PI/2,0,i*2+run.time*3)
      arc.scale.setScalar(1.8+4*t)
      arc.material.color.setHex(run.boat ? 0xd6ffff : 0xffdfa2)
      arc.material.opacity = .49*(1-t)*(1-bank)
    })
    while (oil.length < run.oilTrail.length) {
      const patch = disc(scene,0x160e2c,2.46,.94)
      const film = new T.Mesh(new T.RingGeometry(1.5,1.84,16,1,0,1.85),
        new T.MeshBasicMaterial({transparent:true,opacity:.8,depthWrite:false}))
      film.position.z = .02
      film.renderOrder = 1
      patch.add(film)
      oil.push(patch)
    }
    oil.forEach((patch,i) => {
      const drop = run.oilTrail[i]
      patch.visible = !!drop
      if (!drop) return
      place(patch,drop.x,drop.distance)
      patch.position.y += .07
      patch.rotation.set(-Math.PI/2+patch.rotation.x,patch.rotation.y,0,'YXZ')
      const residue = drop.strength*(1-T.MathUtils.smoothstep(run.time-drop.until,-1,1.5))
      patch.material.opacity = .94*residue
      patch.scale.set(drop.width*(.76+.24*residue+.08*Math.sin(drop.distance)),.81,1)
      const film = patch.children[0]
      film.material.opacity = .92*residue
      film.rotation.z = Math.sin(drop.distance)*3
      film.material.color.setHSL(.63+.22*Math.sin(run.time*3+drop.distance),.88,.61)
    })
    const { clouds, rubber, roll } = run.feedback
    wisps.forEach((puff,i)=>{
      puff.visible = rubber>.01 && player.visible
      if (!puff.visible) return
      const t = (roll+i*.263)%1
      const side = i%2 ? 1 : -1
      player.localToWorld(puff.position.set(side*1.16,.37,i%4<2 ? -1.55 : 1.55))
      puff.position.x += side*t*.46-run.drift*t*.04
      puff.position.z += t*1.85
      puff.position.y += t*.56
      puff.rotation.z = i+t*2
      puff.scale.setScalar(.37+.58*t)
      puff.material.opacity = .44*rubber*(1-t)
    })
    while (puffs.length<clouds.length*3) {
      const i = puffs.length
      const puff = cloudPuff(scene,i%3,[0xc7b6af,0xffebd3,0xe9e2d4][i%3])
      puff.renderOrder = 2
      puffs.push(puff)
    }
    puffs.forEach((puff, i) => {
      const cloud = clouds[Math.floor(i/3)]
      puff.visible = !!cloud
      if (!puff.visible) return
      const {x,distance,born,power,life} = cloud
      const side = i%3-1
      const age = run.time-born
      const spread = 1-Math.exp(-age*6)
      const phase = born*13+side*2
      const billow = Math.sin(phase+age)
      place(puff,x,distance)
      puff.position.x += side*(.84+spread*(3.6+2.2*power)+.32*age)+billow*(.42+spread*1.15)
      puff.position.y += 1.1+Math.min(2,age*2)
      puff.position.z += spread*(1.4+1.6*Math.cos(phase+age))
      puff.rotation.set(-Math.PI/2,0,phase+age*(side || .65))
      puff.scale.setScalar(1.2+spread*(2.35+1.17*power+.38*billow)+.32*age)
      puff.material.opacity = (.59+.21*power)*(1-Math.exp(-age*28))*
        (1-T.MathUtils.smoothstep(age/life,.17,1))
    })
  }
}
