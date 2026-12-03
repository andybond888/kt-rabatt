function createSharedStore(url, key, listId) {
  const headers = { apikey: key, Authorization: 'Bearer ' + key };
  const query = () => new URLSearchParams({ list_id: 'eq.' + listId, select: 'items,updated_at' });

  async function request(params, options = {}) {
    const response = await fetch(url + '?' + params, {
      cache: 'no-store', signal: AbortSignal.timeout(8000),
      ...options, headers: { ...headers, ...options.headers }
    });
    if (!response.ok) throw new Error('Gemensam lagring svarade ' + response.status);
    return (await response.json())[0];
  }

  async function read() {
    const row = await request(query());
    if (!row) throw new Error('Den gemensamma listan saknas');
    return row;
  }

  async function update(change) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const row = await read();
      const items = row.items || {};
      const next = change(items);
      if (next === items) return row;
      const params = query();
      params.set('updated_at', row.updated_at ? 'eq.' + row.updated_at : 'is.null');
      const updatedAt = new Date(Math.max(Date.now(), (Date.parse(row.updated_at) || 0) + 1)).toISOString();
      const saved = await request(params, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ items: next, updated_at: updatedAt })
      });
      if (saved) return saved;
    }
    throw new Error('Flera ändringar sparades samtidigt');
  }

  return { read, update };
}

const inventoryStoreKey = '__b2b_inventory';
