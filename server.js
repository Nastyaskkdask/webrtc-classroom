const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const asr = require('./asr');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

// STUN/TURN-серверы. Свой TURN задаётся переменными окружения:
// TURN_URLS (через запятую), TURN_USERNAME, TURN_CREDENTIAL.
// Без них используется прежний публичный Open Relay (работа не гарантирована).
app.get('/ice-config', (req, res) => {
  const {
    TURN_URLS = 'turn:openrelay.metered.ca:80,turn:openrelay.metered.ca:443',
    TURN_USERNAME = 'openrelayproject',
    TURN_CREDENTIAL = 'openrelayproject',
  } = process.env;
  res.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: TURN_URLS.split(',').map((url) => url.trim()),
        username: TURN_USERNAME,
        credential: TURN_CREDENTIAL,
      },
    ],
  });
});

const CHAT_HISTORY_LIMIT = 200;
const AVATAR_COUNT = 12; // 0 — буква имени, остальные — значки из клиента

// roomId -> {
//   users: Map(socket.id -> { name, clientId, avatar, isMuted, isSharing, isRecording, isHost, isHandRaised }),
//   hostKey, chat: [], banned: Set(clientId), log: [{ clientId, name, joined, left }]
// }
const rooms = new Map();

const publicUser = ({ clientId, ...user }) => user; // clientId наружу не отдаём

const usersOf = (roomId) => rooms.get(roomId)?.users || new Map();

// Расшифровка идёт, пока кто-то записывает или включил субтитры.
const recorderIds = (roomId) =>
  [...usersOf(roomId)].filter(([, user]) => user.isRecording).map(([id]) => id);
const subtitleIds = (roomId) =>
  [...usersOf(roomId)].filter(([, user]) => user.wantsSubtitles).map(([id]) => id);
const transcriptNeeded = (roomId) => recorderIds(roomId).length + subtitleIds(roomId).length > 0;

// Сообщает участникам, нужно ли присылать звук для расшифровки
async function announceTranscription(roomId, target = io.to(roomId)) {
  if (transcriptNeeded(roomId) && !asr.isReady()) {
    try {
      await asr.load();
    } catch (error) {
      console.error('Распознавание речи недоступно:', error.message);
      [...recorderIds(roomId), ...subtitleIds(roomId)].forEach((id) => io.to(id).emit('transcript-unavailable'));
    }
  }
  target.emit('transcribe', asr.isReady() && transcriptNeeded(roomId));
}

// Дочитывает незаконченную фразу участника
function flushSpeech(socket) {
  clearTimeout(socket.data.idleTimer);
  socket.data.speaker?.flush();
}

io.on('connection', (socket) => {
  const room = () => rooms.get(socket.data.roomId);
  // Пользователь текущего сокета (или undefined, если он ещё не вошёл)
  const me = () => room()?.users.get(socket.id);
  const isHost = () => Boolean(me()?.isHost);

  socket.on('join', (data) => {
    const roomId = String(data?.roomId || '').slice(0, 32);
    if (!roomId || socket.data.roomId) return;

    const clientId = String(data.clientId || socket.id).slice(0, 64);
    if (rooms.get(roomId)?.banned.has(clientId)) {
      socket.emit('kicked');
      return;
    }

    if (!rooms.has(roomId)) {
      rooms.set(roomId, { users: new Map(), hostKey: null, chat: [], banned: new Set(), log: [] });
    }
    const r = rooms.get(roomId);

    // Ведущий — тот, кто первым создал комнату; потом его узнаём по ключу из браузера
    const hostKey = String(data.hostKey || '').slice(0, 64);
    const hostPresent = [...r.users.values()].some((u) => u.isHost);
    let host = false;
    if (hostKey && !hostPresent && (!r.hostKey || r.hostKey === hostKey)) {
      r.hostKey = hostKey;
      host = true;
    }

    const avatar = Number.isInteger(data.avatar) && data.avatar >= 0 && data.avatar < AVATAR_COUNT ? data.avatar : 0;
    const user = {
      name: String(data.userName || 'Участник').slice(0, 40),
      clientId,
      avatar,
      isMuted: data.isMuted !== false,
      isSharing: Boolean(data.isSharing),
      isRecording: Boolean(data.isRecording),
      isHandRaised: Boolean(data.isHandRaised),
      isHost: host,
      wantsSubtitles: false,
    };

    // Новичок получает тех, кто уже в комнате, вместе с их состоянием
    socket.emit('room-users', Object.fromEntries([...r.users].map(([id, u]) => [id, publicUser(u)])));
    // История чата: для каждого помечаем свои сообщения
    socket.emit('chat-history', r.chat.map((m) => ({ ...m, clientId: undefined, own: m.clientId === clientId })));
    socket.emit('role', { isHost: host });

    r.users.set(socket.id, user);
    socket.data.roomId = roomId;
    socket.data.clientId = clientId;
    socket.join(roomId);
    r.log.push({ clientId, name: user.name, joined: Date.now(), left: null, socketId: socket.id });
    socket.to(roomId).emit('user-joined', { id: socket.id, ...publicUser(user) });
    announceTranscription(roomId, user.isRecording ? io.to(roomId) : socket);
  });

  // Общая обработка изменений состояния: микрофон, демонстрация, запись, рука
  const updateState = (key, value) => {
    const user = me();
    if (!user) return;
    user[key] = Boolean(value);
    socket.to(socket.data.roomId).emit('user-state', { id: socket.id, [key]: user[key] });
  };
  socket.on('toggle-mute', (isMuted) => updateState('isMuted', isMuted));
  socket.on('screen-state', (isSharing) => updateState('isSharing', isSharing));
  socket.on('hand-state', (raised) => updateState('isHandRaised', raised));
  socket.on('recording-state', (isRecording) => {
    updateState('isRecording', isRecording);
    if (me()) announceTranscription(socket.data.roomId);
  });
  socket.on('subtitles-state', (wants) => {
    const user = me();
    if (!user) return;
    user.wantsSubtitles = Boolean(wants);
    announceTranscription(socket.data.roomId);
  });

  // --- Действия ведущего ---
  socket.on('force-mute', (targetId) => {
    if (!isHost() || !usersOf(socket.data.roomId).has(targetId) || targetId === socket.id) return;
    io.to(targetId).emit('force-mute');
  });
  socket.on('mute-all', () => {
    if (!isHost()) return;
    socket.to(socket.data.roomId).emit('force-mute');
  });
  socket.on('lower-hand', (targetId) => {
    const target = usersOf(socket.data.roomId).get(targetId);
    if (!isHost() || !target) return;
    target.isHandRaised = false;
    io.to(socket.data.roomId).emit('user-state', { id: targetId, isHandRaised: false });
    io.to(targetId).emit('hand-lowered');
  });
  socket.on('kick', (targetId) => {
    const r = room();
    const target = r?.users.get(targetId);
    if (!isHost() || !target || targetId === socket.id) return;
    r.banned.add(target.clientId);
    io.to(targetId).emit('kicked');
    io.sockets.sockets.get(targetId)?.disconnect(true);
  });
  // Журнал посещаемости (только ведущему)
  socket.on('attendance', (done) => {
    if (typeof done !== 'function') return;
    const r = room();
    if (!isHost() || !r) return done([]);
    done(r.log.map(({ name, joined, left }) => ({ name, joined, left })));
  });

  // Звук микрофона участника: 16 бит, моно, 16 кГц
  socket.on('audio-chunk', (pcm) => {
    const user = me();
    if (!user || !asr.isReady() || !transcriptNeeded(socket.data.roomId)) return;
    if (!Buffer.isBuffer(pcm) || pcm.length > asr.SAMPLE_RATE * 2) return;
    const { roomId } = socket.data;
    socket.data.speaker ||= asr.createSpeaker(
      (text, startedAt) => {
        const line = { id: socket.id, time: startedAt.getTime(), name: user.name, text };
        const rec = recorderIds(roomId);
        if (rec.length) io.to(rec).emit('transcript-line', line);
        const subs = subtitleIds(roomId).filter((id) => !rec.includes(id));
        if (subs.length) io.to(subs).emit('transcript-line', line);
      },
      (text) => {
        const subs = subtitleIds(roomId);
        if (subs.length) io.to(subs).emit('transcript-partial', { id: socket.id, name: user.name, text });
      }
    );
    socket.data.speaker.accept(pcm);
    // Звук перестал приходить (микрофон выключили): завершаем фразу
    clearTimeout(socket.data.idleTimer);
    socket.data.idleTimer = setTimeout(() => flushSpeech(socket), 1500);
  });

  // Перед остановкой записи: отдаём все незаконченные фразы, затем подтверждаем
  socket.on('transcript-finish', (done) => {
    if (typeof done !== 'function') return;
    if (me()) {
      for (const id of usersOf(socket.data.roomId).keys()) {
        const other = io.sockets.sockets.get(id);
        if (other) flushSpeech(other);
      }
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
    const entry = { sender: socket.id, senderName: user.name, message, time: Date.now() };
    r.chat.push({ ...entry, clientId: user.clientId });
    if (r.chat.length > CHAT_HISTORY_LIMIT) r.chat.shift();
    io.to(socket.data.roomId).emit('chat-message', entry);
  });

  socket.on('disconnect', () => {
    const { roomId } = socket.data;
    const r = rooms.get(roomId);
    if (!r) return;
    flushSpeech(socket);
    const entry = r.log.find((e) => e.socketId === socket.id);
    if (entry) entry.left = Date.now();
    r.users.delete(socket.id);
    socket.to(roomId).emit('user-left', socket.id);
    if (r.users.size === 0) rooms.delete(roomId);
    else announceTranscription(roomId);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));

// Модель загружаем сразу, чтобы расшифровка была готова к первой записи
asr.load().catch((error) => console.error('Распознавание речи недоступно:', error.message));
