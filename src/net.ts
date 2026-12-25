import Peer, { type DataConnection } from 'peerjs';
import { change, cleanSpans, HOST, join, leave, openRoom, sit, type Seat, type Snapshot, type Span } from './online.ts';

/** Phòng chơi: hai trình duyệt nối thẳng với nhau (WebRTC). Máy chủ công cộng của PeerJS chỉ giúp tìm nhau theo ID phòng. */
const VERSION = 3; // tăng khi đổi dữ liệu gửi qua mạng, để hai bản khác nhau không chơi chung
const PREFIX = 'dung-pickle-ball-';
const WAIT = 15000; // ms, quá lâu không vào được thì báo

/** Chủ phòng chọn cho cả phòng. level: sức của máy ở các chỗ trống. */
export type Terms = { skills: boolean; level: number };
/** me: chỗ của mình trong seats. playing: đang đấu, không phải màn chờ. */
export type Room = { code: string; seats: Seat[]; me: number; playing: boolean; terms: Terms };
type ToHost = { t: 'hi'; v: number; who: number } | { t: 'sit'; to: number } | { t: 'who'; who: number } | { t: 'wish'; spans: Span[] };
type ToGuest = { t: 'room'; seats: Seat[]; me: number; playing: boolean; terms: Terms } | { t: 'state'; state: Snapshot } | { t: 'no'; why: string };

export type NetEvents = {
  /** Phòng vừa đổi: có người vào, ra, đổi chỗ, hoặc bắt đầu và kết thúc trận. */
  room(room: Room): void;
  /** Phòng đã đóng, hoặc không vào được. */
  closed(why: string): void;
  state(s: Snapshot): void;
  wish(owner: string, spans: Span[]): void;
};

const OLD = 'Hai máy đang chạy hai bản game khác nhau. Cả hai hãy tải lại trang (Ctrl+F5).';
const WHY: Record<string, string> = {
  'peer-unavailable': 'Không tìm thấy phòng này. Kiểm tra lại ID, và chủ phòng phải còn mở phòng.',
  'browser-incompatible': 'Trình duyệt này không hỗ trợ chơi online. Hãy dùng Chrome hoặc Edge.',
};
const LOST = 'Không nối được mạng chơi online. Kiểm tra mạng rồi thử lại.';

export function createNet(on: NetEvents) {
  let peer: Peer | null = null;
  let room: Room | null = null;
  let guests: DataConnection[] = [];
  let host: DataConnection | null = null;
  let timer = 0;

  function close(why?: string) {
    clearTimeout(timer);
    const old = peer;
    peer = room = host = null;
    guests = [];
    old?.destroy();
    if (old && why) on.closed(why);
  }
  const send = (c: DataConnection, m: ToGuest) => c.open && c.send(m);
  /** Chủ phòng: đổi chỗ ngồi rồi báo cho cả phòng. */
  function arrange(seats: Seat[], playing = room?.playing ?? false, terms = room?.terms) {
    if (!room || !terms) return;
    room = { ...room, seats, playing, terms, me: seats.findIndex((s) => s.owner === HOST) };
    for (const c of guests) send(c, { t: 'room', seats, playing, terms, me: seats.findIndex((s) => s.owner === c.peer) });
    on.room(room);
  }

  function greet(c: DataConnection) {
    const drop = () => {
      if (!guests.includes(c) || !room) return;
      guests = guests.filter((g) => g !== c);
      arrange(leave(room.seats, c.peer));
    };
    c.on('close', drop);
    c.on('error', drop);
    c.on('data', (data) => {
      const m = data as Partial<ToHost> | null;
      if (!room || !m) return;
      if (m.t === 'hi' && !guests.includes(c)) {
        const seats = m.v === VERSION ? join(room.seats, c.peer, Math.trunc(Number(m.who)) || 0) : null;
        if (!seats) {
          send(c, { t: 'no', why: m.v === VERSION ? 'Phòng đã đủ người.' : OLD });
          setTimeout(() => c.close(), 500);
          return;
        }
        guests.push(c);
        arrange(seats);
      } else if (!guests.includes(c)) return;
      else if (m.t === 'sit') arrange(sit(room.seats, c.peer, Number(m.to)));
      else if (m.t === 'who' && !room.playing) arrange(change(room.seats, c.peer, Number(m.who)));
      else if (m.t === 'wish') on.wish(c.peer, cleanSpans(m.spans));
    });
  }

  return {
    create(pair: boolean, who: number, terms: Terms, tries = 3) {
      close();
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const mine = (peer = new Peer(PREFIX + code));
      mine.on('open', () => {
        if (peer !== mine) return;
        room = { code, seats: openRoom(pair, who), me: 0, playing: false, terms };
        on.room(room);
      });
      mine.on('connection', greet);
      mine.on('error', (e) => {
        if (peer !== mine) return;
        if (e.type === 'unavailable-id' && tries > 0) this.create(pair, who, terms, tries - 1);
        else if (!room) close(WHY[e.type] ?? LOST);
      });
      // Mất máy chủ tìm phòng thì người đang chơi vẫn chơi tiếp; nối lại để người mới còn vào được.
      mine.on('disconnected', () => setTimeout(() => peer === mine && !mine.destroyed && mine.reconnect(), 2000));
    },
    enter(code: string, who: number) {
      close();
      const mine = (peer = new Peer());
      timer = window.setTimeout(() => peer === mine && close('Không nối được tới chủ phòng. Mạng của một trong hai máy có thể đang chặn kết nối thẳng, hãy thử mạng khác.'), WAIT);
      mine.on('open', () => {
        if (peer !== mine || host) return;
        const c = (host = mine.connect(PREFIX + code, { reliable: true, serialization: 'json' }));
        c.on('open', () => c.send({ t: 'hi', v: VERSION, who } satisfies ToHost));
        c.on('close', () => peer === mine && close('Mất kết nối với chủ phòng.'));
        c.on('data', (data) => {
          const m = data as ToGuest;
          if (peer !== mine) return;
          if (m.t === 'no') close(m.why);
          else if (m.t === 'state') on.state(m.state);
          else if (m.t === 'room') {
            clearTimeout(timer);
            room = { code, seats: m.seats, me: m.me, playing: m.playing, terms: m.terms };
            on.room(room);
          }
        });
      });
      mine.on('error', (e) => peer === mine && !room && close(WHY[e.type] ?? LOST));
    },
    /** Đổi chỗ trong phòng. */
    sit(to: number) {
      if (host) host.send({ t: 'sit', to } satisfies ToHost);
      else if (room) arrange(sit(room.seats, HOST, to));
    },
    /** Đổi nhân vật của mình. */
    pick(who: number) {
      if (host) host.send({ t: 'who', who } satisfies ToHost);
      else if (room) arrange(change(room.seats, HOST, who));
    },
    /** Chủ phòng đổi luật của phòng. */
    setTerms: (terms: Terms) => room && !host && arrange(room.seats, room.playing, terms),
    sendState(owner: string, state: Snapshot) {
      const c = guests.find((g) => g.peer === owner);
      // Mạng nghẽn thì bỏ bớt gói cũ thay vì dồn lại.
      if (c && (c.dataChannel?.bufferedAmount ?? 0) < 20000) send(c, { t: 'state', state });
    },
    sendWish: (spans: Span[]) => host?.open && host.send({ t: 'wish', spans } satisfies ToHost),
    /** Chủ phòng bắt đầu trận, hoặc đưa cả phòng về màn chờ. */
    setPlaying: (playing: boolean) => room && !host && arrange(room.seats, playing),
    leave: () => close(),
    get room() {
      return room;
    },
    get hosting() {
      return !!room && !host;
    },
  };
}
