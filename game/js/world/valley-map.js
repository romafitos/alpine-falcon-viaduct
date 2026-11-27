// valley-map.js — the map of Val Serena: the airstrip, the lake, the viaduct, the village, the peaks, the saddle and the glacier hut.

export const WORLD_SIZE = 9000;            // terrain square edge
export const WATER_LEVEL = 14;             // glacial lake surface height

/** The valley floor winds north–south; this is its centre line x at a given z. */
export function valleyAxisX(z) {
  return 260 * Math.sin(z / 1700) + 120 * Math.sin(z / 610 + 1.3);
}

export const AIRSTRIP = {
  name: 'Val Serena strip',
  centerX: 0,              // re-derived below so the strip sits on the valley axis
  thresholdZ: 1550,        // southern threshold (approach comes from the south, flying north)
  endZ: 650,              // northern end
  width: 34,
  elevation: 28,
  headingDeg: 0,           // runway 36: aircraft land heading north
};
AIRSTRIP.centerX = valleyAxisX((AIRSTRIP.thresholdZ + AIRSTRIP.endZ) / 2);

export const LAKE = { name: 'Lago Turchese', centerX: -150, centerZ: -1320, radiusX: 600, radiusZ: 720 };

export const VIADUCT = {
  name: 'Serena viaduct',
  z: -150,                 // the bridge runs east–west across the valley at this z
  deckHeight: 92,          // rail deck above the valley floor
  arches: 9,
  archSpan: 46,            // clear width of one arch opening
  pierWidth: 12,
};
VIADUCT.centerX = valleyAxisX(VIADUCT.z);
VIADUCT.length = VIADUCT.arches * (VIADUCT.archSpan + VIADUCT.pierWidth) + VIADUCT.pierWidth;

export const VILLAGE = { name: 'Serena village', centerX: 430, centerZ: 260, radius: 230 };

/** Named peaks: big hand-placed summits so the skyline is recognisable from every view. */
export const PEAKS = [
  { name: 'Falkenhorn', x: -1500, z: -2600, height: 2350, radius: 1250 },
  { name: 'Weisskamm', x: 1450, z: -1200, height: 1900, radius: 1050 },
  { name: 'Piz Corvo', x: -1350, z: 300, height: 1650, radius: 900 },
  { name: 'Dent Blanche du Val', x: 1500, z: 1500, height: 1750, radius: 1000 },
  { name: 'Grand Serac', x: 200, z: -3900, height: 2550, radius: 1500 },
  { name: 'Cima Ferro', x: -1600, z: 2600, height: 1500, radius: 900 },
];

/** The saddle between Falkenhorn and the valley that the slalom crosses. */
export const SADDLE = { x: -700, z: -2350 };

/** Rifugio Falco: a mountain hut on a glacier shelf cut into the east wall above the gorge,
 *  with the supply-drop target lit on the snow in front of it. */
export const GLACIER_HUT = { name: 'Rifugio Falco', x: 560, z: -700, elevation: 470, radius: 120 };
GLACIER_HUT.hutX = GLACIER_HUT.x + 62; GLACIER_HUT.hutZ = GLACIER_HUT.z - 30;
GLACIER_HUT.targetX = GLACIER_HUT.x - 8; GLACIER_HUT.targetZ = GLACIER_HUT.z + 6;
