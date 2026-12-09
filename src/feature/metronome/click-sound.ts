// The click is synthesised once into an AudioBuffer: no sample file to host, and identical on every device.
// A woodblock "tock": a few inharmonic modes struck at once, opened by a short muffled tap.
const CLICK_DURATION_SECONDS = 0.08;
// Short enough for a crisp strike, long enough not to hit hard.
const CLICK_ATTACK_SECONDS = 0.0012;
const CLICK_GAIN = 0.6;

const WOOD_FUNDAMENTAL_HZ = 720;
// A struck bar of wood rings at roughly 1 : 2.76 : 5.4 (not a harmonic series, which would sound like a tone),
// and its upper modes die out much faster than the fundamental: that mix is what reads as hollow wood.
// The top mode stays faint; louder, it was the harsh high end of the old click.
const WOOD_MODES = [
  { ratio: 1, gain: 1, decayRate: 60 },
  { ratio: 2.76, gain: 0.32, decayRate: 140 },
  { ratio: 5.4, gain: 0.07, decayRate: 260 },
];
// The strike bends the pitch up for a few ms, as a mallet does on real wood.
const STRIKE_PITCH_BEND = 0.06;
const STRIKE_BEND_DECAY_RATE = 400;

// Noise through a low-pass: the contact of the mallet, without hiss.
const TAP_GAIN = 0.3;
const TAP_DECAY_RATE = 1000;
const TAP_LOWPASS_HZ = 2800;

export function createClickSound(context: BaseAudioContext) {
  const { sampleRate } = context;
  const length = Math.ceil(sampleRate * CLICK_DURATION_SECONDS);
  const buffer = context.createBuffer(1, length, sampleRate);
  const samples = buffer.getChannelData(0);
  const tapSmoothing = 1 - Math.exp(-2 * Math.PI * TAP_LOWPASS_HZ / sampleRate);
  const modePhases = WOOD_MODES.map(() => 0);
  let tapLevel = 0;
  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate;
    const pitchBend = 1 + STRIKE_PITCH_BEND * Math.exp(-time * STRIKE_BEND_DECAY_RATE);
    let wood = 0;
    WOOD_MODES.forEach(({ ratio, gain, decayRate }, mode) => {
      modePhases[mode] += 2 * Math.PI * WOOD_FUNDAMENTAL_HZ * ratio * pitchBend / sampleRate;
      wood += Math.sin(modePhases[mode]) * gain * Math.exp(-time * decayRate);
    });
    tapLevel += tapSmoothing * (Math.random() * 2 - 1 - tapLevel);
    const tap = tapLevel * Math.exp(-time * TAP_DECAY_RATE) * TAP_GAIN;
    const attack = Math.min(time / CLICK_ATTACK_SECONDS, 1);
    samples[index] = (wood + tap) * attack * CLICK_GAIN;
  }
  return buffer;
}
