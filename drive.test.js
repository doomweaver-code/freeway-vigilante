import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import initJolt from 'jolt-physics/wasm'
import { createPhysics } from './physics.js'
import { Group, Scene } from 'three'
import { drawDamage } from './fleet.js'
import { wrecks } from './wrecks.js'
import { tireContact, waterLevel } from './puddles.js'
import { capacity, passengerArc, roadSpeed, start, advance as simulate, stationNotice, updateShots } from './drive.js'
import { bend, craft, craftX, elevation, fork, snowCover, stageStride, stations, target, flood, viewBounds, worldX } from './route.js'

test('snow lighting stays continuous through both rebases and only melts on the endless loop',()=>{
  for (const playtest of [true,false]) {
    const distance = playtest ? 48 : 36
    const before = snowCover({playtest,stage:1,distance:stageStride+distance})
    assert.ok(before>0 && before<1)
    assert.equal(before,snowCover({playtest,stage:2,distance}))
    const finish = snowCover({playtest,stage:2,distance:stageStride+distance})
    assert.equal(finish,playtest ? 1-before : 1)
    if (playtest) assert.equal(finish,snowCover({playtest,stage:0,distance,completedDistance:3*stageStride}))
    assert.equal(snowCover({playtest,stage:0,distance:0}),0)
  }
})

const physics = createPhysics(await initJolt())
beforeEach(physics.reset)
after(physics.dispose)
const advance = (run, input, dt) => simulate(run, input, dt, physics)

test('half-health damage animates, thickens and clears on repair or wreck',()=>{
  const run = start()
  const body = new Group()
  body.name = 'Courier'
  run.health = 11
  drawDamage(body,run,run)
  assert.equal(body.children.length,0)
  run.health = 10
  drawDamage(body,run,run)
  const parts = body.children[0]
  const hinges = parts.children.filter(child=>child.isGroup)
  const smoke = ()=>parts.children.filter(child=>child.visible && child.material?.transparent).length
  const light = smoke()
  assert.ok(light>0 && hinges.length===2)
  const turn = (yaw,frames=18)=>{
    run.yaw = yaw
    for (let i=0;i<frames;i++) {
      run.time += 1/30
      drawDamage(body,run,run)
      assert.ok(!hinges[0].rotation.y || !hinges[1].rotation.y)
    }
    return hinges.map(hinge=>Math.abs(hinge.rotation.y))
  }
  assert.deepEqual(turn(0),[0,0])
  const [left,right] = turn(-.25)
  assert.ok(left>.7 && !right)
  const [closing] = turn(.25,1)
  assert.ok(closing>0 && closing<left)
  const [closed,open] = turn(.25)
  assert.ok(!closed && open>.7)
  assert.deepEqual(turn(0),[0,0])
  run.health = 2
  assert.ok(turn(-.25)[0]>left)
  assert.ok(smoke()>light)
  run.wreck = {}
  drawDamage(body,run,run)
  assert.ok(!parts.visible)
  run.wreck = null
  drawDamage(body,run,run)
  assert.ok(parts.visible)
  assert.equal(Math.abs(hinges[0].rotation.y),0)
  run.health = 20
  drawDamage(body,run,run)
  assert.ok(!parts.visible)
})

test('damaged NPC doors follow their own turn rather than the courier',()=>{
  const run = start(true)
  run.yaw = -.25
  const car = {kind:'civilian',hits:2,yaw:.22,speed:30}
  const body = new Group()
  body.name = 'Pickup'
  for (let i=0;i<30;i++) {
    run.time += 1/60
    drawDamage(body,car,run)
  }
  const [left,right] = body.children[0].children.filter(child=>child.isGroup)
  assert.ok(!left.rotation.y && right.rotation.y>.7)
  drawDamage(body,{...car,yaw:0},run)
  assert.ok(!left.rotation.y && !right.rotation.y)
})

test('vehicle-specific damage follows tracer tiers without transferring to reused bodies',()=>{
  const run = start(true)
  for (const [name,kind,hits] of [['Pickup','civilian',2],['Estate','civilian',2],['Bruiser','heavy',3],
    ['Patrol','patrol',2],['Rowboat',null,2],['Riptide',null,2],['Kestrel',null,3]]) {
    const body = new Group()
    body.name = name
    drawDamage(body,{kind,hits:hits-1},run)
    assert.equal(body.children.length,0,name)
    drawDamage(body,{kind,hits},run)
    const parts = body.children[0]
    assert.ok(parts.visible,name)
    assert.equal(parts.children.some(child=>child.isGroup),!!kind,name)
    drawDamage(body,{},run)
    assert.ok(!parts.visible,name)
  }
  for (const [name,kind] of [['Rider','bike'],['Kayak',null]]) {
    const body = new Group()
    body.name = name
    drawDamage(body,{kind,hits:1},run)
    assert.equal(body.children.length,0)
  }
})

test('deployed smoke stays on the road after steering away and clears after emission stops',()=>{
  for (const free of [true,false]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{speed:24,traffic:[]})
    advance(r,{steer:1,smoke:true},1/90)
    const first = r.feedback.clouds[0]
    const origin = {...first}
    for (let i=0;i<280;i++) advance(r,{steer:i<25 ? 1 : 0,brake:true},1/90)
    assert.ok(!r.cloud && r.feedback.clouds.includes(first))
    assert.ok(r.x>1 && r.distance>5)
    assert.deepEqual(first,origin)
    for (let i=0;i<315;i++) advance(r,{steer:0,brake:true},1/90)
    assert.equal(r.feedback.clouds.length,0)
  }
})

test('charge waits for release, boosts both gadgets and fades consistently across frame rates', () => {
  const levels = []
  for (const hz of [60,120]) {
    physics.reset()
    const run = start()
    run.traffic = []
    const step = input => advance(run,{steer:0,brake:true,...input},1/hz)
    for (let i=0;i<hz*2;i++) step({charging:{smoke:true,oil:true}})
    assert.ok(!run.cloud && !run.slick && !run.oilTrail.length)
    step({oil:true,smoke:true,fire:true})
    assert.ok(run.cloud===5 && run.slick.end===40 && run.oilTrail[0].width>1)
    const first = {...run.feedback}
    let peak = first.flash
    for (let i=1;i<hz;i++) {
      step({fire:true})
      peak = Math.max(peak,run.feedback.flash)
    }
    assert.ok(peak>first.flash && peak<=1)
    assert.ok(run.feedback.smoke>first.smoke && run.feedback.oil>first.oil)
    for (let i=0;i<hz*4.25;i++) step()
    levels.push(run.feedback.smoke)
    assert.ok(run.feedback.smoke>.4 && run.feedback.smoke<.9)
    step({oil:true,smoke:true})
    assert.ok(run.cloud===3 && run.slick.end===16)
    for (let i=0;i<hz*6;i++) step()
    assert.ok(run.feedback.smoke<.005 && run.feedback.flash<.005 && !run.oilTrail.length)
  }
  assert.ok(Math.abs(levels[0]-levels[1])<.02)
})

test('nitro changes travel, runs out and recharges in either mode',()=>{
  for (const free of [false,true]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{traffic:[],nextChase:Infinity,ambush:6,speed:roadSpeed})
    for (let i=0;i<180;i++) advance(r,{gas:true,steer:0,nitro:true},1/90)
    assert.ok(r.distance>200 && r.speed>100 && r.nitro<.35)
    for (let i=0;i<100;i++) advance(r,{gas:true,steer:0,nitro:true},1/90)
    assert.ok(r.depleted && !r.boosting)
    for (let i=0;i<550;i++) advance(r,{steer:0,brake:true},1/90)
    assert.ok(r.nitro===1 && !r.depleted)
  }
})

test('X ignores traffic, breaks a helicopter attack and preserves twin shots',()=>{
  const r = start()
  advance(r,{steer:0,missile:true},1/90)
  assert.ok(!r.seeker && !r.reload && r.message.includes('No target'))
  physics.reset()
  Object.assign(r,{distance:690,links:1,time:2,approachAt:0,beam:0,traffic:[],ambush:6,nextChase:Infinity})
  for (let i=0;i<35;i++) advance(r,{steer:0,missile:i===1,fire:true},1/90)
  assert.ok(r.helicopter && r.seeker.x>8 && !r.departure)
  for (let i=0;i<50;i++) advance(r,{steer:0,fire:true},1/90)
  assert.ok(!r.attack && !r.helicopter && r.departure && r.reload && r.shots.length>=4)
})

test('boat X sweeps wide and only drives Riptide off on arrival',()=>{
  const r = start(true)
  const racer = {x:0,distance:1460}
  Object.assign(r,{distance:1470,boat:true,racer,raced:true,traffic:[],nextChase:Infinity,ambush:6})
  for (let i=0;i<40;i++) advance(r,{steer:0,brake:true,missile:i===0},.01)
  assert.ok(Math.abs(r.seeker.x)>10 && r.seeker.gap>5)
  for (let i=0;i<49;i++) advance(r,{steer:0,brake:true},.01)
  assert.ok(!racer.retiring && r.seeker.gap<0 && Math.abs(r.seeker.x)<1)
  advance(r,{steer:0,brake:true},.01)
  assert.ok(!r.seeker && racer.retiring && r.events.some(e=>e.type==='crash' && e.water))
})

test('boost raises the courier smoothly and braking restores the original bounds',()=>{
  const r = start(true)
  Object.assign(r,{traffic:[],ambush:6,nextChase:Infinity})
  const rest = r.view.forward
  for (let i=0;i<120;i++) advance(r,{steer:0,gas:true},1/90)
  const cruise = r.view.forward
  for (let i=0;i<120;i++) advance(r,{steer:0,gas:true,nitro:true},1/90)
  const boosted = r.view.forward
  assert.ok(rest>cruise && cruise>boosted && boosted>32)
  assert.equal(r.view.ahead,boosted+12)
  assert.equal(r.view.behind,55-boosted+9)
  advance(r,{steer:0,brake:true},1/90)
  assert.ok(r.view.forward>boosted && r.view.forward<cruise)
  for (let i=0;i<360;i++) advance(r,{steer:0,brake:true},1/90)
  assert.ok(rest-r.view.forward<.1)
})

test('spikes slow only pursuing rivals, recharge, and lock on water',()=>{
  for (const free of [false,true]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{traffic:[],ambush:6,nextChase:Infinity,speed:60,pursuit:{kind:'patrol',x:0,distance:-5.7}})
    advance(r,{steer:0,gas:true,spikes:true},1/90)
    assert.ok(r.pursuit.slowUntil && r.pursuit.speed<35 && !r.pursuit.defeat && !r.hit)
    advance(r,{steer:0,spikes:true},1/90)
    assert.ok(!r.mat)
    for (let i=0;i<460;i++) advance(r,{steer:0,gas:true},1/90)
    advance(r,{steer:0,spikes:true},1/90)
    assert.ok(r.mat && r.mat.distance<r.distance)
    physics.reset()
    const fresh = start(free)
    Object.assign(fresh,{boat:true,distance:1420,links:2})
    advance(fresh,{steer:0,spikes:true},1/90)
    assert.ok(!fresh.mat && !fresh.spikes)
  }
})

test('health persists through conversion; sustained contact costs once and zero health ends only standard play',()=>{
  for (const free of [false,true]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{health:7,links:2,distance:1399.9,speed:80,traffic:[],ambush:6,nextChase:Infinity})
    advance(r,{gas:true,steer:0},1/90)
    assert.ok(r.boat && r.health===7)
    Object.assign(r,{distance:craft[0].distance,x:craft[0].x,speed:0,raced:true})
    for (let i=0;i<180;i++) advance(r,{brake:true,steer:0},1/90)
    assert.equal(r.health,5)
    Object.assign(r,{distance:craft[1].distance,x:craft[1].x,health:1})
    advance(r,{brake:true,steer:0},1/90)
    assert.equal(r.health,0)
    for (let i=0;i<100;i++) advance(r,{brake:true,steer:0},1/90)
    assert.equal(r.phase,free?'running':'wrecked')
    assert.equal(r.health,free?start().health:0)
  }
})

test('nearby impacts share capped light, decay by elapsed time and reset immediately', () => {
  const scene = new Scene()
  const fx = wrecks(scene,{play(){},stopAll(){}},null)
  const run = start()
  const hit = {x:2,distance:12,speed:20,severity:.6}
  fx.burst(hit,0)
  const light = scene.children.find(obj=>obj.isPointLight && obj.intensity>0)
  const first = light.intensity
  fx.draw(run,.05)
  assert.ok(light.intensity<first)
  fx.burst(hit,.05)
  assert.ok(light.intensity>first)
  for (let i=0;i<8;i++) fx.burst(hit,.05)
  const cap = light.intensity
  fx.burst(hit,.05)
  assert.equal(light.intensity,cap)
  fx.draw(run,.4)
  assert.ok(light.intensity>0 && light.intensity<first)
  fx.reset()
  assert.equal(light.intensity,0)
})

test('light contacts create a compact textured flash and fade before the wreck cloud',()=>{
  const scene = new Scene()
  const fx = wrecks(scene,{play(){},stopAll(){}},null)
  const run = start()
  const event = {x:0,distance:8,speed:0,severity:.08}
  assert.equal(fx.burst(event,0),false)
  fx.draw(run,.05)
  const visible = ()=>scene.children.filter(o=>o.visible && o.isMesh && o.material.map)
  const flash = visible()
  assert.ok(flash.length && flash.every(o=>o.material.color.r>o.material.color.b))
  const size = flash[0].scale.x
  assert.equal(fx.burst({...event,wreck:true},.05),true)
  fx.draw(run,.05)
  assert.ok(visible().some(o=>o.scale.x>size*2))
  fx.draw(run,.42)
  assert.ok(flash.every(o=>!o.visible) && visible().length)
})

test('overlapping blast cores follow their own clouds and go dark as smoke turns gray',()=>{
  const scene = new Scene()
  const fx = wrecks(scene,{play(){},stopAll(){}},null)
  const run = start()
  for (const x of [-3,3]) fx.burst({x,distance:8,speed:50,severity:x<0?.85:1},0)
  const lamps = scene.children.filter(o=>o.isPointLight && o.intensity)
  assert.equal(lamps.length,2)
  assert.ok(lamps.find(l=>l.position.x<0).intensity<lamps.find(l=>l.position.x>0).intensity)
  const yellow = lamps[0].color.g
  fx.draw(run,.2)
  assert.ok(lamps.every(l=>l.position.z < -16 && l.color.g<yellow && l.intensity>0))
  fx.draw(run,.36)
  assert.ok(lamps.every(l=>!l.intensity))
  fx.reset()
  assert.ok(!scene.children.some(o=>o.isMesh && o.material.transparent && o.visible))
})

test('braking to a stop loses signal and ends the run', () => {
  const run = start()
  for (let i = 0; i < (capacity+1)*60; i++) advance(run, { steer: 0, brake: true }, 1/60)
  assert.equal(run.phase, 'lost')
  assert.equal(run.distance, 0)
})

test('free drive keeps encounters and impacts without draining signal or requiring a relay', () => {
  const run = start(true)
  Object.assign(run,{distance:690,time:2,approachAt:0,beam:0,traffic:[],
    heavy:{kind:'heavy',distance:691,x:0,speed:0,side:1,hits:0}})
  advance(run,{steer:0,brake:true},1/90)
  assert.ok(run.tracked && run.hit)
  for (let i=0;i<1350;i++) advance(run,{steer:0,brake:true},1/60)
  assert.equal(run.phase,'running')
  assert.equal(run.signal,capacity)
  assert.equal(run.links,0)
})

test('free drive loops past the finish with continuous motion, traffic and equipment', () => {
  const run = start(true)
  const car = {kind:'civilian',lane:5,x:5,speed:roadSpeed,distance:3317}
  Object.assign(run,{distance:3299,speed:roadSpeed,traffic:[car],nextChase:3600,ambush:6})
  for (let i=0;i<90;i++) {
    const before = run.completedDistance+run.distance
    advance(run,{gas:true,steer:0,fire:true,oil:true},1/90)
    assert.ok(Math.abs(run.completedDistance+run.distance-before-roadSpeed/90)<.002)
    assert.ok(Math.abs(car.distance-run.distance-18)<.01)
    assert.ok(run.shots.every(shot=>shot.distance>run.distance))
    if (i===16) assert.ok(run.oilTrail.some(drop=>Math.abs(drop.distance-run.distance)<10))
  }
  assert.ok(run.completedDistance>0 && run.oil>0 && run.phase==='running')
  assert.equal(run.links,0)
})

test('launch spins the tires, reaches 180 mph within 2.5 seconds and releases the skid', () => {
  const run = start()
  Object.assign(run,{traffic:[],ambush:6,nextChase:Infinity})
  for (let i=0;i<225;i++) {
    advance(run,{steer:0,gas:true},1/90)
    if (i===25) assert.ok(run.burnout)
  }
  assert.ok(!run.burnout && Math.round(run.speed*2.237)===180)
  for (let i=0;i<18;i++) advance(run,{steer:1,brake:true},1/90)
  assert.ok(run.sliding && run.drift>7 && run.speed<roadSpeed)
  for (let i=0;i<50;i++) advance(run,{steer:0,gas:true},1/90)
  assert.ok(!run.sliding && Math.abs(run.drift)<1)
})

test('road steering curves more tightly at low speed, unwinds and cannot pivot at rest',()=>{
  for (const speed of [0,10,roadSpeed,108]) {
    physics.reset()
    const r = start()
    Object.assign(r,{speed,traffic:[],ambush:6,nextChase:Infinity})
    const step = steer=>advance(r,{steer,gas:speed>20,brake:!speed,nitro:speed>90},1/90)
    for (let i=0;i<23;i++) step(1)
    if (!speed) {
      assert.ok(!r.x && !r.yaw && !r.drift)
      continue
    }
    assert.ok(speed===10 ? r.yaw>.4 : r.yaw<.25 && r.yaw>.13)
    assert.ok(Math.abs(Math.atan2(r.drift,r.vz)-r.yaw)<.1)
    for (let i=0;i<32;i++) step(-1)
    assert.ok(r.yaw<0 && r.drift<0)
    for (let i=0;i<50;i++) step(0)
    assert.ok(Math.abs(r.drift)<.1 && Math.abs(r.yaw)<.01)
  }
})

test('the first puddle wets tires at its fuller sides but not beyond the rounded ends',()=>{
  const run = {time:76,distance:10.45}
  assert.equal(tireContact({...run,x:4.16}),1)
  assert.equal(tireContact({...run,x:4.6}),0)
  assert.equal(tireContact({...run,x:1.16,distance:5.7}),0)
})

test('tire footprints reduce braking and lateral grip only in visible puddles, then recover',()=>{
  for (const free of [false,true]) {
    const outcomes = []
    for (const time of [0,76]) {
      physics.reset()
      const r = start(free)
      Object.assign(r,{time,speed:30,distance:8,traffic:[],ambush:6,nextChase:Infinity})
      assert.equal(tireContact({...r,x:7}),0)
      assert.equal(tireContact({...r,boat:true}),0)
      for (let i=0;i<15;i++) advance(r,{steer:1,brake:true},1/90)
      outcomes.push({speed:r.speed,drift:r.drift,slip:r.slip})
      for (let i=0;i<100;i++) advance(r,{steer:0},1/90)
      assert.ok(r.slip<.05)
    }
    const [dry,wet] = outcomes
    assert.ok(!dry.slip && wet.slip>.9 && wet.speed>dry.speed+2 && wet.drift<dry.drift*.5)
  }
  assert.ok(waterLevel(106)>waterLevel(115) && waterLevel(122)===0)
})

test('one impact penalizes signal once while vehicles overlap', () => {
  const run = start()
  run.traffic[0].x = run.traffic[0].distance = 0
  const initial = run.signal
  for (let i = 0; i < 6; i++) advance(run, { steer: 0, gas: true }, 1/60)
  assert.ok(Math.abs(run.signal - (initial - 1.1)) < .001)
})

test('a gentle sustained bumper contact emits one scrape and no heavy crash',()=>{
  const r = start(true)
  const car = {kind:'civilian',x:0,lane:0,speed:28,distance:4.58}
  Object.assign(r,{speed:30,traffic:[car]})
  for (let i=0;i<8;i++) advance(r,{steer:0},1/90)
  assert.ok(car.touching)
  assert.deepEqual(r.events.map(e=>e.type),['scrape'])
})

test('Jolt transfers lateral momentum on a sideswipe and removes all bodies on restart', () => {
  const run = start()
  run.speed = 17
  const car = { kind: 'civilian', x: 2.4, lane: 2.4, distance: 0, speed: 17 }
  run.traffic = [car]
  let before
  for (let i = 0; i < 20 && !run.hit; i++) {
    before = run.drift
    advance(run, { steer: 1, gas: true }, 1/90)
  }
  assert.ok(car.touching && run.hit)
  assert.ok(!car.wreck && !run.wreck)
  assert.ok(run.drift < before && car.x > car.lane)
  assert.equal(physics.count(), 2)
  physics.reset()
  assert.equal(physics.count(), 0)
  const next = start()
  advance(next, { steer: 0, gas: true }, 1/90)
  assert.equal(next.drift, 0)
  assert.equal(next.hit, 0)
})

test('a full-speed lane change rolls a wreck, lands and restores control', () => {
  const run = start()
  let up = 1, peak = 0, landed = false
  for (let i=0; i<720; i++) {
    const steer = landed && !run.wreck && run.x < -8 ? 1 : i>=214 && i<232 ? -1 : 0
    advance(run, { gas: true, steer }, 1/90)
    if (run.wreck) {
      const [x,,z] = run.wreck.rotation
      up = Math.min(up, 1-2*(x*x+z*z))
      peak = Math.max(peak, run.wreck.height)
      if (peak > 2 && run.wreck.height < 1.15) landed = true
    }
  }
  assert.ok(up < 0 && landed)
  assert.ok(!run.wreck && run.speed > 45)
  physics.reset()
  assert.equal(physics.count(), 0)
})

test('traffic leaves standard equipment recharge unchanged in both modes', () => {
  for (const free of [false,true]) {
    physics.reset()
    const run = start(free)
    for (let i=0;i<150;i++) advance(run,{steer:0,gas:true},1/60)
    assert.ok(run.traffic.every(car=>['bike','civilian'].includes(car.kind)))
    advance(run,{steer:0,oil:true,smoke:true},1/60)
    assert.equal(run.oil,3)
    assert.equal(run.smoke,4.5)
  }
})

test('offset impacts rotate the courier, transfer momentum to a second car and recover', () => {
  function crash(offset) {
    physics.reset()
    const run = start()
    run.x = offset
    run.speed = 60
    run.traffic = [7, 14].map(distance => ({ kind: 'civilian', lane: 0, x: 0, distance, speed: 30 }))
    let yaw = 0
    for (let i=0; i<70; i++) {
      advance(run, { steer: 0, gas: false }, 1/90)
      yaw = Math.max(yaw, Math.abs(run.yaw))
    }
    assert.ok(run.events.some(event => event.player && event.severity > .6))
    assert.ok(run.events.some(event => !event.player))
    assert.ok(run.traffic[1].distance > 14 + 30*70/90 + 1)
    assert.ok(run.signal > 11)
    for (let i=0; i<120; i++) advance(run, { steer: 0, brake: true }, 1/90)
    assert.ok(Math.abs(run.yaw) < .1)
    return yaw
  }
  assert.ok(crash(1.25) > crash(0) + .25)
})

test('both shots move ahead of the coupe and boat at speed and hit a marked target', () => {
  for (const boat of [false,true]) {
    physics.reset()
    const run = start()
    Object.assign(run, { boat, distance: boat ? flood[0]+20 : 0, speed: boat ? 85 : roadSpeed, traffic: [] })
    const input = { steer: 0, gas: true, fire: true }
    advance(run,input,1/90)
    assert.equal(run.shots.length,2)
    const [left,right] = run.shots
    assert.ok(left.x < run.x && right.x > run.x)
    const gap = left.distance-run.distance
    assert.ok(gap > 3 && right.distance === left.distance)
    assert.equal(run.events.filter(event => event.type === 'shot').length,1)
    advance(run,input,1/90)
    assert.ok(run.shots.every(shot => shot.distance-run.distance > gap))
    // The flooded leg normally has no road rivals. Exercise the same hit resolver.
    run.heavy = { x: 0, distance: run.distance+18, hits: 0, speed: 48 }
    for (let i=0;i<18;i++) {
      updateShots(run,false,1/90)
      run.distance += run.speed/90
      run.heavy.distance += run.heavy.speed/90
    }
    assert.equal(run.heavy.hits,2)
    assert.equal(run.shots.length,0)
  }
})

test('holding fire from launch hits the first natural rival only once it is visible',()=>{
  for (const free of [true,false]) {
    physics.reset()
    const run = start(free)
    let partial = false
    for (let i=0;i<400 && !run.heavy?.wreck;i++) {
      advance(run,{gas:true,steer:0,fire:true},1/90)
      if (!run.heavy?.hits) continue
      assert.ok(run.heavy.distance-run.distance<27.5*1.36)
      partial ||= run.message.startsWith('Rival hit')
    }
    assert.ok(partial && run.heavy.wreck.burning)
    assert.equal(run.heavy.hits,6)
  }
})

test('a steered volley sweeps through the closest rival even across a long frame',()=>{
  for (const kind of ['heavy','slicer','limo','spider','patrol']) {
    const r = start()
    const rival = {kind,x:5,distance:20,speed:0,hits:0}
    Object.assign(r,{speed:108,yaw:Math.atan(.25),heavy:kind==='patrol' ? null : rival,
      pursuit:kind==='patrol' ? rival : {kind:'patrol',x:7,distance:28,speed:0}})
    updateShots(r,true,.1)
    assert.equal(rival.hits,2)
    assert.ok(!rival.defeat && !r.pursuit.defeat)
  }
})

test('forward fire stays on its deck and cannot hit a rival behind or across the fork',()=>{
  for (const side of [-1,1]) {
    const r = start()
    Object.assign(r,{x:side*3,distance:2400,speed:108,yaw:Math.atan(-side*.3),
      heavy:{x:-side*3,distance:2420,speed:0,hits:0},pursuit:{x:r.x,distance:2399,speed:0}})
    updateShots(r,true,.1)
    assert.equal(r.heavy.hits,0)
    assert.ok(!r.pursuit.defeat)
    assert.equal(r.shots.length,0)
  }
})

test('continuous forward fire disables a civilian and then the marked rival', () => {
  const run = start()
  const civilian = run.traffic[0]
  civilian.lane = civilian.x = 0
  civilian.distance = 10
  civilian.speed = 62
  for (let i=0;i<40 && !civilian.wreck;i++) advance(run,{gas:true,steer:0,fire:true},1/90)
  assert.ok(civilian.wreck && !civilian.wreck.burning)
  for (let i = 0; i < 420 && !run.heavy?.wreck; i++) advance(run, { gas: true, steer: 0, fire: true }, 1/90)
  for (let i=0;i<12;i++) advance(run,{gas:true,steer:0,fire:true},1/90)
  assert.equal(run.heavy.hits, 6)
  assert.ok(run.heavy.wreck.burning && run.heavy.wreck.height > 1)
  assert.equal(run.events.filter(event => event.type === 'crash' && event.severity === 1).length,1)
  assert.ok(run.shots.length > 1)
  assert.equal(run.hit, 0)
})

test('each tracer stops at the nearest visible footprint regardless of traffic order',()=>{
  for (const free of [true,false]) {
    const run = start(free)
    const bike = {kind:'bike',x:.76,distance:9,speed:0}
    const car = {kind:'civilian',x:0,distance:14,speed:0}
    const heavy = {kind:'heavy',x:0,distance:18,hits:0,speed:0}
    Object.assign(run,{traffic:[car,bike],heavy,speed:108})
    updateShots(run,true,.1)
    assert.ok(bike.defeat && !car.defeat)
    assert.equal(car.hits,1)
    assert.equal(heavy.hits,0)
    assert.equal(run.signal,capacity)
    assert.equal(run.health,20)
  }
})

test('viewport padding, narrow camera edges and separated shore roads exclude contacts',()=>{
  for (const [distance,x,d] of [[0,0,39],[0,14,20],[1500,-27,1520]]) {
    const run = start(true)
    const car = {kind:'civilian',x,distance:d,speed:0}
    Object.assign(run,{distance,viewWidth:distance ? 49 : 13,traffic:[car],
      shots:[{x,distance:d-4,angle:0}]})
    updateShots(run,false,.08)
    assert.ok(!car.hits)
  }
})

test('recycled Free Drive traffic does not inherit damage or a flash',()=>{
  const r = start(true)
  const car = r.traffic[0]
  Object.assign(car,{distance:-110,hits:2,hitAt:0})
  advance(r,{steer:0},1/90)
  assert.ok(car.distance>r.view.ahead)
  assert.equal(car.hits,0)
  assert.equal(car.hitAt,undefined)
})

test('traffic and road rivals react to each hit and wreck only on the final tracer',()=>{
  for (const free of [true,false]) for (const [kind,limit] of [
    ['bike',1],['Hatch',3],['Estate',3],['Saloon',3],['Roadster',3],['Landau',3],['Sunbird',3],
    ['Pickup',4],['Camper',4],['Panel',4],['patrol',4],['spider',4],['slicer',5],['limo',5],['heavy',6]
  ]) {
    const r = start(free)
    const car = r.traffic.find(c=>c.model===kind || c.kind===kind) ?? {kind}
    Object.assign(car,{distance:12,x:0,speed:0})
    r.traffic = []
    if (kind==='patrol') r.pursuit = car
    else if (car.model || kind==='bike') r.traffic = [car]
    else r.heavy = car
    for (let i=1;i<=limit;i++) {
      r.time += .12
      r.shots = [{x:0,distance:7,angle:0}]
      updateShots(r,false,.06)
      assert.equal(car.hits,i,kind)
      assert.equal(!!car.defeat,i===limit,kind)
      if (i<limit) {
        assert.equal(car.hitAt,r.time)
        assert.ok(r.message.endsWith(`${i} of ${limit}`))
        assert.equal(r.events.at(-1).wreck,false)
      }
    }
    assert.equal(r.health,20)
    assert.ok(start(free).traffic.every(c=>!c.hits))
  }
})

test('disabled rowboats and kayaks stop blocking the courier and reset per run',()=>{
  for (const free of [true,false]) for (const boat of craft.slice(0,2)) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{boat:true,distance:boat.distance-10,x:craftX(boat,0),speed:85,
      raced:true,traffic:[],links:2})
    const limit = boat.model==='Kayak' ? 1 : 3
    for (let hit=1;hit<=limit;hit++) {
      r.shots = [{x:craftX(boat,0),distance:boat.distance-3,angle:0}]
      updateShots(r,false,.02)
      assert.equal(r.disabledCraft.has(boat),hit===limit)
      if (hit<limit) assert.equal(r.craftDamage.get(boat).hitAt,r.time)
    }
    assert.ok(r.disabledCraft.has(boat) && r.events.some(e=>e.water))
    for (let i=0;i<15;i++) advance(r,{gas:true,steer:0},1/90)
    assert.equal(r.health,20)
    assert.equal(start(free).craftDamage.size,0)
  }
})

test('forward contacts clear a passing Riptide and cancel helicopter tracking',()=>{
  for (const free of [true,false]) {
    const r = start(free)
    Object.assign(r,{distance:700,time:2,approachAt:0,tracked:true,helicopter:true,attack:{kind:'lob'}})
    for (let hit=1;hit<=5;hit++) {
      r.shots = [{x:-14.36,distance:705,angle:0}]
      updateShots(r,false,.1)
      assert.equal(r.airDamage.hits,hit)
      if (hit<5) assert.ok(r.tracked && r.attack && r.airDamage.hitAt===r.time)
    }
    assert.ok(!r.tracked && !r.helicopter && !r.attack && r.departure===2)
    Object.assign(r,{boat:true,distance:1500,speed:80,racer:{x:0,distance:1509,speed:120,passing:true}})
    updateShots(r,true,.1)
    assert.ok(!r.racer.retiring && r.racer.hits===2 && r.racer.hitAt===undefined)
    assert.equal(r.message,'Helicopter driven off')
    assert.ok(r.events.some(e=>e.water && e.severity===.23))
    updateShots(r,true,.13)
    assert.ok(r.racer.retiring && r.racer.hits===4)
    assert.equal(r.message,'Helicopter driven off')
  }
})

test('heavy bumps once and steering recovers, or the player counters with a sideswipe', () => {
  for (const counter of [false, true]) {
    physics.reset()
    const run = start()
    run.traffic = []
    let peak = 0, penalties = 0
    for (let i = 0; i < 460; i++) {
      const before = run.hit
      const steer = counter && i >= 355 && i < 377 ? 1 : 0
      advance(run, { gas: true, steer, oil: !!run.pursuit }, 1/90)
      peak = Math.max(peak, -run.drift)
      if (run.hit > before) penalties++
    }
    assert.ok(run.heavy.retreat && !run.heavy.wreck)
    assert.equal(penalties, counter ? 0 : 1)
    if (counter) assert.ok(run.heavy.x > 5)
    else assert.ok(peak > 5 && Math.abs(run.drift) < 1)
  }
})

test('a patrol collision and a defeated heavy both invert and leave play without repeat damage', () => {
  const run = start()
  run.traffic = []
  run.nextChase = 180
  run.ambush = 6
  const inverted = new Set()
  const burning = new Set()
  for (let i=0;i<900;i++) {
    if (run.pursuit && !run.traffic.length) {
      run.traffic.push({kind:'civilian',lane:0,x:0,distance:run.pursuit.distance+17,speed:40})
    }
    if (i===430) run.ambush = 0
    if (run.heavy) run.ambush = 6
    advance(run,{gas:true,steer:0,fire:true},1/90)
    for (const car of [run.heavy,run.pursuit]) {
      if (!car?.wreck) continue
      assert.ok(car.wreck.burning)
      burning.add(car)
      const [x,,z] = car.wreck.rotation
      if (1-2*(x*x+z*z) < 0) inverted.add(car.kind)
    }
    assert.equal(run.hit,0)
    run.events.length = 0
  }
  assert.deepEqual(inverted,new Set(['heavy','patrol']))
  assert.equal(burning.size,2)
  assert.ok(!run.heavy && !run.pursuit)
  for (const car of burning) assert.equal(car.wreck,null)
  physics.reset()
  assert.equal(physics.count(),0)
})

test('held fire keeps paired volleys through both crossings until they pass the top edge', () => {
  const run = start()
  run.disabledCraft = new Map(craft.map(boat=>[boat,0]))
  run.raced = true
  run.escapedUntil = 2000
  Object.assign(run,{distance:1350,links:2,speed:62,traffic:[],ambush:6,nextChase:Infinity,view:viewBounds(39)})
  let previous = [], volleys = 0, changes = 0
  for (let i=0;i<990;i++) {
    const boat = run.boat
    advance(run,{gas:true,steer:Math.sign(Math.sin(i*.18)),fire:true},1/90)
    if (boat !== run.boat) changes++
    const fresh = run.shots.filter(s=>!previous.includes(s))
    if (fresh.length) {
      assert.equal(fresh.length,2)
      assert.ok(fresh[0].x<fresh[1].x)
      volleys++
    }
    for (const shot of previous) {
      if (!run.shots.includes(shot)) assert.ok(shot.distance-run.distance > 39*1.36)
    }
    assert.ok(run.time-run.firedAt<.13)
    previous = [...run.shots]
  }
  assert.equal(changes,2)
  assert.ok(volleys>=89)
})

test('Solstice covers forward through the passenger-side diagonal in local car space',()=>{
  const car = {x:-.55,distance:-.6}
  const arc = (x,distance)=>passengerArc(car,{x,distance})
  assert.equal(arc(0,8),0)
  assert.equal(arc(8,8),Math.PI/4)
  for (const x of [-.1,8.1]) assert.equal(arc(x,8),null)
  assert.equal(arc(0,-1),null)
  car.yaw = Math.PI/2
  assert.equal(arc(5,1),null)
  assert.ok(arc(5,-3)>0)
})

test('both new rivals enter offscreen, interact and clear without permanent grip loss',()=>{
  for (const free of [false,true]) for (const ambush of [2,4]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{traffic:[],nextChase:Infinity,ambush,speed:roadSpeed,
      distance:ambush===2 ? 1020 : 2640,links:ambush===2 ? 1 : 4})
    advance(r,{steer:0,gas:true},1/90)
    assert.equal(r.heavy.kind,ambush===2 ? 'slicer' : 'spider')
    assert.ok(ambush===2 ? r.heavy.distance-r.distance>38 : r.distance-r.heavy.distance>18)
    let cut = false, fired = false
    for (let i=0;i<385;i++) {
      advance(r,{steer:0,gas:true},1/90)
      if (r.sideShot) fired = true
      if (r.tireSlip && r.slip>.8) cut = true
    }
    assert.equal(cut,ambush===2)
    assert.equal(fired,ambush===4)
    assert.ok(!r.sideShot && !r.tireSlip && r.slip<.05)
  }
})

test('the limousine locks its side shot before firing, so braking dodges it', () => {
  for (const brake of [false,true]) {
    physics.reset()
    const run = start()
    Object.assign(run,{traffic:[],speed:roadSpeed,heavy:{kind:'limo',x:6,distance:1,side:1,speed:roadSpeed,hits:0}})
    advance(run,{steer:0,gas:true},1/90)
    assert.ok(run.heavy.warning>.9)
    let fired = false
    for (let i=0;i<108;i++) {
      advance(run,{steer:0,gas:!brake,brake},1/90)
      if (run.sideShot) {
        assert.ok(run.time>.94)
        fired = true
      }
    }
    assert.ok(fired)
    assert.equal(run.hit>0,!brake)
  }
})

test('oil catches a pursuing car and smoke clears an active spotlight', () => {
  const run = start()
  Object.assign(run, { distance: 690, speed: 62, beam: 0, links: 1, approachAt: 0, time: 2 })
  advance(run, { steer: 0, gas: true }, 1/60)
  assert.ok(run.tracked && run.pursuit)
  for (let i = 0; i < 30; i++) advance(run, { steer: 0, gas: true, oil: true, smoke: true }, 1/60)
  assert.equal(run.tracked, false)
  assert.ok(!run.helicopter && run.departure !== null)
  assert.ok(run.pursuit.wreck.burning && run.pursuit.wreck.height > 1)
  for (let i=0;i<180;i++) advance(run,{steer:0,gas:true},1/60)
  assert.ok(!run.cloud && !run.helicopter && !run.tracked)
})

test('both modes allow a clean dodge or a recoverable hit after an uninterrupted warning', () => {
  for (const playtest of [true,false]) for (const water of [true,false]) for (const dodge of [true,false]) {
    physics.reset()
    const run = start(playtest)
    Object.assign(run,{traffic:[],ambush:6,nextChase:Infinity,distance:water ? 1434 : 690,
      boat:water,links:water ? 2 : 1,speed:water ? 85 : roadSpeed,time:2,approachAt:water ? null : 0})
    let warning = 0, hit = false, entered = false, departed = false
    for (let i=0;i<325;i++) {
      const before = run.attack
      const steer = before && dodge && run.x>-4 ? -1 : 0
      advance(run,{steer,gas:true},1/90)
      if (!entered && run.racer) {
        entered = true
        assert.ok(run.distance-run.racer.distance>run.view.behind-1)
      }
      if (entered && !run.racer) departed = true
      if (!before && run.attack) {
        assert.equal(run.attack.kind,water ? 'missile' : 'lob')
        warning = run.time
      }
      if (before && !run.attack) {
        assert.ok(warning && run.time-warning>=1.24)
        assert.equal(!!run.hit,!dodge)
        assert.equal(run.speed<65,!dodge)
        assert.ok(run.events.some(e=>e.type==='crash' && e.severity===1))
        hit = true
      }
      if (hit && (!water || departed)) break
    }
    assert.ok(hit && (!water || departed))
    if (playtest) assert.equal(run.signal,capacity)
    for (let i=0;i<135;i++) advance(run,{steer:0,gas:true,smoke:true},1/90)
    assert.ok(run.speed>70 && !run.hit)
  }
})

test('smoke cancels a pending lob and sends the aircraft away', () => {
  const run = start()
  Object.assign(run,{distance:690,time:2,links:1,traffic:[],speed:roadSpeed,approachAt:0,beam:0,ambush:6,nextChase:Infinity})
  advance(run,{gas:true,steer:0},1/90)
  assert.equal(run.attack.kind,'lob')
  for (let i=0;i<135;i++) advance(run,{gas:true,steer:0,smoke:i===40},1/90)
  assert.ok(!run.attack && !run.tracked && !run.hit && run.departure!==null)
  assert.equal(run.events.length,0)
})

test('the narrower kayak leaves a clear pass where a rowboat hull makes contact', () => {
  for (const boat of craft.slice(0,2)) {
    physics.reset()
    const run = start()
    Object.assign(run,{boat:true,links:2,distance:boat.distance-1,x:craftX(boat,1/90)+1.9,speed:85})
    advance(run,{steer:0,gas:true},1/90)
    assert.equal(!!run.hit,boat.model==='Rowboat')
  }
})

test('leaving a patrol zone releases the beam before the helicopter exits', () => {
  const run = start()
  Object.assign(run,{distance:979,speed:62,beam:0,links:1,traffic:[],approachAt:0,time:2})
  advance(run,{steer:0,gas:true},1/60)
  assert.ok(run.tracked)
  const signal = run.signal
  advance(run,{steer:0,gas:true},1/60)
  assert.ok(!run.tracked && !run.helicopter && run.departure === run.time)
  assert.ok(Math.abs(signal-run.signal-1/60)<.0001)
  assert.equal(start().departure,null)
})

test('conversion changes steering and disables oil until the exit', () => {
  const run = start()
  Object.assign(run, { distance: flood[0] - .1, speed: 24, links: 2, traffic: [] })
  advance(run, { steer: 0, gas: true }, 1/60)
  assert.ok(run.boat)
  assert.equal(physics.count(), 0)
  advance(run, { steer: 1, gas: true, oil: true }, 1/60)
  assert.equal(run.slick, null)
  const waterDrift = run.drift
  Object.assign(run, { distance: flood[1] - .1, drift: 0 })
  advance(run, { steer: 0, gas: true }, 1/60)
  assert.equal(run.boat, false)
  advance(run, { steer: 1, gas: true, oil: true }, 1/60)
  assert.ok(run.slick && run.yaw>0 && run.drift < waterDrift)
  for (let i=0;i<12;i++) advance(run,{steer:1,gas:true},1/60)
  assert.ok(run.drift>waterDrift)
  assert.ok(physics.count() > 0)
})

test('arrivals clear the live viewport and smoke aborts an approach without enabling tracking', () => {
  for (const top of [27.5,39,44]) {
    physics.reset()
    const run = start()
    Object.assign(run,{distance:540,speed:62,view:viewBounds(top),traffic:[]})
    advance(run,{steer:0,gas:true},1/90)
    assert.ok(run.heavy.distance-run.distance > top*1.36+10)
    assert.ok(run.distance-run.pursuit.distance > top*.64+7)
    assert.ok(run.approachLead > top*1.36+18 && !run.helicopter)
    for (let i=0;i<220;i++) {
      advance(run,{steer:0,gas:true,smoke:i===35},1/90)
      assert.ok(!run.tracked && !run.helicopter)
    }
    assert.equal(run.approachAt,null)
  }
})

test('shore traffic stays in Jolt and on the bypass when the courier converts', () => {
  const run = start()
  const car = { kind:'civilian', x:-27, lane:0, distance:flood[0]+4, speed:44 }
  Object.assign(run,{distance:flood[0]-.1,speed:62,links:2,traffic:[car]})
  for (let i=0;i<60;i++) advance(run,{steer:0,gas:true},1/90)
  assert.ok(run.boat && car.distance>flood[0]+30 && car.x < -15)
  assert.equal(physics.count(),1)
})

test('steering selects either road, the median holds and both routes merge before relay four', () => {
  for (const side of [-1,1]) {
    physics.reset()
    const run = start()
    Object.assign(run,{distance:fork[0]-40,speed:roadSpeed,links:3,traffic:[],ambush:6,nextChase:Infinity})
    let peak = 0
    for (let i=0;i<580;i++) {
      const steer = i<28 ? side : (i>=180 && i<220 ? -side : 0)
      advance(run,{steer,gas:true},1/90)
      const d = run.distance
      if (d>fork[0]+20 && d<fork[1]-20) assert.ok(run.x*side>1.8)
      if (d>2400 && d<2490) assert.ok((worldX(run.x,d)-bend(d))*side>0)
      peak = Math.max(peak,elevation(run.x,d))
    }
    assert.equal(peak,side<0 ? 7 : 0)
    assert.equal(elevation(run.x,run.distance),0)
    assert.equal(run.links,4)
    assert.ok(run.speed>=roadSpeed-.01 && !run.hit)
  }
})

test('free drive cycles through the forest and mountains and back to the desert',()=>{
  const run = start(true)
  for (const stage of [1,2,0]) {
    physics.reset()
    Object.assign(run,{distance:3311.9,speed:80,traffic:[],ambush:6,nextChase:Infinity})
    advance(run,{steer:0,gas:true},1/90)
    assert.equal(run.stage,stage)
    assert.equal(run.phase,'running')
    assert.ok(run.distance>48 && run.distance<49)
  }
  assert.equal(run.completedDistance,9792)
})

test('High Spur requires a deliberate stop, freezes the route and bills Signal only once',()=>{
  for (const free of [false,true]) {
    physics.reset()
    const r = start(free)
    Object.assign(r,{x:15,distance:143,health:6,nitro:.2,traffic:[],ambush:6,nextChase:Infinity})
    const brake = {steer:0,brake:true}
    for (let i=0;i<20;i++) advance(r,{steer:0},.01)
    assert.ok(!r.service)
    assert.match(stationNotice(r),free ? /Free/ : /-5s/)
    while (!r.service && r.time<2) {
      const before = r.signal
      advance(r,brake,.01)
      if (r.service) assert.equal(r.signal,before-(free ? 0 : 5))
    }
    assert.ok(r.service)
    const {signal,time,distance} = r
    for (let i=0;i<260;i++) advance(r,{steer:1,gas:true,nitro:true,fire:true},.01)
    assert.ok(r.health>6 && r.health<20 && r.nitro>.2 && !r.shots.length)
    for (let i=0;i<320 && r.service;i++) advance(r,brake,.01)
    assert.ok(!r.service && r.health===20 && r.nitro===1 && r.exitGrace)
    assert.deepEqual([r.signal,r.time,r.distance],[signal,time,distance])
    for (let i=0;i<40;i++) advance(r,brake,.01)
    assert.ok(!r.service)
    physics.reset()
    r.x = 9
    advance(r,brake,.01)
    physics.reset()
    r.x = 15
    for (let i=0;i<30;i++) advance(r,brake,.01)
    assert.equal(!!r.service,free)
  }
})

test('a drive-by and an unaffordable stop do not start repairs',()=>{
  const r = start()
  Object.assign(r,{x:15,distance:136,speed:21,health:3,traffic:[],ambush:6,nextChase:Infinity})
  for (let i=0;i<115;i++) advance(r,{steer:0,gas:true},.01)
  assert.ok(r.distance>156 && !r.service && !r.serviced.size)
  physics.reset()
  Object.assign(r,{distance:145,speed:0,signal:5})
  for (let i=0;i<40;i++) advance(r,{steer:0,brake:true},.01)
  assert.ok(!r.service && r.health===3 && r.signal>4.5)
  assert.match(stationNotice(r),/Need over 5s/)
})

test('Signal refills the clock but carries damage into the next biome',()=>{
  const r = start()
  Object.assign(r,{distance:3299.9,speed:65,links:4,health:7,traffic:[],ambush:6,nextChase:Infinity,signal:4})
  advance(r,{gas:true,steer:0},.01)
  assert.deepEqual([r.stage,r.health,r.signal],[1,7,capacity])
})

test('a driver can link all fifteen relays through traffic using countermeasures', () => {
  const run = start()
  const visited = new Set()
  const repaired = new Set()
  for (let i = 0; i < 14400 && run.phase === 'running'; i++) {
    visited.add(run.stage)
    if (run.service) repaired.add(run.completedDistance+run.service.stop)
    const pit = stations.find(s=>s>=run.distance && s-run.distance<125 && !repaired.has(run.completedDistance+s))
    const ahead = run.traffic.filter(car => car.distance > run.distance - 5 && car.distance < run.distance + 32)
    const lanes = [0, -4, 4].sort((a, b) => Math.abs(a-run.x) - Math.abs(b-run.x))
    const lane = run.boat ? 0 : lanes.find(x => !ahead.some(car => Math.abs(car.x-x) < 2.2)) ?? 0
    const steer = pit ? 1 : Math.sign(lane - run.x - run.drift * .1)
    const brake = pit ? pit-run.distance<11+run.speed**2/88 : run.boat && run.distance < flood[0]+14
    advance(run, { steer, gas: !brake, nitro:!pit && run.speed<78, brake, oil: !!run.pursuit, smoke: run.tracked, fire:true, missile:true }, 1/60)
  }
  assert.equal(repaired.size,stations.length*3)
  assert.equal(run.phase, 'won')
  assert.deepEqual([...visited],[0,1,2])
  assert.equal(run.links, target)
})
