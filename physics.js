import { bypass, end, fork, halfWidth, laneBounds, turnout } from './route.js'

// Simulate in road coordinates: X across lanes, Z along the route. Three.js
// bends this same coordinate system around the desert when drawing each body.
export function createPhysics(J) {
  const settings = new J.JoltSettings()
  settings.mMaxBodies = 64
  const layers = new J.BroadPhaseLayerInterfaceTable(4, 1)
  const road = new J.BroadPhaseLayer(0)
  layers.MapObjectToBroadPhaseLayer(0, road)
  layers.MapObjectToBroadPhaseLayer(1, road)
  layers.MapObjectToBroadPhaseLayer(2, road)
  layers.MapObjectToBroadPhaseLayer(3, road)
  J.destroy(road)
  const pairs = new J.ObjectLayerPairFilterTable(4)
  pairs.EnableCollision(0, 1)
  pairs.EnableCollision(1, 1)
  // Only free-moving wrecks (3) contact the floor (2).
  for (let layer=0; layer<4; layer++) pairs.EnableCollision(layer, 3)
  settings.mBroadPhaseLayerInterface = layers
  settings.mObjectLayerPairFilter = pairs
  settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(layers, 1, pairs, 4)
  const world = new J.JoltInterface(settings)
  J.destroy(settings)
  const system = world.GetPhysicsSystem()
  const bodies = system.GetBodyInterface()
  const position = new J.RVec3(0, 0, 0)
  const velocity = new J.Vec3(0, 0, 0)
  const rotation = new J.Quat(0, 0, 0, 1)
  const active = new Map()
  const contacts = new Set()
  let floor

  function roll(car, other) {
    if (!floor) {
      velocity.Set(50, 1, end/2+100)
      const shape = new J.BoxShape(velocity, .05)
      position.Set(0, -1.55, end/2)
      const config = new J.BodyCreationSettings(shape, position, rotation, J.EMotionType_Static, 2)
      config.mFriction = .85
      floor = bodies.CreateBody(config)
      J.destroy(config)
      bodies.AddBody(floor.GetID(), J.EActivation_DontActivate)
    }
    const body = active.get(car)
    bodies.SetObjectLayer(body.GetID(), 3)
    const props = body.GetMotionProperties()
    const mass = body.GetShape().GetMassProperties()
    mass.ScaleToMass(1/props.GetInverseMass())
    props.SetMassProperties(J.EAllowedDOFs_All, mass)
    J.destroy(mass)
    props.SetGravityFactor(2.6)
    props.SetAngularDamping(.64)
    body.SetFriction(.46)
    body.SetRestitution(.22)
    const motion = body.GetLinearVelocity()
    const vx = motion.GetX(), vz = motion.GetZ()
    const defeat = car.defeat
    const burning = ['heavy','patrol','limo','slicer','spider'].includes(car.kind)
    // A light bike can impart little linear change to the heavier rival.
    const force = defeat ? Math.min(25,16+Math.abs(vz)*.13) : Math.min(30,Math.max(burning ? 18 : 0,car.impulse))
    const side = defeat ? defeat.side : Math.max(-1, Math.min(1, car.x-other.x))
    const pitch = defeat ? force*(defeat.front ? -.21 : .21) :
      burning ? Math.sign(vz-car.vz)*force*.38 : (vz-car.vz)*.32
    const spin = (defeat ? 0 : (car.vx-vx)*.55) + side*force*.75
    velocity.Set(vx+(defeat && !burning ? side*9 : 0), force*.42, vz)
    body.SetLinearVelocity(velocity)
    velocity.Set(pitch, body.GetAngularVelocity().GetY(), spin)
    body.SetAngularVelocity(velocity)
    const yaw = car.yaw || 0
    car.wreck = { age: 0, height: .55, rotation: [0,-Math.sin(yaw/2),0,Math.cos(yaw/2)],
      front: defeat ? defeat.front : other.distance > car.distance,
      burning, disabled: !!defeat }
    car.defeat = null
  }

  function add(car, player) {
    const [w, l] = car.kind === 'bike' ? [.48, 1.4]
      : car.kind === 'heavy' ? [1.43, 2.68] : car.kind === 'limo' ? [1.2,3.61] : [1.08, 2.3]
    velocity.Set(w, .55, l)
    const shape = new J.BoxShape(velocity, .12)
    position.Set(car.x, 0, car.distance)
    const config = new J.BodyCreationSettings(shape, position, rotation, J.EMotionType_Dynamic, player ? 0 : 1)
    config.mAllowedDOFs = J.EAllowedDOFs_TranslationX | J.EAllowedDOFs_TranslationZ | J.EAllowedDOFs_RotationY
    config.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia
    config.mMassPropertiesOverride.mMass = { bike: 375, heavy: 2100, limo: 1950, civilian: 1240 }[car.kind] ?? 1550
    config.mGravityFactor = 0
    config.mLinearDamping = 0
    config.mAllowSleeping = false
    config.mRestitution = .42
    config.mFriction = .18
    const body = bodies.CreateBody(config)
    J.destroy(config)
    velocity.Set(car.steer ?? 0, 0, car.speed)
    body.SetLinearVelocity(velocity)
    bodies.AddBody(body.GetID(), J.EActivation_Activate)
    active.set(car, body)
    return body
  }

  function remove(car) {
    const body = active.get(car)
    bodies.RemoveBody(body.GetID())
    bodies.DestroyBody(body.GetID())
    car.yaw = car.spinRate = car.skid = 0
    car.wreck = null
    car.touching = false
    active.delete(car)
  }

  function reset() {
    for (const car of active.keys()) remove(car)
    if (floor) {
      bodies.RemoveBody(floor.GetID())
      bodies.DestroyBody(floor.GetID())
      floor = null
    }
    contacts.clear()
  }

  function step(run, cars, dt) {
    for (const car of active.keys()) {
      if (car !== run && !cars.includes(car)) remove(car)
      else if (car === run && car.wreck && (car.wreck.age > 4 ||
        (car.wreck.age > 1.5 && car.wreck.height < 1.15))) {
        remove(car)
        run.drift = 0
        run.wheel = 0
        run.speed = Math.max(28, run.speed)
        run.hit = .5
      }
    }
    if (!run.boat && !active.has(run)) add(run,true)
    for (const car of cars) {
      const body = active.get(car) ?? add(car, false)
      if (car.defeat) roll(car)
    }
    // Grip comes back progressively. Leave Jolt's angular impulse intact
    // during a skid, then steer toward the closest forward-facing angle.
    for (const [car, body] of active) {
      if (car.wreck) continue
      car.skid = Math.max(0, (car.skid || 0)-dt)
      const yaw = car.yaw || 0
      const spin = body.GetAngularVelocity().GetY()
      const player = car===run
      const speed = Math.max(0,car.speed)
      const slip = player && run.sliding && run.braking
      const lock = Math.min(.54,18/Math.max(1,speed))*(slip ? 1.28 : 1)
      const desired = player ? run.wheel*lock : Math.atan2(car.steer,Math.max(4,speed))
      // The steering lock tightens at speed. At rest there is no wheel travel to turn the body.
      const rate = Math.min(speed*.18,2.85,140/Math.max(1,speed))
      const target = Math.max(-rate,Math.min(rate,(desired-yaw)*(player ? 16 : 10)))
      const turn = car.skid ? spin*Math.exp(-.85*dt) : speed ? target+(spin-target)*Math.exp(-32*dt) : 0
      velocity.Set(0,turn,0)
      body.SetAngularVelocity(velocity)
      const motion = body.GetLinearVelocity()
      const angle = yaw+turn*dt
      const grip = car.skid ? (player ? 4 : 1.1) : slip ? 7 : player ? (run.stagger ? 5 : 32) : 16
      const traction = 1-Math.exp(-grip*(player ? 1-.85*run.slip : 1)*dt)
      const lateral = player ? run.drift : motion.GetX()
      const aim = car.skid ? 0 : player ? speed*Math.sin(Math.max(-lock,Math.min(lock,angle)))
        : speed*Math.tan(Math.max(-.9,Math.min(.9,angle)))
      car.vx = player && !speed ? 0 : lateral+(aim-lateral)*traction
      car.vz = player ? Math.sqrt(Math.max(0,speed*speed-car.vx*car.vx))
        : speed+(motion.GetZ()-speed)*Math.exp(-(car.skid ? 1.1 : car===run.heavy ? 9 : 4)*dt)
      velocity.Set(car.vx,0,car.vz)
      body.SetLinearVelocity(velocity)
    }
    world.Step(dt, 1)
    let contact = null
    for (const [car, body] of active) {
      const p = body.GetPosition()
      const edge = halfWidth(p.GetZ())
      const offset = car === run ? 0 : bypass(p.GetZ())
      const priorX = car.x
      const extra = car===run ? turnout(p.GetZ()) : 0
      car.x = Math.max(-edge-offset, Math.min(edge-offset+extra, p.GetX()))
      if (p.GetZ()>fork[0] && p.GetZ()<fork[1]) {
        const [min,max] = laneBounds(car.distance<=fork[0] ? car.x : priorX,p.GetZ(),edge)
        car.x = Math.max(min,Math.min(max,car.x))
      }
      car.distance = p.GetZ()
      const q = body.GetRotation()
      car.yaw = Math.atan2(2*q.GetW()*q.GetY(), 1-2*q.GetY()**2)
      car.spinRate = body.GetAngularVelocity().GetY()
      const motion = body.GetLinearVelocity()
      if (car.wreck) {
        car.vx = motion.GetX()
        car.vz = motion.GetZ()
        car.wreck.age += dt
        car.wreck.height = p.GetY()+.55
        // Reflection of the road's +Z into Three's -Z reverses X and Y rotations.
        car.wreck.rotation = [-q.GetX(),-q.GetY(),q.GetZ(),q.GetW()]
      }
      car.impulse = car.wreck ? 0 : Math.hypot(motion.GetX()-car.vx, motion.GetZ()-car.vz)
      if (car.x !== p.GetX()) {
        position.Set(car.x, p.GetY(), car.distance)
        bodies.SetPosition(body.GetID(), position, J.EActivation_Activate)
      }
      if (car === run) {
        run.drift = motion.GetX()
        run.speed = Math.hypot(run.drift, Math.max(0,motion.GetZ()))
      }
    }
    const vehicles = [run, ...cars]
    const current = new Set()
    for (let i=run.boat ? 1 : 0; i<vehicles.length; i++) {
      const a = vehicles[i]
      const id = active.get(a).GetID()
      for (let j=i+1; j<vehicles.length; j++) {
        const b = vehicles[j]
        const other = active.get(b).GetID()
        const touching = system.WereBodiesInContact(id, other)
        if (i === 0) b.touching = touching
        if (!touching) continue
        const key = `${id.GetIndexAndSequenceNumber()}:${other.GetIndexAndSequenceNumber()}`
        current.add(key)
        if (contacts.has(key)) continue
        const disabled = b.wreck?.burning || b.wreck?.disabled
        const change = a.impulse+b.impulse
        const severity = Math.min(1, change/36)
        if (change > 42 && !a.wreck && !b.wreck && !(i===0 && run.exitGrace)) {
          for (const car of [a,b]) {
            if (car.kind !== 'bike' && (car.impulse > 18 || car === run.heavy || car === run.pursuit)) {
              roll(car, car === a ? b : a)
            }
          }
        }
        if (severity > .12) {
          for (const car of [a,b]) car.skid = Math.max(car.skid, severity*(car === run ? .32 : .58))
        }
        if (severity>.025) {
          run.events.push({
            type: severity<=.12 ? 'scrape' : 'crash', x: (a.x+b.x)/2, distance: (a.distance+b.distance)/2,
            speed: (a.vz+b.vz)/2, severity, player: i === 0, wreck:a.wreck?.age===0 || b.wreck?.age===0
          })
        }
        if (i === 0 && !run.wreck?.age && !disabled && (!contact || severity>contact.severity)) {
          contact = b
          contact.severity = severity
        }
      }
    }
    contacts.clear()
    for (const key of current) contacts.add(key)
    return contact
  }

  function shiftRoad(distance) {
    for (const body of active.values()) {
      const p = body.GetPosition()
      position.Set(p.GetX(),p.GetY(),p.GetZ()-distance)
      bodies.SetPosition(body.GetID(),position,J.EActivation_Activate)
    }
  }

  function dispose() {
    reset()
    for (const object of [rotation, velocity, position, world]) J.destroy(object)
  }
  return { step, reset, dispose, shiftRoad, detachPlayer: remove, count: () => system.GetNumBodies() }
}
