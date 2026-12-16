let activeWss = null;

export function setMarketWss(wss) {
  activeWss = wss;
}

export function broadcastMarketEvent(event) {
  if (!activeWss || activeWss.clients.size === 0) return;
  const payload = JSON.stringify(event);
  for (const client of activeWss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}
