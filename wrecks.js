import * as T from 'three'
import { cloudPuff } from './clouds.js'
import { bend, elevation, forkYaw, grade, halfWidth, heading, worldX } from './route.js'

function foamClusters(capacity,rows) {
  const pixels = new Uint8Array(rows.length*rows[0].length*4)
  for (const [i,pixel] of [...rows.join('')].entries()) {
    if (pixel==='#') pixels.set([255,255,255,255],i*4)
  }
  const map = new T.DataTexture(pixels,rows[0].length,rows.length)
  map.needsUpdate = true
  const foam = new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),capacity)
  foam.frustumCulled = false
  foam.visible = false
  return foam
}

// Recycle a fixed pool, including the tyre tracks, even during pileups.
export function wrecks(scene, particles, sparks) {
  const pool = Array.from({ length: 384 }, () => ({}))
  // Twelve roadside streaks and three attached flame layers per rival.
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), pool.length+18)
  mesh.frustumCulled = false
  const foam = foamClusters(pool.length,[
    '..#......','......#..','....#....','...##..#.','.#.###...',
    '...####..','..###.#..','#..####..','..#.##..#','...###...',
    '.#..#.#..','...##....','......#..','....#....','..#......'
  ])
  const froth = foamClusters(8,[
    '....#....','..#.##...','...####..','..####.#.','..#####..',
    '.###.###.','..######.','########.','.######.#','.##.####.',
    '..#####..','.####.#..','..#.##...','...##....','....#....'
  ])
  scene.add(mesh,froth,foam)
  const obj = new T.Object3D()
  const color = new T.Color()
  const anchor = new T.Vector3()
  const fires = []
  const stages = [0xfff75c,0xff8616,0xee351c,0x968883,0x383344].map(hex=>new T.Color(hex))
  const clouds = Array.from({length:8},()=>({
    age:2,
    puffs:Array.from({length:13},(_,i)=>{
      const puff = cloudPuff(scene,i)
      puff.renderOrder = 3+i
      return puff
    })
  }))
  const rings = Array.from({length:4},()=>{
    const ring = new T.Mesh(new T.RingGeometry(.95,1,32),new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending
    }))
    ring.rotation.x = -Math.PI/2
    ring.visible = false
    scene.add(ring)
    return ring
  })
  const lights = Array.from({length:3}, () => {
    const light = new T.PointLight(0xff7025,0,10)
    scene.add(light)
    return light
  })
  let head = 0
  let lastMark = 0

  // Dense water churn stays against the hull; only the loose spray drifts away.
  function churn(boat,pace,yaw,time,racer) {
    for (const side of [-1,1]) {
      for (const stern of [false,true]) {
        const phase = time*18+side*2.3+(stern ? 4 : 0)
        const spread = stern ? (racer ? .9 : .44) : 1.34
        const back = (stern ? 3.42 : 1.52)+.19*Math.cos(phase)
        const x = boat.x+side*spread*Math.cos(yaw)-back*Math.sin(yaw)
        const d = boat.distance-back*Math.cos(yaw)-side*spread*Math.sin(yaw)
        const size = pace*(1+.1*Math.sin(phase))
        obj.position.set(worldX(x,d),.12,-d)
        obj.rotation.set(0,heading(d)-yaw+side*.15+.09*Math.cos(phase),0)
        obj.scale.set(size*(stern ? 1.12 : 1.36),1,size*(stern ? 2.8 : 3.5))
        obj.updateMatrix()
        froth.setMatrixAt(froth.count,obj.matrix)
        froth.setColorAt(froth.count++,color.setHex(stern ? 0xa3fff2 : 0xe5fff5))
      }
    }
  }

  function burn(body, wreck) {
    anchor.set(.34,.28,wreck.front ? -1.36 : 1.36).applyQuaternion(body.quaternion).add(body.position)
    fires.push({ x:anchor.x, y:Math.max(body.position.y,anchor.y)+1, z:anchor.z, age:wreck.age })
  }

  function emit(type, event, life, size, vx, vz, tint, delay = 0) {
    const slot = pool[head]
    head = (head+1) % pool.length
    Object.assign(slot, { type, age: -delay, life, size, vx, vz, tint, x: event.x, d: event.distance,
      y:event.y, angle:event.angle, length:event.length })
  }

  function burst(event, time, pace = event.speed) {
    const { x, distance, severity, speed } = event
    const lift = event.air ? 10 : 0
    anchor.set(worldX(x,distance),elevation(x,distance)+lift+2.6,-distance)
    const blast = !!event.wreck || severity>.78 || (!!event.player && severity>=.56)
    const size = event.lob ? 2.15 : blast ? 1 : .32+.55*severity
    const nearby = lights.find(l=>!l.userData.cloud && l.position.distanceToSquared(anchor)<36)
    const light = nearby ?? lights.reduce((a,b) => a.intensity<b.intensity ? a : b)
    light.position.copy(anchor)
    light.color.setHex(blast ? 0xffed71 : 0xff7025)
    light.distance = blast ? (8+severity*8)*size : 10
    light.intensity = Math.min(blast ? 470*size : 225,(nearby?.intensity ?? 0)+
      (blast ? size*420*Math.max(.78,severity) : 28+severity*105))
    light.userData.cloud = null
    if (event.water) {
      for (let i=0;i<29;i++) {
        const a = i*2.4
        emit('spray',event,.43+Math.random()*.21,.33+Math.random()*.51,Math.sin(a)*13,
          speed*.7+Math.cos(a)*13,i%2 ? 0xdfffff : 0x61dbed)
      }
    }
    const flash = particles.play(sparks, anchor.x, anchor.y, anchor.z)
    const scale = .36+severity
    flash?.setScale(scale, scale, scale)
    for (let i=0; i<severity*18; i++) {
      const a = Math.random()*Math.PI*2
      emit(i%3 ? 'spark' : 'shard', event, .19+Math.random()*.28, .09+severity*.14,
        Math.sin(a)*17, speed*.62+Math.cos(a)*15, i%3 ? 0xffc343 : 0x342634)
    }
    const cloud = clouds.reduce((a,b)=>a.age>b.age ? a : b)
    for (const lamp of lights) if (lamp.userData.cloud===cloud) lamp.userData.cloud = null
    Object.assign(cloud,{x,distance,age:0,size,lift,duration:blast ? 1 : .43+.25*severity,
      speed:Math.max(speed,pace*.87)})
    if (blast) {
      if (severity>=.95) {
        const ring = rings.find(r=>!r.visible)
        if (ring) {
          ring.visible = true
          ring.position.copy(anchor)
          ring.material.color.setHex(event.water ? 0x98ffff : 0xffc057)
          ring.userData = {age:0,speed:speed*.73,size}
        }
      }
      light.userData.cloud = cloud
      light.userData.peak = light.intensity
      for (let i=0; i<11; i++) {
        emit('shard',event,.41+Math.random()*.23,.2+Math.random()*.22,
          Math.sin(i*2.4)*19,speed*.65+Math.cos(i*2.4)*19,i%2 ? 0x422434 : 0xaf805a)
      }
    }
    return blast
  }

  function draw(run, dt) {
    for (const cloud of clouds) {
      if (cloud.age>=1) continue
      cloud.age += dt/cloud.duration
      const d = cloud.distance+cloud.speed*cloud.age*cloud.duration*.91
      cloud.puffs.forEach((puff,i)=>{
        const t = Math.min(1,cloud.age*(1+.12*Math.sin(i*3.7)**2))
        puff.visible = t<1
        const angle = i*2.4+t*.42
        const radius = cloud.size*Math.sqrt(i/12)*3.6*(1-Math.exp(-6*t))
        puff.position.set(worldX(cloud.x,d)+radius*Math.sin(angle),elevation(cloud.x,d)+cloud.lift+3+t*3,
          -d+radius*Math.cos(angle))
        puff.scale.setScalar(cloud.size*(1.35+.35*Math.cos(5*i+t*9))*(.42+1.25*Math.sqrt(t)))
        puff.rotation.z = i*1.7+t*(i%2 ? 1 : -1)
        const stage = Math.min(4,t*5.7)
        const base = Math.min(3,Math.floor(stage))
        puff.material.color.lerpColors(stages[base],stages[base+1],stage-base)
        puff.material.opacity = (.84-.45*t)*(1-T.MathUtils.smoothstep(t,.55,1))
        if (cloud.size>1) puff.material.opacity *= i ? .76 : .32
      })
    }
    for (const light of lights) {
      const cloud = light.userData.cloud
      if (!cloud) {
        light.intensity *= Math.exp(-dt/.19)
        continue
      }
      const d = cloud.distance+cloud.speed*cloud.age*.91
      light.position.set(worldX(cloud.x,d),elevation(cloud.x,d)+cloud.lift+2.6,-d)
      light.color.lerpColors(stages[0],stages[1],Math.min(1,cloud.age/.2))
      light.intensity = light.userData.peak*(1-T.MathUtils.smoothstep(cloud.age,0,.53))**2
      if (!light.intensity) light.userData.cloud = null
    }
    for (const ring of rings) {
      if (!ring.visible) continue
      ring.userData.age += dt
      const t = Math.min(1,ring.userData.age/.46)
      ring.position.z -= ring.userData.speed*dt
      ring.scale.setScalar(.8+8*ring.userData.size*(1-(1-t)**2))
      ring.material.opacity = .83*(1-t)**2
      ring.visible = t<1
    }
    froth.count = 0
    if (run.racer && run.phase==='running') {
      churn(run.racer,.94,0,run.time,true)
      for (const side of [-1,1]) {
        for (let i=0;i<Math.ceil(dt*65);i++) {
          emit('foam',{x:run.racer.x+side*(1+Math.random()*.38),distance:run.racer.distance-2-i*run.speed/65},
            .19,.82+Math.random()*.52,side*(6+Math.random()*7),1,0xfffafa)
        }
      }
    }
    const pace = Math.min(1.27, run.speed/62)
    if (run.boat && pace > .1 && run.phase === 'running') {
      churn(run,pace,run.drift*.025,run.time,false)
      for (const s of [-1,1]) {
        for (let i=0;i<Math.ceil(dt*85);i++) {
          const spray = Math.random()
          const x = run.x+s*(1.07+spray*.49)-run.drift*.025
          emit('foam', { x, distance:run.distance-1.1-i*run.speed/85 }, .19,
            pace*(.64+spray*.55), s*(6+spray*10)*pace, 1, spray>.48 ? 0xffffff : 0xb4efed)
        }
        emit('foam',{x:run.x+s*Math.random()*.66-run.drift*.06,distance:run.distance-3},
          .15,pace*(.62+Math.random()*.42),s*3,3,0xbaf7ff)
      }
    }
    const interval = run.time-lastMark
    if (interval >= .025) {
      lastMark = run.time
      for (const car of [run, ...run.traffic, run.heavy, run.pursuit]) {
        if (!car || car.boat || car.wreck?.height > 1.1) continue
        const strength = car===run ? run.feedback.rubber : Math.min(1,(car.skid || 0)*6)
        if (strength<.04 || car.speed<.5) continue
        for (const s of [-1,1]) {
          const lateral = car.drift ?? car.vx ?? 0
          const yaw = car.yaw || 0
          emit('rubber', { x: car.x+s*.86*Math.cos(yaw)-1.55*Math.sin(yaw),
            distance: car.distance-1.55*Math.cos(yaw)-s*.86*Math.sin(yaw),
            angle:-Math.atan2(lateral,Math.max(4,car.speed)), length:Math.max(.35,car.speed*interval+.18) },
            4.6, .31*strength, 0, 0, 0x201b26)
        }
      }
    }
    let count = 0, foamCount = 0
    for (const fire of fires) {
      const pulse = .92+.19*Math.sin(fire.age*41)
      for (const [i,tint] of [0xf42e12,0xff9315,0xfff394].entries()) {
        const size = (1.36-i*.43)*pulse
        obj.position.set(fire.x+.14*Math.sin(fire.age*28+i),fire.y+i*.12,fire.z+.2*(2-i))
        obj.scale.set(size,.09,size*1.23)
        obj.rotation.y = .25*Math.sin(fire.age*33+i)
        obj.updateMatrix()
        mesh.setMatrixAt(count,obj.matrix)
        mesh.setColorAt(count++,color.setHex(tint))
      }
      if (run.phase === 'running' && Math.floor(fire.age*32) !== Math.floor((fire.age-dt)*32)) {
        const source = { distance:-fire.z, x:fire.x-bend(-fire.z), y:fire.y }
        emit('soot',source,.38,1.6+Math.random()*.45,Math.random()*5-2.5,-8,
          Math.random()<.5 ? 0x272234 : 0x817071)
        emit('ember',source,.22,.46,Math.random()*10-5,-5,0xff9d23)
      }
    }
    fires.length = 0
    if (pace > .65 && !run.boat) {
      for (let i=0;i<12;i++) {
        const d = run.distance+40-((run.distance*1.42+i*17.7)%62)
        const side = i%2 ? 1 : -1
        const x = side*(halfWidth(d)+1.2+i%5*.49)
        obj.position.set(worldX(x,d),elevation(x,d)+.22,-d)
        obj.scale.set(.12,.02,(pace-.65)*(5+i%4*2))
        obj.rotation.y = 0
        obj.updateMatrix()
        mesh.setMatrixAt(count,obj.matrix)
        mesh.setColorAt(count++,color.setHex(i%3 ? 0xe2a568 : 0xffdf91))
      }
    }
    for (const piece of pool) {
      if (!piece.life) continue
      piece.age += dt
      if (piece.age < 0) continue
      const t = piece.age/piece.life
      if (t >= 1) {
        piece.life = 0
        continue
      }
      const d = piece.d + piece.vz*piece.age
      const track = piece.type === 'rubber'
      if (piece.type==='foam') {
        const size = piece.size*(1-.58*t)
        obj.position.set(worldX(piece.x,d)+piece.vx*piece.age,.14,-d)
        obj.rotation.set(0,-piece.vx*.018+.32*Math.sin(piece.d*5),0)
        obj.scale.set(size,1,size*1.61)
        obj.updateMatrix()
        foam.setMatrixAt(foamCount,obj.matrix)
        foam.setColorAt(foamCount++,color.setHex(piece.tint).multiplyScalar((1-t)**1.45))
        continue
      }
      const spark = piece.type === 'spark'
      const size = piece.size*(track ? 1-T.MathUtils.smoothstep(t,.32,1) : 1-t)
      const height = piece.y !== undefined ? piece.y-.28+t*2 :
        track ? .035 : 3+Math.sin(t*Math.PI)*3
      const airborne = piece.y !== undefined
      obj.position.set((airborne ? bend(d)+piece.x : worldX(piece.x,d))+piece.vx*piece.age,
        height+(airborne ? 0 : elevation(piece.x,d)), -d)
      obj.scale.set(size, .025, track ? piece.length : spark ? size*8 : size)
      obj.rotation.y = track ? piece.angle+forkYaw(piece.x,d) : spark ? Math.atan2(piece.vx, 36-piece.vz) : piece.type === 'shard' ? t*10 : 0
      obj.rotation.x = track ? grade(piece.x,d) : 0
      obj.updateMatrix()
      mesh.setMatrixAt(count, obj.matrix)
      mesh.setColorAt(count++, color.setHex(piece.tint))
    }
    mesh.count = count
    foam.count = foamCount
    foam.visible = foamCount>0
    froth.visible = froth.count>0
    if (froth.visible) froth.instanceMatrix.needsUpdate = froth.instanceColor.needsUpdate = true
    if (foamCount) foam.instanceMatrix.needsUpdate = foam.instanceColor.needsUpdate = true
    obj.rotation.x = 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  function reset() {
    particles.stopAll()
    for (const cloud of clouds) {
      cloud.age = 2
      for (const puff of cloud.puffs) puff.visible = false
    }
    for (const ring of rings) ring.visible = false
    for (const light of lights) {
      light.intensity = 0
      light.userData.cloud = null
    }
    fires.length = 0
    for (const piece of pool) piece.life = 0
    lastMark = 0
    mesh.count = foam.count = froth.count = 0
    foam.visible = froth.visible = false
  }
  function shiftRoad(distance) {
    for (const cloud of clouds) if (cloud.age<1) cloud.distance -= distance
    for (const piece of pool) if (piece.life) piece.d -= distance
    for (const light of [...lights,...rings]) {
      const d = -light.position.z
      light.position.x += bend(d-distance)-bend(d)
      light.position.z += distance
    }
  }
  return { draw, burst, burn, reset, shiftRoad }
}
