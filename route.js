export const spacing = 660
export const target = 5
export const stages = ['Mojave Desert', 'Northern California Forest', 'Snowy Mountains']
export const stations = [156,1140,2100,2880]
export const bayX = 21
export const nearStation = d => stations.find(stop=>d>=stop-60 && d<=stop+38)
export function turnout(d) {
  const stop = nearStation(d)
  if (!stop) return 0
  return 4.5*(ramp(d,stop-60,stop-36)-ramp(d,stop+15,stop+38))
}
export const stageStride = 3264
export const blendStart = -168, blendEnd = 120
export const biomeBlend = offset => ramp(offset,blendStart,blendEnd)

export function snowCover(run) {
  if (run.stage===0 && run.completedDistance>0) return 1-biomeBlend(run.distance)
  if (run.stage===1) return biomeBlend(run.distance-stageStride)
  if (run.stage!==2) return 0
  return biomeBlend(run.distance)*(run.playtest ? 1-biomeBlend(run.distance-stageStride) : 1)
}
export const end = spacing * target + 120
export const flood = [spacing*2+80, spacing*3-45]
export const onWater = d => d >= flood[0] && d < flood[1]
export const bypassStart = flood[0]-72
export const bypassEnd = flood[1]+72
export const fork = [2310,2580]
export const craft = [-5,4,-4,5,-5,4].map((x,i) => ({
  x, distance:flood[0]+48+i*87, model:i%2 ? 'Kayak' : 'Rowboat', width:i%2 ? .53 : 1
}))
export const craftX = (boat,time) => boat.x+.32*Math.sin(time*1.6+boat.distance)
export const craftYaw = (i,time) => -.24*Math.cos(i*3)-.09*Math.sin(time*2.3+i)

function ramp(d, from, to) {
  const t = Math.max(0, Math.min(1, (d-from)/(to-from)))
  return t*t*(3-2*t)
}

export const bend = d => 13*ramp(d, 320, 510) - 18*ramp(d, 860, 1100)
  + 14*ramp(d, 1540, 1740) - 12*ramp(d, 2100, 2280) + 16*ramp(d, 2800, 3050)
export const heading = d => -Math.atan((bend(d + 1) - bend(d - 1)) / 2)
export const bypass = d => 27*(ramp(d,bypassStart,flood[0]-5)-ramp(d,flood[1]+5,bypassEnd))
export function viewBounds(top,rise=0) {
  // Include the longest vehicle, its airborne shadow and one frame of travel.
  const forward = top*(1.36-rise)
  return { top, rise, forward, ahead:forward+12, behind:2*top-forward+9 }
}
export const halfWidth = d => 11.5 - 3*(ramp(d, 645, 725) - ramp(d, 800, 880))

// Jolt uses road-local coordinates: the left half of the road peels away as a deck.
export const split = d => ramp(d,fork[0],fork[0]+65)-ramp(d,fork[1]-65,fork[1])
export const elevation = (x,d) => x<0 ? 7*split(d) : 0
export const worldX = (x,d) => bend(d)+x-(x<0 ? 10*split(d) : 0)
export const cameraX = run => worldX(run.x*.1,run.distance)+
  ramp(run.x,10,15)*turnout(run.distance)/4.5*Math.max(4,28-run.viewWidth)
export const grade = (x,d) => Math.atan((elevation(x,d+1)-elevation(x,d-1))*.5)
export const forkYaw = (x,d) => x<0 ? Math.atan(5*(split(d+1)-split(d-1))) : 0
export function laneBounds(x,d,edge) {
  const rail = Math.min(1.95,Math.max(0,Math.min(d-fork[0],fork[1]-d))*.13)
  return x<0 ? [-edge+rail*.7,-rail] : [rail,edge-rail*.7]
}
