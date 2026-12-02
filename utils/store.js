const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');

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
    columns: ['id', 'name', 'sort_order'],
    orderBy: { column: 'sort_order', ascending: true },
    fromRow(row) {
        return { id: row.id, name: row.name, sortOrder: num(row.sort_order) };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.sortOrder !== undefined) row.sort_order = num(payload.sortOrder);
        return row;
    },
});

const categories = {
    list() {
        return categoryAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载类别失败');
            return r.data;
        });
    },
    create(name, sortOrder) {
        return unwrap(categoryAccess.create({ name: name, sortOrder: sortOrder }));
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
    columns: ['id', 'name', 'type', 'sort_order'],
    orderBy: { column: 'sort_order', ascending: true },
    fromRow(row) {
        return {
            id: row.id,
            name: row.name,
            type: normalizeMaterialType(row.type),
            sortOrder: num(row.sort_order),
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.type !== undefined) row.type = normalizeMaterialType(payload.type);
        if (payload.sortOrder !== undefined) row.sort_order = num(payload.sortOrder);
        return row;
    },
});

const materials = {
    list() {
        return materialAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载材料失败');
            return r.data;
        });
    },
    create(name, sortOrder, type) {
        return unwrap(materialAccess.create({ name: name, sortOrder: sortOrder, type: type }));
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
    columns: ['id', 'name', 'category_id', 'price', 'image_url', 'unit', 'description', 'images', 'materials'],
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
        return row;
    },
});

const dishes = {
    list() {
        return dishAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载菜品失败');
            return r.data;
        });
    },
    create(payload) {
        return unwrap(dishAccess.create(payload));
    },
    update(id, patch) {
        return unwrap(dishAccess.update(id, patch));
    },
    remove(id) {
        return unwrap(dishAccess.remove(id));
    },
    search(keyword) {
        const kw = String(keyword || '').trim();
        return cloud.database.from('dishes')
            .select('id, name, category_id, price, image_url, unit, description, images, materials')
            .ilike('name', '%' + kw + '%')
            .order('id', { ascending: false })
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '搜索失败');
                return (r.data || []).map(function (row) {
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
    columns: ['id', 'customer_name', 'note', 'total', 'items', 'completed_items', 'created_at'],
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
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.customerName !== undefined) row.customer_name = String(payload.customerName).trim();
        if (payload.note !== undefined) row.note = payload.note ? String(payload.note).trim() : null;
        if (payload.total !== undefined) row.total = num(payload.total);
        if (payload.items !== undefined) row.items = payload.items;
        if (payload.completedItems !== undefined) row.completed_items = normalizeCompleted(payload.completedItems);
        return row;
    },
});

const orders = {
    list() {
        return orderAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载订单失败');
            return r.data;
        });
    },
    create(payload) {
        return unwrap(orderAccess.create(payload));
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
        if (list.length === 0) return Promise.resolve(0);
        return cloud.database.from('orders').delete().in('id', list).select('id')
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '删除失败');
                return (r.data || []).length;
            });
    },
    // 清空当日订单：先取当天记录 id，再按 id 精确删除，避免误删历史
    clearToday() {
        const now = new Date();
        const localMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const dayStart = localMidnight.toISOString();
        return cloud.database.from('orders')
            .select('id')
            .gte('created_at', dayStart)
            .then(function (r) {
                if (r.error) throw new Error(r.error.message || '查询当日订单失败');
                const ids = (r.data || []).map(function (x) { return x.id; });
                if (ids.length === 0) return 0;
                return cloud.database.from('orders').delete().in('id', ids).select('id')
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
    columns: ['id', 'name', 'content', 'created_at', 'is_read'],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            name: row.name || '',
            content: row.content || '',
            createdAt: row.created_at || '',
            isRead: row.is_read === true || row.is_read === 'true',
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.content !== undefined) row.content = String(payload.content).trim();
        if (payload.isRead !== undefined) row.is_read = !!payload.isRead;
        return row;
    },
});

const feedbacks = {
    list() {
        return feedbackAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载反馈失败');
            return r.data;
        });
    },
    create(payload) {
        return unwrap(feedbackAccess.create(payload));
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
    columns: ['id', 'order_id', 'name', 'content', 'images', 'created_at'],
    orderBy: { column: 'id', ascending: false },
    fromRow(row) {
        return {
            id: row.id,
            orderId: num(row.order_id),
            name: row.name || '',
            content: row.content || '',
            images: normalizeImages(row.images),
            createdAt: row.created_at || '',
        };
    },
    toRow(payload) {
        const row = {};
        if (payload.orderId !== undefined) row.order_id = num(payload.orderId);
        if (payload.name !== undefined) row.name = String(payload.name).trim();
        if (payload.content !== undefined) row.content = String(payload.content).trim();
        if (payload.images !== undefined) row.images = normalizeImages(payload.images);
        return row;
    },
});

const comments = {
    list() {
        return commentAccess.list().then(function (r) {
            if (r.error) throw new Error(r.error.message || '加载评论失败');
            return r.data;
        });
    },
    create(payload) {
        return unwrap(commentAccess.create(payload));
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
    columns: ['id', 'title', 'companions', 'location', 'content', 'visit_date', 'images', 'created_at'],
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
        return row;
    },
});

const foodieAccess = createTableAccess(cloud, {
    table: 'foodies',
    columns: ['id', 'title', 'shop_name', 'spender', 'total_amount', 'recommended', 'visit_date', 'content', 'images', 'created_at'],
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
        return row;
    },
});

const ticketAccess = createTableAccess(cloud, {
    table: 'tickets',
    columns: ['id', 'title', 'transport', 'origin', 'destination', 'travel_date', 'content', 'images', 'created_at'],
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
    list() { return listAccess(outingAccess, '加载游玩记录失败'); },
    create(payload) { return unwrap(outingAccess.create(payload)); },
    update(id, payload) { return unwrap(outingAccess.update(id, payload)); },
    remove(id) { return unwrap(outingAccess.remove(id)); },
};

const foodies = {
    list() { return listAccess(foodieAccess, '加载探店记录失败'); },
    create(payload) { return unwrap(foodieAccess.create(payload)); },
    update(id, payload) { return unwrap(foodieAccess.update(id, payload)); },
    remove(id) { return unwrap(foodieAccess.remove(id)); },
};

const tickets = {
    list() { return listAccess(ticketAccess, '加载车票记录失败'); },
    create(payload) { return unwrap(ticketAccess.create(payload)); },
    update(id, payload) { return unwrap(ticketAccess.update(id, payload)); },
    remove(id) { return unwrap(ticketAccess.remove(id)); },
};

module.exports = {
    cloud, categories, materials, dishes, orders, feedbacks, comments,
    outings, foodies, tickets, MATERIAL_TYPES,
};
