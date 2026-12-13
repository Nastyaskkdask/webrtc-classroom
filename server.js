const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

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

// roomId -> Map(socket.id -> { name, isMuted, isSharing, isRecording })
const rooms = new Map();

io.on('connection', (socket) => {
  // Пользователь текущего сокета (или undefined, если он ещё не вошёл)
  const me = () => rooms.get(socket.data.roomId)?.get(socket.id);

  socket.on('join', (data) => {
    const roomId = String(data?.roomId || '').slice(0, 32);
    if (!roomId || socket.data.roomId) return;

    const user = {
      name: String(data.userName || 'Участник').slice(0, 40),
      isMuted: data.isMuted !== false,
      isSharing: Boolean(data.isSharing),
      isRecording: Boolean(data.isRecording),
    };

    if (!rooms.has(roomId)) rooms.set(roomId, new Map());
    const users = rooms.get(roomId);

    // Новичок получает тех, кто уже в комнате, вместе с их состоянием
    socket.emit('room-users', Object.fromEntries(users));

    users.set(socket.id, user);
    socket.data.roomId = roomId;
    socket.join(roomId);
    socket.to(roomId).emit('user-joined', { id: socket.id, ...user });
  });

  // Общая обработка изменений состояния: микрофон, демонстрация, запись
  const updateState = (key, value) => {
    const user = me();
    if (!user) return;
    user[key] = Boolean(value);
    socket.to(socket.data.roomId).emit('user-state', { id: socket.id, [key]: user[key] });
  };
  socket.on('toggle-mute', (isMuted) => updateState('isMuted', isMuted));
  socket.on('screen-state', (isSharing) => updateState('isSharing', isSharing));
  socket.on('recording-state', (isRecording) => updateState('isRecording', isRecording));

  socket.on('signal', (data) => {
    // Пересылаем сигналы только внутри своей комнаты
    if (!me() || !rooms.get(socket.data.roomId).has(data?.target)) return;
    io.to(data.target).emit('signal', { sender: socket.id, signal: data.signal });
  });

  socket.on('chat-message', (text) => {
    const user = me();
    const message = String(text || '').trim().slice(0, 2000);
    if (!user || !message) return;
    io.to(socket.data.roomId).emit('chat-message', {
      sender: socket.id,
      senderName: user.name,
      message,
    });
  });

  socket.on('disconnect', () => {
    const { roomId } = socket.data;
    const users = rooms.get(roomId);
    if (!users) return;
    users.delete(socket.id);
    socket.to(roomId).emit('user-left', socket.id);
    if (users.size === 0) rooms.delete(roomId);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
