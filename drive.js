import { cameraX, craft, craftX, craftYaw, bypass, bypassStart, bypassEnd, flood, halfWidth, heading, nearStation, onWater, spacing, split, stages, stageStride, stations, target, viewBounds, worldX } from './route.js'
import { tireContact } from './puddles.js'

export const capacity = 20
export const roadSpeed = 80.5
export const maxHealth = 20
export const serviceTime = 5.6
const repairCost = 5
export const frontMount = { coupe: { x: .76, d: 2.45 }, boat: { x: .62, d: 2.38 } }
const flights = [[610,980],[1530,1900],[2760,3210]]
const approach = (x, goal, step) => x + Math.max(-step, Math.min(step, goal-x))
const lanes = [-4.3, 0, 8.6, -8.6, 0, -4.3, 8.6, 0, -8.6]
const ambushes = [[95,'heavy'],[720,'limo'],[1020,'slicer'],[2040,'limo'],[2640,'spider'],[3100,'heavy']]
const civilianModels = ['Pickup','Landau','Hatch','Estate','Panel','Saloon','Sunbird','Camper','Roadster']
const durability = {bike:1,Kayak:1,civilian:3,Rowboat:3,Pickup:4,Panel:4,Camper:4,
  patrol:4,spider:4,Riptide:4,slicer:5,limo:5,Kestrel:5,heavy:6}

export function hitLimit(car,model=car.model) {
  return durability[model] ?? durability[car.kind ?? 'heavy']
}

export function start(playtest = false) {
  const run = {
    playtest, stage: 0, completedDistance: 0,
    distance: 0, speed: 0, x: 0, drift: 0, wheel:0, signal: capacity, links: 0, view: viewBounds(27.5),
    hit: 0, flash: 0, phase: 'running', slip:0, tireSlip:0,
    health:maxHealth, recovery:0, nitro:1, boosting:false, depleted:false,
    service:null, serviced:new Set(), parkedAt:null, stopping:0, exitGrace:0,
    charge:{oil:0,smoke:0}, smokePower:0, seeker:null, reload:0, viewWidth:49,
    mat:null, spikes:0,
    time: 0, oil: 0, smoke: 0, cloud: 0, slick: null, pursuit: null, events: [],
    nextChase: 180, beam: -12, helicopter: false, tracked: false, departure: null, escapedUntil: 0,
    approachAt: null, approachLead: 0,
    racer:null, raced:false, disabledCraft:new Map(), craftDamage:new Map(), airDamage:{}, attack:null, nextAttack:0,
    shots: [], cooldown: 0, firedAt: -1, heavy: null, ambush: 0, stagger: 0,
    message: '', boat: false,
    throttle: false, burnout: false, sliding: false, oilTrail: [], sideShot: null,
    feedback: { smoke:0, rubber:0, oil:0, flash:0, roll:0, clouds:[] },
    traffic: Array.from({ length: Math.ceil(spacing*target/60) }, (_, i) => ({
      kind: i % 3 === 1 ? 'bike' : 'civilian',
      lane: lanes[i % lanes.length],
      x: lanes[i % lanes.length],
      distance: 22 + i * 36 - (i % 3) * 10,
      speed: 30
    })).concat({ kind: 'civilian', lane: -4.3, x: -4.3, distance: 29, speed: 30 })
  }
  let civilian = 0
  for (const car of run.traffic) {
    if (car.kind==='civilian') car.model = civilianModels[civilian++ % civilianModels.length]
  }
  return run
}

// Time constants in seconds, independent of rendering rate and equipment cooldowns.
function envelope(level, target, attack, release, dt) {
  return target+(level-target)*Math.exp(-dt/(target>level ? attack : release))
}

function feedback(run,dt) {
  const fx = run.feedback
  const smoke = run.cloud ? .46+.54*run.smokePower : 0
  fx.smoke = envelope(fx.smoke,smoke,.36,.56,dt)
  fx.rubber = envelope(fx.rubber,run.burnout || run.sliding || run.skid ? 1 : 0,.19,.29,dt)
  fx.oil = envelope(fx.oil,run.slick ? .55+.45*run.slick.power : 0,.11,.66,dt)
  fx.roll += dt*(2.9-fx.smoke)
  const clouds = fx.clouds
  for (let i=clouds.length-1;i>=0;i--) {
    const cloud = clouds[i]
    if (run.time-cloud.born>=cloud.life || run.distance-cloud.distance>run.view.behind+10) clouds.splice(i,1)
  }
  if (run.cloud) {
    const last = clouds.at(-1)
    const distance = run.distance-3.4
    if (!last || Math.hypot(run.x-last.x,distance-last.distance)>=2.2 || run.time-last.born>=.28) {
      clouds.push({x:run.x,distance,born:run.time,power:run.smokePower,life:3.4+run.smokePower})
    }
  }
  for (const drop of run.oilTrail) {
    if (run.time-drop.born<.32) drop.strength = envelope(drop.strength,.48+.52*fx.oil,.085,.6,dt)
  }
}

function notify(run, message) {
  run.message = message
  run.flash = 1.25
}

function impact(run,severity=.5) {
  if (run.exitGrace) return
  run.hit = 1.35
  run.health = Math.max(0,run.health-1-Math.round(2*severity))
  if (!run.health && run.playtest) run.recovery = 1
  if (!run.playtest) run.signal -= 1
}

function outside(run, gap) {
  return gap < -Math.max(30,run.view.behind+6) || gap > Math.max(70,run.view.ahead+10)
}

function followRoad(car,lane,dt) {
  const next = car.distance+car.speed*dt
  car.steer = (lane-bypass(car.distance)-car.x)*3 + (bypass(car.distance)-bypass(next))/dt
}

export function passengerArc(car,run) {
  const yaw = car.yaw || 0
  const x = run.x-car.x, d = run.distance-car.distance
  const right = x*Math.cos(yaw)-d*Math.sin(yaw)-.55
  const ahead = d*Math.cos(yaw)+x*Math.sin(yaw)-.6
  if (ahead<=0 || ahead>16 || right<0 || right>ahead) return null
  return Math.atan2(right,ahead)
}

function spiderPass(run,car,gap,dt) {
  car.steer = Math.max(-9,Math.min(9,(Math.max(-9,run.x-4.5)-car.x)*4))
  car.speed = Math.max(12,run.speed+Math.min(30,(-gap-6.5)*4))
  car.age += dt
  car.aim = passengerArc(car,run)
  car.ready = car.aim===null ? 0 : car.ready+dt
  if (car.ready>=.75 && !run.sideShot && !run.attack) {
    const yaw = car.yaw || 0
    const angle = yaw+car.aim
    run.sideShot = {
      x:car.x+.55*Math.cos(yaw)+.6*Math.sin(yaw),
      distance:car.distance+.6*Math.cos(yaw)-.55*Math.sin(yaw),
      vx:34*Math.sin(angle),speed:car.speed+34*Math.cos(angle),life:.7
    }
    run.events.push({type:'shot'})
    car.fired = run.time
    car.retreat = true
  } else if (car.age>3.6) car.retreat = true
}

function rivals(run, input, dt) {
  const [at,kind] = ambushes[run.ambush] ?? []
  if (run.distance >= at && !run.heavy && !run.boat &&
      !bypass(run.distance+run.view.ahead)) {
    let side = run.x > 0 ? -1 : 1
    const distance = run.distance+(kind==='spider' ? -run.view.behind : run.view.ahead)
    const limo = kind==='limo'
    if (limo && Math.abs(run.x)<3) {
      // Prefer the passing lane with enough space to complete the warning.
      const clear = s => !run.traffic.some(car => car.distance>distance-7 &&
        car.distance<distance+105 && Math.abs(car.x-s*7.6)<2.6)
      if (!clear(side) && clear(-side)) side = -side
    }
    const x = limo ? side*7.6 : kind==='slicer' ? side*5 : kind==='spider' ? Math.max(-9,run.x-4.5) : run.x
    if (!run.traffic.some(car => Math.abs(car.distance-distance)<7 && Math.abs(car.x-x)<3)) {
      run.heavy = { kind, side, x, distance, age:0, ready:0,
        speed: 48, steer: 0, retreat: false, hits: 0 }
      run.ambush++
    }
  }
  const heavy = run.heavy
  if (heavy) {
    const gap = heavy.distance - run.distance
    if (outside(run,gap)) run.heavy = null
    else if (!heavy.wreck && (run.boat || bypass(heavy.distance))) {
      heavy.retreat = true
      heavy.speed = 32
      followRoad(heavy,0,dt)
    } else if (!heavy.wreck && heavy.retreat) {
      const leaving = heavy.fired===undefined ? 1 : Math.min(1,(run.time-heavy.fired)*1.6)
      heavy.speed = run.speed+(32-run.speed)*leaving
      heavy.steer = heavy.side * 6*leaving
    } else if (!heavy.wreck && heavy.kind==='spider') {
      spiderPass(run,heavy,gap,dt)
    } else if (!heavy.wreck && heavy.kind==='slicer') {
      heavy.age += dt
      const offset = gap>2 ? heavy.side*4 : 0
      heavy.steer = Math.max(-8,Math.min(8,(run.x+offset-heavy.x)*4))
      heavy.speed = Math.max(14,run.speed-Math.min(35,gap*3))
      if (heavy.age>4) heavy.retreat = true
    } else if (!heavy.wreck && heavy.kind === 'limo') {
      if (heavy.warning === undefined) {
        heavy.steer = Math.max(-9, Math.min(9,(heavy.side*7.6-heavy.x)*4))
        heavy.speed = Math.max(18,run.speed-Math.min(28,gap*3))
        if (Math.abs(gap)<1.5 && (heavy.x-run.x)*heavy.side>3.5) {
          heavy.warning = .95
          heavy.speed = run.speed
          heavy.steer = 0
        }
      } else {
        heavy.warning -= dt
        if (heavy.warning <= 0) {
          run.sideShot = { x:heavy.x-heavy.side*1.8, distance:heavy.distance-.65,
            vx:-heavy.side*26, speed:heavy.speed }
          run.events.push({type:'shot'})
          heavy.retreat = true
        }
      }
    } else if (!heavy.wreck) {
      const x = gap > 24 ? run.x : gap > 1 ? run.x + heavy.side*4.6 : run.x
      heavy.steer = Math.max(-12, Math.min(12, (x-heavy.x)*6))
      heavy.speed = gap > 7 ? 48 : run.speed - gap*2
    }
  }
  const bolt = run.sideShot
  if (bolt) {
    bolt.x += bolt.vx*dt
    bolt.distance += bolt.speed*dt
    if (!run.hit && !run.wreck && !run.boat && Math.abs(run.x-bolt.x)<1.3 &&
        Math.abs(run.distance-bolt.distance)<2.5) {
      impact(run)
      run.events.push({type:'crash', x:run.x, distance:run.distance, speed:run.speed, severity:.45})
      run.sideShot = null
    } else {
      if (bolt.life!==undefined) bolt.life -= dt
      if (Math.abs(bolt.x)>24 || bolt.life<=0) run.sideShot = null
    }
  }
  updateShots(run,input.fire,dt)
}

// Sweep in route coordinates; placement adds the same bend to both objects.
function traceHit(run,shot,car,dx,dd,dt,width,length) {
  if (car.wreck || car.defeat || car.retiring || car.distance<=run.distance ||
      car.distance-run.distance>run.view.forward ||
      Math.abs(worldX(car.x,car.distance)-cameraX(run))>run.viewWidth) return Infinity
  const x = shot.x-car.x, d = shot.distance-car.distance
  const vx = dx-(car.vx ?? 0)*dt, vd = dd-(car.vz ?? car.speed)*dt
  const yaw = car.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw)
  let enter = 0, exit = 1
  function clip(offset,delta,extent) {
    if (Math.abs(delta)<1e-8) return Math.abs(offset)<=extent
    const a = (-extent-offset)/delta, b = (extent-offset)/delta
    enter = Math.max(enter,Math.min(a,b))
    exit = Math.min(exit,Math.max(a,b))
    return enter<=exit
  }
  if (!clip(x*c-d*s,vx*c-vd*s,width) ||
      !clip(d*c+x*s,vd*c+vx*s,length)) return Infinity
  const at = shot.distance+dd*enter
  const contactX = shot.x+dx*enter
  if (at-run.distance>run.view.forward || Math.abs(worldX(contactX,at)-cameraX(run))>run.viewWidth) return Infinity
  if (split(at) && (contactX<0)!==(car.x<0)) return Infinity
  if (bypass(at)>2*halfWidth(at) && car.x < -bypass(at)/2) return Infinity
  return enter
}

function shotContacts(run) {
  const contacts = []
  for (const car of [run.heavy,run.pursuit,...run.traffic]) {
    if (!car || car.distance<=run.distance || car.distance-run.distance>run.view.forward) continue
    const bike = car.kind==='bike', civilian = car.kind==='civilian'
    contacts.push({car,width:bike ? .48 : civilian ? 1.08 : 1.45,
      length:bike ? 1.4 : civilian ? 2.3 : car.kind==='limo' ? 3.7 : 2.7})
  }
  craft.forEach((boat,i)=>{
    if (run.disabledCraft.has(boat) || boat.distance<=run.distance || boat.distance-run.distance>run.view.forward) return
    contacts.push({boat,width:boat.width,length:2.3,car:{x:craftX(boat,run.time),
      distance:boat.distance,yaw:craftYaw(i,run.time),speed:0}})
  })
  if (run.racer) contacts.push({car:run.racer,width:1.43,length:2.6})
  if (run.approachAt!==null && run.departure===null) {
    contacts.push({air:true,car:helicopterPose(run),width:1.35,length:2.3})
  }
  return contacts
}

function registerHit(run,shot,{car,boat,air}) {
  const model = air ? 'Kestrel' : boat ? boat.model : car===run.racer ? 'Riptide' : car.model
  const limit = hitLimit(car,model)
  const damage = air ? run.airDamage : boat ? run.craftDamage.get(boat) ?? {} : car
  if (boat) run.craftDamage.set(boat,damage)
  damage.hits = (damage.hits ?? 0)+1
  let severity = .65
  if (damage.hits<limit) {
    severity = .23
    if (car!==run.racer) {
      damage.hitAt = run.time
      const label = model ?? (car.kind==='civilian' ? 'Car' : 'Rival')
      notify(run,`${label} hit / ${damage.hits} of ${limit}`)
    }
  } else if (air) {
    driveOff(run)
    notify(run,'Helicopter driven off')
  } else if (boat) {
    run.disabledCraft.set(boat,run.time)
    notify(run,`${boat.model} disabled`)
  } else if (car===run.racer) {
    car.retiring = true
    if (run.attack?.kind==='missile') run.attack = null
  } else {
    car.defeat = {side:Math.sign(car.x-shot.x) || car.side || 1,front:false}
    const rival = car===run.heavy || car===run.pursuit
    if (rival) severity = 1
    notify(run,rival ? 'Rival disabled' : car.kind==='bike' ? 'Bike disabled' : 'Car disabled')
  }
  run.events.push({type:'crash',x:shot.x,distance:shot.distance,speed:car.speed ?? run.speed,
    severity,water:!!boat || car===run.racer,air, wreck:!!car.defeat})
}

export function updateShots(run, fire, dt) {
  run.feedback.flash *= Math.exp(-dt/.16)
  run.cooldown = Math.max(0, run.cooldown - dt)
  if (fire && !run.cooldown) {
    const angle = Math.max(-.75,Math.min(.75,run.boat ? run.drift*.025 : (run.yaw || 0)))
    const mount = run.boat ? frontMount.boat : frontMount.coupe
    for (const side of [-1,1]) {
      const x = side*mount.x
      const startX = run.x+x*Math.cos(angle)+mount.d*Math.sin(angle)
      if (split(run.distance) && (startX<0)!==(run.x<0)) continue
      run.shots.push({
        x: startX,
        distance: run.distance+mount.d*Math.cos(angle)-x*Math.sin(angle), angle
      })
    }
    run.firedAt = run.time
    run.feedback.flash = Math.min(1,run.feedback.flash+.48)
    run.events.push({ type: 'shot' })
    run.cooldown = .12
  }
  if (!run.shots.length) return
  const contacts = shotContacts(run)
  run.shots = run.shots.filter(shot => {
    const dd = (run.speed+104)*dt
    const dx = Math.tan(shot.angle)*dd
    let hit = Infinity, nearest
    for (const contact of contacts) {
      if ((contact.air && run.departure!==null) || (contact.boat && run.disabledCraft.has(contact.boat))) continue
      const t = traceHit(run,shot,contact.car,dx,dd,dt,contact.width,contact.length)
      if (t<hit) {
        hit = t
        nearest = contact
      }
    }
    const travel = Math.min(1,hit)
    const d = shot.distance+dd*travel
    if (split(d) && (shot.x<0)!==(shot.x+dx*travel<0)) return false
    shot.x += dx*travel
    shot.distance = d
    if (nearest) {
      registerHit(run,shot,nearest)
      return false
    }
    return shot.distance-run.distance < run.view.ahead
  })
}

export function patrolPosition(run) {
  return {x:-Math.min(13,run.viewWidth-6)+Math.sin(run.time*2)*1.8,
    distance:run.distance+10+Math.cos(run.time*2.6)*2}
}

export function helicopterPose(run) {
  const t = run.departure===null ? 0 : run.time-run.departure
  const remaining = Math.max(0,1-((run.departure ?? run.time)-run.approachAt))
  const inbound = remaining*remaining, turn = Math.min(1,t/.92)
  const bank = turn*turn*(3-2*turn)
  const patrol = patrolPosition(run)
  const distance = patrol.distance+19*t*t+inbound*run.approachLead
  const rotation = -2.27+.16*Math.sin(run.time*3)+2.1*bank-.77*inbound
  return {x:patrol.x+13*t-8*inbound,distance,rotation,bank,inbound,turn,remaining,
    yaw:heading(distance)-rotation,speed:run.speed-2*remaining*run.approachLead}
}

function driveOff(run) {
  const flight = flights.find(([from,to])=>run.distance>from-74 && run.distance<to)
  if (flight) run.escapedUntil = flight[1]
  run.departure = run.time
  run.helicopter = run.tracked = false
  if (run.attack?.kind==='lob') run.attack = null
}

function eligible(run,enemy) {
  if (enemy==='heli') return run.helicopter
  if (!enemy || enemy.wreck || enemy.defeat || enemy.retreat || enemy.retiring) return false
  const gap = enemy.distance-run.distance
  return gap>9-run.view.behind && gap<run.view.ahead-12
}

export function missileTarget(run) {
  return ['heli',run.racer,run.heavy,run.pursuit].find(enemy=>eligible(run,enemy))
}

function seeker(run,launch,dt) {
  run.reload = Math.max(0,run.reload-dt)
  if (launch && !run.reload && !run.wreck) {
    const enemy = missileTarget(run)
    if (!enemy) return notify(run,'X / No target')
    const origin = worldX(run.x,run.distance)-cameraX(run)
    const target = enemy==='heli' ? helicopterPose(run) : enemy
    const side = origin+worldX(target.x,target.distance)-cameraX(run)>0 ? -1 : 1
    const outside = side*Math.min(19,run.viewWidth-2)
    run.seeker = {enemy,age:0,origin,outside,x:origin,gap:2}
    run.reload = 5
    run.events.push({type:'shot'})
  }
  const shot = run.seeker
  if (!shot) return
  const enemy = shot.enemy
  if (!eligible(run,enemy)) {
    run.seeker = null
    return
  }
  const target = enemy==='heli' ? helicopterPose(run) : enemy
  shot.age += dt
  const t = Math.min(1,shot.age/.9), u = 1-t
  shot.progress = t
  // Animate in the overhead view so the sweep stays continuous across split roads.
  const endX = worldX(target.x,target.distance)-cameraX(run)
  const endGap = target.distance-run.distance
  const crest = Math.min(run.view.forward-2,Math.max(15,endGap+12))
  const x = u**3*shot.origin+3*u*t*shot.outside+t**3*endX
  const gap = u**3*2+3*u*u*t*9+3*u*t*t*crest+t**3*endGap
  shot.angle = Math.atan2(shot.x-x,gap-shot.gap)
  shot.x = x
  shot.gap = gap
  if (t<1) return
  run.seeker = null
  if (enemy==='heli') {
    driveOff(run)
  } else if (enemy===run.racer) {
    enemy.retiring = true
    run.attack = null
  } else enemy.defeat = {side:enemy.side || 1,front:false}
  run.events.push({type:'crash',x:target.x,distance:target.distance,speed:run.speed,severity:1,water:run.boat,air:enemy==='heli'})
  notify(run,enemy==='heli' ? 'Helicopter driven off' : 'Rival disabled')
}

function attacks(run,dt,patrolEnd) {
  const d = run.distance
  if (!run.raced && d>flood[0]+run.view.behind+6 && d<flood[1]-230) {
    run.raced = true
    run.racer = {x:run.x,distance:d-run.view.behind}
  }
  const racer = run.racer
  if (racer) {
    const gap = d-racer.distance
    if (racer.retiring && gap>run.view.behind+4) run.racer = null
    else if (racer.retiring) {
      racer.distance += (run.speed-32)*dt
      racer.x = approach(racer.x,-8,5*dt)
    } else if (racer.passing) {
      racer.speed = run.speed+40
      racer.distance += racer.speed*dt
      racer.x = approach(racer.x,racer.passX,7*dt)
      if (racer.distance-d>run.view.ahead) run.racer = null
    } else {
      racer.distance += (run.speed+Math.min(40,(gap-10)*6))*dt
      if (!run.attack) racer.x = approach(racer.x,run.x,7*dt)
      if (gap<11 && !run.attack) {
        run.attack = { kind:'missile',x:racer.x,time:run.time,delay:1.25 }
      }
    }
  }
  if (!run.attack && !racer && run.tracked && run.time>=run.nextAttack && !run.wreck &&
      patrolEnd-d>150) {
    run.attack = {kind:'lob',x:run.x,time:run.time,delay:1.35}
  }
  const attack = run.attack
  if (!attack) return
  const lob = attack.kind==='lob'
  if ((lob && !run.helicopter) || (!lob && !run.racer)) {
    run.attack = null
    return
  }
  if (run.time-attack.time<attack.delay) return
  run.events.push({type:'crash',x:attack.x,distance:d,severity:1,speed:run.speed,water:run.boat,lob})
  if (!run.hit && !run.wreck && Math.abs(run.x-attack.x)<(lob ? 3 : 1.95)) {
    impact(run,1)
    run.speed *= .67
    run.stagger = .32
    run.drift = run.x>=attack.x ? 6 : -6
  }
  if (racer) {
    racer.passing = true
    racer.passX = run.x>0 ? run.x-3 : run.x+3
  }
  run.attack = null
  run.nextAttack = run.time+1.35
}

function encounters(run, input, dt) {
  for (const key of ['oil', 'smoke', 'cloud','spikes']) run[key] = Math.max(0, run[key] - dt)
  if (input.spikes && !run.boat && !run.spikes && !run.wreck && !onWater(run.distance-4)) {
    run.mat = {x:run.x,distance:run.distance-4,until:run.time+3}
    run.spikes = 5
  }
  if (run.mat && (run.time>=run.mat.until || run.distance-run.mat.distance>run.view.behind)) run.mat = null
  run.oilTrail = run.oilTrail.filter(drop => drop.until+1.5>run.time && run.distance-drop.distance<run.view.behind+6)
  for (const key of ['oil','smoke']) {
    if (run.wreck || run[key] || (key==='oil' && run.boat)) run.charge[key] = 0
    else if (input[key]) {
      const power = run.charge[key]
      run.charge[key] = 0
      if (key==='oil') {
        run.oil = 3
        run.slick = { end:run.distance+16+24*power,power }
      } else {
        run.smoke = 4.5
        run.cloud = 3+2*power
        run.smokePower = power
      }
    } else if (input.charging?.[key]) run.charge[key] = Math.min(1,run.charge[key]+dt/1.2)
    else run.charge[key] = 0
  }
  if (run.slick) {
    if (run.boat || run.distance>run.slick.end || !run.oil) run.slick = null
    else if (!run.oilTrail.length || run.distance-3.6-run.oilTrail.at(-1).distance>1.35) {
      run.oilTrail.push({ x:run.x, distance:run.distance-3.6, born:run.time, until:run.time+4, strength:0, width:1+.5*run.slick.power })
    }
  }
  const d = run.distance
  const flight = flights.find(([from,to]) => d > from-74 && d < to)
  if (flight && run.cloud) run.escapedUntil = flight[1]
  const inbound = !!flight && d > run.escapedUntil
  if (inbound && run.approachAt === null) {
    run.airDamage = {}
    run.approachAt = run.time
    run.approachLead = run.view.ahead+10
  }
  if (!inbound && run.approachAt !== null && run.departure === null) run.departure = run.time
  if (run.departure !== null && 19*(run.time-run.departure)**2 > run.view.ahead+10) {
    run.departure = run.approachAt = null
  }
  run.helicopter = inbound && d >= flight[0] && run.time-run.approachAt >= 1
  run.beam = approach(run.beam, run.helicopter ? run.x : -12, 7*dt)
  run.tracked = run.helicopter && Math.abs(run.beam-run.x) < 2.6
  seeker(run,input.missile,dt)
  attacks(run,dt,flight?.[1])
  if (run.tracked && !run.playtest) run.signal -= .5 * dt

  if ((d < bypassStart || d > bypassEnd+run.view.behind) && d >= run.nextChase && !run.pursuit) {
    run.pursuit = { kind: 'patrol', x: run.x, distance: d-run.view.behind }
    run.nextChase = d + 550
  }
  const rival = run.pursuit
  if (!rival) return
  const gap = rival.distance-d
  if (outside(run,gap)) run.pursuit = null
  if (!run.pursuit || rival.wreck) return
  if (run.boat || bypass(rival.distance)) {
    rival.retreat = true
    rival.side = -1
    rival.speed = 32
    followRoad(rival,0,dt)
    return
  }
  if (rival.retreat) {
    rival.speed = Math.max(0,run.speed-16)
    rival.steer = rival.side*5
    return
  }
  rival.steer = Math.max(-3, Math.min(3, (run.x - rival.x) * 4))
  rival.speed = run.speed + 5.5 + Math.max(0,-gap-20)*2
  if (run.mat && Math.abs(rival.distance-run.mat.distance)<2 &&
      Math.abs(worldX(rival.x,run.mat.distance)-worldX(run.mat.x,run.mat.distance))<3.6) {
    rival.slowUntil = run.time+1.6
    run.mat = null
    notify(run,'Pursuit slowed')
  }
  if (rival.slowUntil>run.time) rival.speed *= .48
  const slick = run.oilTrail.find(drop => drop.until>run.time && Math.abs(rival.distance-drop.distance)<2 &&
    Math.abs(worldX(rival.x,drop.distance)-worldX(drop.x,drop.distance))<2.6*drop.width)
  if (slick) {
    rival.defeat = { side: Math.sign(rival.x-slick.x) || (rival.x > 0 ? -1 : 1), front: true }
    run.events.push({ type: 'crash', x: rival.x, distance: rival.distance, speed: rival.speed, severity: .85 })
    notify(run, 'Pursuit broken')
  }
}

function loopRoad(run, physics) {
  // Join two straight sections at matching pavement and lane-marker phases.
  const shift = stageStride
  physics.shiftRoad(shift)
  run.completedDistance += shift
  run.stage = (run.stage+1)%stages.length
  run.links = 0
  if (!run.playtest) run.signal = capacity
  notify(run, `Stage ${run.stage+1} / ${stages[run.stage]}`)
  run.flash = 3
  for (const item of [run, run.heavy, run.pursuit, run.sideShot, run.mat, ...run.traffic, ...run.feedback.clouds,
    ...run.shots, ...run.oilTrail, ...run.events]) {
    if (item?.distance !== undefined) item.distance -= shift
  }
  if (run.slick) run.slick.end -= shift
  run.nextChase -= shift
  run.ambush = 0
  run.escapedUntil = 0
  run.raced = false
  run.disabledCraft.clear()
  run.craftDamage.clear()
}

function stationStatus(run,stop) {
  if (run.parkedAt===stop) return 'Merge left'
  if (run.playtest) return ''
  if (run.serviced.has(run.completedDistance+stop)) return 'Already used'
  return run.signal<=repairCost ? 'Need over 5s' : ''
}

export function stationNotice(run) {
  if (run.service) {
    const t = run.service.age
    return t<1.1 ? 'High Spur / Engine off' : t<4.25 ? 'Repairing' : t<5.1 ? '24 hours later' : 'V8 restart'
  }
  const stop = stations.find(d=>d-run.distance<=210 && d-run.distance>=-12)
  if (!stop || run.boat) return ''
  const status = stationStatus(run,stop)
  if (status) return `High Spur / ${status}`
  const gap = stop-run.distance
  const price = run.playtest ? 'Free' : `-${repairCost}s`
  if (gap<0) return 'High Spur / Merge left'
  if (gap<=60) {
    if (run.x<13) return `Pull right / ${price}`
    const stoppingDistance = run.speed**2/(88*(1-.53*run.slip))
    return gap<=Math.max(22,stoppingDistance+15) ? `Hold brake / ${price}` : `Roll forward / ${price}`
  }
  return `High Spur > ${Math.ceil(gap)}m / ${price}`
}

function serviceStep(run,input,dt,physics) {
  if (run.service) {
    const pit = run.service
    pit.age += dt
    const progress = Math.min(1,Math.max(0,(pit.age-1)/3.2))
    run.health = pit.hp+Math.floor((maxHealth-pit.hp)*progress)
    run.nitro = pit.fuel+(1-pit.fuel)*progress
    if (pit.age>=serviceTime) {
      run.service = null
      run.depleted = false
      run.exitGrace = 1.6
      notify(run,'Full service / Merge left')
    }
    return true
  }
  if (run.parkedAt!==null && (run.x<11.5 || run.distance>run.parkedAt+16)) run.parkedAt = null
  const stop = nearStation(run.distance)
  if (!stop || run.x<13 || run.distance<stop-22 || run.distance>stop ||
      !input.brake || run.speed>.5 || run.wreck || run.recovery || stationStatus(run,stop)) {
    run.stopping = 0
    return false
  }
  run.stopping += dt
  if (run.stopping<.2) return false
  if (!run.playtest) {
    run.signal -= repairCost
    run.serviced.add(run.completedDistance+stop)
  }
  run.service = {stop,age:0,hp:run.health,fuel:run.nitro}
  run.parkedAt = stop
  physics.detachPlayer(run)
  run.stopping = run.speed = run.drift = run.wheel = run.hit = run.stagger = 0
  run.boosting = run.throttle = run.burnout = run.sliding = run.braking = false
  run.charge.oil = run.charge.smoke = 0
  return true
}

export function advance(run, input, dt, physics) {
  if (run.phase !== 'running') return
  if (serviceStep(run,input,dt,physics)) return
  run.exitGrace = Math.max(0,run.exitGrace-dt)
  const { steer, gas, brake } = input
  run.time += dt
  run.hit = Math.max(0, run.hit - dt)
  if (run.recovery) {
    run.recovery = Math.max(0,run.recovery-dt)
    if (!run.recovery) run.health = maxHealth
  }
  run.flash = Math.max(0, run.flash - dt)
  if (!run.playtest) run.signal -= dt
  const edge = halfWidth(run.distance)
  const shoulder = Math.abs(run.x)>edge-1
  if (!input.nitro && run.nitro>=.2) run.depleted = false
  run.boosting = !!input.nitro && !run.depleted && !brake && !shoulder && !run.wreck && !run.stagger
  run.nitro = Math.min(1,Math.max(0,run.nitro+dt*(run.boosting ? -1/3 : 1/6)))
  if (!run.nitro) run.depleted = true
  const limit = shoulder ? 21 : run.boosting ? 108 : gas ? (run.boat ? 85 : roadSpeed) : 31
  run.tireSlip = Math.max(0,run.tireSlip-dt)
  run.slip = run.boat ? 0 : envelope(run.slip,Math.max(tireContact(run),Math.min(1,run.tireSlip*2)),.035,.23,dt)
  run.speed = brake ? Math.max(0, run.speed - 44*(1-.53*run.slip) * dt)
    : Math.max(run.speed - 23 * dt, Math.min(limit, run.speed + (run.boosting ? 66 : gas ? 40-14*run.speed/roadSpeed : 19.4) * dt))
  run.throttle = (gas || run.boosting) && !brake && !run.wreck
  const cruise = Math.min(1,run.speed/roadSpeed)
  const boost = run.boosting && !run.depleted ? 1 : 0
  const rise = run.boat ? 0 : .074*cruise+.098*boost
  run.view = viewBounds(run.view.top,envelope(run.view.rise,rise,.34,.52,dt))
  run.burnout = run.throttle && !run.boat && run.speed < 21
  run.braking = brake
  run.sliding = !run.boat && !run.wreck && run.speed>24 &&
    ((brake && steer !== 0) || Math.abs(run.drift)>13)
  run.stagger = Math.max(0, run.stagger-dt)
  if (run.boat) {
    run.wheel = 0
    run.drift += (steer*Math.min(17,run.speed*.7)-run.drift)*(1-Math.exp(-4*dt))
  } else {
    run.wheel = approach(run.wheel,run.wreck ? 0 : steer,dt*(steer ? 10 : 15))
  }
  if (run.wreck) input = { ...input, fire: false, smoke: false, oil: false }
  encounters(run, input, dt)
  feedback(run,dt)
  rivals(run, input, dt)
  const cars = []
  if (run.heavy) cars.push(run.heavy)
  if (run.pursuit) cars.push(run.pursuit)
  for (const car of run.traffic) {
    if (run.playtest) {
      // Recycle only outside both the visible window and the active Jolt bodies.
      const behind = Math.max(100,run.view.ahead+20)
      const span = Math.max(1980,behind*3)
      if (car.distance<run.distance-behind || car.distance>run.distance+span-behind) {
        car.distance += car.distance<run.distance ? span : -span
        car.paint = undefined
        car.hits = 0
        car.hitAt = undefined
      }
    }
    const lane = car.kind === 'bike' ? 5 * Math.sin(car.distance * .032) : car.lane * halfWidth(car.distance)/11.5
    followRoad(car,lane,dt)
    if (Math.abs(car.distance-run.distance) > Math.max(65,run.view.ahead+8)) {
      car.distance += car.speed * dt
      car.x += car.steer * dt
      car.touching = false
    } else cars.push(car)
  }
  const lateral = run.drift
  const contact = physics.step(run, cars, dt)
  if (run.boat) {
    run.x = Math.max(-edge, Math.min(edge, run.x + run.drift * dt))
    run.distance += run.speed * dt
  } else {
    if (contact && !contact.retreat && !run.hit && !run.exitGrace) {
      if (contact.wreck) impact(run,contact.severity)
      else if (contact === run.heavy) {
        contact.retreat = true
        contact.side = Math.sign(contact.x - run.x) || contact.side
        if (contact.kind==='slicer' && Math.abs(contact.distance-run.distance)<2.8 && Math.abs(contact.x-run.x)>1.6) {
          run.tireSlip = 1.2
          notify(run,'Tires slipping')
        } else if (lateral * contact.side > 6) notify(run, 'Rival knocked aside')
        else {
          run.stagger = .24
          impact(run,contact.severity)
        }
      } else {
        if (contact === run.pursuit) {
          contact.retreat = true
          contact.side = Math.sign(contact.x-run.x) || 1
        }
        impact(run,contact.severity)
      }
    }
  }
  if (run.boat !== onWater(run.distance)) {
    run.boat = !run.boat
    if (run.boat) {
      run.slip = run.tireSlip = 0
      physics.detachPlayer(run)
    }
    notify(run, run.boat ? 'Hull deployed / Avoid boats' : 'Wheels down')
  }
  const touchingBoat = run.boat && craft.find(boat => !run.disabledCraft.has(boat) &&
    Math.abs(run.distance-boat.distance)<4.65 && Math.abs(run.x-craftX(boat,run.time))<1.13+boat.width)
  if (touchingBoat && !run.hit && touchingBoat!==run.touchingBoat) {
    run.events.push({type:'crash',x:(run.x+craftX(touchingBoat,run.time))/2,
      distance:(run.distance+touchingBoat.distance)/2,severity:.55,speed:run.speed,water:true,player:true})
    run.speed *= .45
    impact(run)
  }
  run.touchingBoat = touchingBoat
  if (run.playtest) {
    if (run.distance>=spacing*target+12) loopRoad(run,physics)
  } else if (!run.health) {
    run.phase = 'wrecked'
  } else if (run.signal <= 0) {
    run.signal = 0
    run.phase = 'lost'
  } else if (run.distance >= (run.links + 1) * spacing) {
    run.links++
    run.signal = Math.min(capacity, run.signal + 15)
    notify(run, 'Relay linked')
    if (run.links === target) {
      if (run.stage===stages.length-1) run.phase = 'won'
      else loopRoad(run,physics)
    }
  }
}
