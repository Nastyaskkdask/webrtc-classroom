const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

io.on('connection', (socket) => {
  socket.on('join', ({ roomId, userName }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.userName = userName;
    socket.isMuted = true; // По умолчанию теперь ВЫКЛЮЧЕН

    if (!rooms[roomId]) {
      rooms[roomId] = { users: {}, startTime: Date.now() };
    }
    
    // Записываем в комнату, что человек пришел с выключенным микрофоном
    rooms[roomId].users[socket.id] = { name: userName, isMuted: true };

    socket.emit('room-users', {
      users: rooms[roomId].users,
      startTime: rooms[roomId].startTime
    });

    // Сообщаем остальным
    socket.to(roomId).emit('user-joined', { id: socket.id, name: userName, isMuted: true });
  });

  socket.on('toggle-mute', (isMuted) => {
    socket.isMuted = isMuted;
    if (socket.roomId && rooms[socket.roomId]) {
      rooms[socket.roomId].users[socket.id].isMuted = isMuted;
      socket.to(socket.roomId).emit('user-muted', { id: socket.id, isMuted: isMuted });
    }
  });

  socket.on('signal', (data) => {
    io.to(data.target).emit('signal', { 
      sender: socket.id, 
      senderName: socket.userName, 
      signal: data.signal 
    });
  });

  socket.on('chat-message', (data) => {
    io.to(data.roomId).emit('chat-message', data);
  });

  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (roomId && rooms[roomId]) {
      delete rooms[roomId].users[socket.id];
      socket.to(roomId).emit('user-left', socket.id);
      if (Object.keys(rooms[roomId].users).length === 0) {
        delete rooms[roomId];
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));