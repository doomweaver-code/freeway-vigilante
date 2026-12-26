import * as T from 'three'
import { bayX, bend, stations, worldX } from './route.js'

const ease = T.MathUtils.smoothstep

export function garages(scene,vehicle,texture,put,sky) {
  const apron = texture(64,256,c=>{
    c.fillStyle = '#514952'
    c.fillRect(0,0,64,256)
    c.fillStyle = '#ffce60'
    for (const x of [4,57]) c.fillRect(x,0,3,256)
    c.fillStyle = '#16776d'
    c.fillRect(7,12,50,141)
    c.fillStyle = '#ffeab3'
    c.font = 'bold 19px monospace'
    c.textAlign = 'center'
    c.fillText('STOP',32,42)
    for (const y of [74,116,184,220]) for (let i=0;i<16;i++) {
      c.fillRect(30-i,y+i,5,7)
      c.fillRect(30+i,y+i,5,7)
    }
  })
  const neon = texture(160,40,c=>{
    c.fillStyle = '#173138'
    c.fillRect(0,0,160,40)
    c.strokeStyle = '#ff9a50'
    c.lineWidth = 4
    c.strokeRect(2,2,156,36)
    c.fillStyle = '#70ffe0'
    c.font = 'bold 24px monospace'
    c.textAlign = 'center'
    c.fillText('HIGH SPUR',80,28)
  })
  const slats = texture(48,64,c=>{
    for (let i=0;i<64;i+=8) {
      c.fillStyle = '#348c89'
      c.fillRect(0,i,48,8)
      c.fillStyle = '#76d6b5'
      c.fillRect(0,i,48,2)
      c.fillStyle = '#1b4050'
      c.fillRect(0,i+6,48,2)
    }
    c.fillStyle = '#ffce60'
    c.fillRect(0,60,48,4)
  })
  function panel(x,y,z,w,h,map) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
    mesh.position.set(x,y,z)
    mesh.rotation.x = -Math.PI/2
    scene.add(mesh)
    return mesh
  }
  const shutters = stations.map(d=>{
    const x = worldX(bayX,d)
    panel(x,4.2,-d-10,11,2.75,neon)
    sky.neon(scene,x,-d-10)
    put(x,.08,-d-5,7,.12,8,0x27212c)
    for (const side of [-1,1]) {
      put(x+side*3.5,1.7,-d-5,.48,3.5,9,0xf7c16f)
      put(x+side*3.5,3.5,-d-5,.57,.3,9,0xf44f29)
    }
    const pad = panel(worldX(14.9,d-19),.11,-d+19,6.4,38,apron)
    pad.rotation.z = -Math.atan((bend(d)-bend(d-38))/38)
    for (let gap=-55;gap<=29;gap+=2) {
      const width = 8+Math.max(0,1-Math.abs(gap)/32)*10
      put(worldX(11.5+width/2,d+gap),.004,-d-gap,width,.03,2.1,0x927c68)
    }
    return panel(x,3.5,-d-5,6.6,8,slats)
  })
  const passing = ['Hatch','Panel','Estate','Landau','Sunbird','Saloon'].map(vehicle)
  const flash = new T.PointLight(0x91edff,0,10)
  scene.add(flash)
  const sparks = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),38)
  sparks.frustumCulled = false
  scene.add(sparks)
  const chip = new T.Object3D()
  const tint = new T.Color()
  return (run,player)=>{
    const pit = run.service
    const t = pit?.age ?? 0
    const enter = ease(t,.26,1.06)-ease(t,4.73,5.56)
    const open = ease(t,0,.42)-ease(t,1.06,1.45)+ease(t,4.26,4.74)-ease(t,5.23,5.6)
    shutters.forEach((door,i)=>{
      const lift = pit?.stop===stations[i] ? open : 0
      door.scale.y = 1-.98*lift
      door.position.z = -stations[i]-5-3.92*lift
    })
    passing.forEach((car,i)=>{
      car.visible = !!pit
      if (!pit) return
      const gap = ((t*(88+i*7)+i*21)%145)-55
      const d = run.distance+gap
      car.position.set(worldX([-8.6,-4.3,0,4.3,8.6,-4.3][i],d),0,-d)
      car.visible = gap> -run.view.behind && gap<run.view.ahead && t>.4 && t<5.2
    })
    sparks.visible = t>1.14 && t<4.23
    flash.intensity = 0
    if (!pit) return
    const x = worldX(bayX,pit.stop), z = -pit.stop-5
    player.position.x = T.MathUtils.lerp(player.position.x,x,enter)
    player.position.z = T.MathUtils.lerp(player.position.z,z,enter)
    player.position.y += .16*enter
    if (!sparks.visible) return
    const side = Math.sin(t*11)>0 ? 1 : -1
    const intensity = .5+.5*Math.sin(t*63)
    flash.position.set(x+side*2.7,4.3,z+Math.sin(t*7)*2)
    flash.intensity = 13+intensity*78
    for (let i=0;i<sparks.count;i++) {
      const age = (t*4.6+i*.618)%1, angle = i*2.4+t*.64
      const radius = age*(1+i%5)
      chip.position.copy(flash.position)
      chip.position.x += Math.cos(angle)*radius
      chip.position.z += Math.sin(angle)*radius
      chip.scale.set(.13,.12,(1-age)*(.43+.38*intensity))
      chip.rotation.y = Math.PI/2-angle
      chip.updateMatrix()
      sparks.setMatrixAt(i,chip.matrix)
      sparks.setColorAt(i,tint.setHex(age<.22 ? 0xffffff : i%3 ? 0xffbb32 : 0x65eaff))
    }
    sparks.instanceMatrix.needsUpdate = sparks.instanceColor.needsUpdate = true
  }
}
