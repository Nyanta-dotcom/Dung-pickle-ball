/** Dựng sẵn các mẫu tiếng bằng số học thuần, không cần trình duyệt nên kiểm tra được bằng test. */
export const RATE = 44100;
export type Tier = 0 | 1 | 2 | 3; // nhẹ, vừa, mạnh, tối đa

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

/** Bóng nảy trên mặt sân: khô, cao và ngắn hơn tiếng vợt. */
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

/** Đế giày cao su đặt xuống sân: tiếng thịch nhỏ và tiếng miết ngắn. */
export function footstep(r: Random) {
  const out = buffer(0.12);
  thump(out, between(r, 120, 150), 62, 0.7, 0.022);
  grit(out, between(r, 480, 680), 0.8, 0.5, 0.003, 0.014, r);
  grit(out, between(r, 1900, 2700), 0.8, 0.2, 0.006, 0.012, r, 0.012);
  return finish(out, 0.3);
}

/** Tiếng nền sân trường, phát lặp: gió qua lá, ve kêu theo đợt, chim hót thưa. Hai kênh dựng riêng nên nghe có bề rộng. */
export function campus(r: Random, seconds: number) {
  const lap = 1; // giây chồng đuôi lên đầu để chỗ lặp không nghe thấy
  const raw = buffer(seconds + lap);
  const swell = (i: number, turns: number, phase: number) => 0.5 + 0.5 * Math.sin((i / RATE / seconds) * turns * 2 * Math.PI + phase);
  const phase = between(r, 0, 6);
  const layer = (centre: number, q: number, gain: (i: number) => number) => {
    const noise = buffer(seconds + lap);
    grit(noise, centre, q, 1, 0.001, 1e9, r);
    for (let i = 0; i < raw.length; i++) raw[i] += noise[i] * gain(i);
  };
  layer(420, 0.5, (i) => 0.25 + 0.4 * swell(i, 2, phase));
  layer(2600, 0.5, (i) => 0.05 + 0.16 * swell(i, 3, phase + 1) ** 2);
  layer(5200, 6, (i) => 0.1 * swell(i, 2, phase + 3) ** 2 * (0.6 + 0.4 * Math.sin((i / RATE) * 2 * Math.PI * 38)));
  const out = raw.slice(0, Math.ceil(seconds * RATE));
  for (let i = 0; i < lap * RATE; i++) {
    const k = i / (lap * RATE);
    out[i] = raw[i] * Math.sqrt(k) + raw[out.length + i] * Math.sqrt(1 - k);
  }
  for (let t = between(r, 0.5, 2); t < seconds - 1.2; t += between(r, 1.6, 4.2)) {
    const base = between(r, 2600, 4200);
    const loud = between(r, 0.12, 0.4);
    const notes = 2 + Math.floor(r() * 4);
    for (let n = 0; n < notes; n++) {
      const from = Math.floor((t + n * 0.14) * RATE);
      const size = Math.floor(between(r, 0.05, 0.1) * RATE);
      const bend = between(r, -700, 900);
      let turn = 0;
      for (let i = 0; i < size; i++) {
        const k = i / size;
        turn += (2 * Math.PI * (base + bend * Math.sin(k * Math.PI))) / RATE;
        out[from + i] += Math.sin(turn) * Math.sin(k * Math.PI) ** 2 * loud;
      }
    }
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  return out.map((v) => (v / max) * 0.5);
}

/** Ghi điểm: vài tiếng chuông thủy tinh nhỏ. */
export function chime(r: Random) {
  const out = buffer(0.7);
  ring(out, [[1568, 1, 0.12], [2349, 0.6, 0.16], [3136, 0.3, 0.09], [4710, 0.14, 0.05]], 0.002, r);
  return finish(out, 0.3);
}

/** Tiếng gầm trầm dâng lên rồi cồng đánh một tiếng, lúc đeo Trò chơi ngàn năm. */
export function omen(r: Random) {
  const out = buffer(2.6);
  grit(out, 70, 1.4, 1.1, 0.9, 0.5, r);
  grit(out, 240, 3, 0.35, 0.9, 0.3, r);
  const gong = buffer(1.6);
  ring(gong, [[98, 1, 0.9], [147, 0.7, 0.7], [208, 0.5, 0.5], [311, 0.35, 0.35], [523, 0.18, 0.2]], 0.004, r);
  const start = Math.floor(0.95 * RATE);
  for (let i = 0; i < gong.length; i++) out[start + i] += gong[i] * 1.4;
  return finish(out, 0.7, 1.4);
}

/** Giọng trượt theo cao độ: notes là [giây, Hz], nối nhau liền mạch. rough: khàn tới đâu. */
function throat(out: Float32Array, notes: [number, number][], formants: number[], rough: number, gain: number, r: Random) {
  let phase = 0;
  let k = 0;
  const [first, last] = [notes[0][0], notes.at(-1)![0]];
  for (let i = Math.floor(first * RATE); i < Math.min(out.length, last * RATE); i++) {
    const t = i / RATE;
    while (k < notes.length - 2 && t > notes[k + 1][0]) k++;
    const [[t0, f0], [t1, f1]] = [notes[k], notes[k + 1]];
    const f = f0 + (f1 - f0) * ((t - t0) / (t1 - t0)) + (r() - 0.5) * rough * f0;
    phase += (2 * Math.PI * f) / RATE;
    let v = 0;
    for (let h = 1; h * f < 6000 && h < 16; h++) v += (Math.sin(phase * h) * formants.reduce((sum, c) => sum + 1 / (1 + ((h * f - c) / 260) ** 2), 0.06)) / Math.sqrt(h);
    out[i] += v * gain * Math.min(1, (t - first) * 60, (last - t) * 25);
  }
}

/** Đặt một mẫu tiếng vào giây at của mẫu lớn. */
function lay(out: Float32Array, part: Float32Array, at: number, gain = 1) {
  const from = Math.floor(at * RATE);
  for (let i = 0; i < part.length && from + i < out.length; i++) out[from + i] += part[i] * gain;
}

/** Hùng kê quyền: gà chọi gáy "ò ó o o", rồi trống trận dồn. */
export function crow(r: Random) {
  const out = buffer(2.6);
  const voice = [1100, 1900, 3100];
  throat(out, [[0, 520], [0.05, 700], [0.17, 690]], voice, 0.05, 0.7, r);
  throat(out, [[0.21, 720], [0.27, 900], [0.38, 880]], voice, 0.05, 0.9, r);
  throat(out, [[0.42, 780], [0.52, 1080], [0.75, 1060], [0.95, 860], [1.15, 640]], voice, 0.07, 1, r);
  for (const [at, gain] of [[0.02, 0.8], [0.4, 0.8], [0.78, 0.9], [1.16, 1.3], [1.3, 0.9], [1.44, 1.3], [1.58, 0.9], [1.72, 1.8]]) lay(out, drum(r), at, gain);
  return finish(out, 0.7, 1.3);
}

/** Một tiếng trống da lớn. */
function drum(r: Random) {
  const out = buffer(0.8);
  thump(out, 190, 72, 1.3, 0.16);
  ring(out, [[118, 0.6, 0.2], [187, 0.3, 0.12]], 0.002, r);
  grit(out, 700, 0.7, 0.5, 0.001, 0.02, r);
  return out;
}

/** Hang mở ra: tảng đá lăn ầm ầm, đại bàng rít một tiếng vọng lại. */
export function cavern(r: Random) {
  const out = buffer(2.6);
  grit(out, 90, 0.9, 1.6, 0.8, 0.6, r);
  for (let i = 0; i < 9; i++) grit(out, between(r, 160, 420), 1, 0.9, 0.004, 0.05, r, 0.15 + i * 0.11);
  const boom = buffer(1.4);
  thump(boom, 150, 34, 2.2, 0.5);
  lay(out, boom, 1.15);
  const cry = buffer(0.8);
  throat(cry, [[0, 1500], [0.08, 2300], [0.35, 2050], [0.7, 1300]], [2300, 3600, 5000], 0.12, 1, r);
  for (const [at, gain] of [[1.3, 0.55], [1.58, 0.25], [1.86, 0.12]]) lay(out, cry, at, gain);
  return finish(out, 0.7, 1.3);
}

/** Chửi một tràng: giọng gắt nói nhanh không rõ lời, tiếng cuối quát to. */
export function rant(r: Random) {
  const out = buffer(1.4);
  let at = 0.02;
  for (let i = 0; i < 8; i++) {
    const last = i === 7;
    const long = last ? 0.34 : between(r, 0.08, 0.14);
    const high = between(r, 230, 330) * (last ? 1.35 : 1);
    const mouth = [between(r, 420, 820), between(r, 1000, 1900), 2600];
    throat(out, [[at, high * 0.8], [at + long * 0.3, high], [at + long, high * (last ? 0.62 : 0.78)]], mouth, 0.2, last ? 1.5 : 1, r);
    grit(out, between(r, 1800, 3600), 0.8, 0.8, 0.004, 0.018, r, at);
    at += long + between(r, 0.015, 0.04);
  }
  return finish(out, 0.75, 2);
}

/** Vung tiền: máy tính tiền "keng", rồi giấy bay xào xạc. */
export function payout(r: Random) {
  const out = buffer(2);
  grit(out, 2400, 0.8, 0.8, 0.001, 0.02, r, 0.02);
  for (const at of [0.1, 0.24]) {
    const bell = buffer(0.9);
    ring(bell, [[2093, 1, 0.22], [3136, 0.7, 0.2], [4186, 0.4, 0.12]], 0.001, r);
    lay(out, bell, at, 0.8);
  }
  for (let i = 0; i < 46; i++) grit(out, between(r, 2200, 5200), 1, between(r, 0.1, 0.35), 0.004, 0.02, r, 0.45 + r() * 1.3);
  return finish(out, 0.45, 1.2);
}

/** Nước thánh và thịt chó: dàn đồng ca "a", tiếng nước té, rồi đĩa sứ lách cách. */
export function blessing(r: Random) {
  const out = buffer(2.2);
  for (const f of [262, 330, 392, 523]) throat(out, [[0.02, f], [0.5, f], [1.3, f]], [750, 1200, 2700], 0.01, 0.4, r);
  for (let i = 0; i < 14; i++) {
    const drop = buffer(0.12);
    const f = between(r, 700, 1900);
    ring(drop, [[f, 1, 0.02], [f * 1.5, 0.4, 0.012]], 0.001, r);
    lay(out, drop, 0.95 + i * 0.045, between(r, 0.3, 0.8));
  }
  for (const at of [1.5, 1.6, 1.67]) {
    const dish = buffer(0.4);
    ring(dish, [[1730, 1, 0.05], [2890, 0.8, 0.06], [4410, 0.5, 0.03]], 0.0008, r);
    lay(out, dish, at, 0.8);
  }
  return finish(out, 0.5, 1.2);
}

/** Ăn hôi: tin nhắn nhóm nhảy "tinh tinh" càng lúc càng dồn. */
export function pings(r: Random) {
  const out = buffer(1.9);
  [0.1, 0.45, 0.72, 0.92, 1.06, 1.17, 1.27].forEach((at, i) => {
    const f = [880, 988, 880, 1109, 988, 1175, 1319][i];
    const ping = buffer(0.5);
    ring(ping, [[f, 1, 0.07], [f * 2, 0.35, 0.05]], 0.003, r);
    const answer = buffer(0.5);
    ring(answer, [[f * 1.335, 1, 0.11], [f * 2.67, 0.3, 0.06]], 0.003, r);
    lay(out, ping, at, 0.7);
    lay(out, answer, at + 0.07, 0.8);
  });
  return finish(out, 0.42, 1.1);
}

/** Quay gacha: lách cách lên dần, nổ sáng ở giây 0,95. Sao càng cao chuông càng dài; 5 sao thì tua ngược vù vù từ giây 1,95. */
export function gacha(r: Random, star: number) {
  const out = buffer(star === 5 ? 3.5 : 2.4);
  for (let i = 0; i < 9; i++) {
    const tick = buffer(0.12);
    const f = 520 * 2 ** (i / 9);
    ring(tick, [[f, 1, 0.03], [f * 2.7, 0.5, 0.015]], 0.001, r);
    lay(out, tick, 0.04 + i * 0.095, 0.4 + i * 0.05);
  }
  [784, 988, 1175, 1568, 1976].slice(0, [2, 4, 5][star - 3]).forEach((f, i) => {
    const bell = buffer(0.9);
    ring(bell, [[f, 1, 0.3], [f * 2, 0.5, 0.2], [f * 3.01, 0.2, 0.1]], 0.002, r);
    lay(out, bell, 0.95 + i * 0.065, 0.8);
  });
  if (star < 5) return finish(out, 0.3, 0.7 + star * 0.06);
  // Cuốn băng tua ngược: tiếng rít trượt xuống, phập phồng nhanh.
  let phase = 0;
  const from = Math.floor(1.95 * RATE);
  for (let i = from; i < out.length; i++) {
    const t = (i - from) / (out.length - from);
    phase += (2 * Math.PI * (1500 - 1150 * t + Math.sin(t * 90) * 160)) / RATE;
    out[i] += (Math.sin(phase) + 0.4 * Math.sin(phase * 2)) * 0.34 * Math.sin(Math.PI * t) ** 0.6 * (0.65 + 0.35 * Math.sin(t * 160));
  }
  return finish(out, 0.55, 1.1);
}

/** Sương tràn ra: gió thổi phù rồi lắng dần. */
export function mist(r: Random) {
  const out = buffer(2.4);
  grit(out, 420, 0.8, 1, 0.7, 0.55, r);
  grit(out, 1500, 0.6, 0.6, 0.9, 0.4, r);
  grit(out, 160, 1.2, 0.8, 0.5, 0.7, r);
  return finish(out, 0.5, 1.1);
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
