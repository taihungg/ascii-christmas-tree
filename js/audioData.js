export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function collectEventsInWindow(events, loopBeats, fromBeat, toBeat) {
  const out = [];
  const span = toBeat - fromBeat;
  if (span <= 0 || loopBeats <= 0) return out;
  const from = ((fromBeat % loopBeats) + loopBeats) % loopBeats;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const eBeat = ((ev.beat % loopBeats) + loopBeats) % loopBeats;
    let offset = eBeat - from;
    if (offset < 0) offset += loopBeats;
    if (offset < span) {
      out.push({ event: ev, beatOffset: offset });
    }
  }
  return out;
}

const CHORDS = [
  { root: 38, midis: [50, 57, 62, 66] }, // D
  { root: 38, midis: [50, 57, 62, 66] }, // D
  { root: 35, midis: [47, 54, 59, 62] }, // Bm
  { root: 35, midis: [47, 54, 59, 62] }, // Bm
  { root: 40, midis: [52, 55, 59, 62] }, // Em7
  { root: 40, midis: [52, 55, 59, 62] }, // Em7
  { root: 33, midis: [45, 52, 55, 61] }, // A7
  { root: 33, midis: [45, 52, 55, 61] }, // A7
];

const pad = [];
const bass = [];
for (let cycle = 0; cycle < 2; cycle++) {
  for (let bar = 0; bar < CHORDS.length; bar++) {
    const beatStart = (cycle * 8 + bar) * 4;
    const ch = CHORDS[bar];
    pad.push({ beat: beatStart, dur: 4, midis: ch.midis, vel: 0.16 });
    bass.push({ beat: beatStart, dur: 1.5, midi: ch.root, vel: 0.24 });
    bass.push({ beat: beatStart + 2, dur: 1.4, midi: ch.root + 12, vel: 0.18 });
  }
}

// D-major celesta / music-box chorus & twinkling response (64 beats total @ 108 BPM)
const chorusLead = [
  // Bars 1-2 (D): Last Christmas, I gave you my heart
  [0.0, 1.0, 76, 0.72],
  [1.0, 0.5, 76, 0.65],
  [1.5, 1.5, 74, 0.7],
  [3.0, 0.5, 69, 0.55],
  [3.5, 0.5, 74, 0.6],
  [4.0, 0.5, 76, 0.7],
  [4.5, 1.0, 76, 0.68],
  [5.5, 0.5, 78, 0.75],
  [6.0, 1.75, 74, 0.68],
  // Bars 3-4 (Bm): But the very next day, you gave it away
  [8.0, 0.5, 71, 0.58],
  [8.5, 0.5, 71, 0.58],
  [9.0, 0.5, 76, 0.7],
  [9.5, 1.0, 76, 0.7],
  [10.5, 0.5, 78, 0.74],
  [11.0, 1.5, 74, 0.68],
  [12.5, 0.5, 71, 0.58],
  [13.0, 0.5, 73, 0.62],
  [13.5, 0.5, 74, 0.66],
  [14.0, 0.5, 73, 0.6],
  [14.5, 1.25, 71, 0.58],
  // Bars 5-6 (Em7): This year, to save me from tears
  [16.0, 0.75, 78, 0.76],
  [16.75, 0.75, 76, 0.7],
  [17.5, 1.0, 71, 0.62],
  [19.0, 0.5, 76, 0.66],
  [19.5, 0.5, 78, 0.72],
  [20.0, 0.75, 79, 0.78],
  [20.75, 0.75, 78, 0.7],
  [21.5, 1.75, 76, 0.66],
  // Bars 7-8 (A7): I'll give it to someone special
  [24.0, 0.5, 73, 0.64],
  [24.5, 0.5, 74, 0.68],
  [25.0, 0.75, 76, 0.74],
  [25.75, 0.5, 74, 0.66],
  [26.25, 0.5, 73, 0.62],
  [26.75, 0.75, 74, 0.68],
  [27.5, 1.0, 76, 0.74],
  [29.0, 0.75, 73, 0.62],
  [29.75, 1.5, 69, 0.58],
];

const sparklePhrase = [
  // Gentle higher music-box interlude (beats 32..64)
  [32.0, 0.75, 81, 0.56],
  [33.0, 0.75, 78, 0.52],
  [34.0, 1.0, 74, 0.5],
  [35.5, 0.5, 76, 0.5],
  [36.0, 0.75, 78, 0.56],
  [37.0, 0.75, 76, 0.52],
  [38.0, 1.5, 74, 0.5],
  [40.0, 0.75, 74, 0.54],
  [41.0, 0.75, 71, 0.5],
  [42.0, 1.0, 76, 0.56],
  [43.5, 0.5, 78, 0.58],
  [44.0, 0.75, 76, 0.54],
  [45.0, 0.75, 74, 0.5],
  [46.0, 1.5, 71, 0.48],
  [48.0, 0.75, 79, 0.58],
  [49.0, 0.75, 76, 0.52],
  [50.0, 1.0, 74, 0.5],
  [51.5, 0.5, 71, 0.48],
  [52.0, 0.75, 76, 0.54],
  [53.0, 0.75, 78, 0.58],
  [54.0, 1.5, 76, 0.52],
  [56.0, 0.75, 73, 0.52],
  [57.0, 0.75, 76, 0.56],
  [58.0, 1.0, 79, 0.6],
  [59.5, 0.5, 78, 0.56],
  [60.0, 0.75, 76, 0.54],
  [61.0, 0.75, 74, 0.52],
  [62.0, 1.5, 73, 0.5],
];

const lead = [...chorusLead, ...sparklePhrase].map(([beat, dur, midi, vel]) => ({
  beat,
  dur,
  midi,
  vel,
}));

export const LAST_CHRISTMAS_SCORE = {
  bpm: 108,
  loopBeats: 64,
  lead,
  pad,
  bass,
};
