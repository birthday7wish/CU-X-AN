const { createClient } = require('@supabase/supabase-js');

let cachedClient = null;

function getSupabaseAdmin() {
    if (cachedClient) return cachedClient;

    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
        throw new Error('Server configuration missing. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.');
    }

    cachedClient = createClient(url.trim(), key.trim(), {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    return cachedClient;
}

function parseJsonBody(req) {
    if (!req.body) return {};
    if (typeof req.body === 'string') {
        try { return JSON.parse(req.body); } catch { return {}; }
    }
    return req.body;
}

module.exports = { getSupabaseAdmin, parseJsonBody };
