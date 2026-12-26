import * as T from 'three'
import { elevation, worldX } from './route.js'

// Only shade the wet triangles. No second scene render or framebuffer copy.
const limit = 4
export function poolMaterial() {
  return new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    defines:{ MAX_CARS:limit },
    uniforms:{
      skyTint:{value:new T.Color()}, sunlight:{value:new T.Color()},
      clock:{value:0}, lamps:{value:0}, level:{value:0}, count:{value:0},
      poses:{value:Array.from({length:limit},()=>new T.Vector4())},
      sizes:{value:Array.from({length:limit},()=>new T.Vector2())},
      paints:{value:Array.from({length:limit},()=>new T.Color())}
    },
    vertexShader:`
      varying vec2 road, pool;
      void main() {
        road = position.xz;
        pool = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 road, pool;
      uniform float clock, lamps, level;
      uniform vec3 skyTint, sunlight, paints[MAX_CARS];
      uniform int count;
      uniform vec4 poses[MAX_CARS];
      uniform vec2 sizes[MAX_CARS];
      void main() {
        vec2 pixel = floor(road * 8.) / 8.;
        float wave = sin(pixel.y*13. + clock*4. + sin(pixel.x*2.))
                   + .55*cos(pixel.y*21. - clock*6. + pixel.x);
        float shimmer = .5 + .32*wave;
        vec3 color = skyTint * (.55 + .4*pool.y + .22*shimmer)
                   + sunlight * smoothstep(.65,1.,shimmer);
        for (int i=0; i<MAX_CARS; ++i) {
          if (i>=count) break;
          vec2 delta = pixel - poses[i].xy + vec2(.13*wave,.06*wave);
          vec2 axis = poses[i].zw;
          vec2 local = vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
          // Fold a foreshortened hood, glass and roof out from the closest bumper.
          float depth = abs(local.y) - sizes[i].y;
          float t = depth / (2.*sizes[i].y);
          float x = abs(local.x) / sizes[i].x;
          float edge = .98 - .2*smoothstep(.24,.52,t) - .13*smoothstep(.68,1.,t);
          float body = (1.-smoothstep(edge-.08,edge,x)) * (1.-smoothstep(.62,1.,t));
          vec3 paint = paints[i] * (.42 + .38*shimmer) + .015;
          if (t<.07 || (t>.27 && t<.47 && x<.71)) paint = skyTint*.10;
          if (t>.46 && t<.50 && x<.68) paint = skyTint*1.4;
          if (x>.8 && t<.32) paint *= .35;
          color = mix(color,paint,body*(.76+.23*shimmer));
          float lamp = (1.-smoothstep(.05,.36,abs(x-(sizes[i].x<.65 ? 0. : .63))))
                     * (1.-smoothstep(.35,3.4,depth));
          vec3 light = local.y<0. ? vec3(1.,.72,.28) : vec3(.95,.045,.012);
          color += lamp*light*lamps*(.45+.85*shimmer);
        }
        gl_FragColor = vec4(color,.45+.4*level);
        #include <colorspace_fragment>
      }`
  })
}

export function reflectTraffic(material,vehicles,patch,time,level,lamps,fill,sun) {
  const u = material.uniforms
  u.clock.value = time
  u.level.value = level
  u.lamps.value = lamps
  u.skyTint.value.copy(fill.color).multiplyScalar(.19*fill.intensity)
  u.sunlight.value.copy(sun.color).multiplyScalar(.07*sun.intensity)
  const x = worldX(patch.x,patch.d), y = elevation(patch.x,patch.d)
  let count = 0
  for (const {body,paint,width,length} of vehicles) {
    const p = body.position
    if (!body.visible || Math.abs(p.y-y)>1.5 || Math.abs(p.x-x)>8 || Math.abs(p.z+patch.d)>5+3*length) continue
    const yaw = body.rotation.y
    u.poses.value[count].set(p.x,p.z,Math.cos(yaw),-Math.sin(yaw))
    u.sizes.value[count].set(width,length)
    u.paints.value[count].copy(paint ?? body.material.color)
    if (++count===limit) break
  }
  u.count.value = count
}
