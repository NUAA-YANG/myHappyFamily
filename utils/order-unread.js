// 管理后台订单未读提醒：用本机缓存记录已看过的订单 id
const SEEN_KEY = 'xiange_admin_seen_order_ids';

function toId(value) {
    const id = Number(value);
    return Number.isFinite(id) ? id : null;
}

function readSeen() {
    try {
        const raw = wx.getStorageSync(SEEN_KEY);
        if (Array.isArray(raw)) {
            return raw.map(toId).filter(function (id) { return id !== null; });
        }
    } catch (e) {
        // 存储不可用时按空集合处理，不影响主流程
    }
    return [];
}

function writeSeen(ids) {
    try {
        wx.setStorageSync(SEEN_KEY, ids.map(toId).filter(function (id) { return id !== null; }));
    } catch (e) {
        // 存储不可用时静默降级
    }
}

// 首次使用管理页时，把当前已有订单全部视为已读，避免历史订单全部变成“新订单”
function initIfNeeded(orders) {
    let raw;
    try {
        raw = wx.getStorageSync(SEEN_KEY);
    } catch (e) {
        raw = '';
    }
    if (raw === '' || raw === undefined || raw === null) {
        writeSeen((orders || []).map(function (o) { return o.id; }));
        return true;
    }
    return false;
}

function countUnread(orders) {
    initIfNeeded(orders);
    const seen = {};
    readSeen().forEach(function (id) { seen[id] = true; });
    return (orders || []).filter(function (o) {
        const id = toId(o.id);
        return id !== null && !seen[id];
    }).length;
}

function markSeen(orders) {
    const seen = {};
    readSeen().forEach(function (id) { seen[id] = true; });
    (orders || []).forEach(function (o) {
        const id = toId(o && o.id !== undefined ? o.id : o);
        if (id !== null) seen[id] = true;
    });
    writeSeen(Object.keys(seen).map(Number));
}

module.exports = { countUnread: countUnread, markSeen: markSeen };
