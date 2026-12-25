import { createAudio } from './audio.ts';
import { LEVELS, MAX_DELTA, ME, PULLS, STEP } from './constants.ts';
import { createInput } from './input.ts';
import { createNet, type Room, type Terms } from './net.ts';
import { createGuest, createRemote, hostWishes, isNews, snapshot, type Remote } from './online.ts';
import type { GameEvent } from './physics.ts';
import { newGame, startMatch, tick, toMenu, type Game } from './rules.ts';
import { createScene } from './scene.ts';
import { skillOf } from './skills.ts';
import { bindButtons, debugPanel, drawRoom, drawUi, showFlaw, showPing, showPower } from './ui.ts';

const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const view = await createScene(canvas).catch((e) => {
  document.querySelector('#loading')!.textContent = 'Trình duyệt này không mở được đồ họa 3D. Hãy cập nhật Chrome hoặc Edge, bật “tăng tốc đồ họa” trong Cài đặt, mục Hệ thống, rồi mở lại trang.';
  throw e;
});
const audio = createAudio();
const input = createInput(canvas);
const game = newGame(Date.now() | 0);
document.querySelector('#loading')!.remove();
document.body.classList.remove('loading');
document.querySelector<HTMLElement>('#slow')!.hidden = !view.software;
if (new URLSearchParams(location.search).has('debug')) debugPanel();

let paused = false;
let last = performance.now();
let left = 0; // thời gian chưa mô phỏng
const steps = [0, 0, 0, 0]; // số bước chân đã phát tiếng

// --- Chơi qua mạng ---
const SEND = 1 / 30; // giây giữa hai lần gửi trạng thái
const QUIET = 1.5; // giây không nghe gì từ chủ phòng thì báo
let remotes = new Map<string, Remote>(); // chủ phòng: khách nào điều khiển ai
let guest: ReturnType<typeof createGuest> | null = null; // khách: đang trong trận của chủ phòng
let hostPaused = false;
let sendIn = 0;
let quiet = 0;

const net = createNet({
  room(room) {
    drawRoom(room, net.hosting, '');
    if (net.hosting) seatPeople(room);
    if (!room.playing) {
      guest = null;
      toMenu(game);
      const { seats, me } = room;
      view.show(seats.length === 2 && seats.some((s) => !s.owner) ? [seats[me].who] : seats.map((_, i) => seats[i ^ me].who));
    }
  },
  closed(why) {
    guest = null;
    toMenu(game);
    view.show([ME]);
    drawRoom(null, false, why);
  },
  state(s) {
    quiet = 0;
    hostPaused = s.paused;
    if (!guest) {
      setPaused(false);
      guest = createGuest(game);
    }
    const { players, ball } = guest.scene.world;
    const before = [...players.map((p) => ({ x: p.pos.x, y: 0, z: p.pos.z })), { ...ball.pos }];
    guest.apply(s);
    // Chỗ vừa đoán sai thì trượt dần về chỗ đúng thay vì giật.
    const { world } = guest.scene;
    world.players.forEach(({ pos }, i) => players[i] && drift(i, before[i].x - pos.x, 0, before[i].z - pos.z));
    const { pos } = world.ball;
    const was = before.at(-1)!;
    drift(4, was.x - pos.x, was.y - pos.y, was.z - pos.z);
  },
  wish: (owner, spans) => remotes.get(owner)?.push(spans),
});

/** Chủ phòng: khách nào điều khiển ai trong trận. Người vừa rời đi thì máy đánh thay. */
function seatPeople({ seats, me, playing }: Room) {
  const old = remotes;
  remotes = new Map();
  seats.forEach(({ owner }, i) => {
    if (owner && i !== me) remotes.set(owner, old.get(owner)?.seat === (i ^ me) ? old.get(owner)! : createRemote(i ^ me));
  });
  if (!playing || game.state === 'menu') return;
  // Có người vào giữa trận thì nhân vật ở vài chỗ đổi theo.
  game.cast.forEach((was, i) => {
    const { who, owner } = seats[i ^ me];
    if (who !== was) game.cast[i] = who;
    if (owner) Object.assign(game.world.players[i], { speed: 1, error: 1 });
  });
}

const slack = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 })); // độ lệch còn lại của bốn người và bóng
function drift(i: number, x: number, y: number, z: number) {
  const s = slack[i];
  Object.assign(s, { x: s.x + x, y: s.y + y, z: s.z + z });
  if (Math.hypot(s.x, s.y, s.z) > 1.2) Object.assign(s, { x: 0, y: 0, z: 0 }); // xa quá là sang pha khác, không phải đoán sai
}
/** way 1: dời mọi thứ theo độ lệch để vẽ, -1: trả lại chỗ thật. */
function shift({ world: { ball, players } }: Game, way: 1 | -1) {
  players.forEach(({ pos }, i) => {
    pos.x += slack[i].x * way;
    pos.z += slack[i].z * way;
  });
  ball.pos.x += slack[4].x * way;
  ball.pos.y += slack[4].y * way;
  ball.pos.z += slack[4].z * way;
}

/** Gửi trạng thái trận cho từng khách. */
function broadcast(wishes = game.cast.map((_, i) => game.ais[i].intent)) {
  for (const [owner, remote] of remotes) net.sendState(owner, snapshot(game, wishes, paused, remote));
}

const setPaused = (on: boolean) => {
  paused = on;
  input.reset();
  if (net.hosting && net.room!.playing) broadcast();
};
let terms: Terms = { skills: true, level: 1 };
function begin(cast: number[]) {
  Object.assign(game, { skills: terms.skills, level: LEVELS[terms.level] });
  startMatch(game, cast);
  setPaused(false);
}
bindButtons({
  start: begin,
  again: () => begin(game.cast),
  terms(next) {
    terms = { ...next };
    if (guest) return; // luật của trận này là của chủ phòng
    game.skills = terms.skills;
    net.setTerms(terms);
  },
  resume: () => setPaused(false),
  menu() {
    toMenu(game);
    net.setPlaying(false);
  },
  show: view.show,
  create: (pair, me) => net.create(pair, me, terms),
  enter: (code, me) => net.enter(code, me),
  sit: net.sit,
  pick: net.pick,
  go() {
    const { seats, me } = net.room!;
    net.setPlaying(true);
    begin(seats.map((_, i) => seats[i ^ me].who));
  },
  leave() {
    guest = null;
    remotes.clear();
    net.leave();
    toMenu(game);
  },
  mute: audio.toggleMute,
  quality: view.setQuality,
  tick: audio.onMenu,
});
const playing = () => ['skill', 'serve', 'rally', 'point'].includes(game.state);
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && playing() && !document.querySelector('dialog[open]')) setPaused(!paused);
});
addEventListener('blur', () => input.reset());
addEventListener('pagehide', () => net.leave());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing()) setPaused(true);
});

let told: Game['state'] = 'menu';
/** Tiếng theo trạng thái vừa đổi. */
function announce(g: Game) {
  const { state, loser } = g;
  if (state === told) return;
  const resumed = told === 'skill';
  told = state;
  if (state === 'point' && !resumed) audio.onPoint(loser === 1);
  if (g.act) audio.onSkill(skillOf(g, g.act.by), PULLS[g.act.pull]?.star);
  if (state === 'win' || state === 'lose') audio.onEnd(state === 'win');
}
function react(events: GameEvent[], seen = game) {
  view.note(seen, events);
  for (const e of events) {
    audio.onEvent(e, seen.world.ball.pos.x);
    if (e.type === 'hit' && e.by === 0 && e.flaw) showFlaw(e.flaw, view.shoulder(game.world.players[0]));
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const real = Math.max(0, (now - last) / 1000);
  // Khách mở bảng tạm dừng thì trận vẫn chạy ở máy chủ phòng.
  const dt = (guest ? hostPaused : paused) ? 0 : Math.min(MAX_DELTA, real);
  last = now;
  for (left += dt; left >= STEP; left -= STEP) {
    input.advance(now - left * 1000);
    if (guest) guest.step(input.intent);
    else if (remotes.size && net.room?.playing) {
      const rest = hostWishes(game, [...remotes.values()]);
      const { state } = game;
      const events = tick(game, input.intent, rest);
      react(events);
      sendIn -= STEP;
      if (sendIn <= 0 || isNews(game, state, events)) {
        sendIn = SEND;
        broadcast([input.intent, ...rest]);
      }
    } else react(tick(game, input.intent));
  }
  if (guest) {
    net.sendWish(guest.take());
    quiet += real;
    const fade = Math.exp(-real * 12);
    for (const s of slack) Object.assign(s, { x: s.x * fade, y: s.y * fade, z: s.z * fade });
    const events = guest.show(dt);
    react(events, guest.scene);
  }
  const seen = guest?.scene ?? game;
  announce(seen);
  if (guest) shift(seen, 1);
  view.draw(seen, input.intent, dt, real);
  if (guest) shift(seen, -1);
  game.cast.forEach((_, i) => {
    if (view.steps(i) !== steps[i]) audio.onStep(i % 2, game.world.players[i].pos.x);
    steps[i] = view.steps(i);
  });
  drawUi(seen, paused, view.out, input.intent.aim.x, !guest ? '' : hostPaused ? 'Chủ phòng đang tạm dừng' : quiet > QUIET ? 'Mạng chậm, đang chờ chủ phòng…' : '');
  showPing(guest && playing() ? guest.lag : 0);
  const me = game.world.players[0];
  showPower(playing() ? me.held : 0, view.shoulder(me));
}
requestAnimationFrame(frame);
