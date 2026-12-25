import type { Skill } from './constants.ts';
import { clamp, type GameEvent } from './physics.ts';
import { applause, blessing, campus, cavern, chime, courtBounce, crow, echo, footstep, gacha, mist, netBrush, omen, paddleHit, payout, pings, rant, RATE, voices, type Tier } from './synth.ts';

/** Lực đánh chọn mức tiếng: dink nhẹ, đánh mạnh to và có tiếng nổ. */
const tierOf = (speed: number): Tier => (speed >= 16 ? 3 : speed >= 11.5 ? 2 : speed >= 7.5 ? 1 : 0);

/** Mọi âm thanh đều tự tổng hợp (synth.ts), không dùng tệp. */
export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let room: ConvolverNode;
  let muted = false;
  let bank: { hit: AudioBuffer[][]; bounce: AudioBuffer[][]; net: AudioBuffer[]; point: AudioBuffer[]; step: AudioBuffer[]; skill: Record<string, AudioBuffer[]>; groan: AudioBuffer[]; cheer: AudioBuffer[]; clap: AudioBuffer[] };

  /** Trình duyệt chỉ cho phát tiếng sau lần nhấn đầu tiên. */
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    // Loa máy thường chạy 48000 Hz, còn mẫu tiếng dựng ở RATE: bộ vang từ chối mẫu khác tần số, nên ép cả ngữ cảnh về RATE.
    const context = new AudioContext({ sampleRate: RATE });
    const r = Math.random; // tiếng không ảnh hưởng kết quả trận nên không cần hàm có seed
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
    bank = {
      hit: tiers.map((t) => takes(6, () => paddleHit(t, r))),
      bounce: tiers.map((t) => takes(4, () => courtBounce(t, r))),
      net: takes(3, () => netBrush(r)),
      point: takes(1, () => chime(r)),
      step: takes(6, () => footstep(r)),
      skill: {},
      groan: [],
      cheer: [],
      clap: [],
    };
    // Các mẫu dài dựng dần ở nền để lần nhấn đầu không bị khựng.
    const cries: Record<string, typeof omen> = { puzzle: omen, rooster: crow, cave: cavern, fog: mist, blame: rant, cash: payout, holy: blessing, loot: pings };
    for (const star of [3, 4, 5]) cries[`gacha${star}`] = (r) => gacha(r, star);
    const slow = [
      ...Object.entries(cries).map(([skill, make]) => () => (bank.skill[skill] = takes(1, () => make(r))).length),
      () => bank.groan.push(wrap(voices(r, 1.2, 8, -1))),
      () => bank.cheer.push(wrap(voices(r, 1.5, 9, 1))),
      () => bank.clap.push(wrap(applause(r, 2.6, 26), applause(r, 2.6, 26))),
    ];
    slow.push(() => {
      const air = context.createBufferSource();
      const level = context.createGain();
      air.buffer = wrap(campus(r, 16), campus(r, 16));
      air.loop = true;
      level.gain.setValueAtTime(0, context.currentTime);
      level.gain.linearRampToValueAtTime(0.13, context.currentTime + 3);
      air.connect(level).connect(master);
      air.start();
      return 0;
    });
    const work = () => {
      slow.shift()!();
      if (slow.length) setTimeout(work, 60);
    };
    setTimeout(work, 300);
    ctx = context; // gán sau cùng: dựng dở mà lỗi thì game chỉ mất tiếng chứ không đứng
  }

  function play(set: AudioBuffer[], volume = 1, x = 0, wet = 0.1, delay = 0) {
    if (!ctx || !set.length) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const send = ctx.createGain();
    source.buffer = set[Math.floor(Math.random() * set.length)];
    source.playbackRate.value = 0.97 + Math.random() * 0.06; // để tiếng không lặp như máy
    gain.gain.value = volume;
    pan.pan.value = clamp(x * 0.25, -0.7, 0.7);
    send.gain.value = wet;
    source.connect(gain).connect(pan).connect(master);
    pan.connect(send).connect(room);
    source.start(ctx.currentTime + delay);
  }

  addEventListener('pointerdown', start);
  addEventListener('keydown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx?.suspend();
    else void ctx?.resume();
  });

  return {
    toggleMute() {
      muted = !muted;
      if (ctx) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    onEvent(e: GameEvent, x: number) {
      if (!ctx) return;
      const tier = tierOf(e.speed);
      const far = e.side === 1 ? 0.6 : 1;
      if (e.type === 'hit') play(bank.hit[tier], far, x, 0.1 + tier * 0.09);
      else if (e.type === 'bounce') play(bank.bounce[tier], far * 0.8, x, 0.08);
      else play(bank.net, clamp(e.speed / 6, 0.3, 1), x, 0.05);
    },
    /** Rê qua nút thì tiếng bóng nảy, bấm thì tiếng vợt. */
    onMenu(press: boolean) {
      if (ctx) play(press ? bank.hit[1] : bank.bounce[0], press ? 0.8 : 0.5, 0, 0.08);
    },
    onStep(side: number, x: number) {
      if (ctx) play(bank.step, side ? 0.16 : 0.34, x, 0.04);
    },
    /** star: gacha ra mấy sao. */
    onSkill(skill: Skill, star?: number) {
      if (ctx) play(bank.skill[skill + (star ?? '')] ?? [], 1, 0, 0.3);
    },
    onPoint(won: boolean) {
      if (!ctx) return;
      if (won) play(bank.point, 1, 0, 0.3, 0.15);
      play(won ? bank.cheer : bank.groan, 0.45, 0, 0.35, 0.1);
    },
    onEnd(won: boolean) {
      if (!ctx) return;
      play(bank.clap, won ? 1 : 0.4, 0, 0.2);
      if (won) play(bank.cheer, 1, 0, 0.35);
    },
  };
}
