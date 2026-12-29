# Flight and Exploration

1. Select a destination on the **Star chart**. Check the estimated jump fuel, your remaining fuel, and the jump and scan ranges.
2. Run **Spectral Survey** on an unknown system before a normal jump. The temperature and mass stages classify the target so you can plan the approach.
3. Jump to the system and use **Spectrum tuning** from orbit. Dark silhouettes gain their natural colors as you lock each pass. The completed scan unlocks body details and local signals. Open a contact to investigate it.
4. Save destinations in **Bookmarks**. Use **Plan to** or **Plan home** to keep a route on the chart, and **Clear path** to dismiss it.

Click a star or body in the orbital view to inspect its details. Planets with moons let you open those moons from the planet view. Open **Photo view** to see the current scene without the cockpit and overlays.

The **Rotation** row shows seconds per turn at game speed. Freely rotating worlds take at least one minute per turn. The illuminated side of a planet and its moons points toward the primary star as the planet orbits. Prograde worlds spin with their orbit, and retrograde worlds spin against it. A tidally locked world turns once per orbit, so the same side always faces its parent. Try **M29915997-12 II** for a planet locked to its star or **Z29915997-10 IV-a** for a moon locked to its planet.

Tidal locking is more common on close moons and inner rocky worlds around red and brown dwarfs. The game uses orbital order where physical distances are unavailable. Surface markers disappear behind a world as it turns, but you can still click the settlement or homebase name.

The **Galaxy map** shows explored parts of [[Morrow Galaxy]]. The **Catalogue** records discovered object types, observed ranges, and first arrivals credited to your pilot. Exploration points reflect the rarity of the discoveries you have recorded. Check the in-game **Library** for reference material and faction dossiers.

See [[Fuel and Heat]] before planning a long leg and [[Rings and Prospecting]] if a survey reveals rings.

## Expeditions

**Scanner → Data** and **Missions → Exploration** show your current trip and last completed report. The route trace plots up to 64 recent positions. Distance includes signal-site jumps and their return legs. Teleporting in debug adds no distance. A first visit is a system new to your pilot, even when another pilot found it first.

Docking or landing at a base closes the trip. The appraisal counts new charts and reports collected on this trip. The archive may be worth more if you still carry data from previous trips. At a station or settlement, use **Data → Sell all data** to get paid. Destruction clears all unsold data and keeps the explored map.

## Surface flights

Finish a system scan and select an eligible planet or moon. Choose **Explore surface**. The scope shows three survey sites. A mission can add a fourth. Fly into a marker, slow to 32 m/s or less and stay at or below 28 m for 2.2 seconds. Terrain following keeps the hull at least 5 m up. Climb to 55 m and press **J** to return with your scans. Closing the flight early discards new samples.

Geological sites pay 55 Mr, abandoned settlements 110 Mr and ruins 165 Mr when you sell their records. Each location pays only once. Try all three in **Simulator → Landing / Takeoff → Surface exploration**. See [[Discovery Chains]] for missions that add coordinates to a world.

## Stellar stages

Open **Catalogue** to compare discoveries. Each star keeps its stage between visits. A previously surveyed system keeps its old primary.

- **Subgiants** show dark starspots. **Red clump** stars have a steadier, finely textured golden surface.
- **Asymptotic giants** shed dusty winds. **Mira variables** pulse every 12 seconds, changing the rate and heat of [[Fuel and Heat|corona tapping]].
- **Post-AGB stars** can light up two lobes in the surrounding dust. Look in planetary nebulae for hotter cores and the rare **born-again giant** inside an old shell.
- **Blue stragglers** spin rapidly and flatten at the poles. **Helium stars** have violet winds and can power emission nebulae.
- A **Cepheid variable** changes radius and brightness over 24 seconds. The survey signal follows its pulse, and you can lock on at any point in the cycle. Try Z9000035-10.
- **Hypergiants** throw off uneven shells of yellow dust. About one in five also has two inclined rings of dusty ejecta. Open the star and select **Dusty ejecta rings** to prospect them together. Try M9001807-7 or use **Debug Catalogue → Hypergiant → Ejecta rings**.

- **Eclipsing binaries** cross twice per orbit. Open either star to see how much of their combined light reaches you. The survey signal dips with the eclipse.
- **R Coronae Borealis** stars fade behind irregular carbon dust clouds. The signal recovers as the cloud clears.
- **Luminous blue variables** erupt between two lobes of illuminated gas. Some of these stars and some hypergiants produce **light echoes**. Focus the star and click **Trace echo** when the expanding light catches a drifting wreck. If you miss it, wait for the next flash. A quarter of echo systems in areas with human activity have a wreck. Once traced, the wreck stays in **Orbit** and the scanner until you complete its salvage flight.
- **Stellar nurseries** have three or four protostars sharing a molecular cloud. Use the readout selector to inspect each one.

To compare them on demand, use the star generator in **Debug Catalogue**. Use **Setting** to compare a star in clear space and inside a compatible nebula. **Light echo → Hidden wreck** lets you preview a flash with or without a reflector.

## Nebulae

About one chart tile in forty holds a nebula. Each new cloud has a host system. Other stars can share the same patch of sky. Newly generated protostars in Morrow occur in dark, molecular, reflection, emission and Herbig–Haro clouds. Existing discoveries keep their original stars. The Library and the Catalogue show the same numbers.

| Nebula | Host star | Fuel collection | Stellar scoop heat | Ring ore | Capacitor in fights | Scan noise | Anomaly |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Emission | Blue giant, blue main-sequence star, Wolf–Rayet, helium star or rare luminous blue variable | +25% | +8% | – | – | −10% | 58% |
| Reflection | Blue giant, blue-white dwarf, Be star or protostar | – | −5% | – | – | −38% | 54% |
| Dark | Protostar or red dwarf | – | −15% | +15% | – | +22% | 62% |
| Planetary | White dwarf, hot post-AGB star or born-again giant | +15% | – | +10% | +8% | −28% | 60% |
| Supernova remnant | Neutron star, pulsar, magnetar or stellar black hole | – | +12% | +20% | +10% | +5% | 68% |
| Molecular cloud | Protostar, jetting protostar or stellar nursery | – | −18% | +25% | – | – | 58% |
| Wolf–Rayet wind bubble | Wolf–Rayet | ×2 | +32% | +15% | +12% | −5% | 72% |
| Herbig–Haro jet nursery | Protostar with jets and a young disk | −10% | −8% | +45% | – | +25% | 62% |
| Pulsar wind plerion | Pulsar or rare magnetar | +10% | +15% | – | +30% | +40% | 80% |

- The capacitor bonus helps everyone in the fight, enemies included. In a pulsar wind plerion all missiles turn slower and waver.
- Online rooms and the arena are clear space. Mining rooms use the host's nebula.
- Dark clouds, planetary nebulae, remnants, molecular clouds and the three newest kinds also add a little salvage to systems nobody had charted before December 2026.
- The last three kinds only appear away from systems that were already charted then. Known nebulae kept their kind and their star.
- Each of the last three hides a find of its own: a **Wind-Siphon Wreck** in a Wolf–Rayet wind bubble (mostly hull plates), an **Outflow Research Probe** in a Herbig–Haro jet nursery (mostly optical glass) and a **Pulsar Ghost Relay** in a pulsar wind plerion (mostly flux coils). The star that lights the nebula always has one, and so do a little over half of the other systems inside. The relay is a faint contact, so tune in the faint interference first. Each is worth 8 exploration points. Systems charted before these finds were added keep the contacts they had.
