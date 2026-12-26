import * as T from 'three'

// Irregular overlapping lobes with a pixel-stepped sunlit edge and shaded underside.
const maps = Array.from({length:6},(_,variant)=>{
  const pixels = new Uint8Array(32*32*4)
  for (let i=0;i<9;i++) {
    const angle = i*2.4+variant
    const offset = i===0 ? 0 : 6+2*Math.sin(i*4+variant)
    const cx = 15.5+offset*Math.cos(angle), cy = 15.5+offset*Math.sin(angle)
    const radius = i===0 ? 9 : 6+Math.cos(i*3+variant)
    for (let y=1;y<31;y++) for (let x=1;x<31;x++) {
      const r = Math.hypot(x-cx,y-cy)/radius
      if (r>=1) continue
      const shade = Math.round((x+y-31+(x-cx)+(y-cy))/10)
      const value = T.MathUtils.clamp(206+shade*23,115,255)
      const j = (y*32+x)*4
      const alpha = r>.88 ? 135 : 255
      if (pixels[j+3]>alpha) continue
      pixels.set([value,value,value,alpha],j)
    }
  }
  const map = new T.DataTexture(pixels,32,32)
  map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  return map
})

const plane = new T.PlaneGeometry(2,2)
export function cloudPuff(scene,index,color=0xffffff) {
  const puff = new T.Mesh(plane,new T.MeshBasicMaterial({
    map:maps[index%maps.length],color,transparent:true,depthWrite:false
  }))
  puff.rotation.x = -Math.PI/2
  puff.visible = false
  scene.add(puff)
  return puff
}
