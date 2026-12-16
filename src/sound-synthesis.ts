import type { Actor } from './contracts';

const random = (min: number, max: number) => min + Math.random() * (max - min);
const floor = .0001;

// One shared noise texture. Random offsets and different playback rates keep layers independent.
function noiseTexture(context: AudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 5, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = random(-1, 1);
  return buffer;
}

export function createSoundEngine(context: AudioContext) {
  const texture = noiseTexture(context);
  const output = context.createGain();
  output.gain.value = 0;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 6;
  limiter.attack.value = .005;
  limiter.release.value = .17;
  limiter.connect(output).connect(context.destination);

  function channel(pan: number) {
    const node = context.createStereoPanner();
    node.pan.value = pan;
    node.connect(limiter);
    return node;
  }

  function noise(type: BiquadFilterType, frequency: number, resonance: number) {
    const source = context.createBufferSource();
    source.buffer = texture;
    source.loop = true;
    source.playbackRate.value = random(.70, 1.15);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = resonance;
    source.connect(filter);
    return { source, filter };
  }

  function bed(type: BiquadFilterType, frequency: number, resonance: number) {
    const { source, filter } = noise(type, frequency, resonance);
    const level = context.createGain();
    const place = channel(0);
    level.gain.value = 0;
    filter.connect(level).connect(place);
    source.start(0, random(0, texture.duration));
    return (volume: number, pan: number, cutoff = frequency) => {
      const t = context.currentTime;
      level.gain.setTargetAtTime(volume, t, .30);
      place.pan.setTargetAtTime(pan, t, .22);
      filter.frequency.setTargetAtTime(cutoff, t, .45);
    };
  }

  function envelope(start: number, duration: number, amplitude: number, pan: number, attack: number) {
    const level = context.createGain();
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(Math.max(amplitude, floor), start + duration * attack);
    level.gain.exponentialRampToValueAtTime(floor, start + duration);
    level.connect(channel(pan));
    return level;
  }

  function rustle(time: number, duration: number, cutoff: number, volume: number, pan: number, attack = .09) {
    const { source, filter } = noise('bandpass', cutoff, .85);
    filter.connect(envelope(time, duration, volume, pan, attack));
    source.start(time, random(0, texture.duration));
    source.stop(time + duration);
  }

  function tone(time: number, duration: number, from: number, to: number, volume: number, pan: number, attack = .12) {
    const note = context.createOscillator();
    note.frequency.setValueAtTime(from, time);
    note.frequency.exponentialRampToValueAtTime(to, time + duration * .85);
    note.connect(envelope(time, duration, volume, pan, attack));
    note.start(time);
    note.stop(time + duration);
  }

  function voice(actor: Actor, time: number, volume: number, pan: number) {
    // A soft closed-mouth hum or a short exertion sound. No recorded speech or phoneme sequence.
    const child = (actor.life?.age ?? 25) < 14;
    const fundamental = child ? 264 : actor.life?.sex === 'female' ? 196 : 118;
    const pitch = fundamental * (.92 + actor.variant % 10 * .018) * random(.96, 1.05);
    const alarm = (actor.distress ?? 0) > 20 || actor.action === 'evacuate';
    const effort = actor.walking || actor.action === 'build' || actor.action === 'wood';
    const duration = alarm ? .43 : effort ? random(.21, .35) : random(.36, .62);
    const throat = context.createOscillator();
    throat.type = 'sawtooth';
    throat.frequency.setValueAtTime(pitch * .92, time);
    throat.frequency.exponentialRampToValueAtTime(pitch * (alarm ? 1.49 : 1.1), time + duration * .34);
    throat.frequency.exponentialRampToValueAtTime(pitch * (alarm ? 1.06 : .86), time + duration);
    const level = envelope(time, duration, volume * .41, pan, .25);
    const cavity = context.createBiquadFilter();
    cavity.type = 'lowpass';
    cavity.frequency.value = pitch * 3.6;
    cavity.Q.value = 1.2;
    throat.connect(cavity).connect(level);
    const resonator = context.createBiquadFilter();
    resonator.type = 'bandpass';
    resonator.frequency.setValueAtTime(alarm ? 950 : 480, time);
    resonator.frequency.linearRampToValueAtTime(305, time + duration);
    resonator.Q.value = 4;
    throat.connect(resonator).connect(level);
    throat.start(time);
    throat.stop(time + duration);
    rustle(time + duration * .18, duration, 1050, volume * .32, pan, .21);
  }

  function movement(actor: Actor, time: number, volume: number, pan: number, wet: boolean) {
    if (actor.walking) {
      const step = random(.29, .42);
      for (const t of [time, time + step]) {
        rustle(t, .19, wet ? 890 : random(300, 620), volume, pan);
        rustle(t + .035, .16, wet ? 2400 : 1600, volume * .34, pan);
        tone(t, .09, 117, 59, volume * .15, pan);
      }
    } else if (actor.action === 'craft' || actor.action === 'wood' || actor.action === 'build' || actor.action === 'rebuild') {
      const strike = actor.action === 'craft' ? 950 : random(210, 365);
      rustle(time, .12, 1850, volume, pan);
      tone(time, .29, strike, strike * .9, volume * .47, pan, .017);
      tone(time, .14, strike * 2.38, strike * 2.08, volume * .18, pan, .02);
    } else {
      rustle(time, .36, actor.action === 'fish' ? 1720 : 810, volume, pan, .24);
      rustle(time + .22, .28, 1940, volume * .45, pan);
    }
  }

  function creature(actor: Actor, time: number, volume: number, pan: number) {
    switch (actor.kind) {
      case 'bird': {
        const root = random(1450, 2310);
        const chirps = 2 + Math.floor(random(0, 3));
        for (let i = 0; i < chirps; i++) {
          const start = time + i * .143 + random(0, .036);
          const pitch = root * random(.92, 1.16);
          tone(start, .14, pitch, pitch * 1.36, volume * .27, pan, .23);
          tone(start + .04, .106, pitch * 1.24, pitch * .86, volume * .19, pan, .15);
        }
        break;
      }
      case 'fox':
        for (const t of [time, time + random(.32, .48)]) {
          tone(t, .31, 670, 290, volume * .37, pan, .11);
          tone(t, .20, 1350, 740, volume * .13, pan, .14);
          rustle(t, .37, 870, volume * 1.3, pan);
        }
        break;
      case 'deer':
        rustle(time, .55, 470, volume * 2.8, pan, .16);
        tone(time, .46, 214, 116, volume * .47, pan, .26);
        tone(time, .44, 427, 247, volume * .21, pan, .24);
        break;
      case 'rabbit':
        for (const t of [time, time + .14]) {
          rustle(t, .19, random(1320, 1750), volume * 1.28, pan);
          tone(t, .13, 163, 68, volume * .25, pan);
        }
        break;
    }
  }

  return { output, bed, rustle, tone, voice, movement, creature };
}
