import * as T from 'three'
import { IESLoader } from 'three/addons/loaders/IESLoader.js'
import tailProfile from './tail.ies?raw'
import { cycle, patches, waterLevel } from './puddles.js'
import { elevation, halfWidth, onWater, snowCover, worldX } from './route.js'
import { poolMaterial, reflectTraffic } from './reflections.js'

// Repeat the clear and night keys to hold light levels without stretching fades.
const sky = [
  // second, sun offset, sun color/power, sky color/power, lamps, rain, wetness
  [0,   [-38,90,-27],0xffefcf,2.6, 0xffebe9,1.35,0,0,0],
  [28,  [-38,90,-27],0xffefcf,2.6, 0xffebe9,1.35,0,0,0],
  [42,  [38,90,-27], 0xffefcf,2.6, 0xffebe9,1.35,0,0,0],
  [56,  [45,81,-30], 0xbac8dd,.42, 0xd5ddea,2.1, .14,0,0],
  [68,  [61,57,-36], 0xc2d8ea,.28, 0xa6bfd9,1.65,.65,1,1],
  [89,  [86,33,-35], 0xff923d,1.85,0xe6a898,1.35,.8,1,1],
  [106, [80,42,-26], 0x7996ff,.48, 0x829bec,.79, 1,0,.18],
  [120, [42,73,-49], 0x7996ff,.48, 0x829bec,.79, 1,0,0],
  [146, [42,73,-49], 0x7996ff,.48, 0x829bec,.79, 1,0,0],
  [158, [-85,29,-30],0xffaa86,2.4, 0xffcad4,1.25,.45,0,0],
  [cycle, [-38,90,-27],0xffefcf,2.6, 0xffebe9,1.35,0,0,0]
].map(([time,offset,sun,power,sky,fill,lamps,rain,wet])=>({
  time,offset:new T.Vector3(...offset),sun:new T.Color(sun),power,
  sky:new T.Color(sky),fill,lamps,rain,wet
}))

function glow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')
  const gradient = c.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'#fff')
  gradient.addColorStop(.36,'#ffffff77')
  gradient.addColorStop(1,'#ffffff00')
  c.fillStyle = gradient
  c.fillRect(0,0,64,64)
  return new T.CanvasTexture(canvas)
}

function distribution(intensity) {
  const pixels = new Uint8Array(64*128*4)
  for (let i=0;i<64*128;i++) {
    const x = (i%64)/31.5-1, y = Math.floor(i/64)/127
    pixels.set([255,255,255,Math.round(255*T.MathUtils.clamp(intensity(x,y),0,1))],4*i)
  }
  const map = new T.DataTexture(pixels,64,128)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function tailMap() {
  const loader = new IESLoader()
  loader.type = T.FloatType
  const profile = loader.parse(tailProfile)
  const {data,width} = profile.image
  // Project the C0 rear plane onto pavement below a lamp 0.85 m high.
  const map = distribution((u,v)=>{
    const x = u*2.2, z = (1-v)*5-.4
    const r = Math.hypot(x,z)
    const theta = Math.round(T.MathUtils.radToDeg(Math.atan2(Math.abs(x),z)))
    const phi = Math.round(Math.atan2(r,.85)*(width-1)/Math.PI)
    const length = Math.hypot(r,.85)
    const lux = data[theta*width+phi]*.85/length**3
    return (1-Math.exp(-lux*12))*(1-T.MathUtils.smoothstep(r,3,4.55))*
      (1-T.MathUtils.smoothstep(Math.abs(u),.72,1))*T.MathUtils.smoothstep(z,-.4,0)
  })
  profile.dispose()
  return map
}

export function weather(scene,sun,fill) {
  const halo = glow()
  const materials = []
  function luminous(map,color,strength) {
    const mat = new T.MeshBasicMaterial({map,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
    materials.push({mat,strength})
    return mat
  }
  const beam = luminous(distribution((x,t)=>{
    const side = Math.abs(x)/(.25+.75*t)
    return (1-T.MathUtils.smoothstep(side,.06,1))*(1-T.MathUtils.smoothstep(t,0,1))**1.5
  }),0xffe6a4,.66)
  const rear = luminous(tailMap(),0xff150a,.92)
  const warm = luminous(halo,0xffaa45,.94)
  const turquoise = luminous(halo,0x1effcc,.86)
  const quad = new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
  function patch(parent,material,x,y,z,w,h) {
    const plane = new T.Mesh(quad,material)
    plane.scale.set(w,1,h)
    plane.position.set(x,y,z)
    parent.add(plane)
    return plane
  }
  let beacon
  const roadVehicles = []
  function vehicleLights(body,name,paint) {
    if (name==='Kestrel') {
      beacon = new T.Sprite(new T.SpriteMaterial({
        map:halo,color:0xff0703,transparent:true,depthWrite:false,blending:T.AdditiveBlending
      }))
      beacon.position.set(0,2.32,3.8)
      const core = new T.Mesh(new T.IcosahedronGeometry(.34),new T.MeshBasicMaterial({color:0xff1712}))
      core.position.copy(beacon.position)
      body.add(core,beacon)
      return
    }
    if (name==='Rowboat' || name==='Kayak') return
    body.geometry.computeBoundingBox()
    const {min,max} = body.geometry.boundingBox
    const bike = name==='Rider'
    if (name!=='Skimmer' && name!=='Riptide') {
      roadVehicles.push({body,paint:paint===undefined ? null : new T.Color(paint),
        width:(max.x-min.x)/2,length:(max.z-min.z)/2})
    }
    for (const side of bike ? [0] : [-1,1]) {
      const x = side*(max.x-min.x)*.32
      patch(body,beam,x,.52,min.z-4.65,6.2,10)
      patch(body,rear,x,1.3,max.z+1.95,4.4,5)
    }
  }
  function lamp(parent,x,z) {
    patch(parent,warm,x,.52,z,10,10)
    patch(parent,warm,x,3.8,z,1.7,1.7)
  }
  function neon(parent,x,z) {
    patch(parent,turquoise,x,4.25,z,19,6)
    patch(parent,turquoise,x,4.26,z+6,15,15)
  }
  const lowBeam = new T.PointLight(0xffdd91,0,10)
  scene.add(lowBeam)
  const rain = new T.InstancedMesh(quad,new T.MeshBasicMaterial({
    color:0xbbe7ff,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }),750)
  rain.frustumCulled = false
  rain.renderOrder = 20
  scene.add(rain)
  const drops = Array.from({length:rain.instanceMatrix.count},()=>({
    x:Math.random(),y:Math.random(),speed:.95+Math.random()*.5
  }))
  const drop = new T.Object3D()
  const roads = []
  const pools = patches.map(patch=>{
    const geometry = new T.BufferGeometry()
    const points = new T.BufferAttribute(new Float32Array(3*(1+patch.points.length)),3)
    geometry.setAttribute('position',points)
    geometry.setAttribute('uv',new T.Float32BufferAttribute([.5,.5,...patch.points.flatMap(([x,d])=>[.5+x/7,.5+d/13])],2))
    geometry.setIndex(patch.points.flatMap((_,i)=>[0,i+1,(i+1)%patch.points.length+1]))
    const mesh = new T.Mesh(geometry,poolMaterial())
    mesh.renderOrder = 1
    mesh.frustumCulled = false
    mesh.visible = false
    scene.add(mesh)
    return {patch,mesh,points}
  })
  const splashMaterial = new T.MeshBasicMaterial({color:0xc8eeff,transparent:true,depthWrite:false})
  const ripples = new T.InstancedMesh(new T.RingGeometry(.8,1,10).rotateX(-Math.PI/2),splashMaterial,56)
  const splashes = new T.InstancedMesh(quad,splashMaterial,112)
  ripples.frustumCulled = splashes.frustumCulled = false
  scene.add(ripples,splashes)
  const impacts = Array.from({length:56},()=>({stamp:-1}))
  function surfaceRain(run,amount,lamps) {
    const level = waterLevel(run.time)
    for (const {mesh,patch,points} of pools) {
      const gap = patch.d-run.distance
      mesh.visible = level>=.15 && gap<run.view.ahead && gap>-run.view.behind
      if (!mesh.visible) continue
      const set = (i,x,d)=>points.setXYZ(i,worldX(x,d),elevation(x,d)+.055,-d)
      set(0,patch.x,patch.d)
      patch.points.forEach(([x,d],i)=>set(i+1,patch.x+x*level,patch.d+d*level))
      points.needsUpdate = true
      reflectTraffic(mesh.material,roadVehicles,patch,run.time,level,lamps,fill,sun)
    }
    ripples.visible = splashes.visible = amount>.01
    if (!ripples.visible) return
    splashMaterial.opacity = .58*amount
    let n = 0
    for (let j=0;j<impacts.length;j++) {
      const clock = run.time*3.5+j*.618
      const t = clock%1, seed = Math.floor(clock)+j*13
      const impact = impacts[j]
      if (impact.stamp!==seed) {
        impact.stamp = seed
        impact.distance = run.completedDistance+run.distance+55*((seed*.754877)%1)-8
      }
      const d = impact.distance-run.completedDistance
      const x = Math.sin(seed*45.12)*(halfWidth(d)-.6)
      const y = onWater(d) ? .12 : elevation(x,d)+.14
      drop.position.set(worldX(x,d),y,-d)
      drop.rotation.y = seed
      drop.scale.setScalar(.06+.42*t)
      drop.updateMatrix()
      ripples.setMatrixAt(j,drop.matrix)
      if (t>.42) continue
      for (const side of [-1,1]) {
        drop.position.set(worldX(x,d)+side*.47*t,y+.25,-d+t*.5)
        drop.scale.setScalar(.24*(1-t))
        drop.updateMatrix()
        splashes.setMatrixAt(n++,drop.matrix)
      }
    }
    splashes.count = n
    ripples.instanceMatrix.needsUpdate = splashes.instanceMatrix.needsUpdate = true
  }
  const offset = new T.Vector3()
  const snowLight = new T.Color(0xcde3ff)
  function update(run,camera,player) {
    const age = run.service?.age ?? 0
    const time = (run.time+cycle*T.MathUtils.clamp((age-.42)/4.6,0,1))%cycle
    const i = sky.findIndex(key=>key.time>time)
    const a = sky[i-1], b = sky[i]
    const t = T.MathUtils.smoothstep(time,a.time,b.time)
    const mix = key=>T.MathUtils.lerp(a[key],b[key],t)
    sun.position.copy(sun.target.position).add(offset.lerpVectors(a.offset,b.offset,t))
    sun.color.lerpColors(a.sun,b.sun,t)
    sun.intensity = mix('power')
    fill.color.lerpColors(a.sky,b.sky,t)
    fill.intensity = mix('fill')
    const snow = snowCover(run)
    if (snow) {
      // Snow bounce keeps the alpine shadows cool even under the amber sunset.
      fill.color.lerp(snowLight,.8*snow)
      sun.color.lerp(snowLight,.53*snow)
      fill.intensity *= 1+.45*snow
    }
    const lamps = mix('lamps'), wet = mix('wet')
    const pulse = (.5+.5*Math.cos(run.time*2*Math.PI*1.6))**3
    beacon.scale.setScalar(2.3+3.1*pulse)
    beacon.material.opacity = .35+1.55*pulse
    rear.color.setRGB(1,.022+wet*.018,.012)
    for (const {mat,strength} of materials) {
      mat.opacity = lamps*strength
      mat.visible = lamps>.005
    }
    player.localToWorld(lowBeam.position.set(0,2,-5))
    lowBeam.intensity = player.visible && !run.service ? lamps*73 : 0
    for (const road of roads) {
      road.specular.setRGB(.48*wet,.65*wet,.83*wet)
      road.color.setScalar(1-.35*wet)
      road.emissive.setRGB(.015*wet,.025*wet,.045*wet)
    }
    const amount = run.service ? 0 : mix('rain')
    surfaceRain(run,amount,lamps)
    rain.visible = amount>.001
    if (!rain.visible) return
    rain.material.opacity = .52*amount
    rain.count = Math.min(750,Math.round(camera.top*camera.right*.36))
    for (let j=0;j<rain.count;j++) {
      const particle = drops[j]
      const x = (particle.x+run.time*.12)%1
      const y = (particle.y+run.time*particle.speed)%1
      drop.position.set(camera.position.x+(x*2-1)*camera.right,24,camera.position.z+(y*2-1)*camera.top)
      drop.scale.set(.095,1,.65+.2*(j%5))
      drop.rotation.y = .22
      drop.updateMatrix()
      rain.setMatrixAt(j,drop.matrix)
    }
    rain.instanceMatrix.needsUpdate = true
  }
  return {update,vehicleLights,roads,lamp,neon}
}
