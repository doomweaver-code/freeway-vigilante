import * as T from 'three'
import { highlands } from './highlands.js'
import { bayX, bend, biomeBlend, blendEnd, blendStart, bypass, bypassStart, bypassEnd, elevation, end, flood, fork, halfWidth, nearStation, onWater, spacing, split, stageStride, stations, target, worldX } from './route.js'
import { garages } from './garage.js'

function texture(width, height, draw) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  draw(c.getContext('2d'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.NearestFilter
  map.minFilter = T.NearestMipmapLinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

function outcrop(random) {
  const geo = new T.IcosahedronGeometry(1,1)
  const vertices = geo.attributes.position, colors = []
  const exponent = .46+random()*.35, slope = random()*.48-.24
  const round = n => Math.sign(n)*Math.abs(n)**exponent
  for (let i=0;i<vertices.count;i++) {
    const x = round(vertices.getX(i)), y = round(vertices.getY(i)), z = round(vertices.getZ(i))
    const cut = Math.min(1,.99-.28*x+.19*z)
    vertices.setXYZ(i,x*(1+.11*z)+y*slope,.44+.54*Math.min(y,cut)+slope*z*.37,z+.12*x*y)
  }
  for (let i=0;i<vertices.count;i+=3) {
    const h = (vertices.getY(i)+vertices.getY(i+1)+vertices.getY(i+2))/3
    const tint = new T.Color(h>.79 ? 0xe1c28e : h>.48 ? 0xc59f75 : h>.24 ? 0x9d7558 : 0x694639)
    tint.multiplyScalar(.91+random()*.15)
    for (let j=0;j<3;j++) colors.push(...tint.toArray())
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

// Bake the terrain once, with patchy edges on the same pixel grid as the source maps.
function crossingFloor(group,from,to) {
  const length = blendEnd-blendStart
  const map = texture(256,length*256/48,c=>{
    const tile = source=>c.createPattern(source.image,'repeat')
    c.fillStyle = tile(from)
    c.save()
    c.translate(-bend(stageStride)*256/48,0)
    c.fillRect(0,0,c.canvas.width*2,c.canvas.height)
    c.restore()
    c.fillStyle = tile(to)
    for (let y=0;y<c.canvas.height;y+=4) {
      const d = blendEnd-y*48/256
      for (let x=0;x<256;x+=4) {
        const patch = Math.sin(x*.06+y*.037)+Math.cos(x*.14-y*.023)+Math.sin(x*13+y*7)
        const mix = biomeBlend(d)
        c.globalAlpha = T.MathUtils.clamp(mix+patch*mix*(1-mix)*.48,0,1)
        c.fillRect(x,y,4,4)
      }
    }
  })
  map.repeat.x = 25
  const floor = new T.Mesh(new T.PlaneGeometry(1200,length),new T.MeshLambertMaterial({map}))
  floor.rotation.x = -Math.PI/2
  floor.position.set(bend(stageStride),-.05,-stageStride-(blendStart+blendEnd)/2)
  floor.receiveShadow = true
  group.add(floor)
}

export function landscape(scene, vehicle, sky) {
  const desert = new T.Group(), forest = new T.Group(), mountains = new T.Group()
  const regions = [desert,forest,mountains]
  const crossings = regions.map(()=>new T.Group())
  const startDesert = new T.Group(), finishSnow = new T.Group()
  scene.add(...regions,...crossings,startDesert,finishSnow)
  let seed = 73
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const asphalt = texture(128, 512, c => {
    c.fillStyle = '#43464b'
    c.fillRect(0, 0, 128, 512)
    for (const x of [12, 19, 36, 43, 60, 67, 84, 91, 108, 115]) {
      for (let y=0; y<512; y+=4) {
        c.fillStyle = y%16 ? '#565956' : '#555759'
        c.fillRect(x-3, y, 5+(random()*3|0), 4)
      }
    }
    for (let i = 0; i < 980; i++) {
      c.fillStyle = random() < .5 ? '#594d59' : '#3c364a'
      c.fillRect(random()*128 | 0, random()*512 | 0, 1, 1 + (random()*3 | 0))
    }
    for (let i=0; i<4; i++) {
      let x = Math.floor(random()*110)+7
      c.fillStyle = '#363342'
      for (let j=0; j<15; j++) {
        x += random() < .6 ? 1 : -1
        c.fillRect(x, i*128+j, 2, 1)
      }
    }
    c.fillStyle = '#edb949'
    for (const x of [3, 123]) c.fillRect(x, 0, 2, 512)
    c.fillStyle = '#d3bc81'
    for (const x of [27, 51, 75, 99]) {
      for (let y=0; y<512; y+=128) c.fillRect(x, y, 2, 44)
    }
    for (let i=0; i<512; i++) {
      for (const edge of [0, 127]) {
        c.fillStyle = ['#bf8062','#806057','#6a5153'][i%3]
        c.fillRect(edge, i, (edge ? -1 : 1)*(1+Math.floor(random()*3)), 2)
      }
      c.fillStyle = '#635764'
      c.fillRect([3,27,51,75,99,123][i%6], Math.floor(random()*512), 1, 2)
    }
  })
  asphalt.repeat.y = .25
  const sand = texture(128, 128, c => {
    c.fillStyle = '#d9bb8b'
    c.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 290; i++) {
      c.fillStyle = random() < .5 ? '#c7a577' : '#edd29d'
      c.fillRect(random()*128 | 0, random()*128 | 0, 1 + (random()*7 | 0), 1)
    }
  })
  const ground = new T.Mesh(new T.PlaneGeometry(1200, end+600), new T.MeshLambertMaterial({ map: sand }))
  ground.receiveShadow = true
  sand.repeat.set(50, (end+600)/24)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -.06, -end/2)
  desert.add(ground)

  const slick = texture(64,128,c=>{
    c.fillStyle = '#444'
    c.fillRect(0,0,64,128)
    for (let i=0;i<200;i++) {
      c.fillStyle = i%3 ? '#999' : '#eee'
      c.fillRect(i*37%64,i*i*13%127,1+i%3,4+i%14)
    }
  })
  const verges = []
  function strip(margin, y, material, from = -60, to = end, branch = '') {
    const points = [], uv = [], indices = []
    for (let d = from; d <= to; d++) {
      const n = points.length / 3
      const width = halfWidth(d) + margin
      const center = bend(d)-(branch==='shore' ? bypass(d) : 0)
      const deck = branch==='bridge'
      const h = y+(deck ? elevation(-1,d) : 0)
      const left = branch==='low' ? center : center-width-(deck ? 10*split(d) : 0)
      const right = deck ? center-10*split(d) : center+width
      points.push(left,h,-d,right,h,-d)
      uv.push(branch==='low' ? .5 : 0,d/12,deck ? .5 : 1,d/12)
      if (n) indices.push(n-2, n-1, n, n, n-1, n+1)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const road = material.map===asphalt
    const surface = new T.Mesh(geo,road ? new T.MeshPhongMaterial({...material,specularMap:slick,shininess:9})
      : new T.MeshLambertMaterial(material))
    if (road) sky.roads.push(surface.material)
    if (material.map===shoulder) {
      const colors = new T.Float32BufferAttribute(new Float32Array(points.length),3)
      geo.setAttribute('color',colors)
      surface.material.vertexColors = true
      verges.push({colors,from})
    }
    surface.receiveShadow = true
    surface.castShadow = branch==='bridge'
    scene.add(surface)
    return surface
  }
  const shoulder = texture(192, 128, c => {
    c.fillStyle = '#ccab7c'
    c.fillRect(0,0,192,128)
    for (let i=0; i<480; i++) {
      c.fillStyle = ['#9d5948','#dc9761','#efb87c','#673f43'][i%4]
      c.fillRect((i%2 ? 182 : 0)+(random()*10|0), random()*128|0, 1, 1+(random()*6|0))
    }
  })
  for (const [margin,y,map] of [[1.4,-.03,shoulder],[0,0,asphalt]]) {
    strip(margin,y,{map},-60,fork[0])
    strip(margin,y,{map},fork[1],end)
    strip(margin,y,{map},...fork,'low')
    strip(margin,y,{map,side:T.DoubleSide},...fork,'bridge')
  }
  strip(0, -.01, { map: asphalt }, bypassStart,bypassEnd,'shore')
  const foam = '#c6f0ff', shallows = '#69bbff', teal = '#238b98'
  const water = texture(128, 256, c => {
    c.fillStyle = teal
    c.fillRect(0, 0, 128, 256)
    for (let i = 0; i < 290; i++) {
      c.fillStyle = ['#268e9a', '#218795', '#29919c'][i % 3]
      c.fillRect(random()*128 | 0, random()*256 | 0, 2 + (random()*8 | 0), 1)
    }
    for (const s of [-1,1]) {
      for (let y=0; y<256; y+=2) {
        const shore = Math.round(6+2*Math.sin(y*Math.PI/32)+2*Math.sin(y*Math.PI/16)+random()*2)
        for (const [offset,tint] of [[5,shallows],[0,foam],[-2,'#dfa363']]) {
          c.fillStyle = tint
          c.fillRect(s>0 ? 0 : 128,y,s*(shore+offset),2)
        }
      }
    }
  })
  water.repeat.y = .25
  strip(3, .02, { map: water }, ...flood)
  const crests = texture(128,128,c=>{
    for (let y=0;y<128;y++) for (let x=0;x<128;x++) {
      const a = x*Math.PI/64, b = y*Math.PI/64
      const height = Math.sin(9*b+2*Math.sin(3*a+b))+Math.sin(13*b-4*a)+.5*Math.sin(11*a+15*b)
      if (Math.abs(height)<1) continue
      c.fillStyle = height>2 ? '#3199a1' : height>0 ? '#29959e' : '#1c8091'
      c.fillRect(x,y,1,1)
    }
  })
  const swell = crests.clone()
  crests.repeat.set(2,.5)
  swell.repeat.set(1,.34)
  for (const map of [crests,swell]) {
    strip(-.3,.035,{map,transparent:true,opacity:.26,depthWrite:false},...flood)
  }
  // One texel per internal screen pixel at the normal overhead zoom.
  const ripples = texture(184,512,c=>{
    let state = 173
    const next = n=>Math.floor((state=state*16807%2147483647)/2147483647*n)
    for (let i=0;i<48;i++) {
      const x = 3+next(146), y = i*10+next(8), length = 4+next(15)
      c.fillStyle = i%11===0 ? '#a4ebd3' : i%2 ? '#146779' : '#49bbc0'
      c.fillRect(x,y,length,next(5) ? 1 : 2)
      if (i%5===2) c.fillRect(x+length+2+next(3),y+2,4+next(6),1)
    }
  })
  ripples.minFilter = T.NearestFilter
  ripples.repeat.y = 12/59
  const dashes = strip(-1,.045,{map:ripples,transparent:true,opacity:.72,depthWrite:false},...flood)
  dashes.renderOrder = -1 // Keep translucent boat foam above the moving surface.

  // This inlet sits below the deck, not on the boat route.
  const lake = texture(384,768,c => {
    for (let y=0;y<768;y++) {
      const bank = 7+Math.sin(y*.053)*4+random()*4
      const edge = 383-bank*.6
      for (let x=0;x<edge;x++) {
        const shore = Math.min(edge-x,y-36-16*Math.sin(x*.032)-6*Math.cos(x*.1),
          725-y-20*Math.cos(x*.026)-9*Math.sin(x*.083))+random()*3
        if (shore<0) continue
        c.fillStyle = shore<5 ? '#be9d6e' : shore<9 ? '#ffe2a4' : shore<12 ? foam
          : shore<18 ? shallows : teal
        c.fillRect(x,y,1,1)
      }
    }
    for (let i=0;i<1400;i++) {
      c.fillStyle = i%7 ? '#268e9a' : '#29919c'
      c.fillRect(random()*350|0,70+(random()*625|0),2+(random()*9|0),1)
    }
  })
  const inlet = new T.Mesh(new T.PlaneGeometry(96,224),new T.MeshLambertMaterial({map:lake,alphaTest:.5}))
  inlet.rotation.x = -Math.PI/2
  inlet.position.set(bend(2445)-48,-.012,-2445)
  inlet.receiveShadow = true
  scene.add(inlet)

  // Batch repeated silhouettes by primitive to keep the entire route inexpensive.
  const cube = new T.BoxGeometry(), rock = new T.CylinderGeometry(.76, 1, 1, 7)
  const blade = new T.ConeGeometry(1,1,4)
  // Keep roadside locations independent of changes to texture detail.
  seed = 973
  const ridges = Array.from({ length: 6 }, () => outcrop(random))
  const batches = new Map()
  let layer = scene
  let duplicate
  // Choose once per plant or rock cluster, never per mesh or per frame.
  function anchor(region,d,x) {
    duplicate = null
    if (d<blendEnd) {
      layer = region===desert ? startDesert : null
    } else if (d>=stageStride+blendEnd) {
      layer = region===mountains ? finishSnow : null
    } else if (d<stageStride+blendStart) {
      layer = region
    } else {
      const i = regions.indexOf(region)
      const hash = Math.sin(d*12.9898+x*78.233)*43758.5453
      const incoming = hash-Math.floor(hash)<biomeBlend(d-stageStride)
      layer = crossings[incoming ? (i+regions.length-1)%regions.length : i]
      if (region===mountains) duplicate = finishSnow
    }
  }
  function put(x, y, z, w, h, l, color, shape = cube, tilt = 0, yaw = 0) {
    if (!layer) return
    const obj = new T.Object3D()
    obj.position.set(x, y, z)
    obj.scale.set(w, h, l)
    obj.rotation.set(0,yaw,tilt,'YXZ')
    obj.updateMatrix()
    function batch(parent) {
      const key = `${parent.id}:${shape.id}:${Math.floor(-z/120)}`
      if (!batches.has(key)) batches.set(key, { layer:parent, geometry:shape, entries:[] })
      batches.get(key).entries.push([obj.matrix,new T.Color(color)])
    }
    batch(layer)
    if (duplicate) batch(duplicate)
  }
  const stops = []
  function yucca(x,z,h) {
    const angle = random()*6.28
    const trunk = (x,z,y,length,tilt,a,w) => {
      const reach = Math.sin(tilt)*length
      const dx = Math.cos(a)*reach, dz = -Math.sin(a)*reach, dy = Math.cos(tilt)*length
      put(x+dx/2,y+dy/2,z+dz/2,w,length+.12,w,0x49322c,rock,-tilt,a)
      return [x+dx,z+dz,y+dy]
    }
    const joint = trunk(x,z,0,h*.52,.35,angle,.4)
    const arms = 3+Math.floor(random()*3)
    for (let i=0;i<arms;i++) {
      const a = angle+i*6.28/arms+random()*.52
      const elbow = trunk(...joint,h*(.21+random()*.26),.88+random()*.65,a,.25)
      const [tx,tz,ty] = trunk(...elbow,h*(.19+random()*.25),.36,a+.45,.18)
      put(tx,ty,tz,.78,.66,.78,0x474f30,rock)
      for (let j=0;j<13;j++) {
        const b = j*2.4+a, r = .38+random()*.33
        put(tx+Math.cos(b)*r,ty+.25,tz-Math.sin(b)*r,.21,2.3*r,.22,
          [0x7f9455,0xb0b478,0x54693e][j%3],blade,-.75-r,b)
      }
    }
  }
  const lakeside = (side,d) => side<0 && d>2320 && d<2570
  for (const side of [-1,1]) {
    const ink = side<0 ? '#ffbf42' : '#75f4d9'
    const label = texture(96,48,c => {
      c.fillStyle = '#21192f'
      c.fillRect(0,0,96,48)
      c.fillStyle = ink
      c.textAlign = 'center'
      c.font = 'bold 20px monospace'
      c.fillText(side<0 ? 'BRIDGE' : 'LOW',48,43)
      c.translate(48,12)
      c.rotate(side*.45)
      c.fillRect(-3,-8,6,19)
      for (let i=0;i<10;i++) c.fillRect(-i,-10+i,2*i+1,3)
    })
    for (const d of [fork[0]-55,fork[0]-19]) {
      const board = new T.Mesh(new T.PlaneGeometry(9,4.5),new T.MeshBasicMaterial({map:label}))
      board.rotation.x = -Math.PI/2
      board.position.set(bend(d)+side*5.6,.04,-d)
      scene.add(board)
    }
  }
  for (let d=fork[0]+1;d<fork[1];d+=2) {
    const h = elevation(-1,d), left = worldX(-halfWidth(d),d), right = worldX(-.01,d)
    for (const x of [left,right,bend(d)]) {
      const y = x===bend(d) ? 0 : h
      put(x,y+.31,-d,.42,.65,2.18,(d%4===1) ? 0xffc949 : 0x372638)
      if (y>0) put(x,y-.35,-d,.58,.85,2.3,0xa54931)
    }
    if (h>1 && (d-fork[0]-1)%16===0) {
      put((left+right)/2,h-.8,-d,right-left+3,1,2.2,0xe5ae71)
      for (const x of [left-.55,right+.55]) {
        put(x,h*.5-.4,-d,1.25,h,1.7,0x904638)
        put(x,.16,-d,2.5,.35,3.2,0x48303a)
      }
    }
  }
  layer = desert
  const roofMaps = ['SUNSET', 'HIGH SPUR', 'KDRY'].map((label, i) => texture(96, 40, c => {
    c.fillStyle = ['#ca4631','#197779','#382744'][i]
    c.fillRect(0,0,96,40)
    c.fillStyle = '#ffce65'
    c.fillRect(0,3,96,3)
    c.fillRect(0,33,96,3)
    c.fillStyle = '#fff5c3'
    c.font = i===1 ? 'bold 16px monospace' : 'bold 22px monospace'
    c.textAlign = 'center'
    c.fillText(label, 48, 27)
  }))
  const brand = texture(128,88,c=>{
    c.fillStyle = '#fff0c4'
    c.fillRect(0,0,128,88)
    c.fillStyle = '#ce5023'
    for (const y of [4,76]) c.fillRect(0,y,128,8)
    c.fillStyle = '#422c2d'
    c.font = 'bold 34px monospace'
    c.textAlign = 'center'
    c.fillText('SPUR',64,45)
    c.fillStyle = '#087875'
    c.font = 'bold 19px monospace'
    c.fillText('GAS  49',64,67)
  })
  function station(x,z) {
    const cream = 0xffebbf, rust = 0xcb4819, coffee = 0x462934, teal = 0x119b95
    put(x+3,.02,z,27,.1,29,0xb49b7b)
    put(x+11,1.7,z,8,3.5,20,cream)
    put(x+6.9,1.9,z,.5,2.5,18,0x32566a)
    put(x+6.4,3.3,z,1.5,.53,20,teal)
    put(x+11,3.5,z,8.5,.38,20.5,teal)
    put(x+11,3.76,z,7.6,.2,19.5,cream)
    for (let i=-8;i<=8;i+=4) {
      put(x+6.43,1.72,z+i,.42,3,.29,cream)
      put(x+7.9,3.91,z+i,1.3,.18,3.6,0x577c81)
    }
    const shop = new T.Mesh(new T.PlaneGeometry(13,5.6),new T.MeshBasicMaterial({map:roofMaps[1]}))
    shop.rotation.set(-Math.PI/2,0,Math.PI/2)
    shop.position.set(x+11,4,z)
    scene.add(shop)
    put(x-5,.21,z,4,.37,15,0xe4d4ae)
    for (const s of [-1,1]) {
      put(x-1,2.4,z+s*5,.55,4.8,.55,coffee)
      for (const i of [2,5.6]) {
        put(x-5.3,1.04,z+s*i,2,1.65,2,teal)
        put(x-5.3,1.9,z+s*i,1.68,.22,1.58,cream)
        put(x-5.44,2.06,z+s*i,1.12,.13,.68,coffee)
        put(x-5.44,2.16,z+s*i,.78,.09,.28,0x81ede1)
        put(x-6.43,.94,z+s*i,.22,1,.77,coffee)
      }
    }
    put(x+1,4.6,z,10,.6,16,coffee)
    put(x+1,5,z,9.75,.45,15.65,rust)
    put(x+1,5.27,z,9.14,.2,14.9,cream)
    const sign = new T.Mesh(new T.PlaneGeometry(8.9,7),new T.MeshBasicMaterial({map:brand}))
    sign.rotation.x = -Math.PI/2
    sign.position.set(x+1,5.42,z)
    scene.add(sign)
    for (let i=0;i<13;i++) {
      put(x-8,3+.023*(i-6)**2,z-9+i*1.5,.76,.77,.59,[teal,rust,cream][i%3],blade,1.57,.3)
    }
    for (const s of [-1,1]) {
      put(x-8,2,z+s*9,.18,4,.18,coffee)
      for (let i=0;i<7;i++) {
        put(x+4+Math.sin(i)*1.3,.55+i*.13,z+s*(11+i*.37),.67,1.55,.43,0x748546,rock,i*.8,i)
      }
    }
    const cx = x-3, cz = z-13.8
    put(cx,.4,cz,6,.8,4,coffee)
    for (const s of [-1,1]) {
      put(cx+s*1.32,1,cz+4.18,1.55,1.1,2.1,0x643326)
      put(cx+s*1.03,3.37,cz+2.68,1.58,5.5,2.25,0x2762a4,cube,-s*.13)
      put(cx+s*2.5,7.1,cz+1.22,1.39,4.32,1.55,0xf1a427,cube,s*.37)
      put(cx+s*3,5.55,cz+1.45,1.22,1.27,1.22,0xbc7044,rock)
    }
    put(cx,5.8,cz+1.74,3.8,.72,1.24,coffee)
    put(cx,7.82,cz+.75,3.14,3.4,1.7,0xf9ad27,rock)
    put(cx,9.12,cz,2.75,.56,2.3,rust,rock)
    put(cx,10,cz,1.4,1.9,1.4,0xc07948,rock)
    put(cx,11,cz-.6,3.45,.48,2.26,0xffffea,rock,.09)
    put(cx,11.4,cz-.6,1.93,.5,1.46,coffee,rock)
    put(cx,12,cz-.6,1.83,1.17,1.4,0xfffadb,rock)
    put(cx,12.63,cz-.6,1.83,.06,.44,0xd5bd9a)
  }
  const motelSign = texture(144,100,c=>{
    c.fillStyle = '#fff6d2'
    c.fillRect(0,0,144,100)
    c.fillStyle = '#ffb700'
    c.beginPath()
    for (let i=0;i<32;i++) {
      const a = i*Math.PI/16, r = i%2 ? 11 : 19
      c.lineTo(24+r*Math.cos(a),20+r*Math.sin(a))
    }
    c.fill()
    c.textAlign = 'center'
    c.fillStyle = '#a94132'
    c.font = 'bold 19px monospace'
    c.fillText('SUN HALO',90,26)
    c.fillStyle = '#00634d'
    c.font = 'bold 42px monospace'
    c.fillText('MOTEL',72,68)
    c.fillRect(8,73,128,24)
    c.fillStyle = '#fff3ae'
    c.font = 'bold 22px monospace'
    c.fillText('VACANCY',72,93)
  })
  function motel(x,z) {
    const ivory = 0xffebbd, coral = 0xe45437
    put(x+2,.01,z,26,.1,34,0xc39c74)
    put(x-3,.08,z,15,.1,25,0x463e44)
    put(x-9,.095,z+5,8,.1,6,0x463e44)
    for (const s of [-1,1]) {
      put(x-1,.25,z+s*12.6,10,.33,.43,coral)
      for (let i=0;i<=12;i++) {
        const a = i*Math.PI/24
        put(x-6-4.4*Math.sin(a),.22,z+s*(8.2+4.4*Math.cos(a)),.8,.35,.48,coral,cube,0,-s*a)
      }
      for (let i=0;i<6;i++) put(x+2*i,.65,z+s*14.8,.86,1.46,.86,0x677138,rock)
    }
    put(x+8,3,z,8,6,27,ivory)
    put(x+2.6,3.2,z,3.6,.32,27,0xe1ac82)
    put(x+.9,4.36,z,.23,.2,27,ivory)
    for (let i=-12;i<=12;i+=3) {
      put(x+1,2.2,z+i,.22,4.4,.22,ivory)
      for (const y of [1.5,4.62]) {
        put(x+3.7,y,z+i,.58,2.52,1.46,0x19756a)
        put(x+3.36,y+.9,z+i,.19,.34,1,0xffda8e)
      }
      put(x-2,.17,z+i,5.2,.04,.14,0xffeaba)
    }
    for (const s of [-1,1]) {
      put(x+8+s*2.1,6.55,z,4.45,.38,28,s>0?coral:0xc84033,cube,-s*.26)
      for (let i=-13.8;i<14;i+=.66) {
        put(x+8+s*2.1,6.77,z+i,4.4,.11,.15,0xf5885a,cube,-s*.26)
      }
    }
    put(x+8,7.34,z,.49,.43,28,0xff9c6c)
    for (const s of [-1,1]) put(x-5,2.5,z+s*2.2,.41,5,.41,ivory)
    put(x-1,5,z,10,.5,5.4,ivory)
    put(x-1,5.35,z,9.5,.28,4.8,coral)
    for (const [name,bay,paint] of [['Landau',-7.5,0xe8975d],['Estate',4.5,0x7aafa0],['Hatch',10.5,0xeedda6]]) {
      const car = vehicle(name)
      desert.add(car)
      car.material = car.material.clone()
      car.material.color.setHex(paint)
      car.position.set(x-2,.18,z+bay)
      car.rotation.y = Math.PI/2
    }
    put(x-8,5,z-12,.9,10,.9,ivory)
    put(x-8,10,z-12,10.5,.53,7.5,0x1c675a)
    const sign = new T.Mesh(new T.PlaneGeometry(10,7),new T.MeshBasicMaterial({map:motelSign}))
    sign.rotation.x = -Math.PI/2
    sign.position.set(x-8,10.31,z-12)
    desert.add(sign)
  }
  layer = scene
  for (const d of stations) {
    stops.push({s:1,d})
    const x = bend(d)+bayX
    station(x+13,-d)
    sky.lamp(scene,x,-d+4)
    sky.lamp(scene,x+9,-d-5)
  }
  const drawGarages = garages(scene,vehicle,texture,put,sky)
  layer = desert
  for (const [d,type] of [[570,2],[1006,3],[1318,0],[2190,2],[2750,3],[3010,0]]) {
    const s = type%2 ? 1 : -1
    const x = worldX(s*26,d)-(s<0 ? bypass(d) : 0), z = -d
    stops.push({ s, d })
    for (const dz of [-6,6]) sky.lamp(desert,x-s*7,z+dz)
    if (type===3) {
      motel(x,z)
      continue
    }
    put(x,.025,z,20,.09,22,0xc59467)
    put(x+s*3,1.7,z,10,3.5,7,0xffdaa0)
    put(x+s*3,3.52,z,11,.24,7.5,0x623739)
    const board = new T.Mesh(new T.PlaneGeometry(10.8,5.2), new T.MeshBasicMaterial({map:roofMaps[type]}))
    board.rotation.x = -Math.PI/2
    board.position.set(x+s*3,3.7,z)
    desert.add(board)
    for (const k of [-1,1]) {
      put(x+s*6,3.8,z+k*3,.98,.68,1,0x897570)
      put(x+s*6,4.2,z+k*3,.65,.1,.65,0x45313d)
      if (type === 2) {
        put(x-s*6,4,z+k*4,.48,8,.5,0xbf3021)
        for (let n=0; n<4; n++) put(x-s*6,2*n+1,z+k*4,3-n*.5,.3,.3,0xffe3ac)
      } else {
        put(x-s*5,1.2,z+k*4,2,2.4,2,0xe5582e,rock)
        put(x-s*5,2.5,z+k*4,1.7,.2,1.7,0xfcd986,rock)
      }
      for (let j=0; j<5; j++) put(x-s*7+s*j*3,.09,z+k*9,.14,.03,3,0xffdc98)
    }
  }
  function home(d,side,setback,style) {
    const x = worldX(side*setback,d), z = -d
    const cream = 0xffe5b7, timber = 0x633a30
    const part = (u,y,v,w,h,l,color,shape=cube,tilt=0,yaw=0) =>
      put(x+side*u,y,z+v,w,h,l,color,shape,tilt*side,yaw*side)
    function gable(u,v,width,length,height,pitch,light,shade,cross=false) {
      const half = width/4
      for (const s of [-1,1]) {
        part(u+(cross?0:s*half),height,v+(cross?s*half:0),half*2/Math.cos(pitch)+.1,.33,
          length,s>0?light:shade,cube,-s*pitch,cross?-Math.PI/2:0)
      }
      part(u,height+half*Math.tan(pitch)+.16,v,.38,.21,length,cream,cube,0,cross?-Math.PI/2:0)
    }
    const gravel = [0xb67550,0xc29c73,0xe6c794][style]
    part(0,.005,0,24,.08,27,gravel)
    for (let i=0;i<60;i++) {
      part(random()*23-11.5,.054,random()*26-13,.16+random()*.42,.02,.17,
        i%2 ? 0xba8860 : 0xf1d39a)
    }
    if (style===0) {
      part(2,1.52,0,7,3,19,cream)
      gable(2,0,8.5,20,3.62,.20,0xc46035,0x863d29)
      part(4,4.36,-6,.46,2.7,.46,0x332733,rock)
      part(4,5.8,-6,.7,.21,.7,0x958172,rock)
      part(-4,.37,1,4.7,.7,13,0xd1a077)
      for (let i=-5;i<=7;i+=3) part(-6,1.65,i,.24,3,.24,timber)
      for (let i=-5;i<=7;i+=.74) part(-4,2.97,i,4.7,.18,.44,cream)
      for (let i=0;i<3;i++) part(-6.6-i*.63,.32-i*.09,1,.62,.63-i*.18,4,cream)
    } else if (style===1) {
      part(4,1.65,0,8,3.3,15,timber)
      part(3,3.5,0,12,.43,17,cream)
      part(3.3,3.78,0,10.2,.24,15.6,0x543934)
      part(5,4,-4,2.5,.4,3,0xa78d76)
      part(-2,.21,0,4.5,.4,13,0x855447)
      for (const i of [-5,0,5]) {
        part(-3.6,1.46,i,.32,2.9,.32,timber)
        part(-3.6,2.93,i,.78,.3,.78,0xffb42d)
        part(-3.6,3.14,i,.45,.2,.45,0xfff6c1)
      }
      for (let i=0;i<=24;i++) {
        const a = i*Math.PI/24
        part(-setback+14+(setback-20)*Math.sin(a),.09,9*Math.cos(a),2,.06,3.6,0xeed4a8,cube,0,a)
      }
      for (let i=0;i<7;i++) {
        const r = 1.9-i*.19
        part(-10+Math.cos(i*2.4)*i*.46,.52,i*.73-2,r,r,r*.86,0xf4d6b8,ridges[i%6],0,i)
      }
    } else {
      part(4,1.65,0,7,3.3,18,0xfff9de)
      part(-3,1.65,5,9,3.3,8,0xfff9de)
      gable(4,0,8.5,19,4.12,.36,0xfff7d9,0xbeb6a7)
      gable(-2,5,9,12,4.18,.36,0xe5d7bf,0xfffcdf,true)
      part(-2,.18,-2,5,.28,6,0xcda983)
      for (const i of [-4,0]) part(-4.2,1.58,i,.31,3.1,.31,timber)
      part(-2,3.13,-2,5,.2,5,0x978678)
      yucca(x-side*8,z-8,5)
    }
    yucca(x+side*9,z+10,4.5)
    stops.push({s:side,d})
    sky.lamp(layer,x-side*5,z)
  }
  const homes = [
    80,196,312,435,516,635,749,858,957,1065,1162,1280,
    2050,2150,2230,2290,2610,2705,2790,2880,2960,3065,3150,3220
  ]
  for (const [i,d] of homes.entries()) {
    const side = i%2 ? -1 : 1
    if (!(side>0 && nearStation(d)) && !stops.some(stop=>stop.s===side && Math.abs(stop.d-d)<37)) {
      anchor(desert,d,side)
      home(d,side,28+i*5%7,i%3)
    }
  }
  for (const side of [-1, 1]) {
    const atStop = (d,margin=0) => (side>0 && nearStation(d)) || stops.some(stop => stop.s === side && Math.abs(stop.d-d) < 17+margin)
    for (let d = -35; d < end; d += 31+random()*39) {
      if (lakeside(side,d)) continue
      const radius = 5+random()*4
      const center = 34+random()*11
      const axis = random()*Math.PI
      for (let i=0;i<27;i++) {
        const a = axis+i*2.4, reach = Math.sqrt(i)*3.8
        const z = -d+Math.sin(a)*reach*1.27
        if (lakeside(side,-z)) continue
        const r = radius*(1-i/30)*(.49+random()*.49)
        const gap = Math.max((side>0 && nearStation(-z) ? 54 : atStop(-z,r*1.3) ? 43 : 17)+r,center+Math.cos(a)*reach)
        const x = worldX(side*gap,-z)-(side<0 ? bypass(-z) : 0)
        const yaw = axis+random()*.65
        anchor(desert,-z,x)
        put(x,-.2,z,r,r*1.28,r*(.62+random()*.55),0xe3ccad,ridges[i%6],0,yaw)
        if (i<6) put(x+.5,r*.79,z-.6,r*.79,r*.97,r*.64,0xfff2da,ridges[(i+2)%6],0,yaw+.3)
      }
    }
    for (let d = -29; d < end; d += 3+random()*6) {
      if (atStop(d) || lakeside(side,d)) continue
      const x = worldX(side*(18+random()*12),d)-(side<0 ? bypass(d) : 0)
      anchor(desert,d,x)
      if (random()<.28) {
        yucca(x,-d,4+random()*3)
        if (random()<.44) yucca(x+side*4,-d+4,3+random())
      }
      for (let i=0;i<5;i++) {
        const sx = x+random()*7-3.5, sz = -d+random()*7-3.5
        if (random()<.5) put(sx,.24,sz,.48+random()*.66,.7,.68,0x74743c,rock,.22,i)
        else for (let j=0;j<5;j++) put(sx,.35,sz,.14,.7+random()*.71,.14,0xc89f50,blade,.91,j*2.4)
      }
    }
    layer = scene
    for (let d = -40; d < end; d += 8) {
      if (side>0 && nearStation(d)) continue
      const edge = bend(d) + side*(halfWidth(d)+.55)
      if (onWater(d)) {
        const x = edge+side*1.8
        put(x,.17,-d,.62,.77,1.23,0x98604b,rock,0,d)
        if (d%64 === 0 && side>0) {
          for (let i=0;i<8;i++) put(x+side*.72,.47,-d+i*.56,4.2,.24,.49,i%2 ? 0xab653f : 0xd69355)
          for (const z of [0,3.9]) put(x-side*1.16,.58,-d+z,.36,1.42,.36,0x563534)
        }
      } else if (side>0 || (!bypass(d) && !split(d))) {
        put(edge,.045,-d,.46,.12,2.8,0xffedba)
        put(edge,.13,-d+.78,.47,.08,1.18,0xe84821)
        if (d%32 === 0) put(edge+side*.49,.73,-d,.32,1.46,.49,0xffd574)
      }
    }
    layer = desert
  }
  for (let d = -22; d < end; d += 32) {
    if (nearStation(d)) continue
    const x = bend(d) + 15
    layer = d<blendEnd ? startDesert : d<stageStride+blendStart ? desert : crossings[0]
    if (d>=stageStride) break
    put(x, 4, -d, .28, 8, .28, 0x593136)
    put(x, 7.4, -d, 3.5, .23, .28, 0x512c3a)
    if (nearStation(d+32) || d+32>=stageStride || (d<blendEnd && d+32>=blendEnd)) continue
    for (const offset of [-1.4, 1.4]) {
      const wire = new T.QuadraticBezierCurve3(
        new T.Vector3(x+offset, 7.6, -d),
        new T.Vector3((x+bend(d+32)+15)/2+offset, 5.2, -d-16),
        new T.Vector3(bend(d+32)+15+offset, 7.6, -d-32))
      layer.add(new T.Line(new T.BufferGeometry().setFromPoints(wire.getPoints(8)),
        new T.LineBasicMaterial({ color: 0x482737 })))
    }
  }
  const relays = new T.Group()
  const finalGate = new T.Group()
  relays.add(finalGate)
  scene.add(relays)
  layer = relays
  for (let i = 1; i <= target; i++) {
    if (i===target) layer = finalGate
    const d = i*spacing, x = bend(d)
    const edge = halfWidth(d)+.4
    for (const s of [-1, 1]) {
      put(x+s*edge, 3.6, -d, .48, 7.2, .55, 0x29243b)
      put(x+s*edge, 3.6, -d+.3, .22, 7.2, .1, 0x44ffda)
      put(x-15+s, 8, -d, .25, 16, .25, 0xf3492c, cube, s*.1)
    }
    for (let j = 0; j < 8; j++) {
      put(x-15, j*2+1, -d, (2-j*.2)*2, .28, .28, 0xfff4cf)
    }
    put(x-15, 16, -d, .7, .7, .7, 0xff1723)
    const sign = texture(256, 32, c => {
      c.fillStyle = '#6fffd7'
      c.font = 'bold 25px monospace'
      c.textAlign = 'center'
      c.fillText(`>>> RELAY 0${i} <<<`, 128, 24)
    })
    put(x, .015, -d, edge*2, .02, 2.6, 0x26243d)
    put(x, .025, -d+1.3, edge*2, .02, .18, 0x44ffda)
    const board = new T.Mesh(new T.PlaneGeometry(17, 2.15), new T.MeshBasicMaterial({ map: sign, transparent: true }))
    board.rotation.x = -Math.PI/2
    board.position.set(x, .04, -d)
    layer.add(board)
  }
  const maps = [sand]
  for (const region of [forest,mountains]) {
    maps.push(highlands(region,region===mountains,put,texture,(d,x)=>anchor(region,d,x)))
  }
  crossings.forEach((group,i)=>crossingFloor(group,maps[i],maps[(i+1)%maps.length]))
  const stone = new T.MeshLambertMaterial({ vertexColors: true })
  const solid = new T.MeshLambertMaterial()
  for (const {layer, geometry, entries} of batches.values()) {
    const mesh = new T.InstancedMesh(geometry, geometry.attributes.color ? stone : solid, entries.length)
    mesh.castShadow = mesh.receiveShadow = true
    entries.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    layer.add(mesh)
  }
  const vergeColors = [0xffffff,0xa9cdac,0xb2d4ff].map(hex=>new T.Color(hex))
  let layout
  return (run,player)=>{
    const {time,stage,playtest,completedDistance,distance} = run
    drawGarages(run,player)
    const first = completedDistance===0
    const last = stage===2 && !playtest
    const previous = (stage+regions.length-1)%regions.length
    const next = (stage+1)%regions.length
    relays.visible = !playtest
    if (!first && distance<blendEnd) finalGate.position.set(-bend(stageStride),0,stageStride)
    else finalGate.position.set(0,0,0)
    const key = `${stage}:${first}:${last}`
    if (layout!==key) {
      layout = key
      startDesert.visible = first
      finishSnow.visible = last
      regions.forEach((region,i)=>{
        region.visible = i===stage
        const crossing = crossings[i]
        crossing.visible = (i===stage && !last) || (i===previous && !first)
        // Follow the same coordinate reset as the road, including its lateral bend.
        if (i===previous) crossing.position.set(-bend(stageStride),0,stageStride)
        else crossing.position.set(0,0,0)
      })
      const tint = new T.Color()
      for (const {colors,from} of verges) {
        for (let i=0;i<colors.count;i+=2) {
          const d = from+i/2
          tint.copy(vergeColors[stage])
          if (!first && d<blendEnd) tint.lerpColors(vergeColors[previous],vergeColors[stage],biomeBlend(d))
          if (!last && d>stageStride+blendStart) tint.lerp(vergeColors[next],biomeBlend(d-stageStride))
          colors.setXYZ(i,tint.r,tint.g,tint.b)
          colors.setXYZ(i+1,tint.r,tint.g,tint.b)
        }
        colors.needsUpdate = true
      }
    }
    crests.offset.set(.04*time,.13*time)
    swell.offset.set(-.07*time,-.08*time)
    ripples.offset.set(.012*Math.sin(time*1.4),.006*time)
  }
}
