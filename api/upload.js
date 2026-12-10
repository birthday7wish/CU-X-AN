const { getSupabaseAdmin } = require('./_supabase');

async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks);
}

async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
        const db = getSupabaseAdmin();
        const token = req.headers['x-admin-token'] || '';
        const kind = req.headers['x-upload-kind'] || '';
        const rawName = decodeURIComponent(req.headers['x-file-name'] || 'file');
        const contentType = req.headers['content-type'] || 'application/octet-stream';

        // 1. Verify Admin Token Server-Side
        const { data: sessionData, error: sessionErr } = await db.rpc('admin_verify_session', { p_token: token });
        const session = Array.isArray(sessionData) ? sessionData[0] : sessionData;
        if (sessionErr || !session || !session.valid) {
            return res.status(401).json({ success: false, error: 'Unauthorized upload attempt' });
        }

        // 2. Map Safe Bucket & Validate File Type
        let bucket = '';
        let folder = '';
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');

        if (kind === 'pdf') {
            if (!contentType.includes('pdf') && !safeName.toLowerCase().endsWith('.pdf')) {
                return res.status(400).json({ success: false, error: 'Only PDF files are allowed' });
            }
            bucket = 'suggestions-pdfs';
            folder = 'packs';
        } else if (kind === 'cheatsheet') {
            if (!/^image\/(png|jpeg|jpg|webp)$/i.test(contentType)) {
                return res.status(400).json({ success: false, error: 'Only PNG, JPG, or WEBP images allowed' });
            }
            bucket = 'cheatsheets-images';
            folder = 'sheets';
        } else {
            return res.status(400).json({ success: false, error: 'Invalid upload kind' });
        }

        // 3. Read & Size-Check Buffer (Vercel Serverless max ~4.5 MB)
        const buffer = await readRawBody(req);
        if (!buffer.length) {
            return res.status(400).json({ success: false, error: 'Empty file received' });
        }
        if (buffer.length > 4.2 * 1024 * 1024) {
            return res.status(413).json({
                success: false,
                error: 'Direct upload limit is 4 MB. Compress the file or paste a Google Drive link.'
            });
        }

        // 4. Upload to Storage via Service Role Key
        const path = `${folder}/${Date.now()}-${safeName}`;
        const { error: uploadErr } = await db.storage.from(bucket).upload(path, buffer, {
            contentType,
            upsert: false
        });
        if (uploadErr) {
            return res.status(400).json({ success: false, error: uploadErr.message });
        }

        const { data: pub } = db.storage.from(bucket).getPublicUrl(path);
        return res.status(200).json({ success: true, url: pub.publicUrl });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Upload failed' });
    }
}

handler.config = {
    api: {
        bodyParser: false
    }
};

module.exports = handler;
