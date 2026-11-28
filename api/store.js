module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-pin, Cache-Control');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const REST_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const REST_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  const ENV_ADMIN_PIN = process.env.ADMIN_PIN || '2026';
  const STORE_KEY = 'glam_and_glow_nadine_erp_v8';

  if (!REST_URL || !REST_TOKEN) {
    return res.status(200).json({
      cloudConnected: false,
      reason: 'Variables KV_REST_API_URL / KV_REST_API_TOKEN manquantes sur Vercel',
      data: null
    });
  }

  const runRedisCommand = async (cmdArray) => {
    const r = await fetch(REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REST_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(cmdArray)
    });
    const text = await r.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text };
    }
    return { ok: r.ok && !json.error, status: r.status, result: json.result, error: json.error || text };
  };

  const parseUpstashValue = (raw) => {
    if (!raw) return null;
    let val = raw;
    if (typeof val === 'string') {
      try {
        val = JSON.parse(val);
      } catch {
        return null;
      }
    }
    if (typeof val === 'string') {
      try {
        val = JSON.parse(val);
      } catch {
        return null;
      }
    }
    return val && typeof val === 'object' ? val : null;
  };

  try {
    if (req.method === 'GET') {
      const getCmd = await runRedisCommand(['GET', STORE_KEY]);
      if (!getCmd.ok) {
        return res.status(200).json({
          cloudConnected: false,
          reason: `Upstash GET error: ${getCmd.error}`,
          data: null
        });
      }
      const parsed = parseUpstashValue(getCmd.result);
      return res.status(200).json({ cloudConnected: true, data: parsed });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const { action, payload, pin } = body;
      const publicActions = [
        'ADD_BOOKING',
        'ADD_ORDER',
        'ADD_CONSULT',
        'REGISTER_CLIENT',
        'UPDATE_CLIENT'
      ];
      const isPublic = publicActions.includes(action);

      const getCmd = await runRedisCommand(['GET', STORE_KEY]);
      let current = getCmd.ok ? (parseUpstashValue(getCmd.result) || {}) : {};

      const activeAdminCode = current.adminCode || ENV_ADMIN_PIN;
      if (!isPublic && pin !== activeAdminCode && pin !== ENV_ADMIN_PIN && pin !== '2026') {
        return res.status(401).json({ error: 'Code Admin incorrect' });
      }

      if (action === 'SYNC_ALL') {
        current = {
          ...current,
          ...payload,
          adminCode: payload.adminCode || activeAdminCode,
          hiddenPages: Array.isArray(payload.hiddenPages) ? payload.hiddenPages : (current.hiddenPages || []),
          pageWidgets: Array.isArray(payload.pageWidgets) ? payload.pageWidgets : (current.pageWidgets || []),
          glowRewards: Array.isArray(payload.glowRewards) ? payload.glowRewards : (current.glowRewards || []),
          caisseTransactions: Array.isArray(payload.caisseTransactions) ? payload.caisseTransactions : (current.caisseTransactions || []),
          expenses: Array.isArray(payload.expenses) ? payload.expenses : (current.expenses || []),
          expenseCategories: Array.isArray(payload.expenseCategories) ? payload.expenseCategories : (current.expenseCategories || []),
          loanPeople: Array.isArray(payload.loanPeople) ? payload.loanPeople : (current.loanPeople || []),
          loans: Array.isArray(payload.loans) ? payload.loans : (current.loans || []),
          updatedAt: new Date().toISOString()
        };
      } else if (action === 'ADD_BOOKING') {
        current.bookings = [payload, ...(Array.isArray(current.bookings) ? current.bookings : [])];
        if (payload.clientId && Array.isArray(current.clients)) {
          const pts = Number(payload.pointsEarned) || 50;
          current.clients = current.clients.map((c) =>
            c.id === payload.clientId
              ? {
                  ...c,
                  points: (c.points || 0) + pts,
                  loyaltyVisits: c.loyaltyStatus === 'active' ? (c.loyaltyVisits || 0) + 1 : (c.loyaltyVisits || 0)
                }
              : c
          );
        }
        current.updatedAt = new Date().toISOString();
      } else if (action === 'ADD_ORDER') {
        current.orders = [payload, ...(Array.isArray(current.orders) ? current.orders : [])];
        if (payload.clientId && Array.isArray(current.clients)) {
          const pts = Number(payload.pointsEarned) || 20;
          const usedCode = payload.promoCode ? String(payload.promoCode).toUpperCase() : '';
          current.clients = current.clients.map((c) => {
            if (c.id !== payload.clientId) return c;
            const nextUsed = usedCode
              ? Array.from(new Set([...(c.usedPromoCodes || []), usedCode]))
              : (c.usedPromoCodes || []);
            const nextGifts =
              usedCode && Array.isArray(c.gifts)
                ? c.gifts.map((g) => (g.code && g.code.toUpperCase() === usedCode ? { ...g, used: true } : g))
                : (c.gifts || []);
            return { ...c, points: (c.points || 0) + pts, usedPromoCodes: nextUsed, gifts: nextGifts };
          });
        }
        current.updatedAt = new Date().toISOString();
      } else if (action === 'ADD_CONSULT') {
        current.consultations = [payload, ...(Array.isArray(current.consultations) ? current.consultations : [])];
        if (payload.clientId && Array.isArray(current.clients)) {
          const pts = Number(payload.pointsEarned) || 30;
          current.clients = current.clients.map((c) =>
            c.id === payload.clientId ? { ...c, points: (c.points || 0) + pts } : c
          );
        }
        current.updatedAt = new Date().toISOString();
      } else if (action === 'REGISTER_CLIENT') {
        const list = Array.isArray(current.clients) ? current.clients : [];
        const cleanName = String(payload.name || '').trim().toLowerCase();
        const cleanPhone = String(payload.phone || '').trim().toLowerCase();
        const digitsPhone = String(payload.phoneNormalized || '').replace(/[^0-9]/g, '');
        if (cleanName.includes('admin') || cleanPhone.includes('admin')) {
          return res.status(403).json({ error: 'Identifiant réservé à l’administration.' });
        }
        if (!/^[0-9]{6,18}$/.test(digitsPhone)) {
          return res.status(400).json({ error: 'Le numéro de téléphone doit contenir uniquement des chiffres.' });
        }
        const exists = list.some((c) => c.phoneNormalized === digitsPhone);
        if (exists) {
          return res.status(409).json({ error: 'Un compte existe déjà avec ce numéro.' });
        }
        current.clients = [{ ...payload, phoneNormalized: digitsPhone }, ...list];
        current.updatedAt = new Date().toISOString();
      } else if (action === 'UPDATE_CLIENT') {
        const cleanName = String(payload.name || '').trim().toLowerCase();
        const cleanPhone = String(payload.phone || '').trim().toLowerCase();
        if (cleanName.includes('admin') || cleanPhone.includes('admin')) {
          return res.status(403).json({ error: 'Nom réservé à l’administration.' });
        }
        const list = Array.isArray(current.clients) ? current.clients : [];
        current.clients = list.map((c) => (c.id === payload.id ? { ...c, ...payload } : c));
        current.updatedAt = new Date().toISOString();
      }

      const setCmd = await runRedisCommand(['SET', STORE_KEY, JSON.stringify(current)]);
      if (!setCmd.ok) {
        return res.status(502).json({ error: 'Upstash SET error: ' + setCmd.error });
      }

      return res.status(200).json({ ok: true, cloudConnected: true, data: current });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};