const { getSupabaseAdmin, parseJsonBody } = require('./_supabase');

const ALLOWED_STREAMS = new Set([
    'B.A.',
    'B.Sc.',
    'B.Com.',
    'Common Papers',
    'CU Specialized',
    'VU',
    'NSOU'
]);

const ALLOWED_STUDY_MODES = new Set(['Exam', 'Assignment', 'PCP']);

function normalizeStream(val) {
    const clean = String(val || '').trim();
    return ALLOWED_STREAMS.has(clean) ? clean : '';
}

function normalizeStudyMode(val) {
    const clean = String(val || '').trim();
    return ALLOWED_STUDY_MODES.has(clean) ? clean : '';
}

function withDefaultStudyMode(rows, fallback = 'Exam') {
    if (!Array.isArray(rows)) return [];
    return rows.map(row => ({
        ...row,
        study_mode: ALLOWED_STUDY_MODES.has(String(row?.study_mode || '').trim())
            ? String(row.study_mode).trim()
            : fallback
    }));
}

async function fetchSuggestionsWithMode(db) {
    const rpcRes = await db.rpc('get_public_suggestions');
    const baseList = Array.isArray(rpcRes.data) ? rpcRes.data : [];

    if (rpcRes.error || baseList.length === 0) {
        return rpcRes;
    }

    const ids = baseList.map(item => item.id).filter(Boolean);
    if (ids.length === 0) {
        return { data: withDefaultStudyMode(baseList), error: null };
    }

    const { data: modeRows, error: modeErr } = await db
        .from('suggestions')
        .select('id, study_mode')
        .in('id', ids);

    if (modeErr || !Array.isArray(modeRows)) {
        return { data: withDefaultStudyMode(baseList), error: rpcRes.error };
    }

    const modeMap = new Map(modeRows.map(r => [r.id, r.study_mode]));
    const enriched = baseList.map(item => ({
        ...item,
        study_mode: ALLOWED_STUDY_MODES.has(String(modeMap.get(item.id) || item.study_mode || '').trim())
            ? String(modeMap.get(item.id) || item.study_mode).trim()
            : 'Exam'
    }));

    return { data: enriched, error: null };
}

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    try {
        const db = getSupabaseAdmin();

        if (req.method === 'GET') {
            const streamFilter = normalizeStream(req.query?.stream);
            const modeFilter = normalizeStudyMode(req.query?.study_mode);

            const [qRes, sRes, dRes, nRes, setRes, cdRes, patRes, mcqRes, chRes, sylRes, pollRes, guideRes, qlRes] =
                await Promise.all([
                    db.from('questions').select('*').eq('is_published', true).order('is_important', { ascending: false }).order('created_at', { ascending: false }),
                    fetchSuggestionsWithMode(db),
                    db.from('departments').select('*').order('stream').order('name'),
                    db.from('notices').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1),
                    db.from('site_settings').select('*'),
                    db.from('exam_countdowns').select('*').eq('is_active', true).order('exam_date', { ascending: true }),
                    db.from('exam_patterns').select('*').order('stream').order('subject'),
                    db.from('mcqs').select('*').eq('is_published', true).order('created_at', { ascending: false }),
                    db.from('cheatsheets').select('*').eq('is_published', true).order('created_at', { ascending: false }),
                    db.from('syllabus_units').select('*').order('stream').order('unit_number', { ascending: true }),
                    db.from('polls').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1),
                    db.from('writing_guides').select('*').eq('is_published', true).order('display_order', { ascending: true }),
                    db.from('quick_links').select('*').order('display_order', { ascending: true })
                ]);

            const named = {
                questions: qRes,
                suggestions: sRes,
                departments: dRes,
                notices: nRes,
                settings: setRes,
                countdowns: cdRes,
                patterns: patRes,
                mcqs: mcqRes,
                cheatsheets: chRes,
                syllabus: sylRes,
                polls: pollRes,
                guides: guideRes,
                quickLinks: qlRes
            };

            const errors = {};
            for (const [k, r] of Object.entries(named)) {
                if (r && r.error) errors[k] = r.error.message || String(r.error);
            }

            let questions = withDefaultStudyMode(qRes.data || []);
            let suggestions = withDefaultStudyMode(sRes.data || []);
            let departments = dRes.data || [];
            let patterns = patRes.data || [];
            let mcqs = mcqRes.data || [];
            let cheatsheets = chRes.data || [];
            let syllabus = sylRes.data || [];

            if (streamFilter) {
                questions = questions.filter(x => x.stream === streamFilter);
                suggestions = suggestions.filter(x => x.stream === streamFilter);
                departments = departments.filter(x => x.stream === streamFilter);
                patterns = patterns.filter(x => x.stream === streamFilter);
                mcqs = mcqs.filter(x => x.stream === streamFilter);
                cheatsheets = cheatsheets.filter(x => x.stream === streamFilter);
                syllabus = syllabus.filter(x => x.stream === streamFilter);
            }

            if (modeFilter) {
                questions = questions.filter(x => x.study_mode === modeFilter);
                suggestions = suggestions.filter(x => x.study_mode === modeFilter);
            }

            const payload = {
                questions,
                suggestions,
                departments,
                notices: nRes.data || [],
                settings: setRes.data || [],
                countdowns: cdRes.data || [],
                patterns,
                mcqs,
                cheatsheets,
                syllabus,
                polls: pollRes.data || [],
                guides: guideRes.data || [],
                quickLinks: qlRes.data || []
            };

            if (Object.keys(errors).length > 0) {
                payload._errors = errors;
            }

            return res.status(200).json(payload);
        }

        if (req.method === 'POST') {
            const { action, payload = {} } = parseJsonBody(req);

            if (action === 'vote_poll') {
                const { data, error } = await db.rpc('vote_poll', {
                    p_poll_id: payload.pollId,
                    p_option: payload.option
                });
                if (error) return res.status(400).json({ success: false, error: error.message });
                const result = Array.isArray(data) ? data[0] : data;
                return res.status(200).json(result || { success: false });
            }

            if (action === 'unlock_suggestion') {
                const { data, error } = await db.rpc('unlock_suggestion', {
                    p_id: payload.id,
                    p_code: payload.code
                });
                if (error) return res.status(400).json({ success: false, error: error.message });
                const result = Array.isArray(data) ? data[0] : data;
                if (result && result.success && result.file_url) {
                    const { data: sRow } = await db
                        .from('suggestions')
                        .select('study_mode')
                        .eq('id', payload.id)
                        .maybeSingle();
                    if (sRow?.study_mode) result.study_mode = sRow.study_mode;
                }
                return res.status(200).json(result || { success: false });
            }

            if (action === 'increment_download') {
                const { data, error } = await db.rpc('increment_suggestion_download', {
                    p_id: payload.id
                });
                if (error) return res.status(400).json({ success: false, error: error.message });
                return res.status(200).json({ success: true, count: typeof data === 'number' ? data : 0 });
            }

            if (action === 'submit_request') {
                const { data, error } = await db.rpc('submit_student_request', {
                    p_request_type: payload.request_type || 'suggestion',
                    p_stream: payload.stream || 'B.A.',
                    p_subject: payload.subject || '',
                    p_semester: payload.semester || 'Sem 1',
                    p_paper_type: payload.paper_type || '',
                    p_medium: payload.medium || 'Bengali',
                    p_topic_details: payload.topic_details || ''
                });
                if (error) return res.status(400).json({ success: false, error: error.message });
                const result = Array.isArray(data) ? data[0] : data;
                return res.status(200).json(result || { success: false });
            }

            return res.status(400).json({ success: false, error: 'Unknown action' });
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Server error' });
    }
};
