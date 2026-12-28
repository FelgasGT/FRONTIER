# FRONTIER

FRONTIER is a single-player flight console for the Pathfinder, a modular exploration ship. This server edition has one shared seeded universe. Sign in with a pilot name and password; each successful action is saved on the server. Use the same pilot on PC and phone to resume the same flight. Salvage claims and supplier restocks are shared across pilots; ships and personal stock stay separate. Bases are owned by their pilot. Group-base sharing controls are a future step.

## Server edition: saves and accounts

Create a pilot or sign in when opening the game. If this browser already has an older local flight, the game offers to import it into an unused pilot. The local original remains untouched. An established server flight cannot be overwritten by import; use a different pilot to import another flight. The Pilot button downloads a backup and signs out. Server play requires a connection; offline commands are disabled. Keep your pilot password private. HTTP access is for trusted LAN/WireGuard use only.

## Original standalone edition

The launch instructions below describe the archived standalone edition, not the current server deployment.

## Play

Debug fuel starts on for new and existing saves that have never changed it. Local, sector, and intergalactic jumps cost zero fuel in this mode, with normal range limits. The header toggle saves your preference.

Extract the full folder before running the game. Open `index.html` for the browser edition. On Windows, double-click **Play FRONTIER.cmd** to open the PWA edition if Python 3 is installed. For reliable saves, installation, and offline play, use the PWA edition. You can also serve it manually with Python 3:

```sh
python -m http.server 8765 --bind 127.0.0.1
```

Open [the local flight console](http://127.0.0.1:8765/). On a supporting browser, use **Install app** or the browser's install control. Open once online or with the local server running to cache the game. Keep using the same address and browser profile to resume the same save. A hosted copy needs HTTPS for service workers.

1. Survey Haven and select **Found homebase** next to Haven I or Haven III, or choose another surveyed landable world. Founding provides a personal dock.
2. Recover a first load at Eos or Meridian. Cargo stays on your ship. Return to the home system, select **Land at homebase**, then **Unload ship**.
3. Build a Factory and Parts depot in **Homebase**. Land when you want to fit modules, start production, load items, or board another ship. Public depots can refuel the ship.
4. Use the chart links at the bottom of navigation to reach the next depot. Refuel after crossing. Galactic centers appear on the Core charts. The flight log records rare objects as discoveries.

The **Galaxy map** shows the Pathfinder’s position, region names, patrol territory, nebulae, and the census for the current galaxy. Its background stars are illustrative. Playable systems occupy progressively smaller chart footprints toward the core, so the increase in density also affects jump distances. The system panel gives total mass at range and identifies singles, binaries, triples, and any companions after scanning. Census percentages count companions individually and include compact objects. The multiplicity summary counts systems.

### Scanner, signals, and nebulae

| Scanner mode | How it works | Where it applies |
| --- | --- | --- |
| Spectrum tuning | Move the frequency slider until the signal is at least 80% coherent and lock it. Tune a second time at 82% if the survey reports faint interference. | Routine surveys and optional faint beacons or gravitational echoes |
| Probe triangulation | Tap the scope or press Space as each probe sweeps through its bright arc. Three locked bearings reveal the target. A miss repeats just the current sweep. | Wrecks and buried caches |
| Echo tracking | Find a 100% echo on each of two bearings. The target can move between readings. | Biosignatures and patrols |
| Signal reconstruction | Arrange three strips so the end symbol of one matches the beginning of the next. | Beacons and anomalies |
| Deep Scan | Select an unvisited or unsurveyed star within 26 ly and match three spectral lines to a reference. | Reveals only the remote system’s primary object |

Puzzles have no timer and a missed attempt is free to retry. Completed surveys, contacts, and remote classifications save immediately. In-progress puzzle inputs are temporary. Old three-band partial calibrations are retired, and completed surveys and previously claimed rewards carry forward. Public depot fuel remains available on arrival; fitting happens at homebase.

Signals have one-time rewards and are separate from bulk salvage. Wrecks and buried caches reward alloy and crystal. Silent beacons yield crystal and exotics. Anomalous dust and gravitational echoes yield exotics, with dust also supplying crystal. Microbial and complex life can be researched in orbit. Territorial life yields three exotics and uses a remote probe costing one crystal. Research is immediate once selected. The in-game Library lists planet and signal types, possible deposits, and exact signal rewards.

The deep-system anomaly roll is 54–80% in nebulae, depending on the kind, and 14% in clear regions. The nine kinds of nebula and what each does are listed in the Library and in the wiki under Flight and Exploration. Systems charted before the newer kinds arrived keep what they had. Meridian in each Outer Veil guarantees a first anomaly, and Eos in each Local Reach guarantees an orbital wreck. Nebulae tint the local map and appear on the galaxy overview.

The Threnody Nebula is a 15 ly patch in Morrow’s Local Reach with a guaranteed anomaly at Threnody. Planet portraits draw rings only for ringed worlds. Gas giants have an 82% prototype chance of visible rings, including an 18% chance of broad rings. Solid and ocean worlds range from 0.3% to 2%. Surveyed stars can have a circumstellar debris disk. These are game settings guided by Solar System rings and observed debris disks, with no measured universal exoplanet ring frequency implied.

Deep Scan has prototype access enabled for testing. The engine’s scanner configuration already has a future module-tier requirement and an independent 26 ly sensor range. The star catalog is deterministic from the seed and system ID. It defines the primary object and system mass before any planets or signals are generated. Full system details expand from that same catalog record, so a future generate-on-arrival backend can persist the survey only when the player jumps there and still honor previous remote classifications. Pin the catalog generator version for a shared universe. On a future authoritative server, send only the catalog fields each player is allowed to see and validate puzzle answers server-side.

Deep Scan choices show object icons and spectral traces. Once classified, a scoopable primary gets a fuel symbol on the chart and system report. System surveys show individual planet icons. Each detected contact has artwork keyed to its site. Solid and ocean planets get terrain specific to the world type. Orbital sites show the nearest object in the schematic, with local nebula colors when applicable.

### Fuel harvesting

Survey a system before harvesting. Field Skimmer (1×1, 0 power) skims gas giants at 1×. Corona Siphon (1×1, 1 power) skims gas giants at 2× and taps eligible stellar coronas at 1×. Abyssal Tap (1×2, 2 power) skims gas giants at 3.5×, taps coronas at 2.5×, and supports core siphoning and singularity tapping at 1×.

Baseline runs collect up to 40 fuel in 3 minutes from gas giants, 24 in 2 minutes from eligible coronas, 48 in 3 minutes from white dwarfs, and 60 in 4 minutes from compact objects. Harvesting fills only available tank space. The timer continues when the app is closed, and fuel is credited on return. Depots offer instant refueling.

### Deposits

| Surveyed source | Typical resources |
| --- | --- |
| Rocky world | Alloy, crystal |
| Ice world | Crystal, alloy |
| Gas giant | Crystal, exotics |
| Ocean world | Crystal, exotics |
| Desert world | Alloy, crystal |
| Debris field | Alloy, crystal, exotics |

Exact deposits depend on the seeded planets and system yield. Deposits are survey data. To recover materials, investigate individual signals or complete events.

### Patrols and weapon fitting

Local Reach is patrolled space. Outer Veil has pirates, Deep Halo has aliens, and the Galactic Core can have either. Patrols appear at seeded sites and are optional. Track a hostile patrol with the echo scanner to engage. You can recover survey salvage without engaging.

| Weapon | Damage type | Base damage | Cost |
| --- | --- | ---: | --- |
| Pulse Array | Energy | 10 | Starting equipment |
| Rail Emitter | Kinetic | 13 | 12 alloy, 5 crystal |
| Ion Lance | Disruption | 13 | 8 alloy, 9 crystal |

Fabricate the Veil Drive to unlock weapon fabrication at the homebase factory. Pirates are weak to disruption and resist energy. Aliens are weak to kinetic and resist disruption. Weakness deals 165% damage and resistance deals 70%. The third enemy turn in each cycle is a heavy strike. Guard reduces incoming damage to one-quarter, rounded up, and adds 6 base damage to your next shot. Wins grant a one-time cargo reward. Disengaging or losing ends the encounter and preserves travel and cargo. Hull damage persists between encounters. Active engagements and victories persist in local saves.

## Frontier expeditions

Drag the star map or use its arrow keys to look up to 100 light-years from your ship. Select a visible star and jump straight to it if your drive and fuel allow. Recenter brings the map back to the ship. Each visited system permanently reveals a 100-light-year circle in its region, while unexplored space is hidden by fog. Regional links still depart from the original chart's anchorage. Each region has a 6,000 by 5,000 chart address space. Twelve or fourteen systems per chart add up to 4.5 billion potential systems across the three galaxies. Frontier systems generate up to 12 planets, plus companions and contacts. The orbits are schematic.

Use **Plan to** for a multi-jump itinerary across chart boundaries using installed drive range and the current fuel tank. The planner uses known fuel stops. **Plan home** provides an itinerary toward your base, with an intermediate waypoint when needed. Execute each jump and stop yourself.

On narrow screens, the map shows the selected system's jump and scan actions immediately below the chart. Tap the system card for full details or open **Systems** for range and fuel filters. Drag to pan, pinch to zoom, and tap **Recenter** to return to the ship and reset zoom.

The browser calculates the star catalog from a fixed seed, address, and generation version. Arrival alone reveals no system details. A successful survey expands the detailed system record and stores it in IndexedDB. Progress remains local to the browser, so the desktop and mobile layouts use the same save within a browser profile at the same address. Cross-device saves require a server-backed player profile. An authoritative multiplayer design would generate addresses on demand and store discovered systems and mutable game state in a shared database, with no up-front materialization of the entire atlas.

### Expedition fittings and jobs

The Survey Array uses one interior cell and reduces nebula interference, widens the faint-signal lock and extends Deep Scan by 6 ly per tier. The starter Pathfinder is a four-cell scout. The Bulk Hauler has a twelve-cell grid and three initial item slots. The Vanguard uses an eight-cell grid and a 60-point hull for combat. The Bastion uses an eight-cell grid and has 104 hull. Each ship retains its own damage. Repair at homebase for one alloy per four missing hull points, rounded up. Shields start charged each encounter. An emergency retreat leaves one hull point.

Open **Missions** at your landed base to choose a survey, salvage, rescue, or delivery contract. A sealed delivery needs one item slot and a handoff at its target. Return and land to collect the payout. You can carry one active contract. Completed contract categories have an eight-minute refresh.

New illustrated discoveries include distress capsules, buried observatories, stellar fossils, and derelict relays. Each uses the appropriate scanner puzzle and has its own resource payout.

Ships have six seats including the pilot. Each 2×1 Passenger Bay draws one power and adds 50 seats. Distress capsules can carry up to three survivors. They request a drop-off in another system within 30 light-years of pickup. The ship manifest lists the destination, and the system header offers the drop-off when you arrive. A rescue contract completes the handoff objective after drop-off.

## Campaign

Open **Missions** to see seven milestones. The campaign goal is to staff a supply route and survey the first system in Vesper. Mission rewards can be claimed once and go directly to homebase stock. The shield trial is optional. Base founding, surveys, existing active routes, and Vesper progress count on older saves. Unload totals and shield absorption begin counting with this build.

## Modular ship fitting

The Pathfinder has eight interior spaces in a 4×2 grid. At home, select a cell and a module category. Select an installed part to inspect, replace, move, or remove it. Keep a jump drive and a power cell installed. A part can occupy two adjacent cells in one row.

- **Cargo** racks are 2×1. Fit multiple racks for +4 item slots and +50% of the base capacity of each material hold per rack.
- **Jump drive** uses more power at each tier. Slipstream is 2×1.
- **Power Cell** adds power supply and fuel storage. Each extra cell adds 3 ly to jump range. A second Scout Cell raises combined fuel capacity from 42 to 70.
- **Weaponry** mounts on two exterior hardpoints. Energy and disruption weapons use grid power. A kinetic mount reserves one item slot for ammunition. Fire either mounted weapon or both in one volley. A charged shot boosts the first weapon fired.
- **Scoop** is 1×1. A fitted scoop is required for fuel harvesting. Higher tiers collect more fuel in less time.
- **Shield Generator** is 1×1. The starter generator draws 2 power for 12 shields, recharging 3 when guarding. The reinforced model draws 3 power for 20 shields and recharges 5. Shields absorb damage before the hull and start full in each encounter.

Existing loadouts are assigned grid placements when loaded. Older ships with a packed grid can refit a scoop at home if there was no free cell to include one. The industrial factory floor has twelve numbered bays. Select **+** in an empty bay to build there. Select an installed facility and choose **Move facility** to rearrange it while landed. Upgrades stay in the original bay. One project can build at a time, with a building-specific starting time and three extra minutes per existing level. Production lanes can run alongside construction. The Factory has two free output slots and one active job. Use or load a finished part directly, or move it to the Parts depot for storage.
## Homebase logistics

The Pathfinder starts with one item slot and separate holds for 100 alloy, 100 crystal, and 20 exotics. Each 2×1 cargo rack adds four item slots and 50% of the base alloy, crystal, and exotics capacity. Rack bonuses add together. Tools, components, and module chassis take one item slot each. A packed trade depot takes four item slots. Each parked ship retains its holds until you board and unload it. Traders must be empty at dispatch. Each cargo rack requires one factory-made component. A carried tool kit recovers 6 alloy and 2 crystal once per surveyed field system.

| Building | First cost (alloy / crystal / exotics) | Function |
| --- | --- | --- |
| Personal dock | Free at founding | Refuel, unload, and refit. Level 2 improves trade throughput. |
| Garage | 35 / 18 / 0 | Roster of eight ships including your active ship and assigned traders. |
| Factory | 18 / 10 / 0 | Makes tools in 2 min, components in 3 min, module chassis in 4 min, and packed depots in 6 min. |
| Parts depot | 15 / 8 / 0 | Stores finished tools, parts, and packed depots. |
| Shipyard | 80 / 44 / 8 | Builds every hull up to Large: Tiny and Small at level 1, most Medium hulls at level 2, most Large hulls at level 3. Capital ships and carriers need a clan drydock. |
| Power plant | 38 / 22 / 0 | Starts from a 2-power grid and adds 5 per plant level. |
| Deep scanner | 110 / 65 / 14 | Twelve-minute searches classify rare atlas targets and yield 5 exotics for a search fee of 18 / 14 / 3. |
| Trade dock | 52 / 26 / 5 per berth | One dedicated berth and one power per route. |
| Refinery | 32 / 18 / 0 | Converts 10 crystal into 16 alloy in 2.5 min. |
| Research lab | 70 / 42 / 8 | Converts 8 alloy and 7 crystal into 3 exotics in 5 min and unlocks the Deep scanner. |
| Trade beacon | 45 / 24 / 0 | Starts with 18 ly of barter range. Level 2 reaches 45 ly and level 3 reaches 85 ly. |

Factory, Shipyard, Refinery, Research lab, and Deep scanner upgrades reduce job times. Jobs are queued while landed and keep running while the game is closed. Existing materials carry forward as founding stock. The prototype supports one fixed homebase.

**Trade.** Build a berth and a second ship. Load a packed depot, deploy it on a surveyed surface world, and assign one or more inactive ships. A trader must cover the longest jump leg. You can pause, assign, recall, or set alloy/crystal priority from anywhere. Refitting and boarding require a return home.

Each ship's total rate in units per minute is (0.19 + 0.07 × slots) × hull efficiency × drive factor × fuel and dock factor ÷ (1 + distance ÷ 38). Assigned ship rates add together. Balanced ice and ocean routes favor crystal. Trade deliveries go straight to base stock, and offline trade catches up for up to eight hours per absence.

**Trade Beacon.** Open Beacon market to see merchant barter offers. Level 1 reaches alloy, crystal, and tools. Level 2 adds components, module chassis, and exotics. Level 3 adds packed trade depots and a market for surplus exotics. Exchanges spend and deliver directly to home stock. Items require a Parts depot. Each offer has its own restock timer. Beacon range affects merchant access. Hauling routes still require trade berths, a deployed depot, and ships.

**Exotics.** Use them for advanced drives, fuel cells, cargo racks and hulls, the Shipyard and research buildings, trade berths and packed depots, higher beacon tiers, and deep-field searches. Biological research, anomalies, deeper salvage, and the Research Lab yield exotics. They are upgrade materials, and the highest beacon tier can barter surplus exotics for common materials.

| Playtime target | Milestone |
| --- | --- |
| 0–45 min | Found a base, build Factory and Parts depot, and fit the Veil Drive. Their combined cost is 59 alloy and 30 crystal before starter stock. |
| 45 min–2 h | Build a Power plant and cargo racks, produce tools and a module chassis, and work toward the Halo Drive. |
| 2–5 h | Build a staffed local route. The starter-ship route infrastructure, one cargo rack, and Veil-stage costs add up to about 423 alloy, 216 crystal, and 17 exotics. |
| 5–12 h | Add berths, build better traders, and upgrade to the Slipstream Drive and 80-unit tank for Vesper. |
| 12 h onward | Run deep-field searches, increase exotic production, and expand the network. |

These are balancing targets. After the first salvage, field systems offer a smaller haul on a 20-minute cooldown. Wormhole jumps, stellar power, and industrial gas-giant and stellar harvesting are future projects shown in the **Progression** view.

## Drive progression

| Drive | Range | Alloy / crystal / exotics | Field surveys | Opens |
| --- | ---: | ---: | ---: | --- |
| Survey | 17 ly | Starting equipment | — | Local Reach |
| Veil | 29 ly | 26 / 12 / 0 | 1 | Outer Veil via a 24 ly link |
| Halo | 51 ly | 54 / 30 / 9 | 3 | Deep Halo via a 43 ly link |
| Slipstream | 85 ly | 92 / 60 / 24 | 6 | Galactic Core via 69 ly and the next galaxy via 82 ly |

The Pathfinder starts with 42 fuel and 8 alloy / 3 crystal in founding stock. Fuel-cell capacities are 42, 80, and 144. The upgrades cost 18 / 10 / 0 and 42 / 24 / 6. The 80-unit cell covers the 48-fuel intergalactic jump. Halo and Slipstream each also require a factory-made module chassis.

A jump consumes `ceil(distance × 0.56) + 2` fuel. Local jumps check the range and fuel for the current leg. Plan intermediate stops or collect fuel at eligible systems. Interchart jumps link depots with free refueling. First-time salvage pays the full deposit totals. Local regular systems yield 9–15 alloy and 5–9 crystal. Each successive chart adds 5 alloy and 3 crystal to that range. Exotics come from rare objects and deeper charts. Fittings are installed at homebase. Additional power cells increase jump range and fuel capacity.

The seeded atlas contains 150 systems across three galaxies, with fixed interchart topology and seeded variation in coordinates, masses, planets, and yields. The Local Reach includes a Wolf–Rayet star. The Outer Veil onward includes seeded encounters with neutron stars, magnetars, and black holes, with guaranteed examples in the chart layout. Galactic cores contain both a supermassive black hole and a quasar.

## Prototype limits

The atlas is generated by chart address. Personal travel is immediate. Trade uses continuous throughput with no visible freighters in transit or markets. Combat is one-on-one against NPC patrols. Orbits and stellar art are illustrative. Saves are browser-local. Clearing site data removes the save. The PWA caches the application shell.

## Future shared world

`engine.js` creates deterministic charts from a seed and applies commands to state without IO. `app.js` owns rendering, browser storage, and service worker registration. The prototype is static and has no runtime dependencies.

For shared-world multiplayer, run the command engine on an authoritative Node service in Docker alongside PostgreSQL. Pin the shared seed and generator version for stable star IDs. Keep ship position, modules, fuel, and cargo per player. Store discoveries and any later shared claims in world tables keyed by world ID and star ID. Preserve the arrival reveal rule with a player survey record even when a shared discovery marker exists. Make jumps, fabrication, and salvage transactional. Give submitted commands idempotency keys and broadcast committed world changes through SSE or WebSocket. Serve chart projections from the server so undiscovered classes and planets remain hidden from clients.

The current prototype uses player-local salvage depletion. A shared deployment should explicitly decide whether deposit depletion is global, per player, or replenishing before enabling shared scarcity. Discord can link accounts and subscribe to server events for discovery announcements. Keep Discord credentials and authorization server-side. The browser client can keep offline access to the interface in shared mode, with state-changing commands requiring a live server.

For clans, attach a shared homebase, stock ledger, production queues, and route permissions to the group. Keep active ship cargo private until the pilot unloads. Use separate permissions for depositing, withdrawing, construction, jobs, and dispatch. Settlement and stock changes need transactional server writes. The current build is single-player.







