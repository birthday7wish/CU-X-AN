const { getSupabaseAdmin, parseJsonBody } = require('./_supabase');

const ALLOWED_UNIVERSITIES = new Set(['CU', 'VU', 'NSOU']);
const ALLOWED_STREAMS = new Set(['B.A.', 'B.Sc.', 'B.Com.', 'Common Papers']);
const ALLOWED_STUDY_MODES = new Set(['Exam', 'Assignment', 'PCP']);

function normalizeUniversity(val, fallback = '', allowAll = false) {
    const raw = String(val || '').trim();
    if (!raw) return fallback;
    if (allowAll && /^all\s*universit/i.test(raw)) return 'All Universities';
    const upper = raw.toUpperCase();
    if (upper === 'CU' || upper === 'CU SPECIALIZED' || upper === 'CALCUTTA UNIVERSITY') return 'CU';
    if (upper === 'VU' || upper === 'VIDYASAGAR UNIVERSITY') return 'VU';
    if (upper === 'NSOU' || upper === 'NETAJI SUBHAS OPEN UNIVERSITY') return 'NSOU';
    return ALLOWED_UNIVERSITIES.has(upper) ? upper : fallback;
}

function normalizeStream(val) {
    const clean = String(val || '').trim();
    return ALLOWED_STREAMS.has(clean) ? clean : '';
}

function normalizeStudyMode(val) {
    const clean = String(val || '').trim();
    return ALLOWED_STUDY_MODES.has(clean) ? clean : '';
}

function inferRowUniversity(row, defaultUni = 'CU', allowAll = false) {
    const explicit = normalizeUniversity(row?.university, '', allowAll);
    if (explicit) return explicit;
    const hay = `${row?.stream || ''} ${row?.subject || ''} ${row?.paper_type || ''} ${row?.title || ''}`;
    if (/\bnsou\b|netaji subhas|bdp/i.test(hay)) return 'NSOU';
    if (/\bvu\b|vidyasagar/i.test(hay)) return 'VU';
    return defaultUni;
}

function withDefaultMeta(rows, { includeStudyMode = false, defaultUni = 'CU', allowAllUni = false } = {}) {
    if (!Array.isArray(rows)) return [];
    return rows.map(row => {
        const next = {
            ...row,
            university: inferRowUniversity(row, defaultUni, allowAllUni)
        };
        if (includeStudyMode) {
            next.study_mode = normalizeStudyMode(row?.study_mode) || 'Exam';
        }
        return next;
    });
}

async function fetchSuggestionsWithMeta(db) {
    const rpcRes = await db.rpc('get_public_suggestions');
    const baseList = Array.isArray(rpcRes.data) ? rpcRes.data : [];

    if (rpcRes.error || baseList.length === 0) {
        return rpcRes;
    }

    const ids = baseList.map(item => item.id).filter(Boolean);
    if (ids.length === 0) {
        return { data: withDefaultMeta(baseList, { includeStudyMode: true }), error: null };
    }

    const { data: metaRows, error: metaErr } = await db
        .from('suggestions')
        .select('id, university, study_mode')
        .in('id', ids);

    if (metaErr || !Array.isArray(metaRows)) {
        return { data: withDefaultMeta(baseList, { includeStudyMode: true }), error: null };
    }

    const metaMap = new Map(metaRows.map(r => [r.id, r]));
    const enriched = baseList.map(item => {
        const meta = metaMap.get(item.id) || {};
        return {
            ...item,
            university: inferRowUniversity({ ...item, university: meta.university || item.university }, 'CU'),
            study_mode: normalizeStudyMode(meta.study_mode || item.study_mode) || 'Exam'
        };
    });

    return { data: enriched, error: null };
}

async function syncRequestUniversity(db, result, payload, university) {
    try {
        const reqId = result?.id || result?.request_id || null;
        if (reqId) {
            await db.from('student_requests').update({ university }).eq('id', reqId);
            return;
        }

        const subject = String(payload.subject || '').trim();
        const topicDetails = String(payload.topic_details || '').trim();
        if (!subject && !topicDetails) return;

        let query = db.from('student_requests').select('id');
        if (subject) query = query.eq('subject', subject);
        if (topicDetails) query = query.eq('topic_details', topicDetails);

        const { data: rows } = await query.order('created_at', { ascending: false }).limit(1);
        const matchedId = Array.isArray(rows) ? rows[0]?.id : null;
        if (matchedId) {
            await db.from('student_requests').update({ university }).eq('id', matchedId);
        }
    } catch {
        // Ignore if university column is not yet migrated
    }
}

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    try {
        const db = getSupabaseAdmin();

        if (req.method === 'GET') {
            const uniFilter = normalizeUniversity(req.query?.university || req.query?.uni, '');
            const streamFilter = normalizeStream(req.query?.stream);
            const modeFilter = normalizeStudyMode(req.query?.study_mode);

            const [qRes, sRes, dRes, nRes, setRes, cdRes, patRes, mcqRes, chRes, sylRes, pollRes, guideRes, qlRes] =
                await Promise.all([
                    db.from('questions').select('*').eq('is_published', true).order('is_important', { ascending: false }).order('created_at', { ascending: false }),
                    fetchSuggestionsWithMeta(db),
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

            let questions = withDefaultMeta(qRes.data || [], { includeStudyMode: true });
            let suggestions = withDefaultMeta(sRes.data || [], { includeStudyMode: true });
            let departments = withDefaultMeta(dRes.data || []).sort((a, b) =>
                a.university.localeCompare(b.university) ||
                String(a.stream || '').localeCompare(String(b.stream || '')) ||
                String(a.name || '').localeCompare(String(b.name || ''))
            );
            let countdowns = withDefaultMeta(cdRes.data || [], { defaultUni: 'All Universities', allowAllUni: true });
            let patterns = withDefaultMeta(patRes.data || []).sort((a, b) =>
                a.university.localeCompare(b.university) ||
                String(a.subject || '').localeCompare(String(b.subject || ''))
            );
            let mcqs = withDefaultMeta(mcqRes.data || []);
            let cheatsheets = withDefaultMeta(chRes.data || []);
            let syllabus = withDefaultMeta(sylRes.data || []).sort((a, b) =>
                a.university.localeCompare(b.university) ||
                String(a.subject || '').localeCompare(String(b.subject || '')) ||
                (a.unit_number || 1) - (b.unit_number || 1)
            );

            if (uniFilter) {
                questions = questions.filter(x => x.university === uniFilter);
                suggestions = suggestions.filter(x => x.university === uniFilter);
                departments = departments.filter(x => x.university === uniFilter);
                countdowns = countdowns.filter(x => x.university === uniFilter || x.university === 'All Universities');
                patterns = patterns.filter(x => x.university === uniFilter);
                mcqs = mcqs.filter(x => x.university === uniFilter);
                cheatsheets = cheatsheets.filter(x => x.university === uniFilter);
                syllabus = syllabus.filter(x => x.university === uniFilter);
            }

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
                countdowns,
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
                        .select('university, study_mode')
                        .eq('id', payload.id)
                        .maybeSingle();
                    if (sRow?.university) result.university = sRow.university;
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
                const university = normalizeUniversity(payload.university || payload.stream, 'CU');
                const stream = normalizeStream(payload.stream) || 'B.A.';
                const { data, error } = await db.rpc('submit_student_request', {
                    p_request_type: String(payload.request_type || 'suggestion').trim(),
                    p_stream: stream,
                    p_subject: String(payload.subject || '').trim(),
                    p_semester: String(payload.semester || 'Sem 1').trim(),
                    p_paper_type: String(payload.paper_type || '').trim(),
                    p_medium: String(payload.medium || 'Bengali').trim(),
                    p_topic_details: String(payload.topic_details || '').trim()
                });
                if (error) return res.status(400).json({ success: false, error: error.message });
                const result = Array.isArray(data) ? data[0] : data;
                if (result && result.success !== false) {
                    await syncRequestUniversity(db, result, payload, university);
                }
                return res.status(200).json(result || { success: false });
            }

            return res.status(400).json({ success: false, error: 'Unknown action' });
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Server error' });
    }
};
