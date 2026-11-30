const svc = require('../../services/coach/coachStudentService');
const wrap = fn => async (req,res,next) => { try { res.json({ success:true,...(await fn(req)) }); } catch(e){ next(e); } };
exports.list = wrap(async req => ({ students: await svc.list(req.user.id) }));