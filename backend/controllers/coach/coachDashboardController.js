const svc = require('../../services/coach/coachDashboardService');
const wrap = fn => async (req,res,next) => { try { res.json({ success:true,...(await fn(req)) }); } catch(e){ next(e); } };
exports.get = wrap(async req => svc.get(req.user.id));