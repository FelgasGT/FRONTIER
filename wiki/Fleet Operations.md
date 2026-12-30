# Fleet operations

## Civilian routes

Use **Ports** in a Main Bubble system to see local ships, cargo and expected deliveries. Freighters travel between inhabited systems within the same chart cell. Traffic uses a shared clock, so pilots in the same system see the same flights. Watch for mining cutters at belts and militia intercepting raiders on approach.

A scheduled reserve shipment can restore stock every half hour. If raiders drive the freighter away the port misses that delivery. The market and Economy show supply estimates. A locality without a trade lane still recovers through the existing economy.

### Hailing traffic

After scanning a Main Bubble system, click a ship in orbit or choose **Hail** from **Ports**. You can talk while docked. Depart to trade or fight. The timer shows how long your contact stays in range. Buying and selling uses cargo space and Morrows, and each ship carries a limited amount per run.

When a freighter calls **SOS**, hail it, its escort or the attacking Corsair. Choose **Defend** and keep the freighter alive until the raider is destroyed. Its hull and shields appear under the enemy readout. A successful rescue earns 140 Mr or 220 Mr for a relief flight, plus standing. Fleeing or losing the freighter pays nothing.

**Attack** targets the ship you hailed. Confirming costs 12 standing on first aggression against that ship on this run and triggers a ten-minute local wanted alert, even if you retreat. Destroying a freighter or cutter can yield up to three units of remaining cargo if your hold has space. The regular pirate patrol and named bounties are separate encounters.

Flight schedules are shared. Each pilot's trades and combat outcomes are tracked separately. Traffic engagements use single-player combat.

## Finding a front

Open Economy and use War zones or Shortages. Search includes known factions, imports, exports and system names. Select a market for live local intelligence and use Show on chart to travel. Crossed swords identify surveyed systems in conflict areas. The local briefing and Economy have the current scores.

The Main Bubble has a Heartland within 120 ly of Haven, a Trade belt out to 360 ly and Borderlands out to 500 ly. Typical populations fall towards the rim. Existing metropolises keep their billion-plus populations. Systems outside the Bubble retain their existing placement rules.

Open **Galaxy map → Bubble front** to see Vane-Krupp in the west and the Freehold Compact in the east. The contested corridor is 80–150 ly wide. Haven’s inner 120 ly stay neutral, and independent ports stay independent.

Each side needs three shared victories to secure a system. Unfinished scores carry over between 12-hour watches. The winner controls the local ports and shifts the front by up to 30 ly, also moving the line in neighbouring bands. The fighting stops there until the next watch. Ownership persists after the watch ends. Look for shortages, evacuation flights and relief work near the fighting.

## Flying

Launch, finish scanning, then open the operation from ORBIT or the local population row. Fleet operations use the same controls, fitted weapons, ammunition, shields and jump drive as normal combat. Each pilot flies a separate engagement. Vane-Krupp approaches from the west and Freehold Compact from the east. You deploy 800 m behind your scout facing the opposing line. Pilots fighting both enter from the south. The battlefield has a 5.2 km soft boundary radius. Reinforcements arrive from their faction’s side even if you cross the front. Watch for bright jump signatures as frigates, carriers and capital ships arrive. Reinforcements engage the nearest opposing ships.

The Silent Convoy uses the same flight controls. Fit a Prospector, fly into the amber ring and stay there for five seconds to scan the wreck while raiders jump in. A withdrawal leaves the objective open. Try both encounters from the debug labs without spending ammunition or saving damage.

- Join a side and destroy the opposing carrier while protecting yours. Earn 300 Mr, +5 standing with your side and −3 with the other.
- Fight both fleets and destroy both carriers for 450 Mr. The local score resets. Both sides apply −5 even on withdrawal.
- Protect two freighters from raiders. Get one across the green boundary for 180 Mr and up to 12 units of stock at the port.

One rewarded victory per operation per system each watch. A reload restarts the encounter from its launch state. Use Resume sortie to return or withdraw. Debug → Fleet simulator runs without changing your save.

## Recovery

Selling the requested goods or escorting relief traffic replenishes the shared market. Shortages lift at 60% of target inventory. Prices respond to remaining stock.

Losing at least a quarter of maximum hull in one engagement can damage thrusters or shields. Output drops to 65%. Open Ship for a 90% bypass until the next jump, or spend 3 hull plates and 1 optical glass on a full field repair. Docked hull repair includes the subsystem for 30 Mr extra.

## Ship trials

Run `node backend/yard-trials.test.cjs --report` for the 25 stock fits. It tests all 300 unique pairs, empty and loaded movement, a generated trade route, automated freight, mining tool output and carrier timing. Each pair closes from 1,600 m to 200 m. The test uses the simulator’s guns, armor and damage model with simultaneous aimed volleys for up to 90 seconds. It leaves out spread, evasion, crew skills and fighter attacks.

Stock forward weapons open at 385 m for scatterguns and 330 m for the Mule’s drill. Pulse arrays reach 900 m. The first unassisted launch takes 1.33 seconds on the Supercarrier, 1.60 on the Ark and 1.78 on the Gantry. Dedicated industrial hulls gain 4–18% cutting speed with their mining tools. The Bulk Hauler, Argosy and Mammoth carry their full collision mass while receiving handling assistance under load.

See [[Deck Watch]] for wear and field repairs.

## Next tests

- Compare the controlled trials with evasive fights and active fighter wings.
- Check traffic around blockades and tune recovery against real deliveries.
- Evaluate persistent changes of control after several consecutive watches.
