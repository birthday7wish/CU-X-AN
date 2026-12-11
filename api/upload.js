const { getSupabaseAdmin } = require('./_supabase');

const ALLOWED_STREAMS = new Map([
    ['b.a.', 'ba'],
    ['b.sc.', 'bsc'],
    ['b.com.', 'bcom'],
    ['common papers', 'common'],
    ['cu specialized', 'cu'],
    ['vu', 'vu'],
    ['nsou', 'nsou']
]);

const ALLOWED_MODES = new Map([
    ['exam', 'exam'],
    ['assignment', 'assignment'],
    ['pcp', 'pcp']
]);

function slugifySegment(raw, allowedMap, fallback) {
    const key = String(raw || '').trim().toLowerCase();
    if (allowedMap.has(key)) return allowedMap.get(key);
    const cleaned = key.replace(/[^a-z0-9_-]/g, '');
    return cleaned || fallback;
}

function safeDecodeFileName(rawHeader) {
    try {
        return decodeURIComponent(String(rawHeader || 'file'));
    } catch {
        return String(rawHeader || 'file');
    }
}

async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks);
}

async function ensureBucketExists(db, bucket, isPublic = true) {
    const { data: buckets, error: listErr } = await db.storage.listBuckets();
    if (listErr) return;
    const exists = Array.isArray(buckets) && buckets.some(b => b.name === bucket);
    if (!exists) {
        await db.storage.createBucket(bucket, { public: isPublic }).catch(() => {});
    }
}

async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
        const db = getSupabaseAdmin();
        const token = String(req.headers['x-admin-token'] || '').trim();
        const kind = String(req.headers['x-upload-kind'] || '').trim().toLowerCase();
        const rawName = safeDecodeFileName(req.headers['x-file-name'] || 'file');
        const contentType = String(req.headers['content-type'] || 'application/octet-stream')
            .split(';')[0]
            .trim()
            .toLowerCase();

        const streamSlug = slugifySegment(req.headers['x-upload-stream'], ALLOWED_STREAMS, 'general');
        const modeSlug = slugifySegment(req.headers['x-study-mode'], ALLOWED_MODES, 'exam');

        // 1. Verify Admin Token Server-Side
        const { data: sessionData, error: sessionErr } = await db.rpc('admin_verify_session', { p_token: token });
        const session = Array.isArray(sessionData) ? sessionData[0] : sessionData;
        if (sessionErr || !session || !session.valid) {
            return res.status(401).json({ success: false, error: 'Unauthorized upload attempt' });
        }

        // 2. Map Safe Bucket, Folder & Validate File Type
        let bucket = '';
        let folder = '';
        let normalizedContentType = contentType;
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');

        if (kind === 'pdf') {
            const isPdf = contentType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');
            if (!isPdf) {
                return res.status(400).json({ success: false, error: 'Only PDF files are allowed' });
            }
            normalizedContentType = 'application/pdf';
            bucket = 'suggestions-pdfs';
            folder = `packs/${streamSlug}/${modeSlug}`;
        } else if (kind === 'cheatsheet') {
            const extMatch = safeName.toLowerCase().match(/\.(png|jpe?g|webp)$/);
            const validMime = /^image\/(png|jpeg|jpg|webp)$/.test(contentType);
            if (!validMime && !extMatch) {
                return res.status(400).json({
                    success: false,
                    error: 'Only PNG, JPG, or WEBP images allowed'
                });
            }
            if (!validMime && extMatch) {
                const ext = extMatch[1];
                normalizedContentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
            } else if (contentType === 'image/jpg') {
                normalizedContentType = 'image/jpeg';
            }
            bucket = 'cheatsheets-images';
            folder = `sheets/${streamSlug}`;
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
                error: 'Direct upload limit is 4.2 MB. Compress the file or paste a Google Drive link.'
            });
        }

        // 4. Upload to Storage via Service Role Key
        await ensureBucketExists(db, bucket, true);
        const path = `${folder}/${Date.now()}-${safeName}`;
        const { error: uploadErr } = await db.storage.from(bucket).upload(path, buffer, {
            contentType: normalizedContentType,
            upsert: false
        });
        if (uploadErr) {
            return res.status(400).json({ success: false, error: uploadErr.message });
        }

        const { data: pub } = db.storage.from(bucket).getPublicUrl(path);
        return res.status(200).json({
            success: true,
            url: pub.publicUrl,
            path,
            stream: streamSlug,
            study_mode: modeSlug
        });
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
