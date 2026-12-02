const { outings, foodies, tickets } = require('../../../utils/store');
const memo = require('../../../utils/memo-common');

Page(Object.assign({}, memo.carouselMethods, {
    data: {
        viewState: 'loading',
        errorMsg: '',
        totalCount: 0,
        days: [],
        showDetail: false,
        detailItem: null,
        detailImages: [],
        detailImageIndex: 0,
        detailCurrentImage: '',
        modalHeight: 560,
        toast: '',
    },

    onLoad() {
        let windowHeight = 667;
        try {
            const info = wx.getSystemInfoSync();
            if (info && info.windowHeight) windowHeight = info.windowHeight;
        } catch (e) {}
        this.setData({ modalHeight: Math.min(windowHeight - 40, Math.round(windowHeight * 0.86)) });
        this.loadData();
    },

    onShow() {
        // 从新增页返回后刷新汇总
        if (this.data.viewState === 'ready') this.loadData();
    },

    onUnload() {
        this.stopCarousel();
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    notify(message) {
        const self = this;
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.setData({ toast: message });
        this._toastTimer = setTimeout(function () {
            self.setData({ toast: '' });
            self._toastTimer = null;
        }, 2200);
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([outings.list(), foodies.list(), tickets.list()])
            .then(function (results) {
                const all = [];
                (results[0] || []).forEach(function (item) {
                    all.push(Object.assign({}, item, {
                        kind: 'outing', kindName: '游玩',
                        date: item.visitDate || '',
                        title: item.title || item.location || '一次游玩',
                        sub: item.companions ? '同行：' + item.companions : '',
                        amountText: '',
                    }));
                });
                (results[1] || []).forEach(function (item) {
                    all.push(Object.assign({}, item, {
                        kind: 'foodie', kindName: '探店',
                        date: item.visitDate || '',
                        title: item.title || item.shopName || '一次探店',
                        sub: item.recommended ? '推荐：' + item.recommended : '',
                        amountText: '¥' + Number(item.totalAmount || 0).toFixed(2),
                    }));
                });
                (results[2] || []).forEach(function (item) {
                    all.push(Object.assign({}, item, {
                        kind: 'ticket', kindName: '车票',
                        date: item.travelDate || '',
                        title: item.title || ((item.origin || '') + ' → ' + (item.destination || '')),
                        sub: item.transport || '',
                        amountText: '',
                    }));
                });

                // 按日期分组，日期倒序；同一天内按创建时间倒序
                const byDate = {};
                all.forEach(function (item) {
                    const key = item.date || '未填日期';
                    if (!byDate[key]) byDate[key] = [];
                    byDate[key].push(item);
                });
                const keys = Object.keys(byDate).sort(function (a, b) {
                    if (a === '未填日期') return 1;
                    if (b === '未填日期') return -1;
                    return a > b ? -1 : (a < b ? 1 : 0);
                });
                const days = keys.map(function (key) {
                    const items = byDate[key].sort(function (a, b) {
                        const ta = new Date(a.createdAt).getTime();
                        const tb = new Date(b.createdAt).getTime();
                        return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
                    });
                    return { key: key, label: self.dayLabel(key), count: items.length, items: items };
                });

                self.setData({ days: days, totalCount: all.length, viewState: 'ready' });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    dayLabel(key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
        const parts = key.split('-');
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        return key + ' ' + weekdays[d.getDay()];
    },

    openDetail(event) {
        const id = event.currentTarget.dataset.id;
        const kind = event.currentTarget.dataset.kind;
        let item = null;
        for (let i = 0; i < this.data.days.length && !item; i++) {
            item = this.data.days[i].items.find(function (x) {
                return String(x.id) === String(id) && x.kind === kind;
            });
        }
        if (!item) return;
        this.setData({ showDetail: true, detailItem: item });
        this.openCarousel(item.images || []);
    },

    closeDetail() {
        this.stopCarousel();
        this.setData({ showDetail: false });
    },

    goModule(event) {
        const url = event.currentTarget.dataset.url;
        if (url) wx.navigateTo({ url: url });
    },

    noop() {},
}));
