/** Dựng sẵn các mẫu tiếng bằng số học thuần, không cần trình duyệt nên kiểm tra được bằng test. */
export const RATE = 44100;
export type Tier = 0 | 1 | 2 | 3; // nhẹ, vừa, mạnh, tối đa
export const TIERS = ['Nhẹ', 'Vừa', 'Mạnh', 'Hết cỡ'];

type Mode = [frequency: number, gain: number, decay: number]; // decay: giây để còn 1/e
type Random = () => number;

const between = (r: Random, a: number, b: number) => a + (b - a) * r();
const buffer = (seconds: number) => new Float32Array(Math.ceil(seconds * RATE));

/** Vật rắn bị gõ: tổng các tần số riêng tắt dần. contact: giây tiếp xúc, càng ngắn tiếng càng sắc. */
function ring(out: Float32Array, modes: Mode[], contact: number, r: Random) {
  for (const [f, gain, decay] of modes) {
    const w = (2 * Math.PI * f * between(r, 0.985, 1.015)) / RATE;
    const g = gain * between(r, 0.8, 1.2);
    const phase = between(r, 0, 0.6);
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      const e = Math.exp(-t / decay);
      if (e < 1e-4) break;
      out[i] += Math.sin(w * i + phase) * g * e * Math.min(1, t / contact);
    }
  }
}

/** Tạp âm qua bộ lọc dải, tắt dần: tiếng cao su miết, tiếng nứt. */
function grit(out: Float32Array, centre: number, q: number, gain: number, attack: number, decay: number, r: Random, from = 0) {
  const w = (2 * Math.PI * centre) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const [a0, a1, a2] = [1 + alpha, -2 * Math.cos(w), 1 - alpha];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  const start = Math.floor(from * RATE);
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / RATE;
    const x = r() * 2 - 1;
    const y = (alpha * x - alpha * x2 - a1 * y1 - a2 * y2) / a0;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    const e = t < attack ? t / attack : Math.exp(-(t - attack) / decay);
    if (t > attack && e < 1e-4) break;
    out[i] += y * gain * e * Math.sqrt(q) * 2;
  }
}

/** Cú thụp trầm: tần số tụt nhanh. */
function thump(out: Float32Array, from: number, to: number, gain: number, decay: number) {
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / 0.018))) / RATE;
    out[i] += Math.sin(phase) * gain * Math.exp(-t / decay) * Math.min(1, t / 0.0015);
  }
}

/** Đưa về đúng độ to và bẻ mềm đỉnh, để mẫu nào cũng không vỡ tiếng. */
function finish(out: Float32Array, peak: number, drive = 1) {
  let max = 1e-9;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const k = Math.tanh(drive);
  const fade = Math.min(out.length, 300);
  for (let i = 0; i < out.length; i++) out[i] = (Math.tanh((out[i] / max) * drive) / k) * peak * Math.min(1, (out.length - 1 - i) / fade);
  return out;
}

/** Vợt chạm bóng: cốt gỗ kêu "tốc", cao su đệm, bóng nhựa lách tách. Càng mạnh càng sáng, dày và có tiếng nổ. */
export function paddleHit(tier: Tier, r: Random) {
  const out = buffer(0.12 + tier * 0.07);
  const p = tier / 3;
  const pitch = between(r, 0.95, 1.05) * (1 + p * 0.1);
  ring(
    out,
    [
      // Vợt composite, bóng nhựa rỗng: tiếng "pốc" quanh 1,2 kHz.
      [560 * pitch, 0.4 + p * 0.4, 0.018 + p * 0.006],
      [1190 * pitch, 1, 0.017 + p * 0.005],
      [2050 * pitch, 0.3 + p * 0.3, 0.008],
      [3600 * pitch, 0.12 + p * 0.3, 0.004],
    ],
    0.0011 - p * 0.0007,
    r,
  );
  grit(out, 1500 + p * 1500, 0.7, 0.16 + p * 0.55, 0.0008, 0.006 + p * 0.012, r);
  if (tier >= 1) thump(out, 210 + p * 90, 82, 0.2 + p * 0.75, 0.02 + p * 0.035);
  if (tier >= 2) grit(out, 4300, 0.6, 0.35 + (tier - 2) * 0.35, 0.0004, 0.008, r, 0.0006);
  if (tier === 3) grit(out, 620, 0.8, 0.5, 0.004, 0.06, r, 0.004);
  return finish(out, 0.34 + p * 0.56, 1 + p * 1.4);
}

/** Bóng nảy trên mặt bàn: khô, cao và ngắn hơn tiếng vợt. */
export function courtBounce(tier: Tier, r: Random) {
  const out = buffer(0.11);
  const p = tier / 3;
  const pitch = between(r, 0.96, 1.04);
  ring(
    out,
    [
      [310 * pitch, 0.5 + p * 0.3, 0.018],
      [920 * pitch, 0.9, 0.012],
      [1850 * pitch, 0.45 + p * 0.2, 0.007],
      [5200 * pitch, 0.2 + p * 0.25, 0.003],
    ],
    0.0007 - p * 0.0003,
    r,
  );
  grit(out, 3300, 0.8, 0.1 + p * 0.2, 0.0004, 0.004, r);
  return finish(out, 0.26 + p * 0.3, 1 + p * 0.5);
}

export function netBrush(r: Random) {
  const out = buffer(0.3);
  grit(out, 850, 0.7, 0.7, 0.006, 0.05, r);
  grit(out, 2600, 0.9, 0.28, 0.004, 0.03, r, 0.012);
  ring(out, [[165, 0.5, 0.05]], 0.003, r);
  return finish(out, 0.34);
}

/** Hoàn hảo: hai tiếng chuông thủy tinh rất nhỏ, nằm dưới tiếng vợt. */
export function chime(r: Random) {
  const out = buffer(0.7);
  ring(out, [[1568, 1, 0.12], [2349, 0.6, 0.16], [3136, 0.3, 0.09], [4710, 0.14, 0.05]], 0.002, r);
  return finish(out, 0.16);
}

/** Vỗ tay: hàng trăm tiếng vỗ riêng lẻ chồng lên nhau, đông dần rồi thưa. */
export function applause(r: Random, seconds: number, people: number) {
  const out = buffer(seconds);
  for (let p = 0; p < people; p++) {
    const tone = between(r, 900, 2300);
    const loud = between(r, 0.15, 1);
    const pace = between(r, 0.17, 0.27);
    const stop = seconds * between(r, 0.45, 0.95);
    const palm: Float32Array = buffer(0.03);
    grit(palm, tone, 1.3, loud, 0.0008, 0.005, r);
    for (let t = between(r, 0, 0.5); t < stop; t += pace * between(r, 0.9, 1.1)) {
      const at = Math.floor(t * RATE);
      const k = between(r, 0.6, 1) * Math.min(1, (stop - t) * 2);
      for (let i = 0; i < palm.length && at + i < out.length; i++) out[at + i] += palm[i] * k;
    }
  }
  return finish(out, 0.5, 1.2);
}

/** Tiếng ồ của đám đông: nhiều giọng "ô" lệch cao độ nhau. rise > 0: reo lên, < 0: tiếc nuối. */
export function voices(r: Random, seconds: number, people: number, rise: number) {
  const out = buffer(seconds);
  for (let p = 0; p < people; p++) {
    const f0 = r() < 0.6 ? between(r, 105, 190) : between(r, 200, 330);
    const start = between(r, 0, 0.22);
    const length = seconds * between(r, 0.55, 0.9);
    const formants = [between(r, 520, 700), between(r, 900, 1200), between(r, 2400, 2900)];
    const wobble = between(r, 4, 7);
    const volume = between(r, 0.3, 1);
    // Cộng hài âm: độ to mỗi hài âm theo khoảng cách tới các vùng cộng hưởng của miệng.
    const harmonics: [number, number][] = [];
    for (let h = 1; h * f0 < 3400; h++) {
      const f = h * f0;
      const a = formants.reduce((sum, c, k) => sum + [1, 0.55, 0.16][k] / (1 + ((f - c) / 130) ** 2), 0.02) / Math.sqrt(h);
      if (a > 0.05) harmonics.push([h, a]);
    }
    let phase = r() * 6;
    const first = Math.floor(start * RATE);
    const last = Math.min(out.length, first + Math.floor(length * RATE));
    for (let i = first; i < last; i++) {
      const k = (i - first) / (last - first);
      phase += (2 * Math.PI * f0 * (1 + rise * Math.sin(k * Math.PI) * 0.22 + Math.sin((i / RATE) * wobble * 6.28) * 0.012)) / RATE;
      const e = Math.min(1, k * 9) * (1 - k) ** 1.2 * volume;
      let v = 0;
      for (const [h, a] of harmonics) v += Math.sin(phase * h) * a;
      out[i] += v * e;
    }
  }
  grit(out, 1100, 0.5, 1.4, 0.15, seconds * 0.3, r);
  return finish(out, 0.4, 1.2);
}

/** Độ vang của sân trường: vài tiếng dội rời từ các tòa nhà rồi tan nhanh. */
export function echo(r: Random, channel: number) {
  const out = buffer(0.9);
  for (let i = 0; i < out.length; i++) out[i] = (r() * 2 - 1) * Math.exp(-i / RATE / 0.13) * 0.22;
  for (const [t, g] of [[0.021, 0.5], [0.047, 0.35], [0.113, 0.24], [0.21, 0.14]]) out[Math.floor((t + channel * 0.004) * RATE)] += g;
  return out;
}
