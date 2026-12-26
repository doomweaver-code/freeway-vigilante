# Freeway Vigilante

Double-click `index.html` to play offline in a WebGL 2 browser. Keep the `dist` folder next to the launcher. To take the game elsewhere, copy just `dist/index.html`. This standalone file can be renamed.

For development, run `npm ci` and `npm run dev` with Node 22.12+ and open the printed URL. Edit `game.html` for the game layout. Run `npm run build` after source changes or on a fresh checkout to generate the offline game. With dependencies already installed, `node node_modules/vite/bin/vite.js build` also works. Run `npm test` for the driving simulations.

Choose **Signal** or **Free Drive** with Left/Right or click a mode. Press W or select Start run. Esc or Menu returns to the selector without reloading. You can also switch modes on the results screen. R restarts the selected mode in the desert.

**Signal** is selected by default. Link five timed relays in each stage: **Mojave Desert → Northern California Forest → Snowy Mountains**. Crossing the fifth relay refills signal and carries you into the next stage at speed with your current HP. The fifth mountain relay wins the run.

**High Spur** stations are on the right at 156, 1,140, 2,100 and 2,880 m in each stage (stage-local distances). Steer right with D or Right, follow the arrows onto the green STOP pad, then hold S or Down until stationary. After the 5.6-second time-lapse, accelerate with W or Up and merge left with A or Left. Service fully restores HP and nitro. Free Drive lets you return for free after leaving the pad. Signal allows one visit per station per run and requires more than 5 seconds remaining. The charge is exactly 5 seconds; the countdown and route pause during service.

**Free Drive** is preselected with `?playtest=1`. The same stages cycle without gates, signal drain, time penalties or an end screen. The odometer keeps counting: forest begins at 3.312 km, mountains at 6.576 km and desert returns at 9.840 km.

Each biome blends into the next over 288 m of road. The terrain, shoulders, rocks and vegetation change with distance, including the return to desert in Free Drive. Signal finishes in the snow.

Both modes start and restart in clear daylight. After 42 seconds the sky clouds over, reaching full overcast at 56 seconds and full rain at 68. Rain continues into sunset at 89 seconds and clears by night at 106. Night holds until 146 seconds, dawn arrives at 158 and daylight returns at 174. The cycle follows gameplay time, independent of distance, water crossings or road loops.

`tail.ies` is an original synthetic LM-63 Type C profile, not a measured lamp. Three.js `IESLoader` interpolates its candela grid at startup. The WebGL renderer projects the angular samples onto a shared rear spill texture with distance and incidence falloff. Headlights use separate lateral and distance fades. The helicopter carries a red 1.6 Hz beacon.

Hold W or Up to start and accelerate. Steer with A/D or Left/Right, brake with S or Down, and restart with R. Touch devices have on-screen controls. Start with 20 seconds of signal and cross five gates spaced 660 m apart along the 3,300 m route. Each gate restores up to 15 seconds. Impacts cost a second and can knock you off course; the sandy shoulder limits speed.

Steering turns the road wheels progressively. Tight turns at low speed open into gentler arcs at highway speed. Release to straighten, or countersteer during a braking slide. Watch for reflective puddles: tires crossing them briefly lose cornering and braking grip. Grip returns gradually after leaving the water. The boat retains its separate drift handling.

Hold Space or F to fire twin shots forward from the coupe's nose or the boat's bow. Each tracer counts separately. Bikes and kayaks take 1 hit; regular civilian cars and rowboats 3; pickups, panel vans, campers, patrols, Solstice and Riptide 4; Sawtooth, limousines and Kestrel 5; the heavy rival 6. Depleting a vehicle disables it or drives it off without a signal penalty. Riptide passes ahead after its attack.

The limousine passenger leans out before a side shot. Watch the helicopter's red beacon and the tumbling arcade grenade: the impact cloud is much wider than its three-metre hit radius. Neither encounter draws aiming guides. Sawtooth's spinning hubs briefly reduce grip on side contact. The red open-top Solstice approaches from behind; its passenger covers straight ahead through 45 degrees to the right.

Twin shots follow the nose angle at launch, advancing at 104 m/s relative to the courier along the route. Each tracer registers the nearest visible vehicle ahead without crossing separated roads. Partial hits flash amber and show the hit count, except on Riptide, which shows only physical impact effects. The white-hot tracers are unlit sprites, with a short amber point light at the nose illuminating the road. Vehicles cast directional shadows; the flashes and tracers do not.

The original fleet includes nine civilian body styles with randomized paint, a stretch limousine, Skimmer speedboat, Riptide racer, rowboats, kayaks, Kestrel helicopter and motorcycle rider. The models use embedded 32×64 pixel maps in `public\fleet.glb`. Rebuild them in an isolated Blender 5.3 process with `blender --background --factory-startup --python fleet.py`. Three.js generates the road textures, stacked granite hills, Joshua trees, shoreline and High Spur gas stations.

Hold gas to launch with wheelspin and reach 180 mph on clear pavement. Brake while steering to slide; release to regain grip. After relay three, follow the yellow arrows left for the raised bridge or the mint arrows right for the low road. Both routes rejoin before relay four. Jolt simulates the lanes in road coordinates, with a median separating the paths. The renderer maps those coordinates onto the sloping deck, including the height of airborne wrecks above the road.

Hold either Shift for up to three seconds of nitro (108 m/s). A valve hiss marks boost onset, followed by a rush of gas until release or depletion. The blue meter refills in six seconds. After draining it, release Shift and let it reach 20% before boosting again. The red HP meter is separate from signal. Impacts cost 1–3 of 20 HP according to severity. At zero HP the relay run ends; Free Drive restores health automatically after one second. Changing vehicles preserves HP.

At half health or below, cars trail hood smoke and wheels wobble. Each car's inside door swings open on turns (left on left turns, right on right turns). Both settle shut on straightaways. Damage gets more visible as health falls. Powered boats and Kestrel smoke and rock; rowboats list and take on water. Bikes and kayaks still go straight to a tumble or capsize on their first hit. These effects do not affect handling.

The overhead view shifts smoothly as the coupe accelerates and settles back as it slows. Twin exhaust flames flicker only while the coupe is boosting. Portrait mode shows more road ahead and both shoulders. Phone controls sit along the edges, with equipment on the sides and steering, Menu, Music, brake and gas along the bottom.

Press X for a 0.9-second outward sweep from the coupe or boat that curves back to an active enemy. It prioritizes the helicopter, then Riptide and road rivals. On arrival, aircraft and racing boats break off; defeated cars tumble. No target costs no charge. Press C on pavement to drop a spike mat for three seconds. It slows a pursuing patrol for 1.6 seconds without affecting traffic or the courier. X and C each recharge in five seconds.

Tap Q or E for basic use, or hold for up to 1.2 seconds and release to deploy. The controls show charge percentage and remaining cooldown. Full charge extends oil from 16 to 40 m and widens it by half. E emits smoke for three to five seconds. Each cloud stays where it formed, spreading and fading over 3.4 seconds on a tap or 4.4 seconds at full charge. Charging also makes the screen wider and denser. Tire smoke and paired marks build during wheelspin and skids. Repeated flashes and nearby impacts brighten the road briefly; smoke, oil sheen and rubber fade more slowly.

JoltPhysics.js (`jolt-physics` 1.1.2) runs locally from a bundled WebAssembly asset. Nearby vehicles have different masses and move and rotate in the road plane. Off-center hits can spin cars into other traffic before grip recovers. Hard wrecks and defeated rivals trigger pixel explosions; lighter hits scatter sparks and debris. Steering, equipment, signal penalties and boat collisions are arcade rules. Entering water detaches only the courier; traffic continues along the shoreline bypass. Restarting clears all road bodies.

Severe car hits unlock all six axes in Jolt. Crushed vehicles can tumble, bounce and slide on the road. The courier automatically rights itself after landing; ordinary scrapes stay planar.

Starting a run plays the original 32-bar funk loop from `public\dead-air.ogg`. Press M or tap Music to mute just the music. Web Audio synthesizes the V8, wheelspin and braking squeal, crossfading to a marine engine, wave wash and turning spray on the flood. Light contact produces a metallic scrape; hard impacts and wrecks add a sharp crack, boom and low rumble. Restarts reuse the audio graph and keep the music playing.

The dashboard pairs a 260 mph speedometer with a smaller nitro gauge. Its teal needle shows the remaining charge and turns orange during depletion lockout. The locally bundled Freeway display face (`public\freeway.woff2`) was traced from the original lettering sheet with fixed-width numerals and a slashed zero. The menu painting and instrument icons are `public\sunset.webp` and `public\instruments.webp`. The garage time-lapse uses Press Start 2P (SIL Open Font License).

Dodge civilian cars and weaving bikes. Q disables a pursuing rival and recharges in 3 seconds. E cancels a pending helicopter strike and sends it away for the rest of that encounter. Smoke recharges in 4.5 seconds.

The flood automatically switches you to a faster boat with more steering inertia. Both powered boats leave fading wakes across moving wave crests. Avoid rowboats and kayaks, and wait for pavement to use oil again. Riptide closes from behind and launches an arcade missile without a projected marker. Hits temporarily cut speed and steering response even in Free Drive. The later bridge crosses a separate inlet without deploying the hull.

Jolt contacts trigger an original texture-free particle burst. Rebuild it with `Effekseer.exe -cui -in sparks.efkproj -e public\sparks.efk` (use absolute paths if launching outside this directory). The JavaScript and WebAssembly files in `public\effekseer` are from [Effekseer for WebGL 1.80.8](https://github.com/effekseer/Effekseer/releases/tag/1808), distributed with the upstream MIT license.
