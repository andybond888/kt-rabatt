const pendingPrefix = 'kt_b2b_pending:';
const pendingChanges = [];
let sharedMonths = {};
let cloudLoaded = false;
let cloudBusy = false;
let sequence = 0;
let sendTimer;

function applyStockChanges(month, stock, actions) {
  const qty = { ...stock?.qty };
  const products = { ...stock?.products };
  const applied = new Set(stock?.applied || []);
  const defaults = sharedQuantities(month);
  for (const action of actions) {
    if (applied.has(action.token)) continue;
    if (action.kind === 'clear') {
      for (const item of new Set([...Object.keys(defaults), ...Object.keys(qty)])) qty[item] = 0;
    } else {
      const current = qty[action.item] ?? defaults[action.item] ?? 0;
      const next = action.kind === 'delta' ? current + action.quantity : action.quantity;
      qty[action.item] = Math.max(0, Math.round(next * 10000) / 10000);
      if (action.kind === 'add') products[action.item] = action.product;
      if (action.kind === 'delete') delete products[action.item];
    }
    applied.add(action.token);
  }
  return { qty, products, applied: [...applied].slice(-256) };
}

function renderSharedStock() {
  const stock = applyStockChanges(inventoryMonth, sharedMonths[inventoryMonth],
    pendingChanges.filter(action => action.month === inventoryMonth));
  const nextQty = { ...sharedQuantities(inventoryMonth), ...stock.qty };
  const nextProducts = Object.values(stock.products).reverse();
  const changes = Object.keys({ ...invQty, ...nextQty })
    .filter(id => Number(invQty[id] || 0) !== Number(nextQty[id] || 0));
  const productsChanged = JSON.stringify(customItems) !== JSON.stringify(nextProducts);
  invQty = nextQty;
  customItems = nextProducts;
  const focusingQuantity = document.activeElement?.classList.contains('qty-inp');
  if (productsChanged || (!focusingQuantity && changes.length && onlyStock)) renderB2B();
  const items = new Map(allItems().map(item => [item.id, item]));
  for (const id of changes) {
    const item = items.get(id);
    const input = document.getElementById('qinp_' + id);
    if (input && item && (input !== document.activeElement || !focusingQuantity)) {
      input.value = getDisplayQty(item, invQty[id]) || '';
    }
    if (item) updateCardInPlace(id);
  }
  updateSummaryBar();
}

async function syncSharedInventory() {
  if (cloudBusy) return;
  cloudBusy = true;
  const batch = [...pendingChanges];
  try {
    const row = batch.length ? await sharedStore.update(items => {
      const months = { ...items[inventoryStoreKey] };
      for (const month of new Set(batch.map(action => action.month))) {
        months[month] = applyStockChanges(month, months[month], batch.filter(action => action.month === month));
      }
      return { ...items, [inventoryStoreKey]: months };
    }) : await sharedStore.read();
    sharedMonths = row.items?.[inventoryStoreKey] || {};
    for (const action of batch) {
      pendingChanges.splice(pendingChanges.indexOf(action), 1);
      try { localStorage.removeItem(pendingPrefix + action.token); } catch (error) {}
    }
    cloudLoaded = true;
    renderSharedStock();
    try { saveInventory(inventoryMonth); } catch (error) {}
    inventoryStatus(pendingChanges.length ? 'Sparar för alla …' : 'Delad inventering · sparad för alla');
  } catch (error) {
    inventoryStatus(pendingChanges.length
      ? 'Ändringen väntar på att sparas för alla. Försöker igen automatiskt.'
      : 'Kunde inte läsa delad inventering. Visar senast tillgängliga uppgifter.', true);
  } finally {
    cloudBusy = false;
    if (pendingChanges.length && pendingChanges.length !== batch.length) scheduleInventorySync();
  }
}

function scheduleInventorySync() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(syncSharedInventory, 250);
}

function queueStockChange(change) {
  const action = {
    ...change, month: inventoryMonth, token: crypto.randomUUID(),
    order: Date.now() * 1000 + (sequence++ % 1000)
  };
  pendingChanges.push(action);
  try { localStorage.setItem(pendingPrefix + action.token, JSON.stringify(action)); } catch (error) {}
  inventoryStatus('Sparar för alla …');
  scheduleInventorySync();
}

function startSharedInventory() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(pendingPrefix)) continue;
      const operation = JSON.parse(localStorage.getItem(key));
      if (operation) pendingChanges.push(operation);
    }
    pendingChanges.sort((a, b) => a.order - b.order);
  } catch (error) {}
  syncSharedInventory();
  window.addEventListener('online', syncSharedInventory);
  window.addEventListener('focus', syncSharedInventory);
  setInterval(() => {
    if (!document.hidden || pendingChanges.length) syncSharedInventory();
  }, 5000);
}
