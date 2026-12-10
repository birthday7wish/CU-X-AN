const { getSupabaseAdmin, parseJsonBody } = require('./_supabase');

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');

    try {
        const db = getSupabaseAdmin();

        // GET /api/portal -> Load all public portal data in one clean call
        if (req.method === 'GET') {
            res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');

            const [qRes, sRes, dRes, nRes, setRes, cdRes, patRes, mcqRes, chRes, sylRes, pollRes, guideRes, qlRes] =
                await Promise.all([
                    db.from('questions').select('*').eq('is_published', true).order('is_important', { ascending: false }).order('created_at', { ascending: false }),
                    db.rpc('get_public_suggestions'),
                    db.from('departments').select('*').order('stream').order('name'),
                    db.from('notices').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1),
                    db.from('site_settings').select('*'),
                    db.from('exam_countdowns').select('*').eq('is_active', true).order('exam_date', { ascending: true }),
                    db.from('exam_patterns').select('*'),
                    db.from('mcqs').select('*').eq('is_published', true).order('created_at', { ascending: false }),
                    db.from('cheatsheets').select('*').eq('is_published', true).order('created_at', { ascending: false }),
                    db.from('syllabus_units').select('*').order('unit_number', { ascending: true }),
                    db.from('polls').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1),
                    db.from('writing_guides').select('*').eq('is_published', true).order('display_order', { ascending: true }),
                    db.from('quick_links').select('*').order('display_order', { ascending: true })
                ]);

            return res.status(200).json({
                questions: qRes.data || [],
                suggestions: sRes.data || [],
                departments: dRes.data || [],
                notices: nRes.data || [],
                settings: setRes.data || [],
                countdowns: cdRes.data || [],
                patterns: patRes.data || [],
                mcqs: mcqRes.data || [],
                cheatsheets: chRes.data || [],
                syllabus: sylRes.data || [],
                polls: pollRes.data || [],
                guides: guideRes.data || [],
                quickLinks: qlRes.data || []
            });
        }

        // POST /api/portal -> Public actions (vote, unlock, download count, request)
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
