import { fork, halfWidth, onWater } from './route.js'

export const cycle = 174
export function waterLevel(time) {
  const t = time%cycle
  const level = Math.max(0,Math.min(1,(t-57)/14,(122-t)/26))
  return level*level*(3-2*level)
}

// One repeatable outline per road cell. The loop shift is exactly 136 cells.
function puddles(from,to) {
  const result = []
  for (let cell=Math.floor((from-7)/24);cell<=Math.floor((to+7)/24);cell++) {
    const seed = (cell%136+136)%136
    const d = cell*24+12+3*Math.sin(seed*9)
    if (d<from-7 || d>to+7 || onWater(d-7) || onWater(d+7)) continue
    const split = d>fork[0]-8 && d<fork[1]+8
    const x = split ? (seed%2 ? -5 : 5) : Math.sin(seed*2.17)*(halfWidth(d)-4)
    // Vary the aspect ratio while keeping the wet footprint near 42 square metres.
    const radiusX = 3.14+.15*Math.sin(seed*1.7)
    const radiusD = 13.28/radiusX
    const points = []
    for (let i=0;i<48;i++) {
      const a = i*Math.PI/24
      const r = 1+.045*Math.sin(a*3+seed)+.018*Math.cos(a*5-seed)
      points.push([radiusX*r*Math.cos(a),radiusD*r*Math.sin(a)])
    }
    result.push({x,d,points})
  }
  return result
}

export const patches = puddles(-120,3500)

function inside(points,x,z) {
  let hit = false
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const [a,b] = points[i], [c,d] = points[j]
    if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) hit = !hit
  }
  return hit
}

export function tireContact(run) {
  const scale = waterLevel(run.time)
  if (scale<.15 || run.boat || run.wreck) return 0
  const sin = Math.sin(run.yaw || 0), cos = Math.cos(run.yaw || 0)
  for (const patch of patches) {
    if (Math.abs(run.distance-patch.d)>9 || Math.abs(run.x-patch.x)>6) continue
    for (const side of [-1.16,1.16]) for (const axle of [-1.55,1.55]) {
      const x = run.x+cos*side+sin*axle
      const d = run.distance+cos*axle-sin*side
      if (inside(patch.points,(x-patch.x)/scale,(d-patch.d)/scale)) return scale
    }
  }
  return 0
}
