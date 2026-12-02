const { orders } = require('../../utils/store');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function shiftDays(date, days) {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
}

function isDateText(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        loading: false,
        mode: 'day',
        activeQuick: 'today',
        quickOptions: [
            { key: 'today', label: '今日' },
            { key: 'week', label: '一周' },
            { key: 'month', label: '一月' },
            { key: 'halfYear', label: '半年' },
            { key: 'year', label: '一年' },
        ],
        dayDate: '',
        startDate: '',
        endDate: '',
        rangeLabel: '今日汇总',
        statLines: [],
        statOrderCount: 0,
        statTotalCount: 0,
    },

    onLoad() {
        const today = dayKey(new Date());
        this.setData({
            dayDate: today,
            startDate: today,
            endDate: today,
        }, this.loadStats.bind(this));
    },

    applyQuick(event) {
        const key = event.currentTarget.dataset.key;
        const now = new Date();
        const today = dayKey(now);
        let mode = 'day';
        let start = today;
        let end = today;

        if (key === 'week') {
            start = dayKey(shiftDays(now, -6));
            mode = 'range';
        } else if (key === 'month') {
            start = dayKey(shiftDays(now, -29));
            mode = 'range';
        } else if (key === 'halfYear') {
            start = dayKey(shiftDays(now, -179));
            mode = 'range';
        } else if (key === 'year') {
            start = dayKey(shiftDays(now, -364));
            mode = 'range';
        }

        this.setData({
            mode: mode,
            activeQuick: key,
            dayDate: today,
            startDate: start,
            endDate: end,
            errorMsg: '',
        }, this.loadStats.bind(this));
    },

    switchMode(event) {
        this.setData({
            mode: event.currentTarget.dataset.mode,
            activeQuick: 'custom',
            errorMsg: '',
        });
    },

    onDayInput(event) {
        this.setData({ dayDate: event.detail.value, activeQuick: 'custom', errorMsg: '' });
    },

    onStartInput(event) {
        this.setData({ startDate: event.detail.value, activeQuick: 'custom', errorMsg: '' });
    },

    onEndInput(event) {
        this.setData({ endDate: event.detail.value, activeQuick: 'custom', errorMsg: '' });
    },

    runQuery() {
        const data = this.data;
        const start = data.mode === 'day' ? data.dayDate : data.startDate;
        const end = data.mode === 'day' ? data.dayDate : data.endDate;
        if (!isDateText(start) || !isDateText(end)) {
            this.setData({ errorMsg: '请输入 YYYY-MM-DD 格式的日期' });
            return;
        }
        if (start > end) {
            this.setData({ errorMsg: '开始日期不能晚于结束日期' });
            return;
        }
        this.loadStats();
    },

    loadStats() {
        const self = this;
        const data = self.data;
        const start = data.mode === 'day' ? data.dayDate : data.startDate;
        const end = data.mode === 'day' ? data.dayDate : data.endDate;
        self.setData({ loading: true, errorMsg: '' });

        orders.list()
            .then(function (list) {
                const countMap = {};
                let statOrderCount = 0;
                let statTotalCount = 0;

                list.forEach(function (o) {
                    const created = o.createdAt ? dayKey(new Date(o.createdAt)) : '';
                    if (!created || created < start || created > end) return;
                    statOrderCount++;
                    (Array.isArray(o.items) ? o.items : []).forEach(function (line) {
                        const qty = Number(line.quantity) || 0;
                        if (qty <= 0) return;
                        const key = String(line.dishId || line.name || 'unknown');
                        if (!countMap[key]) {
                            countMap[key] = {
                                dishId: key,
                                name: line.name || '未命名菜品',
                                unit: line.unit || '份',
                                quantity: 0,
                            };
                        }
                        countMap[key].quantity += qty;
                        statTotalCount += qty;
                    });
                });

                const statLines = Object.keys(countMap)
                    .map(function (k) { return countMap[k]; })
                    .sort(function (a, b) {
                        if (b.quantity !== a.quantity) return b.quantity - a.quantity;
                        return a.name.localeCompare(b.name);
                    });
                const rangeLabel = start === end ? start + ' 汇总' : start + ' 至 ' + end + ' 汇总';

                self.setData({
                    viewState: 'ready',
                    loading: false,
                    statLines: statLines,
                    statOrderCount: statOrderCount,
                    statTotalCount: statTotalCount,
                    rangeLabel: rangeLabel,
                });
            })
            .catch(function (err) {
                self.setData({
                    viewState: 'error',
                    loading: false,
                    errorMsg: (err && err.message) || '加载失败',
                });
            });
    },
});
