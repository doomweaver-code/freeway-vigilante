import * as T from 'three'
import { bend, blendEnd, blendStart, bypass, end, halfWidth, nearStation, split, stageStride } from './route.js'

// Notched whorls keep the different tiers legible from directly above.
function firCrown() {
  const vertices = []
  const rim = i=>{
    const angle = i*Math.PI/9
    const radius = i%2 ? .54 : .9+.1*Math.cos(angle*4)
    return [Math.cos(angle)*radius,i%2 ? .21 : 0,Math.sin(angle)*radius]
  }
  for (let i=0;i<18;i++) vertices.push(0,1,0,...rim(i+1),...rim(i))
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.computeVertexNormals()
  return geometry
}

const river = d=>35+6*Math.sin(d*.036)+4*Math.sin(d*.063)
const width = d=>5.8+1.3*Math.sin(d*.091)

function stream(group,random) {
  const positions = [], colors = [], indices = []
  const banks = [0x9aab8b,0xd2cbae,0x86c1b0,0x418f8c,0x286d79,0x418f8c,0x86c1b0,0xd2cbae,0x9aab8b]
  for (let d=-60;d<=end;d+=2) {
    const start = positions.length/3
    const stop = nearStation(d)
    const taper = (stop ? T.MathUtils.smoothstep(Math.abs(d-stop),18,36) : 1) *
      T.MathUtils.smoothstep(d,blendEnd,blendEnd+50) *
      (1-T.MathUtils.smoothstep(d,stageStride+blendStart-50,stageStride+blendStart))
    const mid = bend(d)+river(d), r = width(d)
    const edges = [-r-2,-r-.7,-r,-r+.9,0,r-.9,r,r+.7,r+2]
    edges.forEach((offset,i)=>{
      positions.push(mid+(offset+random()*.48)*taper,-.04,-d)
      colors.push(...new T.Color(banks[i]).multiplyScalar(.9+random()*.17).toArray())
      const a = start+i, b = a-edges.length
      if (start && i) indices.push(b-1,b,a,a,a-1,b-1)
    })
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const water = new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true}))
  water.receiveShadow = true
  group.add(water)
}

export function highlands(group,snow,put,texture,anchor) {
  let seed = snow ? 473 : 827
  const random = ()=>(seed=seed*16807%2147483647)/2147483647
  const pick = values=>values[Math.floor(random()*values.length)]
  const ground = texture(256,256,c=>{
    c.fillStyle = snow ? '#c5d6ee' : '#819440'
    c.fillRect(0,0,256,256)
    const palette = snow ? ['#e5efff','#afc6e5','#dce9ff'] : ['#a8ae53','#637e41','#526f42']
    for (let i=0;i<600;i++) {
      const x = random()*256, y = random()*256
      c.fillStyle = pick(palette)
      for (let j=0;j<15;j++) c.fillRect(x+random()*15|0,y+random()*10|0,1+random()*5|0,2)
    }
  })
  ground.repeat.set(25,(end+600)/48)
  const floor = new T.Mesh(new T.PlaneGeometry(1200,end+600),new T.MeshLambertMaterial({map:ground}))
  floor.rotation.x = -Math.PI/2
  floor.position.set(0,-.06,-end/2)
  floor.receiveShadow = true
  group.add(floor)
  if (!snow) stream(group,random)

  const crown = firCrown(), stone = new T.DodecahedronGeometry(), crag = new T.IcosahedronGeometry()
  const trunk = new T.CylinderGeometry(.55,1,1,5)
  function pine(x,z,r) {
    const h = r*(3.4+random()*1.9)
    const hue = pick([[0x103c36,0x17604a,0x33835a,0x70a962],[0x102f35,0x184640,0x216358,0x478c70]])
    const angle = random()*6
    put(x,h*.35,z,.3,h*.7,.3,0x604438,trunk)
    for (let i=0;i<4;i++) {
      const size = r*(1-i*.19), y = h*(.18+i*.16), yaw = angle+i*1.48
      put(x,y,z,size,h*.37,size,hue[i],crown,0,yaw)
      if (snow) put(x,y+h*.09,z,size*.79,h*.29,size*.79,i<2 ? 0xa2badf : 0xeef8ff,crown,0,yaw)
    }
  }
  function snag(x,z) {
    put(x,4,z,.32,8,.32,0x947960,trunk,.11)
    for (let i=0;i<6;i++) {
      const a = i*2.4
      put(x+Math.cos(a)*.92,4+i*.56,z-Math.sin(a)*.92,.12,2.8,.12,0xd2bea1,trunk,-.83,a)
    }
  }
  for (const side of [-1,1]) {
    for (let d=-45;d<end;d+=3+random()*2) {
      if (side<0 && d>2315 && d<2575) continue
      if (side>0 && nearStation(d)) continue
      const offset = side<0 ? bypass(d)+10*split(d) : 0
      const edge = halfWidth(d)+offset+(side<0 && offset ? 5 : 2)
      const xAt = gap=>bend(d)+side*gap
      const meadow = Math.sin(d*.061+side*2)+Math.sin(d*.025)>1
      anchor(d,side)
      if (!snow && side>0) {
        for (const bank of [-1,1]) {
          const r = .32+random()*1.12
          put(xAt(river(d)+bank*(width(d)+random()*2)),.1,-d,r,r*.86,r*.78,
            pick([0xc7c6af,0xe4d8c3,0xaaaead]),stone,.24,d)
        }
      }
      if (snow) {
        const size = 1.5+random()*1.9
        put(xAt(edge+size),.12,-d,size*1.15,size*.86,3.6,0xf4faff,stone,.17,random()*.4)
        const ridge = 37+12*Math.sin(d*.04+side)+random()*6
        for (let j=0;j<3;j++) {
          const r = 4+random()*5, h = r*(.83+random())
          const x = xAt(Math.max(edge+r+4,ridge+j*10))
          put(x,0,-d,r,h,r*.93,pick([0x505e7e,0x667798,0x8291af]),crag,.26,d)
          put(x-side*r*.09,h*.39,-d,r*.73,h*.7,r*.71,0xd8e7ff,crag,.26,d)
        }
      }
      for (let j=0;j<8;j++) {
        const gap = edge+1+random()*47, at = d+random()*4-2
        const r = 1.9+random()*2.6
        if (gap<edge+r || (!snow && side>0 && Math.abs(gap-river(at))<width(at)+r)) continue
        const x = xAt(gap)
        anchor(at,x)
        if (random()<(meadow ? .78 : .18)) {
          const size = .35+random()*.91
          put(x,.35,-at,size,size*.84,size*.9,snow ? 0xf2f9ff : pick([0xa9bda1,0x799b77,0xc3cca0]),stone,.2,at)
        } else if (random()<.045) snag(x,-at)
        else if (!snow && random()<.24) {
          for (let i=0;i<4;i++) put(x+r*.41*Math.cos(i*2.4),5+i*.5,-at+r*.41*Math.sin(i*2.4),
            r*.67,r*.84,r*.68,[0x467837,0x639538,0x8caf41,0xacbf4b][i],stone,.3,i)
        } else pine(x,-at,r)
      }
    }
  }
  return ground
}
