# Deck watch

On the **Star chart**, select **Decks** beside **Ports** or click the **Seats** meter. The narrow panel shows your current ship, its fitted rooms and everyone on watch. Choose a deck and select a room or crew member to see their assignment. Click the readout or expand icon to manage the room in **Ship**.

**Pin** keeps the panel open through jumps, surveys, spectrum tuning, ring scans, combat and mining. Your browser remembers the pin for each pilot. Closing the panel clears the pin. You can zoom, drag or pause the deck while flying. Full room management becomes available again when the jump or scan ends.

## Combat and mining

Select **Decks** during a fight or mining run to open the panel if it was closed. It also works in the simulator. The four bars show the armor left on the bow, starboard, stern and port sides. The mining watch counts recovered ore.

When plating or hull takes damage, the watch highlights a nearby compartment on a deck with available crew. Engineers respond first. Other available crew can cover when there is no engineer. Pilots, passengers, prisoners, incapacitated crew and medics treating injuries stay at their posts. A hit absorbed entirely by shields needs no response.

Click the damage alert to follow the responder to the job and back. Click again to see the whole deck. Selecting another deck lets you watch it while repairs continue elsewhere. Several rapid hits can queue one follow-up job, with hull hits taking priority.

These emergency repairs are visual. Hull and armor damage still use the existing combat rules.

## Managing the watch

Open **Ship → Decks**. Select a room on the cutaway or in **All rooms**. On a multi-deck ship, the list covers the whole ship and labels each room with its deck. Selecting a room switches to that deck. You can also open a room directly from **Ship → Systems**. The readout shows who is there and what they are doing. **Assign** moves someone to the selected room. **Auto post** returns them to their usual role on this hull.

Use the wheel or pinch to zoom. Drag to pan and select the percentage to fit the ship. Select a nickname to locate a crew member. In debug mode, **Fill & auto-assign** staffs this ship’s free berths. **Clear test crew** leaves the ship’s own crew and your hires aboard.

Open **Ship → Crew** to swap specialists or check their bonuses. The pilot keeps the helm. Crew in reserve stay ashore and mercenaries fly their own ships. Seriously injured crew go off duty and use the medical bay or quarters where available. Duty text changes with flight, docking, damage, injuries and cargo. See [[Combat and Crew]] for hiring and crew chatter.

## Passengers and prisoners

On Small ships and larger, look in **Crew Quarters** for passengers, tourists and survivors. Prisoners pace inside the cells in the **Brig**. Select the room for the full count. Up to four people per group are drawn so you can still see the room. Crew assignments stay separate.

With debug mode on, use **+ Passenger** or **+ Prisoner** to add one person and focus their room. These figures use free space in the preview only. Real passengers always take priority. There are no new contracts, payouts or crew bonuses. **Clear test guests** removes the extras on this ship. Turning off debug hides them.

## The Empty Bay

Recovering physical salvage from a wreck, cache, salvage beacon or the Silent Convoy can start a two-jump countdown. Each eligible recovery has an 18% chance. Once a circuit is live that ship loses 12% of its capacitor recharge. An engineer or the power monitor reports the fault. The hold can be empty because it is the socket drawing power.

1. Open the alert in **Missions** or select the flagged room in **Ship → Decks**.
2. Trace the circuit. The readout switches to the ship’s power controls. Small craft can have both controls at the same console.
3. Cutting the circuit or recording the voice restores power. Keeping the recording opens [[Discovery Chains|The Vacant Berth]].

For an isolated test, turn on debug mode and choose **Ship → Decks → Debug · The Empty Bay**. The same drill is in **Pilot and settings → Discovery lab**. Choose **Follow recording** to try the second part. The drill uses a copy of the pilot and discards its changes.

## Repairs

Wear stays on the hull when changing ships. An engineer at their normal station or in an engineering room reduces new wear by 25%. This benefit does not stack. Reassigning an engineer elsewhere removes the wear benefit while leaving ordinary crew skills intact.

| Component | Wear source | Affected output | Full field service |
| --- | --- | --- | --- |
| Thrusters | 1 point per jump plus hull damage | Thrust | 1 hull plate |
| Reactor | Half a point per jump, 1 per fight or 3 per mining run plus hull damage | Capacitor recharge | 1 hull plate and 1 optical glass |
| Shield generator | 2 points per fight or mining run plus hull damage when fitted | Shield capacity | 1 hull plate and 1 optical glass |

Large ships and above have a Workshop where you can inspect and repair all systems. The armory tracks weapon ammunition and the brig reports prisoner transfers. Taking a prisoner contract still requires a shield and free seats.

After one encounter, losing 15% of maximum hull damages scanner reception. At 25% drive charging also slows down. At 35% a breach costs one hull per jump until patched, down to a minimum of one. Click the cockpit **Hull** warning or open **Ship → Decks** for service.

A free patch restores a worn component for three jumps. An engineer on duty extends it to five. Wear continues during the patch. Permanent scanner repairs need one optical glass and one plate, or just the glass with an engineer. Bulkhead repairs cost three plates, reduced to two with an engineer. Jump range and tank capacity stay intact.

A major impact can cause an immediate fault. Output drops to 65%. A bypass restores 90% until the next jump. A full field repair costs 3 hull plates and 1 optical glass. Dockside **Repair hull & systems** clears faults and wear. Each component costs 1 Mr per four points of wear, rounded up, in addition to hull repairs and 30 Mr per fault.

See also [[Combat and Crew]], [[Fleet Operations]] and [[Ships and Economy]].
