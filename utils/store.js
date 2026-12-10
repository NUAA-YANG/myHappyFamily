const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');
const auth = require('./auth');

// createTableAccess 的写方法返回 Promise，统一在这里解包，
// 保证 store 的 create/update/remove 始终返回可 .then 的 Promise。
function unwrap(result) {
    return Promise.resolve(result).then(function (r) {
        if (r && r.error) {
            const error = r.error;
            const message = (error && error.message) || '请求失败，请稍后重试';
            throw new Error(message);
        }
        return r && r.data;
    });
}

function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

// ===== 家庭数据隔离 =====
// 当前家庭 ID 持久化在本机；无家庭时为空、禁止新增业务数据
const CURRENT_FAMILY_KEY = 'xiange_current_family_id';
let currentFamilyId = '';
let contextPromise = null;
let contextTime = 0;

function readStoredFamilyId() {
    try { return String(wx.getStorageSync(CURRENT_FAMILY_KEY) || '').trim(); }
    catch (e) { return ''; }
}

function setCurrentFamilyId(id) {
    currentFamilyId = String(id || '').trim();
    try { wx.setStorageSync(CURRENT_FAMILY_KEY, currentFamilyId); } catch (e) {}
}

function getCurrentFamilyId() {
    return currentFamilyId;
}

// 解析并缓存当前家庭上下文：
// 1) 本机已记住的家庭若仍是本人所在家庭 → 沿用（显式切换的选择被尊重）
// 2) 否则取第一个所在家庭；3) 无家庭则清空
function ensureFamilyContext(force) {
    const expired = Date.now() - contextTime > 5000;
    if (!force && contextPromise && !expired) return contextPromise;
    contextTime = Date.now();
    contextPromise = Promise.resolve().then(function () {
        const profile = auth.readProfile() || {};
        const uid = auth.getUid();
        const name = profile.nickname || '';
        return families.listByMember(uid, name);
    }).then(function (list) {
        const own = list || [];
        const stored = readStoredFamilyId();
        const storedValid = stored && own.some(function (f) { return f.familyId === stored; });
        let chosen = storedValid ? stored : (own.length ? own[0].familyId : '');
        setCurrentFamilyId(chosen);
        return currentFamilyId;
    }).catch(function () {
        setCurrentFamilyId('');
        return '';
    });
    return contextPromise;
}

function refreshFamilyContext() {
    return ensureFamilyContext(true);
}

// 显式切换当前家庭：校验目标家庭必须是本人所在家庭，防止越权切换
function switchFamily(familyId) {
    const target = String(familyId || '').trim();
    if (!target) return Promise.reject(new Error('请选择要切换的家庭'));
    const profile = auth.readProfile() || {};
    return families.listByMember(auth.getUid(), profile.nickname || '').then(function (list) {
        const ok = (list || []).some(function (f) { return f.familyId === target; });
        if (!ok) throw new Error('你不是该家庭成员，无法切换');
        setCurrentFamilyId(target);
        refreshFamilyContext();
        return target;
    });
}

function requireFamily() {
    if (!currentFamilyId) throw new Error('请先创建或加入家庭');
    return currentFamilyId;
}

// 统一 list：先确保家庭上下文，再按 familyId 过滤（家用数据量小，内存过滤足够）
function scopedList(access, errorText) {
    return ensureFamilyContext(false).then(function () {
        return access.list();
    }).then(function (r) {
        if (r.error) throw new Error(r.error.message || errorText);
        if (!currentFamilyId) return [];
        return r.data.filter(function (row) { return row.familyId === currentFamilyId; });
    });
}

// 统一 create：先确保家庭上下文，再自动注入 familyId
function scopedCreate(access, payload) {
    return ensureFamilyContext(false).then(function () {
        const fid = requireFamily();
        const data = Object.assign({}, payload, { familyId: fid });
        return unwrap(access.create(data));
    });
}

// 统一 row 字段：列/读取/写入
const FAMILY_COLUMN = 'family_id';
function familyFromRow(row) { return String(row.family_id || ''); }
function familyToRow(row, payload) {
    if (payload.familyId !== undefined) row.family_id = String(payload.familyId || '').trim() || null;
}

// 已完成菜品用订单 items 数组下标记录，去重后保存为 JSONB 数组
function normalizeCompleted(value) {
    let list = value;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return [];
    const seen = {};
    const result = [];
    list.forEach(function (item) {
        const n = Number(item);
        if (Number.isFinite(n) && n >= 0 && !seen[n]) {
            seen[n] = true;
            result.push(n);
        }
    });
    return result;
}

// ---------- 类别 ----------
const categoryAccess = createTableAccess(cloud, {
    table: 'categories',
    columns: ['id', 'name', 'sort_order', FAMILY_COLUMN],
    orderBy: { column: 'sort_order', ascending: true },
    fromRow(row) {
        return { id: row.id, name: row.name, sortOrder: num(row.sort_order), familyId: familyFromRow(row) };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.sortOrder !== undefined) row.sort_order = num(payload.sortOrder);
        familyToRow(row, payload);
        return row;
    },
});

const categories = {
    list() { return scopedList(categoryAccess, '加载类别失败'); },
    create(name, sortOrder) {
        return scopedCreate(categoryAccess, { name: name, sortOrder: sortOrder });
    },
    update(id, name, sortOrder) {
        return unwrap(categoryAccess.update(id, { name: name, sortOrder: sortOrder }));
    },
    remove(id) {
        return unwrap(categoryAccess.remove(id));
    },
};

// ---------- 菜品材料（名称 + 所属类型 + 排序） ----------
const MATERIAL_TYPES = ['辅料类', '蔬菜类', '肉蛋类', '海鲜类', '其他'];

function normalizeMaterialType(value) {
    const type = String(value || '').trim();
    return MATERIAL_TYPES.indexOf(type) >= 0 ? type : '其他';
}

const materialAccess = createTableAccess(cloud, {
    table: 'materials',
    columns: ['id', 'name', 'type', 'sort_order', FAMILY_COLUMN],
    orderBy: { column: 'sort_order', ascending: true },
    fromRow(row) {
        return {
            id: row.id,
            name: row.name,
            type: normalizeMaterialType(row.type),
            sortOrder: num(row.sort_order),
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.type !== undefined) row.type = normalizeMaterialType(payload.type);
        if (payload.sortOrder !== undefined) row.sort_order = num(payload.sortOrder);
        familyToRow(row, payload);
        return row;
    },
});

const materials = {
    list() { return scopedList(materialAccess, '加载材料失败'); },
    create(name, sortOrder, type) {
        return scopedCreate(materialAccess, { name: name, sortOrder: sortOrder, type: type });
    },
    update(id, name, sortOrder, type) {
        return unwrap(materialAccess.update(id, { name: name, sortOrder: sortOrder, type: type }));
    },
    remove(id) {
        return unwrap(materialAccess.remove(id));
    },
};

// ---------- 菜品 ----------
const dishAccess = createTableAccess(cloud, {
    table: 'dishes',
    columns: ['id', 'name', 'category_id', 'price', 'image_url', 'unit', 'description', 'images', 'materials', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            name: row.name,
            categoryId: row.category_id === null ? null : num(row.category_id),
            price: num(row.price),
            imageUrl: row.image_url || '',
            unit: row.unit || '份',
            description: row.description || '',
            images: Array.isArray(row.images) ? row.images.slice(0, 3) : [],
            materials: row.materials || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.categoryId !== undefined) row.category_id = payload.categoryId === null ? null : num(payload.categoryId);
        if (payload.price !== undefined) row.price = num(payload.price);
        if (payload.imageUrl !== undefined) row.image_url = payload.imageUrl ? String(payload.imageUrl).trim() : null;
        if (payload.unit !== undefined) row.unit = String(payload.unit).trim() || '份';
        if (payload.description !== undefined) row.description = payload.description ? String(payload.description).trim() : null;
        if (payload.images !== undefined) row.images = Array.isArray(payload.images) ? payload.images.slice(0, 3) : [];
        if (payload.materials !== undefined) row.materials = payload.materials ? String(payload.materials).trim() : null;
        familyToRow(row, payload);
        return row;
    },
});

const dishes = {
    list() { return scopedList(dishAccess, '加载菜品失败'); },
    create(payload) {
        return scopedCreate(dishAccess, payload);
    },
    update(id, patch) {
        return unwrap(dishAccess.update(id, patch));
    },
    remove(id) {
        return unwrap(dishAccess.remove(id));
    },
    search(keyword) {
        const kw = String(keyword || '').trim();
        if (!currentFamilyId) return Promise.resolve([]);
        return cloud.database.from('dishes')
            .select('id, name, category_id, price, image_url, unit, description, images, materials, ' + FAMILY_COLUMN)
            .ilike('name', '%' + kw + '%')
            .eq(FAMILY_COLUMN, currentFamilyId)
            .order('id', { ascending: false })
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '搜索失败');
                return (r.data || []).filter(function (row) { return row.family_id === currentFamilyId; }).map(function (row) {
                    return {
                        id: row.id,
                        name: row.name,
                        categoryId: row.category_id === null ? null : num(row.category_id),
                        price: num(row.price),
                        imageUrl: row.image_url || '',
                        unit: row.unit || '份',
                        description: row.description || '',
                        images: Array.isArray(row.images) ? row.images.slice(0, 3) : [],
                        materials: row.materials || '',
                    };
                });
            });
    },
};

// ---------- 订单 ----------
const orderAccess = createTableAccess(cloud, {
    table: 'orders',
    columns: ['id', 'customer_name', 'note', 'total', 'items', 'completed_items', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        let items = row.items;
        if (typeof items === 'string') {
            try { items = JSON.parse(items); } catch (e) { items = []; }
        }
        return {
            id: row.id,
            customerName: row.customer_name || '',
            note: row.note || '',
            total: num(row.total),
            items: Array.isArray(items) ? items : [],
            completedItems: normalizeCompleted(row.completed_items),
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.customerName !== undefined) row.customer_name = String(payload.customerName).trim();
        if (payload.note !== undefined) row.note = payload.note ? String(payload.note).trim() : null;
        if (payload.total !== undefined) row.total = num(payload.total);
        if (payload.items !== undefined) row.items = payload.items;
        if (payload.completedItems !== undefined) row.completed_items = normalizeCompleted(payload.completedItems);
        familyToRow(row, payload);
        return row;
    },
});

const orders = {
    list() { return scopedList(orderAccess, '加载订单失败'); },
    create(payload) {
        return scopedCreate(orderAccess, payload);
    },
    // 保存已完成菜品下标集合（空数组表示全部恢复为待做）
    setCompleted(id, completedItems) {
        return unwrap(orderAccess.update(id, { completedItems: completedItems }));
    },
    // 修改订单备注（家人可编辑，管理员无需登录也能保存）
    updateNote(id, note) {
        return unwrap(orderAccess.update(id, { note: note }));
    },
    // 删除单条订单
    remove(id) {
        return unwrap(orderAccess.remove(id));
    },
    // 按 id 批量删除（用于删除某一天的全部订单 / 清空历史）
    removeMany(ids) {
        const list = Array.isArray(ids) ? ids.filter(function (id) { return id !== undefined && id !== null; }) : [];
        if (list.length === 0 || !currentFamilyId) return Promise.resolve(0);
        return cloud.database.from('orders').delete().eq(FAMILY_COLUMN, currentFamilyId).in('id', list).select('id')
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '删除失败');
                return (r.data || []).length;
            });
    },
    // 清空当日订单：先取当天记录 id，再按 id 精确删除，避免误删历史
    clearToday() {
        if (!currentFamilyId) return Promise.resolve(0);
        const now = new Date();
        const localMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const dayStart = localMidnight.toISOString();
        return cloud.database.from('orders')
            .select('id')
            .gte('created_at', dayStart)
            .eq(FAMILY_COLUMN, currentFamilyId)
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '查询当日订单失败');
                const ids = (r.data || []).map(function (x) { return x.id; });
                if (ids.length === 0) return 0;
                return cloud.database.from('orders').delete().eq(FAMILY_COLUMN, currentFamilyId).in('id', ids).select('id')
                    .then(function (del) {
                        if (del.error) throw new Error(del.error.message || '清空失败');
                        return (del.data || []).length;
                    });
            });
    },
};

// ---------- 家人反馈 ----------
const feedbackAccess = createTableAccess(cloud, {
    table: 'feedbacks',
    columns: ['id', 'name', 'content', 'created_at', 'is_read', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            name: row.name || '',
            content: row.content || '',
            createdAt: row.created_at || '',
            isRead: row.is_read === true || row.is_read === 'true',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.content !== undefined) row.content = String(payload.content).trim();
        if (payload.isRead !== undefined) row.is_read = !!payload.isRead;
        familyToRow(row, payload);
        return row;
    },
});

const feedbacks = {
    list() { return scopedList(feedbackAccess, '加载反馈失败'); },
    create(payload) {
        return scopedCreate(feedbackAccess, payload);
    },
    markRead(id, isRead) {
        return unwrap(feedbackAccess.update(id, { isRead: isRead !== false }));
    },
    remove(id) {
        return unwrap(feedbackAccess.remove(id));
    },
};

// ---------- 订单评论 ----------
function normalizeImages(value) {
    let list = value;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return [];
    return list.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 3);
}

const commentAccess = createTableAccess(cloud, {
    table: 'comments',
    columns: ['id', 'order_id', 'name', 'content', 'images', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            orderId: num(row.order_id),
            name: row.name || '',
            content: row.content || '',
            images: normalizeImages(row.images),
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.orderId !== undefined) row.order_id = num(payload.orderId);
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.content !== undefined) row.content = String(payload.content).trim();
        if (payload.images !== undefined) row.images = normalizeImages(payload.images);
        familyToRow(row, payload);
        return row;
    },
});

const comments = {
    list() { return scopedList(commentAccess, '加载评论失败'); },
    create(payload) {
        return scopedCreate(commentAccess, payload);
    },
};

// ---------- 时光记录评论（支持回复：parent_id 指向被回复的评论） ----------
const outingCommentAccess = createTableAccess(cloud, {
    table: 'outing_comments',
    columns: ['id', 'outing_id', 'nickname', 'content', 'parent_id', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: true },
    fromRow(row) {
        return {
            id: row.id,
            outingId: num(row.outing_id),
            nickname: row.nickname || '',
            content: row.content || '',
            parentId: row.parent_id ? num(row.parent_id) : null,
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.outingId !== undefined) row.outing_id = num(payload.outingId);
        if (payload.nickname !== undefined) row.nickname = String(payload.nickname || '').trim();
        if (payload.content !== undefined) row.content = String(payload.content || '').trim();
        if (payload.parentId !== undefined) row.parent_id = payload.parentId ? num(payload.parentId) : null;
        familyToRow(row, payload);
        return row;
    },
});

const outingComments = {
    list() { return scopedList(outingCommentAccess, '加载评论失败'); },
    create(payload) {
        return scopedCreate(outingCommentAccess, payload);
    },
};

// ---------- 我的家庭 ----------
// 成员结构：{ uid: 本机唯一身份, name: 昵称, role: 'admin' | 'member' }
// 身份主键是 uid；昵称仅展示。旧数据（无 uid）按昵称兼容，成员本人进入时自动认领补写 uid。
function normalizeMembers(value) {
    let list = value;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return [];
    const result = [];
    list.forEach(function (x, i) {
        let name = '';
        let role = 'member';
        let uid = '';
        if (typeof x === 'string') {
            name = x;
            role = i === 0 ? 'admin' : 'member';
        } else if (x && typeof x === 'object') {
            name = x.name || x.nickname || '';
            role = x.role === 'admin' ? 'admin' : 'member';
            uid = String(x.uid || '').trim();
        }
        name = String(name).trim();
        if (!name) return;
        const exists = uid
            ? result.find(function (m) { return m.uid === uid; })
            : result.find(function (m) { return !m.uid && m.name === name; });
        if (exists) return;
        const member = { name: name, role: role };
        if (uid) member.uid = uid;
        result.push(member);
    });
    return result.slice(0, 30);
}

// 按 uid 找成员；uid 找不到时，旧数据用昵称兜底
function findMember(members, uid, name) {
    const list = members || [];
    const id = String(uid || '').trim();
    if (id) {
        const m = list.find(function (x) { return x.uid === id; });
        if (m) return m;
    }
    const nm = String(name || '').trim();
    return nm ? list.find(function (x) { return !x.uid && x.name === nm; }) : undefined;
}

function memberRole(members, uid, name) {
    const m = findMember(members, uid, name);
    return m ? m.role : '';
}

function isAdmin(members, uid, name) {
    return memberRole(members, uid, name) === 'admin';
}

function adminCount(members) {
    return (members || []).filter(function (m) { return m.role === 'admin'; }).length;
}

const familyAccess = createTableAccess(cloud, {
    table: 'families',
    columns: ['id', 'family_id', 'name', 'created_at', 'members'],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            familyId: String(row.family_id || ''),
            name: row.name || '',
            createdAt: row.created_at || '',
            members: normalizeMembers(row.members),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.familyId !== undefined) row.family_id = String(payload.familyId).trim();
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.members !== undefined) row.members = normalizeMembers(payload.members);
        return row;
    },
});

// 生成 8 位纯数字家庭 ID
function generateFamilyId() {
    let id = '';
    for (let i = 0; i < 8; i++) id += Math.floor(Math.random() * 10);
    return id;
}

const families = {
    list() {
        return familyAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载家庭失败');
            return r.data;
        });
    },
    // 只返回当前 uid 所在的家庭；旧数据靠昵称认领后补全 uid
    listByMember(uid, nickName) {
        const self = this;
        const id = String(uid || '').trim();
        const name = String(nickName || '').trim();
        if (!id && !name) return Promise.resolve([]);
        return self.list().then(function (list) {
            const tasks = [];
            const matched = list.filter(function (f) {
                // uid 命中
                if (id && f.members.some(function (m) { return m.uid === id; })) return true;
                // 旧数据：昵称命中的成员，认领补写 uid（仅当该成员尚无 uid）
                if (id && name) {
                    const legacy = f.members.find(function (m) { return !m.uid && m.name === name; });
                    if (legacy) {
                        const members = f.members.map(function (m) {
                            return (!m.uid && m.name === name) ? Object.assign({}, m, { uid: id }) : m;
                        });
                        tasks.push(unwrap(familyAccess.update(f.id, { members: members })));
                        return true;
                    }
                }
                // 无 uid 的极旧环境：昵称兜底
                return !id && name && f.members.some(function (m) { return m.name === name; });
            });
            return Promise.all(tasks).then(function () { return matched; });
        });
    },
    // 创建家庭：创建者默认为管理员，写入 uid
    create(name, creatorName, creatorUid) {
        const member = { name: String(creatorName || '家人').trim() || '家人', role: 'admin' };
        const uid = String(creatorUid || '').trim();
        if (uid) member.uid = uid;
        const members = [member];
        // 随机 ID 冲突时重试（最多 5 次）
        const attempt = function (times) {
            const familyId = generateFamilyId();
            return unwrap(familyAccess.create({
                familyId: familyId,
                name: name,
                members: members,
            })).catch(function (err) {
                if (times > 0) return attempt(times - 1);
                throw err;
            });
        };
        return attempt(5);
    },
    // 加入家庭：ID 与名称完全匹配；加入者为普通用户，写入 uid
    join(familyId, nickName, name, uid) {
        const self = this;
        const id = String(familyId || '').trim();
        const familyName = String(name || '').trim();
        const myUid = String(uid || '').trim();
        return self.list().then(function (list) {
            const target = list.find(function (f) {
                return f.familyId === id && f.name === familyName;
            });
            if (!target) throw new Error('家庭名称或 ID 不匹配，请核对后重试');
            const members = target.members.slice();
            const exists = myUid
                ? members.find(function (m) { return m.uid === myUid; })
                : members.find(function (m) { return m.name === nickName; });
            if (!exists) {
                const m = { name: String(nickName || '家人').trim() || '家人', role: 'member' };
                if (myUid) m.uid = myUid;
                members.push(m);
            }
            return unwrap(familyAccess.update(target.id, { members: members }));
        });
    },
    // 按 familyId 找到记录（内部复用）；传身份时校验其为家庭成员
    findByFamilyId(familyId, operatorUid, operatorName) {
        const self = this;
        const id = String(familyId || '').trim();
        return self.list().then(function (list) {
            const target = list.find(function (f) { return f.familyId === id; });
            if (!target) throw new Error('没有找到该家庭');
            if (operatorUid !== undefined) {
                const inFamily = !!findMember(target.members, operatorUid, operatorName);
                if (!inFamily) throw new Error('你不在该家庭中，无权操作');
            }
            return target;
        });
    },
    // 仅管理员可改名
    rename(familyId, newName, operatorUid, operatorName) {
        const self = this;
        return self.findByFamilyId(familyId, operatorUid, operatorName).then(function (family) {
            if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以修改家庭名称');
            const name = String(newName || '').trim();
            if (!name) throw new Error('请填写家庭名称');
            return unwrap(familyAccess.update(family.id, { name: name }));
        });
    },
    // 管理员设置成员身份；最后一个管理员不能降级
    setRole(familyId, memberUid, role, operatorUid, operatorName) {
        const self = this;
        return self.findByFamilyId(familyId, operatorUid, operatorName).then(function (family) {
            if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以设置成员身份');
            const members = family.members.map(function (m) { return Object.assign({}, m); });
            const target = findMember(members, memberUid, memberUid);
            if (!target) throw new Error('没有找到该成员');
            const nextRole = role === 'admin' ? 'admin' : 'member';
            if (target.role === 'admin' && nextRole === 'member' && adminCount(members) <= 1) {
                throw new Error('家庭至少需要一个管理员');
            }
            target.role = nextRole;
            return unwrap(familyAccess.update(family.id, { members: members }));
        });
    },
    // 管理员移出成员；不能移出最后一个管理员
    removeMember(familyId, memberUid, operatorUid, operatorName) {
        const self = this;
        return self.findByFamilyId(familyId, operatorUid, operatorName).then(function (family) {
            if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以移出成员');
            const members = family.members.filter(function (m) {
                return !(m.uid && m.uid === memberUid);
            });
            if (members.length === family.members.length) {
                const legacy = members.find(function (m) { return !m.uid && m.name === memberUid; });
                if (!legacy) throw new Error('没有找到该成员');
                return unwrap(familyAccess.update(family.id, {
                    members: members.filter(function (m) { return m !== legacy; }),
                }));
            }
            if (adminCount(members) < 1) throw new Error('家庭至少需要一个管理员');
            return unwrap(familyAccess.update(family.id, { members: members }));
        });
    },
    // 删除家庭：仅管理员、且除自己外没有其他成员
    remove(familyId, operatorUid, operatorName) {
        const self = this;
        return self.findByFamilyId(familyId, operatorUid, operatorName).then(function (family) {
            if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以删除家庭');
            if (family.members.length > 1) throw new Error('请先将其他成员移出家庭后再删除');
            return unwrap(familyAccess.remove(family.id));
        });
    },
    // 修改本人昵称：同步更新本人所在所有家庭的成员 name（按 uid 定位）
    updateMyNickname(uid, oldName, newName) {
        const id = String(uid || '').trim();
        const before = String(oldName || '').trim();
        const name = String(newName || '').trim();
        if (!id || !name) return Promise.resolve(0);
        // 用旧昵称查本人所在家庭，兼容无 uid 的旧数据
        return this.listByMember(id, before).then(function (list) {
            const tasks = (list || []).map(function (f) {
                const members = (f.members || []).map(function (m) {
                    return (m.uid && m.uid === id) ? Object.assign({}, m, { name: name }) : m;
                });
                return unwrap(familyAccess.update(f.id, { members: members }));
            });
            return Promise.all(tasks).then(function () { return tasks.length; });
        });
    },
    isAdmin: isAdmin,
    // 审批通过时直接写入成员（内部用，仅 approve 调用）
    addMemberDirect(familyId, nickName, uid) {
        const self = this;
        return self.findByFamilyId(familyId).then(function (family) {
            const members = family.members.slice();
            const id = String(uid || '').trim();
            const exists = id
                ? members.find(function (m) { return m.uid === id; })
                : members.find(function (m) { return m.name === nickName; });
            if (exists) return family;
            const m = { name: String(nickName || '家人').trim() || '家人', role: 'member' };
            if (id) m.uid = id;
            members.push(m);
            return unwrap(familyAccess.update(family.id, { members: members }));
        });
    },
};

// ---------- 加入家庭申请（管理员审批制） ----------
const applicationAccess = createTableAccess(cloud, {
    table: 'family_applications',
    columns: ['id', 'family_id', 'applicant_uid', 'applicant_name', 'status', 'created_at', 'handled_at'],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            familyId: String(row.family_id || ''),
            applicantUid: String(row.applicant_uid || ''),
            applicantName: row.applicant_name || '',
            status: row.status || 'pending',
            createdAt: row.created_at || '',
            handledAt: row.handled_at || '',
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.familyId !== undefined) row.family_id = String(payload.familyId).trim();
        if (payload.applicantUid !== undefined) row.applicant_uid = String(payload.applicantUid).trim();
        if (payload.applicantName !== undefined) row.applicant_name = String(payload.applicantName).trim();
        if (payload.status !== undefined) row.status = String(payload.status).trim();
        if (payload.handledAt !== undefined) row.handled_at = payload.handledAt || null;
        return row;
    },
});

const applications = {
    list() {
        return applicationAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载申请失败');
            return r.data;
        });
    },
    // 管理员看本家庭的待审批申请
    listPending(familyId) {
        const id = String(familyId || '').trim();
        return this.list().then(function (list) {
            return list.filter(function (a) { return a.familyId === id && a.status === 'pending'; });
        });
    },
    // 用户看自己的申请（全部状态）
    listByApplicant(uid) {
        const id = String(uid || '').trim();
        if (!id) return Promise.resolve([]);
        return this.list().then(function (list) {
            return list.filter(function (a) { return a.applicantUid === id; });
        });
    },
    // 提交加入申请：ID+名称完全匹配；不能已经是成员、不能重复申请
    apply(familyId, familyName, nickName, uid) {
        const self = this;
        const fid = String(familyId || '').trim();
        const name = String(familyName || '').trim();
        const myUid = String(uid || '').trim();
        return families.findByFamilyId(fid).then(function (family) {
            if (family.name !== name) throw new Error('家庭名称或 ID 不匹配，请核对后重试');
            if (family.members.some(function (m) {
                return myUid ? m.uid === myUid : m.name === nickName;
            })) throw new Error('你已经是该家庭成员');
            return self.list().then(function (list) {
                const dup = list.find(function (a) {
                    return a.familyId === fid && a.status === 'pending' &&
                        (myUid ? a.applicantUid === myUid : a.applicantName === nickName);
                });
                if (dup) throw new Error('已提交申请，请等待管理员审批');
                return unwrap(applicationAccess.create({
                    familyId: fid,
                    applicantUid: myUid,
                    applicantName: String(nickName || '家人').trim() || '家人',
                    status: 'pending',
                }));
            });
        });
    },
    // 管理员审批通过：校验管理员身份 + 写入成员 + 标记申请通过
    approve(applicationId, operatorUid, operatorName) {
        const self = this;
        return self.list().then(function (list) {
            const app = list.find(function (a) { return String(a.id) === String(applicationId); });
            if (!app) throw new Error('没有找到该申请');
            if (app.status !== 'pending') throw new Error('该申请已处理');
            return families.findByFamilyId(app.familyId, operatorUid, operatorName).then(function (family) {
                if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以审批');
                return families.addMemberDirect(app.familyId, app.applicantName, app.applicantUid).then(function () {
                    return unwrap(applicationAccess.update(app.id, {
                        status: 'approved',
                        handledAt: new Date().toISOString(),
                    }));
                });
            });
        });
    },
    // 管理员拒绝
    reject(applicationId, operatorUid, operatorName) {
        const self = this;
        return self.list().then(function (list) {
            const app = list.find(function (a) { return String(a.id) === String(applicationId); });
            if (!app) throw new Error('没有找到该申请');
            if (app.status !== 'pending') throw new Error('该申请已处理');
            return families.findByFamilyId(app.familyId, operatorUid, operatorName).then(function (family) {
                if (!isAdmin(family.members, operatorUid, operatorName)) throw new Error('只有管理员可以审批');
                return unwrap(applicationAccess.update(app.id, {
                    status: 'rejected',
                    handledAt: new Date().toISOString(),
                }));
            });
        });
    },
};

// ---------- 朝花夕拾：游玩 / 探店 / 车票 ----------
// 回忆类记录最多 6 张图，车票最多 3 张；图片以 data URL 存进 jsonb 数组
function normalizeMemoImages(value, max) {
    let list = value;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return [];
    const limit = Number(max) > 0 ? Number(max) : 6;
    return list.filter(function (x) { return typeof x === 'string' && x; }).slice(0, limit);
}

const outingAccess = createTableAccess(cloud, {
    table: 'outings',
    columns: ['id', 'title', 'companions', 'location', 'content', 'visit_date', 'images', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            title: row.title || '',
            companions: row.companions || '',
            location: row.location || '',
            content: row.content || '',
            visitDate: row.visit_date || '',
            images: normalizeMemoImages(row.images, 6),
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.title !== undefined) row.title = String(payload.title || '').trim();
        if (payload.companions !== undefined) row.companions = String(payload.companions || '').trim();
        if (payload.location !== undefined) row.location = String(payload.location || '').trim();
        if (payload.content !== undefined) row.content = String(payload.content || '').trim();
        if (payload.visitDate !== undefined) row.visit_date = String(payload.visitDate || '').trim();
        if (payload.images !== undefined) row.images = normalizeMemoImages(payload.images, 6);
        familyToRow(row, payload);
        return row;
    },
});

const foodieAccess = createTableAccess(cloud, {
    table: 'foodies',
    columns: ['id', 'title', 'shop_name', 'spender', 'total_amount', 'recommended', 'visit_date', 'content', 'images', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            title: row.title || '',
            shopName: row.shop_name || '',
            spender: row.spender || '',
            totalAmount: num(row.total_amount),
            recommended: row.recommended || '',
            visitDate: row.visit_date || '',
            content: row.content || '',
            images: normalizeMemoImages(row.images, 6),
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.title !== undefined) row.title = String(payload.title || '').trim();
        if (payload.shopName !== undefined) row.shop_name = String(payload.shopName || '').trim();
        if (payload.spender !== undefined) row.spender = String(payload.spender || '').trim();
        if (payload.totalAmount !== undefined) row.total_amount = num(payload.totalAmount);
        if (payload.recommended !== undefined) row.recommended = String(payload.recommended || '').trim();
        if (payload.visitDate !== undefined) row.visit_date = String(payload.visitDate || '').trim();
        if (payload.content !== undefined) row.content = String(payload.content || '').trim();
        if (payload.images !== undefined) row.images = normalizeMemoImages(payload.images, 6);
        familyToRow(row, payload);
        return row;
    },
});

const ticketAccess = createTableAccess(cloud, {
    table: 'tickets',
    columns: ['id', 'title', 'transport', 'origin', 'destination', 'travel_date', 'content', 'images', 'created_at', FAMILY_COLUMN],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            title: row.title || '',
            transport: row.transport || '',
            origin: row.origin || '',
            destination: row.destination || '',
            travelDate: row.travel_date || '',
            content: row.content || '',
            images: normalizeMemoImages(row.images, 3),
            createdAt: row.created_at || '',
            familyId: familyFromRow(row),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.title !== undefined) row.title = String(payload.title || '').trim();
        if (payload.transport !== undefined) row.transport = String(payload.transport || '').trim();
        if (payload.origin !== undefined) row.origin = String(payload.origin || '').trim();
        if (payload.destination !== undefined) row.destination = String(payload.destination || '').trim();
        if (payload.travelDate !== undefined) row.travel_date = String(payload.travelDate || '').trim();
        if (payload.content !== undefined) row.content = String(payload.content || '').trim();
        if (payload.images !== undefined) row.images = normalizeMemoImages(payload.images, 3);
        familyToRow(row, payload);
        return row;
    },
});

function listAccess(access, errorText) {
    return access.list().then(function (r) {
        if (r.error) throw new Error(r.error.message || errorText);
        return r.data;
    });
}

const outings = {
    list() { return scopedList(outingAccess, '加载游玩记录失败'); },
    create(payload) { return scopedCreate(outingAccess, payload); },
    update(id, payload) { return unwrap(outingAccess.update(id, payload)); },
    remove(id) { return unwrap(outingAccess.remove(id)); },
};

const foodies = {
    list() { return scopedList(foodieAccess, '加载探店记录失败'); },
    create(payload) { return scopedCreate(foodieAccess, payload); },
    update(id, payload) { return unwrap(foodieAccess.update(id, payload)); },
    remove(id) { return unwrap(foodieAccess.remove(id)); },
};

const tickets = {
    list() { return scopedList(ticketAccess, '加载车票记录失败'); },
    create(payload) { return scopedCreate(ticketAccess, payload); },
    update(id, payload) { return unwrap(ticketAccess.update(id, payload)); },
    remove(id) { return unwrap(ticketAccess.remove(id)); },
};

module.exports = {
    cloud, categories, materials, dishes, orders, feedbacks, comments, outingComments, families, applications,
    outings, foodies, tickets, MATERIAL_TYPES,
    setCurrentFamilyId, getCurrentFamilyId, requireFamily, refreshFamilyContext, switchFamily,
};
