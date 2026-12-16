const express = require('express');
const http = require('http');
const crypto = require('crypto');
const { Server } = require('socket.io');
const path = require('path');
const asr = require('./asr');
const summary = require('./summary');
const { decodeAdpcm } = require('./adpcm');

const app = express();
const server = http.createServer(app);
// Больше стандартного 1 МБ: сюда приходят скриншоты демонстраций
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 2e6 });

app.use(express.static(path.join(__dirname, 'public')));

// STUN/TURN-серверы. Варианты по порядку:
// 0) Metered Open Relay (бесплатно 20 ГБ в месяц): METERED_APP (имя приложения) и METERED_API_KEY.
// 1) Cloudflare TURN: переменные CLOUDFLARE_TURN_KEY_ID и CLOUDFLARE_TURN_API_TOKEN.
//    Временные пароли выдаёт Cloudflare, сервер сам обновляет их раз в несколько часов.
// 2) Свой TURN: TURN_URLS (через запятую), TURN_USERNAME, TURN_CREDENTIAL.
// 3) Без переменных: бесплатный Open Relay со static auth (работа не гарантирована).
const CF_API = process.env.CLOUDFLARE_TURN_API || 'https://rtc.live.cloudflare.com';
const CF_TTL = 24 * 3600; // пароль живёт сутки, обновляем каждые 6 часов
let cloudflareCache = null; // { iceServers, refreshAt }
let cloudflarePending = null;

async function cloudflareIceServers() {
  const { CLOUDFLARE_TURN_KEY_ID: keyId, CLOUDFLARE_TURN_API_TOKEN: token } = process.env;
  if (!keyId || !token) return null;
  if (cloudflareCache && Date.now() < cloudflareCache.refreshAt) return cloudflareCache.iceServers;
  cloudflarePending ||= (async () => {
    try {
      const response = await fetch(`${CF_API}/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ ttl: CF_TTL }),
      });
      if (!response.ok) throw new Error(`Cloudflare ответил ${response.status}`);
      const { iceServers } = await response.json();
      if (!Array.isArray(iceServers) || !iceServers.length) throw new Error('пустой ответ Cloudflare');
      cloudflareCache = { iceServers, refreshAt: Date.now() + 6 * 3600 * 1000 };
      console.log('TURN: получены временные пароли Cloudflare');
      return iceServers;
    } catch (error) {
      console.error('Cloudflare TURN недоступен:', error.message);
      // Пока старые пароли ещё действуют, продолжаем выдавать их
      return cloudflareCache && Date.now() < cloudflareCache.refreshAt + (CF_TTL - 6 * 3600) * 1000 ? cloudflareCache.iceServers : null;
    } finally {
      cloudflarePending = null;
    }
  })();
  return cloudflarePending;
}

let meteredCache = null; // { iceServers, refreshAt }
async function meteredIceServers() {
  const { METERED_APP: app, METERED_API_KEY: key } = process.env;
  if (!app || !key) return null;
  if (meteredCache && Date.now() < meteredCache.refreshAt) return meteredCache.iceServers;
  try {
    const base = process.env.METERED_API_URL || `https://${encodeURIComponent(app)}.metered.live`;
    const response = await fetch(`${base}/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Metered ответил ${response.status}`);
    const data = await response.json();
    const iceServers = Array.isArray(data) ? data : data.iceServers;
    if (!Array.isArray(iceServers) || !iceServers.length) throw new Error('пустой ответ Metered');
    meteredCache = { iceServers, refreshAt: Date.now() + 6 * 3600 * 1000 };
    console.log('TURN: получены данные Metered');
    return iceServers;
  } catch (error) {
    console.error('Metered TURN недоступен:', error.message);
    return meteredCache?.iceServers || null;
  }
}

const STUN = { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] };

// Порт 53 браузеры блокируют: такие адреса только замедляют установку связи
function withoutBlockedPorts(servers) {
  return [].concat(servers)
    .map((server) => ({ ...server, urls: [].concat(server.urls).filter((url) => !/:53(\?|$)/.test(url)) }))
    .filter((server) => server.urls.length);
}

// Запасной вариант без настроек: временный пароль из общедоступного секрета Open Relay
function openRelayServers() {
  const username = String(Math.floor(Date.now() / 1000) + 24 * 3600);
  const credential = crypto.createHmac('sha1', 'openrelayprojectsecret').update(username).digest('base64');
  const host = 'staticauth.openrelay.metered.ca';
  return [{
    urls: [`turn:${host}:80`, `turn:${host}:443`, `turn:${host}:80?transport=tcp`, `turns:${host}:443?transport=tcp`],
    username,
    credential,
  }];
}

async function iceServers() {
  const managed = (await meteredIceServers()) || (await cloudflareIceServers());
  if (managed) return [STUN, ...withoutBlockedPorts(managed), ...openRelayServers()];
  const { TURN_URLS, TURN_USERNAME, TURN_CREDENTIAL } = process.env;
  if (TURN_URLS) {
    const urls = TURN_URLS.split(',').map((url) => url.trim()).filter(Boolean);
    // Свой сервер основной, Open Relay остаётся запасным: у него есть порты 80 и 443
    return [STUN, { urls, username: TURN_USERNAME, credential: TURN_CREDENTIAL }, ...openRelayServers()];
  }
  return [STUN, ...openRelayServers()];
}

app.get('/ice-config', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ iceServers: await iceServers() });
});

const CHAT_HISTORY_LIMIT = 200;
const SUBS_HISTORY_LIMIT = 200;
const TRANSCRIPT_LIMIT = 6000;
const SHOTS_LIMIT = 60;
const AVATAR_COUNT = 12; // 0 — буква имени, остальные — значки из клиента
const SALT = crypto.randomBytes(8).toString('hex');

// roomId -> {
//   users: Map(socket.id -> { name, clientId, avatar, avatarImg, isMuted, isSharing, isRecording, isHost, micDenied, wantsSubtitles }),
//   hostKey, chat: [], subs: [], transcript: [], shots: [], banned: Set(clientId), denied: Set(clientId),
//   log: [{ clientId, name, joined, left, socketId }], startedAt
// }
const rooms = new Map();
// Завершённые конференции: roomId -> { endedAt, status: 'pending' | 'ready', html }
const closedRooms = new Map();
const CLOSED_TTL = 24 * 3600 * 1000;

const publicUser = ({ clientId, wantsSubtitles, ...user }) => user; // clientId наружу не отдаём
const usersOf = (roomId) => rooms.get(roomId)?.users || new Map();
const normalize = (name) => String(name).trim().toLowerCase();
const authorKey = (roomId, clientId) =>
  crypto.createHash('sha256').update(SALT + roomId + clientId).digest('hex').slice(0, 12);
const subtitleIds = (roomId) =>
  [...usersOf(roomId)].filter(([, user]) => user.wantsSubtitles).map(([id]) => id);

const cleanName = (value) => String(value || 'Участник').trim().slice(0, 40) || 'Участник';
const nameTaken = (roomId, name, exceptClientId) =>
  [...usersOf(roomId).values()].some((u) => normalize(u.name) === normalize(name) && u.clientId !== exceptClientId);

// Проверка перед входом: имя свободно и комната не завершена
app.get('/check-name', (req, res) => {
  const roomId = String(req.query.room || '').slice(0, 32);
  const name = cleanName(req.query.name);
  const client = String(req.query.client || '').slice(0, 64);
  res.json({ closed: closedRooms.has(roomId), taken: nameTaken(roomId, name, client) });
});

app.get('/summary/:roomId/status', (req, res) => {
  const room = closedRooms.get(req.params.roomId);
  res.json({ status: room ? room.status : 'none' });
});
app.get('/summary/:roomId', (req, res) => {
  const room = closedRooms.get(req.params.roomId);
  if (!room || room.status !== 'ready') return res.status(404).send('Содержание ещё не готово');
  const stamp = new Date(room.endedAt).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const name = encodeURIComponent(`Содержание конференции ${req.params.roomId} ${stamp}.html`);
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename*=UTF-8''${name}`);
  res.send(room.html);
});

setInterval(() => {
  for (const [id, room] of closedRooms) if (Date.now() - room.endedAt > CLOSED_TTL) closedRooms.delete(id);
}, 3600 * 1000).unref();

// Расшифровка идёт всегда, пока модель готова: она нужна и для субтитров, и для содержания
function announceTranscription(target) {
  target.emit('transcribe', asr.isReady());
}

// Дочитывает незаконченную фразу участника
function flushSpeech(socket) {
  clearTimeout(socket.data.idleTimer);
  return socket.data.speaker?.flush();
}

async function endConference(roomId) {
  const r = rooms.get(roomId);
  if (!r || closedRooms.has(roomId)) return;
  const endedAt = Date.now();
  const entry = { endedAt, status: 'pending', html: null };
  closedRooms.set(roomId, entry);

  const sockets = [...r.users.keys()].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
  // Дочитываем последние фразы до того, как составлять содержание
  await Promise.all(sockets.map((s) => flushSpeech(s)).filter(Boolean)).catch(() => {});
  // Не удаляем комнату до завершения ASR: последние фразы записываются через rooms.get().
  rooms.delete(roomId);
  const participants = [...new Set(r.log.map((e) => e.name))];
  io.to(roomId).emit('conference-ended');
  sockets.forEach((s) => { s.data.roomId = undefined; s.leave(roomId); });

  try {
    entry.html = await summary.build({
      roomId, startedAt: r.startedAt, endedAt, transcript: r.transcript, shots: r.shots, participants,
    });
  } catch (error) {
    console.error('Содержание:', error);
    entry.html = '<!DOCTYPE html><meta charset="utf-8"><p>Не удалось создать содержание.</p>';
  }
  entry.status = 'ready';
  sockets.forEach((s) => s.emit('summary-ready'));
}

io.on('connection', (socket) => {
  const room = () => rooms.get(socket.data.roomId);
  // Пользователь текущего сокета (или undefined, если он ещё не вошёл)
  const me = () => room()?.users.get(socket.id);
  const isHost = () => Boolean(me()?.isHost);
  const setState = (id, patch) => {
    Object.assign(usersOf(socket.data.roomId).get(id) || {}, patch);
    io.to(socket.data.roomId).emit('user-state', { id, ...patch });
  };

  socket.on('join', (data) => {
    data = data && typeof data === 'object' ? data : {};
    const roomId = String(data?.roomId || '').slice(0, 32);
    if (!roomId || socket.data.roomId) return;

    if (closedRooms.has(roomId)) {
      socket.emit('room-closed', { status: closedRooms.get(roomId).status });
      return;
    }

    const clientId = String(data.clientId || socket.id).slice(0, 64);
    if (rooms.get(roomId)?.banned.has(clientId)) {
      socket.emit('kicked');
      return;
    }

    const name = cleanName(data.userName);
    if (nameTaken(roomId, name, clientId)) {
      socket.emit('name-taken');
      return;
    }

    if (!rooms.has(roomId)) {
      rooms.set(roomId, {
        users: new Map(), hostKey: null, chat: [], subs: [], transcript: [], shots: [],
        banned: new Set(), denied: new Set(), log: [], startedAt: Date.now(),
      });
    }
    const r = rooms.get(roomId);

    // Тот же человек вернулся (обрыв сети), а старое соединение ещё не закрылось: заменяем его
    for (const [id, u] of r.users) {
      if (u.clientId === clientId) {
        const old = io.sockets.sockets.get(id);
        if (old) {
          // Сохраняем незавершённую фразу перед заменой сокета при переподключении.
          flushSpeech(old);
          old.data.replaced = true;
          old.emit('replaced');
          old.disconnect(true);
        }
        r.users.delete(id);
        io.to(roomId).emit('user-left', id);
      }
    }

    // Ведущий — тот, кто создал комнату; потом его узнаём по ключу из браузера
    const hostKey = String(data.hostKey || '').slice(0, 64);
    const hostPresent = [...r.users.values()].some((u) => u.isHost);
    let host = false;
    if (hostKey && !hostPresent && (!r.hostKey || r.hostKey === hostKey)) {
      r.hostKey = hostKey;
      host = true;
    }

    const avatar = Number.isInteger(data.avatar) && data.avatar >= 0 && data.avatar < AVATAR_COUNT ? data.avatar : 0;
    const avatarImg = typeof data.avatarImg === 'string' && data.avatarImg.length < 60000
      && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.avatarImg) ? data.avatarImg : null;
    const user = {
      name,
      clientId,
      avatar,
      avatarImg,
      isMuted: true,
      isSharing: Boolean(data.isSharing),
      isRecording: Boolean(data.isRecording),
      isHost: host,
      micDenied: !host && r.denied.has(clientId),
      wantsSubtitles: false,
    };

    // Новичок получает тех, кто уже в комнате, вместе с их состоянием
    socket.emit('room-users', Object.fromEntries([...r.users].map(([id, u]) => [id, publicUser(u)])));
    // История чата: для каждого помечаем свои сообщения
    socket.emit('chat-history', r.chat.map(({ clientId: author, ...m }) => ({ ...m, own: author === clientId })));
    socket.emit('subs-history', r.subs);
    socket.emit('role', { isHost: host, micDenied: user.micDenied });

    r.users.set(socket.id, user);
    socket.data.roomId = roomId;
    socket.data.clientId = clientId;
    socket.join(roomId);
    r.log.push({ clientId, name: user.name, joined: Date.now(), left: null, socketId: socket.id });
    socket.to(roomId).emit('user-joined', { id: socket.id, ...publicUser(user) });
    announceTranscription(socket);
  });

  // Общая обработка изменений состояния: демонстрация, запись
  const updateState = (key, value) => {
    const user = me();
    if (!user) return;
    user[key] = Boolean(value);
    socket.to(socket.data.roomId).emit('user-state', { id: socket.id, [key]: user[key] });
  };
  socket.on('toggle-mute', (isMuted) => {
    const user = me();
    if (!user) return;
    // Тому, кому ведущий запретил микрофон, включить его нельзя
    if (!isMuted && user.micDenied) return socket.emit('force-mute');
    updateState('isMuted', isMuted);
  });
  socket.on('screen-state', (isSharing) => updateState('isSharing', isSharing));
  socket.on('recording-state', (isRecording) => updateState('isRecording', isRecording));
  socket.on('subtitles-state', (wants) => {
    const user = me();
    if (user) user.wantsSubtitles = Boolean(wants);
  });

  // --- Действия ведущего ---
  const target = (id) => {
    const user = usersOf(socket.data.roomId).get(id);
    return isHost() && user && id !== socket.id && !user.isHost ? user : null;
  };
  // Выключить микрофон можно только тому, у кого он включён; после этого включить его можно только с разрешения
  socket.on('force-mute', (id) => {
    const user = target(id);
    if (!user || user.isMuted) return;
    room().denied.add(user.clientId);
    setState(id, { micDenied: true, isMuted: true });
    io.to(id).emit('force-mute');
  });
  socket.on('mute-all', () => {
    if (!isHost()) return;
    for (const [id, user] of room().users) {
      if (user.isHost) continue;
      room().denied.add(user.clientId);
      setState(id, { micDenied: true, isMuted: true });
      io.to(id).emit('force-mute');
    }
  });
  socket.on('allow-mic', (id) => {
    const user = target(id);
    if (!user || !user.micDenied) return;
    room().denied.delete(user.clientId);
    setState(id, { micDenied: false });
    io.to(id).emit('mic-allowed');
  });
  socket.on('allow-all', () => {
    if (!isHost()) return;
    for (const [id, user] of room().users) {
      if (!user.micDenied) continue;
      room().denied.delete(user.clientId);
      setState(id, { micDenied: false });
      io.to(id).emit('mic-allowed');
    }
  });
  socket.on('kick', (id) => {
    const user = target(id);
    if (!user) return;
    room().banned.add(user.clientId);
    io.to(id).emit('kicked');
    io.sockets.sockets.get(id)?.disconnect(true);
  });
  socket.on('end-conference', () => {
    if (isHost()) endConference(socket.data.roomId);
  });
  // Журнал посещаемости (только ведущему)
  socket.on('attendance', (done) => {
    if (typeof done !== 'function') return;
    const r = room();
    if (!isHost() || !r) return done([]);
    done(r.log.map(({ name, joined, left }) => ({ name, joined, left })));
  });

  // Скриншот чужой демонстрации для содержания (шлёт тот, кто показывает экран)
  socket.on('screenshot', (data) => {
    const user = me();
    const r = room();
    if (!user || !r || !user.isSharing || typeof data !== 'string') return;
    // Строгая проверка base64 исключает HTML/JS-инъекцию в экспортируемое содержание.
    if (data.length > 700000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) return;
    r.shots.push({ time: Date.now(), name: user.name, data });
    // Больше лимита: оставляем каждый второй, чтобы снимки покрывали всю конференцию
    if (r.shots.length > SHOTS_LIMIT) r.shots = r.shots.filter((_, i) => i % 2 === 0);
  });

  // Звук микрофона участника: 16 кГц, моно, сжат в IMA ADPCM (вчетверо меньше PCM)
  socket.on('audio-adpcm', (packet) => {
    const user = me();
    if (!user || user.isMuted || !asr.isReady()) return;
    const pcm = decodeAdpcm(packet);
    if (!pcm) return;
    const { roomId } = socket.data;
    socket.data.speaker ||= asr.createSpeaker(
      (text, startedAt, phrase) => {
        const r = rooms.get(roomId);
        if (!r) return;
        const line = { id: socket.id, phrase, author: authorKey(roomId, user.clientId), time: (startedAt || new Date()).getTime(), name: user.name, text };
        r.subs.push(line);
        if (r.subs.length > SUBS_HISTORY_LIMIT) r.subs.shift();
        r.transcript.push(line);
        if (r.transcript.length > TRANSCRIPT_LIMIT) r.transcript.shift();
        io.to(roomId).emit('transcript-line', line);
      },
      (text, phrase) => {
        const subs = subtitleIds(roomId);
        if (subs.length) io.to(subs).emit('transcript-partial', { id: socket.id, phrase, author: authorKey(roomId, user.clientId), name: user.name, text });
      }
    );
    socket.data.speaker.accept(pcm);
    // Звук перестал приходить (микрофон выключили): завершаем фразу
    clearTimeout(socket.data.idleTimer);
    socket.data.idleTimer = setTimeout(() => flushSpeech(socket), 1500);
  });

  // Перед остановкой записи: отдаём все незаконченные фразы, затем подтверждаем
  socket.on('transcript-finish', async (done) => {
    if (typeof done !== 'function') return;
    if (me()) {
      const pending = [];
      for (const id of usersOf(socket.data.roomId).keys()) {
        const other = io.sockets.sockets.get(id);
        if (other) pending.push(flushSpeech(other));
      }
      await Promise.all(pending.filter(Boolean)).catch(() => {});
    }
    done();
  });

  socket.on('signal', (data) => {
    // Пересылаем сигналы только внутри своей комнаты
    if (!me() || !usersOf(socket.data.roomId).has(data?.target)) return;
    io.to(data.target).emit('signal', { sender: socket.id, signal: data.signal });
  });

  socket.on('chat-message', (text) => {
    const user = me();
    const message = String(text || '').trim().slice(0, 2000);
    if (!user || !message) return;
    const r = room();
    const entry = { sender: socket.id, author: authorKey(socket.data.roomId, user.clientId), senderName: user.name, message, time: Date.now() };
    r.chat.push({ ...entry, clientId: user.clientId });
    if (r.chat.length > CHAT_HISTORY_LIMIT) r.chat.shift();
    io.to(socket.data.roomId).emit('chat-message', entry);
  });

  socket.on('disconnect', () => {
    const { roomId } = socket.data;
    const r = rooms.get(roomId);
    if (!r || socket.data.replaced) return;
    const pendingSpeech = flushSpeech(socket);
    const entry = r.log.find((e) => e.socketId === socket.id);
    if (entry) entry.left = Date.now();
    r.users.delete(socket.id);
    socket.to(roomId).emit('user-left', socket.id);
    if (r.users.size === 0) {
      // Последняя фраза может распознаться асинхронно; не теряем комнату раньше неё.
      Promise.resolve(pendingSpeech).catch(() => {}).finally(() => {
        if (r.users.size === 0 && rooms.get(roomId) === r) rooms.delete(roomId);
      });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));

// Модель загружаем сразу, чтобы расшифровка была готова к первому разговору
cloudflareIceServers().catch(() => {}); // получаем пароли заранее
// Если модель не скачалась (обрыв сети при деплое), пробуем снова
function startRecognition(delay = 30000) {
  asr.load(() => io.emit('transcribe', true)).catch((error) => {
    console.error('Распознавание речи недоступно:', error.message);
    setTimeout(() => startRecognition(Math.min(delay * 2, 600000)), delay).unref();
  });
}
startRecognition();
