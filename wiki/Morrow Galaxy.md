# Morrow Galaxy

Morrow is a procedural spiral galaxy spanning roughly 252,000 × 210,000 light-years. Systems are generated as needed, and Beta stores materialized system records for its shared world. The galaxy map uses a density backdrop, while surveyed and visited systems provide actual chart locations.

| Region | What to expect |
| --- | --- |
| Main Bubble | An off-center region roughly 1,000 ly across, with the highest concentration of settlements and regular port services. |
| Core & Inner Reach | The densely populated stellar region surrounding the core. Settlements become less common away from the Main Bubble. |
| Fringes | Sparser lanes and scattered outposts, colonies, and lawless ports. |
| Deep Dark | Sparse arm gaps, limited services, and far fewer human signals. |
| Outer Void | The least dense region, especially between arms. Human signals are exceptionally rare and public stations are absent. |

## Rarer stars, planets and moons

See [[Primary Star Probabilities]] for the regional odds, nebula hosts, binary pairings and fixed systems.

These types appear only in systems nobody had charted before December 2026. Every system that was already known, including stars seen through a deep scan, keeps what it had.

| Type | Where to look | What it offers |
| --- | --- | --- |
| Red giant | Some former orange giants. The deep red ones are carbon stars. | Corona tapping |
| White star | A-type main-sequence stars with bright poles and a cooler equator, sometimes with a wide dust disk | Corona tapping |
| Orange dwarf and yellow-white dwarf | K V and F V stars with amber or ivory photospheres | Corona tapping |
| Blue-white dwarf and blue main-sequence star | B V and O V stars, including hosts of reflection and emission nebulae respectively | Corona tapping |
| White giant and white supergiant | A III and A Ia stars with larger envelopes than a white main-sequence star | Corona tapping |
| Be star | A fast-spinning B star. Its gas disk turns in the same direction, faster inside and slower outside. Can light up a reflection nebula. | Corona tapping |
| Nova star | A white dwarf fed by a close companion, with a bright impact spot on the disk and an expanding shell after each eruption | Core siphoning, with some hull stress |
| Symbiotic binary | A white dwarf catching the wind of a red giant in a wider orbit | Core siphoning, with some hull stress |
| Sub-Neptune | 18,000–36,000 km across, often with rings | Gas skimming |
| Eyeball world | Close to a cool star, one side always lit | A high chance of life |
| Carbon world | Rare, more often around carbon stars | Carbon grains and carbon-rich dust on raw materials routes |

Moons take their type from their size and from the planet they circle. Asteroid moons are captured rubble under 300 km. Volcanic moons are kneaded by a giant planet. Ocean moons hide a sea under the ice and are a good place to look for life. Haze moons have thick orange air, two-faced moons are half dark and half bright, and living moons are very rare.

## Reading a stellar classification

The cockpit shows the primary first, then its companions in order. Open a star to highlight its code. In `A6 V + M3 V`, both stars are on the main sequence. The first is a white star and the second is a red dwarf. The digit indicates the subtype within each spectral class. Higher digits usually mean a cooler star. The Roman numeral gives the luminosity class. V is main sequence, IV is subgiant, III is giant and I is supergiant. A lowercase e marks emission lines from a Be star.

These are game estimates based on temperature and evolutionary stage. The temperature scale uses the [Mamajek dwarf sequence](https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt) as a guide. White dwarfs use a simulated atmospheric class and the [white dwarf temperature index](https://vizier.cfa.harvard.edu/ftp/cats/III/235B/preface.pdf#page=4). Compact pairs use codes such as `PSR + NS` for a pulsar with a neutron star.

Stolen Fire reads `DA2.5 + K4 V`. Focus the nova to see its orange dwarf donor and mass. For newly generated novae the donor mix is 55% red dwarfs, 20% orange dwarfs, 12% subgiants, 10% red giants and 3% brown dwarfs. Generated symbiotic binaries draw wind from a red giant. In **Debug Catalogue**, select **Nova star** or **Symbiotic binary** and change **Gas donor** to preview alternatives. For symbiotics you can pick a red giant, asymptotic giant, Mira variable, red clump or orange giant.

## Galactic structure

The generator uses five spiral arms. Both the outward density drop and the difference between arms and gaps affect how many nearby jump targets you can find. Map overlays mark the alien activity zone, pirate activity near the Bubble, and the Hidden Mini-Bubble. Travelling through the Rift Scar or one of its branches can start [[Discovery Chains|A Seam in the Sky]].

The orbital backdrop draws decorative stars. It uses distance from Morrow's center to thin out the field toward the rim, with an extra boost that fades across the inner 35% of the radius. The center draws about 5,700 dots before adjusting for the window size. The extra stars become brighter and slightly larger toward the core so they remain visible at normal zoom. The system ID seeds their positions and brightness.

[[Flight and Exploration]] · [[Home]]
