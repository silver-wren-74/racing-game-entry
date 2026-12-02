// Solstice Ridge GP — tunables and circuit definition.
// One job: every number the game runs on, in one place, so a tweak here
// retunes the whole race without touching the logic files.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1800 };

export const RACE = {
  laps: 3,
  cars: 4,
  countdownStepSeconds: 0.75,
  finishLineWidth: 14,
};

// The circuit: a closed loop through these control points. The shape is the
// game's identity — a long start straight, a tight hairpin (T1), a set of
// S-curves (the Serpent Esses), a fast kink, a slow technical infield and a
// final sweeper back onto the straight.
export const TRACK_POINTS = [
  [300, 1420], [700, 1440], [1150, 1420], [1600, 1380],
  [1950, 1290], [2160, 1140], [2210, 940], [2110, 790],
  [1860, 710], [1610, 780], [1410, 660], [1260, 480],
  [1110, 350], [860, 300], [610, 380], [460, 550],
  [360, 760], [300, 1010], [255, 1210],
];
export const TRACK = {
  halfWidth: 62,
  sampleStep: 8,
  curbLength: 90,
};

// Corner names shown on the track, in lap order.
export const CORNERS = [
  { at: 0.16, label: 'T1 EMBER HAIRPIN' },
  { at: 0.36, label: 'T2 SERPENT ESSES' },
  { at: 0.55, label: 'T4 RIDGE KINK' },
  { at: 0.74, label: 'T6 COPPER INFIELD' },
  { at: 0.90, label: 'T8 SUNSET SWEEPER' },
];


export const CAR_DEFS = [
  // The player first: orange open-wheeler, number 7.
  { name: 'Comet', number: 7, color: '#ff7a1a', dark: '#b34d00', shape: 'open', skill: 1.0, offset: 0 },
  { name: 'Vela', number: 12, color: '#19c2b8', dark: '#0d6e68', shape: 'coupe', skill: 0.99, offset: -26 },
  { name: 'Orion', number: 23, color: '#8b5cf6', dark: '#5b21b6', shape: 'open', skill: 0.98, offset: 26 },
  { name: 'Lyra', number: 5, color: '#a3e635', dark: '#4d7c0f', shape: 'coupe', skill: 0.97, offset: -10 },
];

export const PHYSICS = {
  maxSpeed: 640,          // px/s, flat out on the straight
  accel: 430,             // px/s^2
  brake: 980,             // px/s^2
  reverseMax: 190,        // px/s
  steerLow: 2.8,         // rad/s of heading change at crawl
  steerHigh: 1.0,         // rad/s at top speed — full lock at full speed is
                          // just past what the tyres hold, so fast corners
                          // reward lifting, and the hairpin needs real braking
  grip: 7.5,              // lateral velocity damping per second
  driftGrip: 2.6,         // lateral damping while the handbrake is held
  offTrackDrag: 1.9,      // extra drag per second off the asphalt
  offTrackMax: 300,       // px/s ceiling while on the grass
  wallBounce: 0.45,       // speed kept after kissing the edge
  // A corner only rewards braking early: above this lateral load the car
  // washes wide instead of turning.
  maxLateralG: 560,       // px/s^2 the tyres will hold
};

export const AI = {
  lookAheadBase: 120,     // px ahead the driver aims at
  lookAheadSpeed: 0.25,   // extra px per px/s of speed
  cornerLookAhead: 320,   // px scanned for the next corner's bite
  rubberBand: 0.05,      // speed swing per 100 px of gap to the player
};
