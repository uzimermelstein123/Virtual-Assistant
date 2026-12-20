// Calls to the OrderBuddy server.

async function request(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  // How the server is set up: { agent: boolean, avatar: '<provider name>' }
  getConfig: () => request('GET', '/api/config'),

  // Knowledge base
  getMenu: () => request('GET', '/api/menu'),

  // Orders and the agent
  createOrder: () => request('POST', '/api/orders'),
  clearOrder: (orderId) => request('POST', `/api/orders/${orderId}/clear`),
  sendMessage: (orderId, text) => request('POST', `/api/orders/${orderId}/messages`, { text }),

  // Avatar
  startAvatarSession: () => request('POST', '/api/avatar/sessions', {}),
  stopAvatarSession: (sessionId) => request('POST', '/api/avatar/sessions/stop', { session_id: sessionId }),
};
