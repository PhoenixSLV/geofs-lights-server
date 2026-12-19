const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: process.env.PORT || 8080 });
const playerLights = new Map();

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'INIT', data: Object.fromEntries(playerLights) }));

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message);
      if (payload.type === 'UPDATE' && payload.userId) {
        playerLights.set(payload.userId, payload.lights);
        const msg = JSON.stringify({
          type: 'UPDATE',
          userId: payload.userId,
          lights: payload.lights
        });
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            client.send(msg);
          }
        });
      }
    } catch (e) {}
  });
});
