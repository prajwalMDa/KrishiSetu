import http from 'node:http';
import { WebSocketServer } from 'ws';
import app from './app.js';
import { emitLiveTicks } from './services/mandiEngine.js';
import { setMarketWss, broadcastMarketEvent } from './services/wsHub.js';

const PORT = Number(process.env.PORT || 4000);

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/market' });
setMarketWss(wss);

wss.on('error', () => {
  // Prevent unhandled WebSocket server errors from crashing process
});

wss.on('connection', (socket) => {
  socket.on('error', () => {
    // Handle abrupt client disconnects cleanly
  });

  if (socket.readyState === 1) {
    socket.send(
      JSON.stringify({
        type: 'connected',
        message: 'Connected to KrishiSetu APMC live mandi stream'
      })
    );
  }
});

// Broadcast live APMC price ticks every 2.5s to all connected clients
const tickInterval = setInterval(() => {
  const ticks = emitLiveTicks();
  broadcastMarketEvent({
    type: 'ticks',
    ticks
  });
}, 2500);

server.on('close', () => {
  clearInterval(tickInterval);
});

server.listen(PORT, () => {
  console.log(`KrishiSetu Backend listening on http://localhost:${PORT}`);
});
