import { SMASH_SPEED } from './constants.ts';
import { clamp, type GameEvent } from './physics.ts';
import { applause, chime, echo, netBrush, paddleHit, RATE, courtBounce, voices, type Tier } from './synth.ts';

export const BUSES = { contact: 'Tiếng đánh bóng', wind: 'Gió theo bóng', crowd: 'Khán giả' };
export type Bus = keyof typeof BUSES;

/** Lực đánh chọn mức tiếng: nhẹ, vừa, mạnh, hết cỡ. */
export const tierOf = (speed: number): Tier => (speed >= SMASH_SPEED + 0.7 ? 3 : speed >= 11 ? 2 : speed >= 7.5 ? 1 : 0);

/** Mọi âm thanh đều tự tổng hợp (synth.ts), không dùng tệp. */
export function createAudio() {
  const volumes: Record<Bus, number> = { contact: 1, wind: 0.7, crowd: 0.7 };
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let room: ConvolverNode;
  const buses = {} as Record<Bus, GainNode>;
  let wind: { gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode };
  let muted = false;
  let bank: Record<'hit' | 'bounce', AudioBuffer[][]> & Record<'net' | 'chime' | 'clap' | 'cheer' | 'groan', AudioBuffer[]>;
  const lastTake = new Map<AudioBuffer[], number>();

  /** Trình duyệt chỉ cho phát tiếng sau lần nhấn đầu tiên. */
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    // Loa máy thường chạy 48000 Hz, còn mẫu tiếng dựng ở RATE: bộ vang từ chối mẫu khác tần số, nên ép cả ngữ cảnh về RATE.
    const context = new AudioContext({ sampleRate: RATE });
    const r = Math.random;
    const wrap = (...channels: Float32Array[]) => {
      const b = context.createBuffer(channels.length, channels[0].length, RATE);
      channels.forEach((c, i) => b.getChannelData(i).set(c));
      return b;
    };
    const takes = (n: number, make: () => Float32Array) => Array.from({ length: n }, () => wrap(make()));
    const tiers = [0, 1, 2, 3] as Tier[];

    // Nén nhẹ ở cuối để nhiều tiếng chồng nhau không vỡ.
    const squash = context.createDynamicsCompressor();
    squash.threshold.value = -10;
    squash.ratio.value = 5;
    squash.attack.value = 0.002;
    squash.release.value = 0.12;
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(squash).connect(context.destination);
    room = context.createConvolver();
    room.buffer = wrap(echo(r, 0), echo(r, 1));
    room.connect(master);
    for (const key of Object.keys(volumes) as Bus[]) {
      buses[key] = context.createGain();
      buses[key].gain.value = volumes[key];
      buses[key].connect(master);
    }

    bank = {
      hit: tiers.map((t) => takes(8, () => paddleHit(t, r))),
      bounce: tiers.map((t) => takes(6, () => courtBounce(t, r))),
      net: takes(3, () => netBrush(r)),
      chime: takes(2, () => chime(r)),
      clap: [],
      cheer: [],
      groan: [],
    };
    // Các mẫu dài dựng dần ở nền để lần nhấn đầu không bị khựng.
    const slow: (() => void)[] = [
      () => (bank.clap = [wrap(applause(r, 2.6, 26), applause(r, 2.6, 26))]),
      () => bank.cheer.push(wrap(voices(r, 1.5, 9, 1))),
      () => bank.groan.push(wrap(voices(r, 1.2, 8, -1))),
      () => bank.cheer.push(wrap(voices(r, 1.7, 9, 0.8))),
    ];
    const work = () => {
      slow.shift()!();
      if (slow.length) setTimeout(work, 60);
    };
    setTimeout(work, 300);

    // Gió theo bóng: tạp âm chạy liên tục, to và cao dần theo tốc độ bóng.
    const noise = new Float32Array(RATE * 2).map(() => r() * 2 - 1);
    const source = context.createBufferSource();
    source.buffer = wrap(noise);
    source.loop = true;
    wind = { gain: context.createGain(), filter: context.createBiquadFilter(), pan: context.createStereoPanner() };
    wind.gain.gain.value = 0;
    wind.filter.type = 'bandpass';
    wind.filter.Q.value = 1.1;
    source.connect(wind.filter).connect(wind.gain).connect(wind.pan).connect(buses.wind);
    source.start();
    // Nền gió rất nhỏ trên cao.
    const air = context.createBufferSource();
    const airFilter = context.createBiquadFilter();
    const airGain = context.createGain();
    air.buffer = source.buffer;
    air.loop = true;
    air.playbackRate.value = 0.5;
    airFilter.type = 'lowpass';
    airFilter.frequency.value = 260;
    airGain.gain.value = 0.05;
    air.connect(airFilter).connect(airGain).connect(buses.crowd);
    air.start();
    ctx = context; // gán sau cùng: dựng dở mà lỗi thì game chỉ mất tiếng chứ không đứng
  }

  type Place = { volume?: number; x?: number; far?: boolean; echo?: number; rate?: number; delay?: number };
  function play(set: AudioBuffer[], bus: Bus, { volume = 1, x = 0, far = false, echo: wet = 0, rate = 1, delay = 0 }: Place = {}) {
    if (!ctx || !set.length) return;
    // Không phát lại đúng mẫu vừa dùng, để tiếng không lặp như máy.
    let take = Math.floor(Math.random() * set.length);
    if (take === lastTake.get(set)) take = (take + 1) % set.length;
    lastTake.set(set, take);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const tone = ctx.createBiquadFilter();
    source.buffer = set[take];
    source.playbackRate.value = rate * (0.975 + Math.random() * 0.05);
    gain.gain.value = volume * (0.92 + Math.random() * 0.16) * (far ? 0.6 : 1);
    pan.pan.value = clamp(x * 0.6, -0.8, 0.8);
    tone.type = 'lowpass';
    tone.frequency.value = far ? 6500 : 18000;
    source.connect(tone).connect(gain).connect(pan).connect(buses[bus]);
    if (wet) {
      const send = ctx.createGain();
      send.gain.value = wet * volumes[bus];
      pan.connect(send).connect(room);
    }
    source.start(ctx.currentTime + delay);
  }

  const hitSound = (tier: Tier, x: number, far: boolean) => play(bank.hit[tier], 'contact', { x, far, echo: 0.1 + tier * 0.09 });

  addEventListener('pointerdown', start);
  addEventListener('keydown', start);

  return {
    volumes,
    setVolume(bus: Bus, value: number) {
      volumes[bus] = value;
      if (ctx) buses[bus].gain.value = value;
    },
    toggleMute() {
      muted = !muted;
      if (ctx) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    /** Nghe thử từ bảng cài đặt. */
    preview(tier: Tier) {
      start();
      hitSound(tier, 0, false);
      play(bank.bounce[tier], 'contact', { x: 0.2, far: true, echo: 0.1, delay: 0.34 - tier * 0.05 });
    },
    onEvent(e: GameEvent, x: number) {
      if (!ctx) return;
      const far = e.side === 1;
      const tier = tierOf(e.speed);
      if (e.type === 'hit') {
        hitSound(tier, x, far);
        if (e.perfect) play(bank.chime, 'contact', { x, echo: 0.3, delay: 0.015 });
      }
      if (e.type === 'bounce') play(bank.bounce[tierOf(e.speed)], 'contact', { x, far, echo: 0.08 });
      if (e.type === 'net') play(bank.net, 'contact', { x, volume: clamp(e.speed / 6, 0.3, 1), echo: 0.05 });
    },
    /** Mỗi khung hình: gió theo tốc độ và vị trí bóng. */
    follow(speed: number, x: number, z: number) {
      if (!ctx) return;
      const v = clamp((speed - 8) / 10, 0, 1);
      const near = clamp(1 - Math.abs(z) / 6, 0.12, 1);
      const t = ctx.currentTime;
      wind.gain.gain.setTargetAtTime(v * v * near * 0.55, t, 0.03);
      wind.filter.frequency.setTargetAtTime(420 + v * 1500, t, 0.04);
      wind.pan.pan.setTargetAtTime(clamp(x * 0.8, -0.9, 0.9), t, 0.03);
    },
    onPoint(playerWon: boolean, matchOver: boolean, exciting: boolean) {
      if (!ctx) return;
      const big = matchOver || exciting;
      play(playerWon ? bank.cheer : bank.groan, 'crowd', { volume: big ? 1 : 0.5, echo: 0.35, delay: 0.12 });
      if (playerWon || big) play(bank.clap, 'crowd', { volume: big ? 0.9 : 0.4, echo: 0.2, delay: 0.25 });
    },
  };
}
