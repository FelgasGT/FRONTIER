# Combat and Crew

## The fight

Weapons fire fewer, heavier shots. Damage numbers grow with the size of the hit. A heavy hit on your own hull shakes the view, briefly freezes the frame and reddens the screen edges. A ship below 60% hull trails smoke, and one below 30% burns.

Warnings flash under the enemy panel:

- **SHIELDS DOWN** plays a double chirp while your shield is overloaded or empty.
- **HULL CRITICAL** sounds a klaxon while your hull is below 30%.

Each enemy kill plays a sting. The last kill of a fight plays out in slow motion.

### Impacts

What a hit looks like and sounds like depends on the weapon and on what it lands on.

| Weapon | Shield | Plating or hull |
| --- | --- | --- |
| Energy | A ripple runs along the bubble from the hit | Molten splash and glowing drips, with a sizzle; smoke once it reaches the hull |
| Kinetic | The slug skips off the bubble with a whine | Sparks and chips of plating; glancing rounds ricochet (see below) |
| Disruption | Arcs race over the whole bubble | Arcs crawl over the hull with an electric crackle |
| Missile | A shock ring across the bubble | Sparks, debris and the explosion |

**Ricochets:** a kinetic round that meets plating at a shallow angle skips off it and does only 45% of its damage. The angle it needs to bite depends on the plating: within 72° of square-on for light plating, 66° for standard and 60° for heavy. Hit plating head-on, or go for the bare hull once a side is stripped. Rams, collisions and beams never ricochet.

## Pirate patrols

A patrol sometimes flies with a wingman. This happens more often when you have a mercenary on your wing.

Once you destroy one pirate, the rest weigh up the fight. If they are clearly outmatched, they break off and run. A pirate that gets about 1,500 m clear of every ship on your side jumps away. If the whole patrol escapes, the fight counts as a victory ("Pirates routed").

## Wanted captains

Every port's **Bounties** tab lists three wanted pirate captains. The list changes every week. Each captain haunts one region: Main Bubble, Core & Inner Reach, Fringes or Deep Dark.

| Region | Flagship | Bounty |
| --- | --- | --- |
| Main Bubble, Core & Inner Reach | Vanguard raider | 600–900 Mr |
| Fringes | Hammerhead corvette | 1,000–1,500 Mr |
| Deep Dark | Bastion marauder | 1,800–2,600 Mr |

A pirate patrol you engage in a captain's region has a 30% chance to be theirs. The captain flies a tougher flagship (45% more hull, 30% more shield, 15% more firepower) with an escort, and a red WANTED tag shows their bounty.

- **Kill the captain** to claim the bounty (raised by a quartermaster) and any hull plates, optical glass and flux coils in their hold.
- A captain whose flagship drops below 30% hull **runs** for the jump point. Catch them before they get 1,500 m clear.
- A captain who **escapes**, or whom you **pay off, threaten or ignore**, holds a grudge. Each grudge raises their bounty by 25% (up to 4 grudges) and adds 20% to the chance that they come for you (up to 3 grudges).

You can claim each captain once.

## Hails

About half of ordinary pirate patrols open a channel before attacking. Raids and ambushes never hail. The pirates demand 14–30% of your Morrows and of the materials in your hold. A quartermaster lowers that share.

| Answer | Result |
| --- | --- |
| Pay | They take the demand and leave. |
| Haggle | They either accept half or open fire. |
| Threaten | Shows the odds, based on your hull, shield, guns and any mercenary. If it fails, they attack. |
| Ignore | They either lose interest or attack. |
| Open fire | You fire first and their shields start half charged. |

Every outcome is fixed in advance by the system, its seed and your victory count. The server checks the same roll, so trying again gives the same answer.

## Crew and mercenaries

Every port has a **Crew & mercs** tab. Its board changes daily. Each hull has its own number of seats, and you always take the pilot's. You can also contract 1 mercenary, who needs no seat.

### Seats

- Some seats are **required**. Each one left empty costs 12% thrust, capacitor recharge and auto-turret damage, up to 50%. Anyone fit for duty can fill a required seat, whatever their role.
- The other seats are optional. Everyone aboard adds their full bonus, and people with the same role add up.
- Move to a smaller ship and the extra crew **wait ashore**. They still draw wages but give no bonus and learn nothing. Use **Bring aboard** on their card to swap someone in.
- Seat counts are in the ship table on [[Homebase and Fleet]].

When you hire someone, you pay the first week's wage up front. After that, wages come out of your wallet once a week when your save loads. Anyone you can't pay leaves.

Crew learn alongside you. Each member takes 60% of the career XP you earn on their role's paths and 10% of the rest. A mercenary learns from combat.

| Role | Learns from | Bonus per level |
| --- | --- | --- |
| Gunner | Combat | +5% damage and +4% range for weapons on auto |
| Engineer | Industry, mining | +6% capacitor regen, +5% shield regen, patches 2 hull after each fight |
| Pilot | Exploration, trade | +4% thrust, +5% turn, 5% faster jump spool |
| Explorer | Exploration, mining | +5% chance of an extra ore unit, 8% faster rock scans |
| Quartermaster | Trade | +6% bounties, pirates ask 5% less |
| Medic | Exploration, combat | 7% lower injury risk, 10% faster recovery, injuries less often serious |
| Tactician | Combat, exploration | +7% radar range, +8% stealth detection, +3% jamming of enemy aim |
| Flight Chief | Industry, combat | Hangar craft launch and re-arm 8% faster, mercenary ships repaired 6% sooner, +7% tractor speed |

A mercenary flies their own ship as a wingman in pirate fights and on solo mining runs. Their guns and hull grow with each level. If their ship is destroyed, it is under repair for 8 hours, less with a flight chief aboard.

### Crew callouts

While you fly, the crew can check in with a portrait, nickname and a short message. An explorer can identify a mineral from the scan, a quartermaster can confirm a pickup, and an engineer can call out which side took a hit. They also react to jumps, fuel collection and combat. Only crew on board who are fit for duty can speak. You can leave the deck panel closed.

With two or more crew on duty, you’ll sometimes hear them chatting between jobs. Flight reports take priority. Even a lone crewmate can react to a Mirror-Flare or a trip to In-Between. Only the pilot hears the Mirror-Flare’s whisper.

Turn the popups on or off under **Pilot & settings → Crew callouts**. This preference is saved per pilot on this device. The messages are private and never go to squad chat.

### Watching the crew

Open **Ship → Decks**. Zoom with the wheel, pinch or use **+** and **−**. Drag to pan and click the percentage to fit the whole ship again. Select a room in the ship-wide list to open its deck or select a crew nickname to follow them on the current deck. **Pause** stops the crew animation while the ship clock keeps running.

With debug mode enabled, **Fill & auto-assign** staffs the empty berths of the current ship, starting with required jobs. Test crew earn no wages. **Clear test crew** keeps hired crew and their assignments. Disabling debug suspends test crew and their bonuses.

Each size keeps every base room from smaller ships. Hull shape determines where they fit. Each turret also has a weapon bay directly underneath it.

| Ship size | Adds | Base rooms in total |
| --- | --- | --- |
| Tiny | Bridge, Engineering | 2 |
| Small | Crew Quarters, Expansion Bays, Brig | 5 |
| Medium | Medbay, Armory, Sensor Ops | 8 |
| Large | Mess Hall, Workshop, Cargo Control | 11 |
| Capital | Main Reactor, Tactical Ops, Science Lab | 14 |
| Carrier | Flight Control and four numbered Hangar Bays | 19 |

The armory shows ammunition for fitted weapons. A workshop can repair any ship system with the normal material costs. Check the room marked for service when you need to make repairs on a smaller ship.

Expansion rooms show the installed cargo modules and passenger cabins at their actual footprints. Select a weapon bay to inspect the turret above it. For a carrier, use **Ship → Fitting → Hangar** to fit a Wasp, Lark, Mule or Needle in each of four pads. Empty pads stay empty in combat. Each strike craft adds its hull mass and costs its usual build materials. Removing a fabricated craft returns it to home storage.

The pilot occupies the helm. Mercenaries fly their own ships and crew waiting ashore stay off the deck. Crew counts include everyone assigned there, even during a service round. Passengers and rescued survivors stay in Crew Quarters. Prisoners stay in cells in the Brig. The room shows the full count and draws up to four guests at once. See [[Deck Watch]] for the debug controls.

Select a room, choose a crew member and use **Assign** to post them there. On the same deck you can watch them walk to their new post. A transfer between decks switches the camera to the destination deck. **Auto post** restores their usual duties and lets them make rounds again. The animation reflects the current watch. Repairs still need the maintenance controls and materials.

### Injuries

A hard beating can hurt the crew. After a fight in which you lose more than 35% of your hull, each crew member may be injured; the chance rises with the damage, up to 50% on an emergency jump.

- **Light injury:** bonus halved and XP halved, for 5–10 hours.
- **Serious injury** (heavy damage or an emergency jump): off duty, with no bonus and no XP, for 16–24 hours.
- A fit engineer aboard cuts everyone else's healing time by 30%. A fit medic cuts it further.
- Dock at any port and use the **Infirmary** button on the member's card to heal them at once. It costs 7 Mr per hour left for a light injury and 14 Mr per hour for a serious one (minimum 20 Mr).

Mercenaries are never injured; their ship goes in for repairs instead.

Each recruit keeps the same portrait on the hiring board, in **Profile → Crew** and on the ship’s decks. You can change their nickname in **Profile → Crew**. A crew member who has served 5 days and reached level 2 can be signed to your clan, which halves their wage.
