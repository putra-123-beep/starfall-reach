// STARFALL REACH — tuning numbers and the survey-site manifest.
// One job: every number the game balances on lives here, so a balance
// change never touches physics, rendering or input code.

export const WORLD = {
  width: 5200,
  height: 3600,
  missionSeconds: 720, // 12-minute mission clock
};

export const SHIP = {
  radius: 14,
  thrustAccel: 260, // px/s^2 while W is held
  turnRate: 3.4, // rad/s while A/D is held
  brakeDamp: 1.9, // 1/s velocity decay while S is held
  driftDamp: 0.12, // gentle space drag so the ship never drifts forever
  maxSpeed: 460,
  fuelMax: 100,
  thrustBurn: 2.4, // fuel per second of thrust
  scanCost: 3, // fuel per scan
  hullMax: 100,
  reserveFuel: 20, // one-time emergency tank when fuel first hits zero
  dockSpeed: 70, // must be slower than this to dock
  dockRange: 96, // extra px beyond the station ring that counts as docked
};

export const SCAN = {
  rangePad: 130, // scan works within site radius + this
  channelSeconds: 1.5, // hold the channel to reveal one discovery
  siteBonus: 40, // credits when a site's third discovery lands
};

export const HAZARDS = {
  starRadius: 190,
  coronaRadius: 430, // inside this the hull cooks
  heatRate: 34, // heat points per second at the star's edge
  heatCool: 22, // heat points per second shed outside the corona
  heatDamageAt: 60, // hull damage starts above this heat
  heatDamage: 2.5, // hull per second while overheated
  flarePeriod: 110, // seconds between solar flares
  firstFlareAt: 75, // mission seconds of the first flare
  flareWarnSeconds: 8, // warning before a flare starts
  flareSeconds: 12, // how long a flare burns
  flareDamage: 1.2, // hull per second in the open during a flare
  harborShield: 650, // inside this of Harbor a flare cannot hurt you
  rockDamage: 8, // hull lost on an asteroid hit
  rockCount: 44,
  beltInner: 760, // asteroid belt ring around the star
  beltOuter: 1150,
};

export const STAR = { x: 2650, y: 1800 };
export const HARBOR = { x: 620, y: 620, radius: 46 };

// The eight survey sites of the Kestrel Reach. Five planets, one desert
// world, one derelict wreck, one anomaly — each with three discoveries.
// `at` is the anchor; the world generator jitters it a little per seed.
export const SITES = [
  {
    id: 'thalassa', name: 'Thalassa', kind: 'Ocean Planet',
    at: [1450, 880], radius: 64, color: '#3fb7c9',
    blurb: 'A world of shallow teal seas under a thin sky.',
    finds: [
      { title: 'Tide-locked reefs', text: 'Coral ridges follow the tidal line for hundreds of kilometres.', credits: 45 },
      { title: 'Warm vent fields', text: 'Hydrothermal vents bloom with life no catalogue has seen.', credits: 55 },
      { title: 'The drowned causeway', text: 'A straight stone road runs into the sea — and keeps going.', credits: 70 },
    ],
  },
  {
    id: 'ferrum', name: 'Ferrum', kind: 'Rusted Planet',
    at: [2350, 720], radius: 58, color: '#c96a3f',
    blurb: 'Iron deserts, red dust, and storms that never settle.',
    finds: [
      { title: 'Hematite dunes', text: 'Dunes of pure iron oxide shift a metre a day.', credits: 40 },
      { title: 'The red storm eye', text: 'A permanent cyclone grinds the northern flats to glass.', credits: 55 },
      { title: 'Buried rail lines', text: 'Ore rails run nowhere now — someone mined here first.', credits: 65 },
    ],
  },
  {
    id: 'vireo', name: 'Vireo', kind: 'Jungle Planet',
    at: [3450, 860], radius: 60, color: '#5fc96a',
    blurb: 'Canopy from pole to pole, humming with unseen wings.',
    finds: [
      { title: 'Choir canopy', text: 'The trees sing at dawn — a chorus in perfect fourths.', credits: 50 },
      { title: 'Glasswing flocks', text: 'Insects with wings like cut glass migrate by the million.', credits: 45 },
      { title: 'The root city', text: 'Hollow roots form streets, halls, and one locked door.', credits: 75 },
    ],
  },
  {
    id: 'glacies', name: 'Glacies', kind: 'Ice Planet',
    at: [4250, 780], radius: 56, color: '#bfe6f2',
    blurb: 'A frozen mirror world, quiet enough to hear your own pulse.',
    finds: [
      { title: 'Blue ice caves', text: 'Pressure ice glows from within, lit by trapped starlight.', credits: 50 },
      { title: 'The still sea', text: 'An ocean frozen mid-wave, crests sharp as knives.', credits: 60 },
      { title: 'Aurora vault', text: 'Lights pool over a crater that should not exist.', credits: 65 },
    ],
  },
  {
    id: 'cinder', name: 'Cinder', kind: 'Volcanic Planet',
    at: [4620, 1850], radius: 52, color: '#e04a2f',
    blurb: 'Young, angry, and still cooling from its own birth.',
    finds: [
      { title: 'Lava river delta', text: 'Molten rock braids into a delta that remakes itself hourly.', credits: 45 },
      { title: 'Obsidian spires', text: 'Black glass towers ring the caldera like teeth.', credits: 55 },
      { title: 'The ember field', text: 'Warm stones pulse in sequence — a slow, patient signal.', credits: 70 },
    ],
  },
  {
    id: 'sable', name: 'Sable', kind: 'Desert World',
    at: [3850, 2650], radius: 62, color: '#d9b26a',
    blurb: 'Endless dunes, and a wind that erases every footprint.',
    finds: [
      { title: 'Singing dunes', text: 'The sand hums a low note when the wind crosses it right.', credits: 40 },
      { title: 'The dry harbour', text: 'A stone quay stands in the desert, waiting for a sea.', credits: 60 },
      { title: 'Glass rain field', text: 'Fulgurite shards litter the sand where lightning struck.', credits: 55 },
    ],
  },
  {
    id: 'marrow', name: 'Marrow', kind: 'Derelict Wreck',
    at: [2350, 2850], radius: 48, color: '#9aa5ad',
    blurb: 'A colony ship that never sent its arrival call.',
    finds: [
      { title: 'Faded manifest', text: 'Two hundred names, one destination, no survivors listed.', credits: 60 },
      { title: 'The cold reactor', text: 'Its core is dead — but something kept the lights warm.', credits: 70 },
      { title: 'Captain’s log', text: 'Last entry: “We found it. Do not follow us.”', credits: 85 },
    ],
  },
  {
    id: 'veil', name: 'The Veil', kind: 'Anomaly',
    at: [1150, 2450], radius: 70, color: '#a86ae0',
    blurb: 'Space folds here. Instruments disagree about everything.',
    finds: [
      { title: 'Echo readings', text: 'Every scan returns a second copy of itself, older.', credits: 65 },
      { title: 'The folded star', text: 'One star, seen twice, from two directions at once.', credits: 80 },
      { title: 'A way through', text: 'The fold has a seam — and the seam has a handle.', credits: 95 },
    ],
  },
];

export const DISCOVERY_TOTAL = SITES.reduce((sum, site) => sum + site.finds.length, 0);
export const CREDITS_TOTAL = SITES.reduce(
  (sum, site) => sum + site.finds.reduce((s, f) => s + f.credits, 0) + SCAN.siteBonus,
  0,
);
