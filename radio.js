const musicLevel = .36

export function radio(enabled) {
  const ctx = new AudioContext()
  const music = ctx.createGain()
  const cues = ctx.createGain()
  const mix = ctx.createDynamicsCompressor()
  mix.threshold.value = -16
  mix.knee.value = 12
  mix.attack.value = .002
  mix.release.value = .16
  music.gain.value = enabled ? musicLevel : 0
  music.connect(mix)
  cues.connect(mix)
  mix.connect(ctx.destination)
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i=0; i<data.length; i++) data[i] = Math.random()*2-1

  const exhaust = ctx.createBiquadFilter()
  const volume = ctx.createGain()
  volume.gain.value = 0
  exhaust.connect(volume).connect(cues)
  // Uneven exhaust pulses with a strong fourth harmonic and two detuned banks.
  const wave = ctx.createPeriodicWave(new Float32Array(13),
    Float32Array.of(0,.47,.36,.19,1,.22,.16,.08,.48,.07,.08,.06,.28))
  const banks = [-9,9,-1200].map(detune => {
    const bank = ctx.createOscillator()
    bank.setPeriodicWave(wave)
    bank.detune.value = detune
    bank.connect(exhaust)
    bank.start()
    return bank
  })

  // Keep continuous voices on one graph. Only their envelopes change on restart.
  const surf = ctx.createBufferSource()
  surf.buffer = noise
  surf.loop = true
  surf.start()
  function voice(source) {
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(gain).connect(cues)
    return (pitch,level,t,fade=.055)=>{
      source.frequency.setTargetAtTime(pitch,t,.028)
      gain.gain.setTargetAtTime(level,t,fade)
    }
  }
  function band(q) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    surf.connect(filter)
    return voice(filter)
  }
  function tone(harmonics) {
    const oscillator = ctx.createOscillator()
    oscillator.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),
      Float32Array.from(harmonics)))
    oscillator.start()
    return voice(oscillator)
  }
  const squeal = tone([0,1,.22,.07])
  const rubber = band(6)
  const marine = tone([0,1,.14,.57,.06,.29,.08,.11])
  const wash = band(.75)
  const spray = band(1.25)
  const rush = band(.85)
  let boosting = false

  function play(bus, time, wave, pitch, end, length, volume) {
    const hiss = wave === 'noise'
    const source = hiss ? ctx.createBufferSource() : ctx.createOscillator()
    const env = ctx.createGain()
    let output = source
    if (hiss) source.buffer = noise
    else source.type = wave
    if (hiss) {
      output = ctx.createBiquadFilter()
      output.type = 'bandpass'
      output.Q.value = .7
      source.connect(output)
    }
    output.frequency.setValueAtTime(pitch, time)
    output.frequency.exponentialRampToValueAtTime(end, time+length*.63)
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(volume, time+.003)
    env.gain.exponentialRampToValueAtTime(.0001, time+length)
    output.connect(env).connect(bus)
    if (hiss) source.start(time, Math.random()*.25)
    else source.start(time)
    source.stop(time+length)
  }

  // One continuous performance across restarts; mute the bus, not the transport.
  const load = new AbortController()
  async function tuneIn() {
    const response = await fetch('/dead-air.ogg', { signal: load.signal })
    if (!response.ok) throw new Error(`Music request failed: ${response.status}`)
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
    if (load.signal.aborted) return
    const track = ctx.createBufferSource()
    track.buffer = buffer
    track.loop = true
    track.connect(music)
    track.start()
  }
  tuneIn().catch(error => {
    if (!load.signal.aborted) console.error('Unable to play radio music', error)
  })
  let lastHit = -1, lastContact = -1, lastBoom = -1
  let roadVoice = -1, waterVoice = -1
  const roadStep = Math.random()<.5 ? 1 : 2
  function explosion(t,severity,water) {
    const strength = .54+.46*severity
    const layer = (delay,wave,start,end,length,level)=>
      play(cues,t+delay,wave,start,end,length,level*strength)
    const gap = .12+Math.random()*.07
    if (water) {
      waterVoice = (waterVoice+1)%2
      layer(0,'noise',840,110,.61,.91)
      layer(0,'sine',103,36,.78,.74)
      if (waterVoice) {
        layer(.06,'noise',2700,480,.68,.44)
        for (let i=0;i<5;i++) layer(gap+i*.052,'sine',180+Math.random()*210,580,.13,.13)
      } else {
        layer(.026,'noise',1700,550,.48,.52)
        layer(gap,'noise',420,1800,.74,.4)
      }
      return
    }
    roadVoice = roadVoice<0 ? 0 : (roadVoice+roadStep)%3
    if (roadVoice===0) {
      layer(0,'noise',5400,890,.22,.96)
      layer(0,'sine',155,38,.82,.78)
      layer(.02,'noise',1000,100,.71,.82)
      for (let i=0;i<5;i++) {
        const at = .065+i*.064+Math.random()*.04
        layer(at,'triangle',1050+Math.random()*1550,440,.21,.12)
        layer(at,'noise',3200,890,.1,.32)
      }
    } else if (roadVoice===1) {
      layer(0,'noise',2800,140,.51,.94)
      layer(0,'sine',116,32,1.12,.82)
      layer(.042,'triangle',79,29,1.42,.42)
      for (let i=0;i<4;i++) layer(.035+i*gap,'noise',630-i*105,86,.73,.86-i*.12)
    } else {
      for (const delay of [0,gap]) {
        layer(delay,'noise',delay ? 1850 : 4700,240,delay ? .57 : .26,.87)
        layer(delay,'sine',delay ? 113 : 180,36,delay ? .93 : .39,.71)
      }
      layer(gap+.07,'noise',490,80,.72,.87)
    }
  }
  let servicing, beat = -1
  function garage(pit,t) {
    if (servicing!==pit) {
      servicing = pit
      beat = -1
      if (pit) play(cues,t,'sawtooth',88,21,.34,.11)
    }
    if (!pit) return
    const tick = Math.floor(pit.age*12)
    if (tick===beat) return
    beat = tick
    if (tick<5 || (tick>=13 && tick<17) || (tick>=51 && tick<57) || tick>=63) {
      play(cues,t,'noise',640,164,.18,.31)
      play(cues,t,'square',106,67,.09,.041)
    } else if (tick>=17 && tick<51) {
      if (tick%8<4) {
        play(cues,t,'noise',4300+Math.random()*2700,1300,.15,.35)
        play(cues,t,'sawtooth',165,72,.086,.056)
      } else if (tick%8!==7) {
        play(cues,t,'noise',1540,390,.09,.39)
        play(cues,t,'triangle',726,640,.18,.14)
      }
    }
    if (tick>=59 && tick<=61) play(cues,t,'sawtooth',31,75,.13,.1)
  }
  return {
    resume: () => ctx.resume(),
    engine(run) {
      const t = ctx.currentTime
      garage(run.service,t)
      const restart = run.service && run.service.age>=5.1
      const active = run.phase==='running' && !run.wreck && (!run.service || restart)
      const road = active && !run.boat
      const water = active && run.boat
      const pressure = active && run.boosting && !run.depleted
      if (pressure && !boosting) play(cues,t,'noise',7800,2200,.29,.52)
      boosting = pressure
      rush(1550+run.speed*9+110*Math.sin(t*14),pressure ? .19+.045*run.nitro : 0,t,pressure ? .045 : .024)
      const load = run.throttle || restart ? 1 : .23
      const speed = restart ? 24*Math.sin((run.service.age-5.1)*Math.PI*2) : run.speed
      const revs = speed<25 ? 17+speed*2.9 : speed<49 ? 54+(speed-25)*2.15
        : speed<68 ? 72+(speed-49)*2.25 : 88+(speed-68)*3.45
      const pitch = revs*(.72+.28*load)+load*Math.max(0,18-speed)
      for (const bank of banks) bank.frequency.setTargetAtTime(pitch,t,.045)
      exhaust.frequency.setTargetAtTime(135+load*(350+speed*10),t,.045)
      volume.gain.setTargetAtTime(road ? .045+load*.079 : 0,t,.08)

      const pace = Math.min(1,speed/85)
      const turn = Math.min(1,Math.abs(run.drift)/17)
      const skid = Math.min(1,Math.max(run.skid || 0,run.slip*turn,run.sliding ? turn : 0))
      const brake = run.braking ? Math.min(1,speed/20)*(.36+.34*pace+.3*skid) : skid*.65
      const spin = run.burnout ? Math.sqrt(Math.max(0,1-speed/21)) : 0
      const flutter = Math.sin(43*t)+.5*Math.sin(71*t)
      const pitchRubber = spin ? 480+speed*24 : 810+pace*380+skid*155
      squeal(pitchRubber+22*flutter,road ? .049*brake+.033*spin : 0,t,.033)
      rubber(pitchRubber*(spin ? 1.28 : 1.75),road ? .26*brake+.56*spin : 0,t,.045)

      const swell = .88+.12*Math.sin(6*t)+.07*Math.sin(13*t)
      marine(43+speed*1.65+load*27+turn*9+flutter,water ? .082+.066*load : 0,t,.08)
      wash(240+pace*510,water ? (.075+.23*pace)*swell : 0,t,.12)
      spray(2500+1100*turn,water ? pace*(.065+.19*turn)*swell : 0,t,.075)
    },
    mute: off => music.gain.setTargetAtTime(off ? 0 : musicLevel, ctx.currentTime, .008),
    shot() {
      const t = ctx.currentTime
      play(cues,t,'square',450+Math.random()*100,78,.075,.092)
      play(cues,t,'noise',5600+Math.random()*700,640,.09,.34)
    },
    impact(blast, severity, contact, water) {
      const t = ctx.currentTime
      if (blast || (water && severity>=.5)) {
        // Treat simultaneous contacts in a pileup as one explosive transient.
        if (t-lastBoom<.105) return
        lastBoom = t
        explosion(t,severity,water)
        return
      }
      if (contact) {
        if (t-lastContact<.09) return
        lastContact = t
        const weight = Math.min(1,severity)
        play(cues,t,'noise',3100,780,.24+.2*weight,.29+.23*weight)
        play(cues,t,'triangle',1260-520*weight,460,.19,.06+.055*weight)
        if (weight>.3) {
          play(cues,t,'sine',172,39,.28+.22*weight,.48*weight)
          play(cues,t+.025,'noise',1200,150,.36,.76*weight)
          play(cues,t+.078,'noise',4200,640,.19,.32*weight)
        }
        return
      }
      if (t-lastHit < .075) return
      lastHit = t
      play(cues,t,'noise',4200,1300,.12,.54*severity)
    },
    dispose() {
      load.abort()
      ctx.close()
    }
  }
}
