const { orders, dishes } = require('../../utils/store');
const orderUnread = require('../../utils/order-unread');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function dayLabel(key) {
    const parts = String(key).split('-');
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(d.getTime())) return String(key);
    return key + ' ' + weekdays[d.getDay()];
}

function formatTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function formatDate(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        tab: 'summary',
        allOrders: [],
        todayOrders: [],
        historyOrders: [],
        // 历史订单按天汇总：一天一条，点击后再下钻到当日订单与点菜详情
        historyDays: [],
        historyOrderCount: 0,
        activeHistoryDay: '',
        activeDayOrders: [],
        activeHistoryOrder: null,
        summaryLines: [],
        materialSummaryLines: [],
        todayOrderCount: 0,
        pendingOrderCount: 0,
        todayTotalCount: 0,
        todayTotalIncome: '0.00',
        showHistory: false,
        clearing: false,
        busyKey: '',
        // 预览器不支持 wx.setClipboardData 时用页面内文本面板兜底
        showClipboard: false,
        clipboardTitle: '',
        clipboardText: '',
        localToast: '',
        // 删除确认弹层（页面内，预览器可用）
        showConfirm: false,
        confirmTitle: '',
        confirmContent: '',
        confirmBusy: false,
    },

    onLoad() {
        this.loadData();
    },

    onUnload() {
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([orders.list(), dishes.list()])
            .then(function (results) {
                const list = results[0];
                const dishList = results[1] || [];
                // 订单行未存材料，按菜品 id 回查当前菜品材料；旧订单也能统计
                const dishMaterialMap = {};
                dishList.forEach(function (d) {
                    dishMaterialMap[String(d.id)] = d.materials || '';
                });
                // 进入订单页即视为已读，返回管理后台时角标清零
                orderUnread.markSeen(list);
                const today = dayKey(new Date());
                const todayOrders = [];
                const historyOrders = [];

                list.forEach(function (o) {
                    const created = o.createdAt ? dayKey(new Date(o.createdAt)) : '';
                    const completedMap = {};
                    const completed = Array.isArray(o.completedItems) ? o.completedItems : [];
                    completed.forEach(function (index) {
                        const n = Number(index);
                        if (Number.isFinite(n) && n >= 0) completedMap[String(n)] = true;
                    });
                    const items = (Array.isArray(o.items) ? o.items : []).map(function (line, index) {
                        return Object.assign({}, line, {
                            lineIndex: index,
                            done: !!completedMap[String(index)],
                        });
                    });
                    const itemCount = items.reduce(function (s, i) { return s + (Number(i.quantity) || 0); }, 0);
                    const pendingCount = items.reduce(function (s, i) {
                        return s + (i.done ? 0 : (Number(i.quantity) || 0));
                    }, 0);
                    const allDone = items.length > 0 && items.every(function (i) { return i.done; });
                    const formatted = Object.assign({}, o, {
                        items: items,
                        timeText: formatTime(o.createdAt),
                        dateText: formatDate(o.createdAt),
                        itemCount: itemCount,
                        pendingCount: pendingCount,
                        allDone: allDone,
                    });
                    if (created === today) {
                        todayOrders.push(formatted);
                    } else {
                        historyOrders.push(formatted);
                    }
                });

                // 历史订单按天汇总：一天一条，统计当天订单笔数与当日总收入
                const dayMap = {};
                historyOrders.forEach(function (o) {
                    if (!o.createdAt) return;
                    const key = dayKey(new Date(o.createdAt));
                    if (!dayMap[key]) {
                        dayMap[key] = { key: key, orderCount: 0, incomeRaw: 0, orders: [] };
                    }
                    const group = dayMap[key];
                    group.orderCount += 1;
                    group.orders.push(o);
                    const total = Number(o.total);
                    if (Number.isFinite(total)) group.incomeRaw += total;
                });
                const historyDays = Object.keys(dayMap).sort().reverse().map(function (key) {
                    const group = dayMap[key];
                    // 当天订单按创建时间倒序，便于先看最近的订单
                    group.orders.sort(function (a, b) {
                        const ta = new Date(a.createdAt).getTime();
                        const tb = new Date(b.createdAt).getTime();
                        return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
                    });
                    return {
                        key: key,
                        dateText: dayLabel(key),
                        orderCount: group.orderCount,
                        totalIncome: (Math.round(group.incomeRaw * 100) / 100).toFixed(2),
                        orders: group.orders,
                    };
                });

                // 标题里的单数按实际分到各天的订单统计，避免无日期订单造成数量不一致
                const historyOrderCount = historyDays.reduce(function (s, d) { return s + d.orderCount; }, 0);

                // 今日待做清单：只统计未完成的菜品行，数量为 0 的行不会进入汇总
                const summaryMap = {};
                todayOrders.forEach(function (o) {
                    o.items.forEach(function (line) {
                        if (line.done) return;
                        const qty = Number(line.quantity) || 0;
                        if (qty <= 0) return;
                        const key = line.dishId;
                        if (!summaryMap[key]) {
                            summaryMap[key] = { dishId: key, name: line.name, unit: line.unit || '份', quantity: 0 };
                        }
                        summaryMap[key].quantity += qty;
                    });
                });
                const summaryLines = Object.keys(summaryMap).map(function (k) { return summaryMap[k]; });

                // 材料汇总：按今日待做菜品行统计所需材料，同一材料累加份数（x3 表示需要 3 份）
                const materialMap = {};
                todayOrders.forEach(function (o) {
                    o.items.forEach(function (line) {
                        if (line.done) return;
                        const qty = Number(line.quantity) || 0;
                        if (qty <= 0) return;
                        const raw = line.materials || dishMaterialMap[String(line.dishId)] || '';
                        const names = String(raw)
                            .split(/[,，、;；\n]+/)
                            .map(function (s) { return s.trim(); })
                            .filter(function (s) { return !!s; });
                        const seen = {};
                        names.forEach(function (name) {
                            if (seen[name]) return;
                            seen[name] = true;
                            if (!materialMap[name]) materialMap[name] = { name: name, quantity: 0 };
                            materialMap[name].quantity += qty;
                        });
                    });
                });
                const materialSummaryLines = Object.keys(materialMap).map(function (k) { return materialMap[k]; });

                const todayTotalCount = todayOrders.reduce(function (s, o) {
                    return s + o.items.reduce(function (a, i) {
                        return a + (i.done ? 0 : (Number(i.quantity) || 0));
                    }, 0);
                }, 0);
                const pendingOrderCount = todayOrders.filter(function (o) { return o.pendingCount > 0; }).length;
                // 今日总收入按订单合计汇总，保留两位小数，不受完成状态影响
                const incomeRaw = todayOrders.reduce(function (s, o) {
                    const total = Number(o.total);
                    return s + (Number.isFinite(total) ? total : 0);
                }, 0);
                const todayTotalIncome = Math.round(incomeRaw * 100) / 100;

                self.setData({
                    allOrders: list,
                    todayOrders: todayOrders,
                    historyOrders: historyOrders,
                    historyDays: historyDays,
                    historyOrderCount: historyOrderCount,
                    activeHistoryDay: '',
                    activeDayOrders: [],
                    activeHistoryOrder: null,
                    summaryLines: summaryLines,
                    materialSummaryLines: materialSummaryLines,
                    todayOrderCount: todayOrders.length,
                    pendingOrderCount: pendingOrderCount,
                    todayTotalCount: todayTotalCount,
                    todayTotalIncome: todayTotalIncome.toFixed(2),
                    viewState: 'ready',
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    switchTab(event) {
        this.setData({ tab: event.currentTarget.dataset.tab });
    },

    toggleHistory() {
        const show = !this.data.showHistory;
        this.setData({
            showHistory: show,
            activeHistoryDay: '',
            activeDayOrders: [],
            activeHistoryOrder: null,
        });
    },

    askDelete(event) {
        const ds = event.currentTarget.dataset;
        const scope = ds.scope;
        const day = ds.day || '';
        const id = ds.id === undefined ? null : Number(ds.id);
        let title = '确认删除';
        let content = '';
        if (scope === 'today') {
            title = '删除当日订单';
            content = '确定删除这一单吗？删除后不可恢复。';
        } else if (scope === 'day') {
            title = '删除当天订单';
            content = '确定删除 ' + day + ' 的全部点单记录吗？删除后不可恢复。';
        } else if (scope === 'allHistory') {
            title = '清空历史订单';
            content = '确定清空全部历史点单记录吗？当日订单会保留，删除后不可恢复。';
        } else {
            title = '删除历史订单';
            content = '确定删除这一单吗？删除后不可恢复。';
        }
        this._pendingDelete = { scope: scope, id: id, day: day };
        this.setData({
            showConfirm: true,
            confirmTitle: title,
            confirmContent: content,
            confirmBusy: false,
        });
    },

    closeConfirm() {
        if (this.data.confirmBusy) return;
        this._pendingDelete = null;
        this.setData({ showConfirm: false });
    },

    confirmDelete() {
        const self = this;
        const pending = self._pendingDelete;
        if (!pending || self.data.confirmBusy) return;
        self.setData({ confirmBusy: true });
        let task;
        if (pending.scope === 'today' || pending.scope === 'history') {
            task = orders.remove(pending.id);
        } else if (pending.scope === 'day') {
            const group = (self.data.historyDays || []).find(function (d) { return d.key === pending.day; });
            task = orders.removeMany(group ? group.orders.map(function (o) { return o.id; }) : []);
        } else {
            const todayIds = (self.data.todayOrders || []).map(function (o) { return o.id; });
            const ids = (self.data.historyOrders || []).map(function (o) { return o.id; }).filter(function (id) {
                return todayIds.indexOf(id) < 0;
            });
            task = orders.removeMany(ids);
        }
        task.then(function () {
            self._pendingDelete = null;
            self.setData({ showConfirm: false, confirmBusy: false });
            self.notify('删除成功');
            self.loadData();
        }).catch(function (err) {
            self.setData({ confirmBusy: false });
            self.notify((err && err.message) || '删除失败，请稍后重试');
        });
    },

    // 第一层：点击某一天的汇总，进入当天订单列表
    openHistoryDay(event) {
        const key = event.currentTarget.dataset.key;
        const days = this.data.historyDays || [];
        let target = null;
        for (let i = 0; i < days.length; i++) {
            if (days[i].key === key) {
                target = days[i];
                break;
            }
        }
        if (!target) return;
        this.setData({
            activeHistoryDay: key,
            activeDayOrders: target.orders || [],
            activeHistoryOrder: null,
        });
    },

    // 第二层：点击当天某笔订单，进入点菜详情
    openHistoryOrder(event) {
        const id = Number(event.currentTarget.dataset.orderId);
        const list = this.data.activeDayOrders || [];
        let target = null;
        for (let i = 0; i < list.length; i++) {
            if (list[i].id === id) {
                target = list[i];
                break;
            }
        }
        if (!target) return;
        this.setData({ activeHistoryOrder: target });
    },

    // 第三层返回：回到当天的订单列表 / 回到按天汇总
    backToHistoryOrders() {
        this.setData({ activeHistoryOrder: null });
    },

    backToHistoryDays() {
        this.setData({
            activeHistoryDay: '',
            activeDayOrders: [],
            activeHistoryOrder: null,
        });
    },

    completedIndexes(order) {
        return (order.items || []).reduce(function (arr, line, index) {
            if (line.done) arr.push(index);
            return arr;
        }, []);
    },

    saveCompleted(order, completed, key) {
        const self = this;
        if (self.data.busyKey) return;
        self.setData({ busyKey: key });
        orders.setCompleted(order.id, completed)
            .then(function () {
                self.setData({ busyKey: '' });
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ busyKey: '' });
                self.notify((err && err.message) || '保存失败');
            });
    },

    completeLine(event) {
        const orderId = Number(event.currentTarget.dataset.orderId);
        const index = Number(event.currentTarget.dataset.lineIndex);
        const order = this.data.todayOrders.find(function (o) { return o.id === orderId; });
        if (!order || !order.items[index] || order.items[index].done) return;
        const completed = this.completedIndexes(order);
        completed.push(index);
        this.saveCompleted(order, completed, orderId + ':' + index);
    },

    completeOrder(event) {
        const orderId = Number(event.currentTarget.dataset.orderId);
        const order = this.data.todayOrders.find(function (o) { return o.id === orderId; });
        if (!order || order.allDone) return;
        const completed = order.items.map(function (line, index) { return index; });
        this.saveCompleted(order, completed, orderId + ':all');
    },

    // 页面内轻提示，不依赖 wx.showToast（预览器可能未实现）
    notify(message) {
        const self = this;
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.setData({ localToast: message });
        this._toastTimer = setTimeout(function () {
            self.setData({ localToast: '' });
            self._toastTimer = null;
        }, 2500);
    },

    noop() {},

    closeClipboard() {
        this.setData({ showClipboard: false });
    },

    // 统一复制：真机走原生剪贴板；预览器不支持时展示文本供长按复制
    copyText(title, text, tip) {
        if (typeof wx.setClipboardData === 'function') {
            try {
                const self = this;
                wx.setClipboardData({
                    data: text,
                    success() {
                        self.notify(tip);
                    },
                    fail() {
                        self.setData({ clipboardTitle: title, clipboardText: text, showClipboard: true });
                    },
                });
                return;
            } catch (e) {
                // 继续走页面内兜底
            }
        }
        this.setData({ clipboardTitle: title, clipboardText: text, showClipboard: true });
    },

    copySummary() {
        const lines = this.data.summaryLines.map(function (l) {
            return l.name + ' ×' + l.quantity + l.unit;
        });
        this.copyText('今日菜品清单', '今日菜品清单\n' + lines.join('\n'), '已复制清单');
    },

    copyMaterials() {
        const lines = this.data.materialSummaryLines.map(function (l) {
            return l.name + ' x' + l.quantity;
        });
        this.copyText('今日材料汇总', '今日材料汇总\n' + lines.join('\n'), '已复制菜品材料');
    },
});
