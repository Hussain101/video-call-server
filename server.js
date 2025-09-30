const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

app.use(cors());

const io = socketIo(server, {
  cors: {
    origin: "*", // In production, specify your Next.js domain
    methods: ["GET", "POST"]
  }
});

// Store active rooms and users
const rooms = new Map();

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Join a call room
  socket.on('join-room', ({ roomId, userId, userName }) => {
    socket.join(roomId);
    
    // Store user info
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Map());
    }
    rooms.get(roomId).set(socket.id, { userId, userName });

    // Get all users in room
    const usersInRoom = Array.from(rooms.get(roomId).entries()).map(([socketId, user]) => ({
      socketId,
      ...user
    }));

    // Notify others in room
    socket.to(roomId).emit('user-joined', {
      socketId: socket.id,
      userId,
      userName
    });

    // Send existing users to new user
    socket.emit('existing-users', usersInRoom.filter(u => u.socketId !== socket.id));

    console.log(`User ${userId} joined room ${roomId}`);
  });

  // WebRTC signaling
  socket.on('offer', ({ offer, to, from }) => {
    io.to(to).emit('offer', { offer, from });
  });

  socket.on('answer', ({ answer, to, from }) => {
    io.to(to).emit('answer', { answer, from });
  });

  socket.on('ice-candidate', ({ candidate, to, from }) => {
    io.to(to).emit('ice-candidate', { candidate, from });
  });

  // Toggle audio/video
  socket.on('toggle-audio', ({ roomId, isEnabled }) => {
    socket.to(roomId).emit('user-toggled-audio', {
      socketId: socket.id,
      isEnabled
    });
  });

  socket.on('toggle-video', ({ roomId, isEnabled }) => {
    socket.to(roomId).emit('user-toggled-video', {
      socketId: socket.id,
      isEnabled
    });
  });

  // Leave room
  socket.on('leave-room', (roomId) => {
    handleUserLeave(socket, roomId);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    // Find and clean up all rooms user was in
    rooms.forEach((users, roomId) => {
      if (users.has(socket.id)) {
        handleUserLeave(socket, roomId);
      }
    });
  });
});

function handleUserLeave(socket, roomId) {
  if (rooms.has(roomId)) {
    const users = rooms.get(roomId);
    users.delete(socket.id);
    
    socket.to(roomId).emit('user-left', socket.id);
    socket.leave(roomId);
    
    // Clean up empty rooms
    if (users.size === 0) {
      rooms.delete(roomId);
    }
  }
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});