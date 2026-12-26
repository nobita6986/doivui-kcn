// Fake viewers for testing a theme before going live (Test Lab). Goes through the same pipeline as a real live.

const NAMES = ['Thảo My', 'Hoàng Dương', 'oanh luu', 'Phúc', 'Thị Lê', 'Li.am', 'Pnthinh', 'Minh Tâm', 'An Nhiên', 'Bảo Ngọc', 'Gia Huy', 'Thanh Tú', 'Kim Chi', 'Đức Anh', 'Hải Yến', 'Quang Vinh', 'Ngọc Hân', 'Trúc Lâm', 'Diệu Linh', 'Văn Khải'];
const CHATS = ['Xin chào mọi người', 'Hay quá', '❤️❤️❤️', 'Chúc kênh nhiều sức khoẻ', 'Lên nào', 'Đỉnh quá', 'Cho xin 1 tim', 'Có ai không'];
const GIFTS = [
  { id: '5655', name: 'Rose', unitCoins: 1 },
  { id: '5487', name: 'Finger Heart', unitCoins: 5 },
  { id: '8913', name: 'Rosa', unitCoins: 10 },
  { id: '6064', name: 'GG', unitCoins: 1 },
  { id: '5585', name: 'Confetti', unitCoins: 100 },
  { id: '7934', name: 'Heart Me', unitCoins: 1 },
];

const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function createDemo({ onEvent, extraChats = [] }) {
  let seq = 0;
  let eventSeq = 0;
  let timer = null;
  const known = [];
  const nextEventId = () => `demo-${++eventSeq}`;

  const newUser = () => {
    const i = seq++;
    const u = { id: 'demo' + i, uniqueId: 'demo' + i, name: i < NAMES.length ? NAMES[i] : `${pick(NAMES)} ${i}`, avatar: '' };
    known.push(u);
    if (known.length > 400) known.shift();
    return u;
  };
  const someone = () => (known.length && Math.random() < 0.85 ? pick(known) : newUser());

  const make = {
    member: () => ({ eventId: nextEventId(), kind: 'member', user: newUser() }),
    chat: (text) => ({ eventId: nextEventId(), kind: 'chat', user: someone(), text: text || pick([...CHATS, ...extraChats]) }),
    like: (n) => ({ eventId: nextEventId(), kind: 'like', user: someone(), likeCount: n || 1 + Math.floor(Math.random() * 15) }),
    follow: () => ({ eventId: nextEventId(), kind: 'follow', user: someone() }),
    share: () => ({ eventId: nextEventId(), kind: 'share', user: someone() }),
    // gift: a specific gift (from the catalog of gifts seen) to test rules by ID / name
    gift: (coins, count = 1, gift) => {
      const g = gift?.id ? { id: String(gift.id), name: String(gift.name || 'Quà'), unitCoins: Number(gift.coins) || Number(coins) || 1, image: String(gift.image || '') }
        : GIFTS.find((x) => x.unitCoins === Number(coins)) || { id: 'demo-' + coins, name: `Quà ${coins} xu`, unitCoins: Number(coins) || 1 };
      return { eventId: nextEventId(), kind: 'gift', user: someone(), gift: { image: '', ...g, streakable: false, repeatCount: Number(count) || 1, repeatEnd: true, groupId: '' } };
    },
  };

  function fire(kind, arg, arg2, arg3) {
    const ev = make[kind]?.(arg, arg2, arg3);
    if (ev) onEvent(ev);
  }

  // Drop n viewers in (spread evenly, under the engine's maxJoinsPerSecond limit so none are dropped) to test a crowded scene
  function crowd(n, perSecond = 12) {
    const total = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
    const gap = Math.max(4000 / total, 1000 / Math.max(1, perSecond));
    for (let i = 0; i < total; i++) setTimeout(() => fire('member'), Math.round(i * gap));
  }

  // gifts: false while actually on air: only joins, chats and likes to liven up the scene, no fake gifts in front of viewers
  function auto(rate = 1, { gifts = true } = {}) {
    stop();
    if (!rate) return;
    timer = setInterval(() => {
      const r = Math.random();
      if (r < 0.25) fire('member');
      else if (r < 0.5) fire('chat');
      else if (r < 0.8 || !gifts) fire('like');
      else if (r < 0.83) fire('follow');
      else fire('gift', pick([1, 1, 1, 1, 5, 5, 10, 100]));
    }, Math.max(80, 700 / rate));
  }

  function stop() { clearInterval(timer); timer = null; }

  return { fire, crowd, auto, stop, get running() { return Boolean(timer); }, gifts: GIFTS };
}
