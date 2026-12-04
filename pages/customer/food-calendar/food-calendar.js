const { orders } = require('../../../utils/store');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

Page({
    data: {
        weekdays: ['一', '二', '三', '四', '五', '六', '日'],
        monthLabel: '',
        calendarCells: [],
        orderDayCount: 0,
    },

    onLoad() {
        const now = new Date();
        this._viewYear = now.getFullYear();
        this._viewMonth = now.getMonth();
        this._marked = {};
        this.loadCalendar();
    },

    onShow() {
        // 从历史点单返回后重新读取订单，保持日期标记最新
        this.loadCalendar();
    },

    loadCalendar() {
        const self = this;
        orders.list()
            .then(function (list) {
                const marked = {};
                list.forEach(function (o) {
                    if (!o.createdAt) return;
                    const d = new Date(o.createdAt);
                    if (!isNaN(d.getTime())) marked[dayKey(d)] = true;
                });
                self._marked = marked;
                self.buildCalendar();
            })
            .catch(function () {
                self._marked = {};
                self.buildCalendar();
            });
    },

    buildCalendar() {
        const year = this._viewYear;
        const month = this._viewMonth;
        const todayKey = dayKey(new Date());
        const firstWeekday = new Date(year, month, 1).getDay();
        // 周一为一周起点：周日(0)排到最后
        const offset = firstWeekday === 0 ? 6 : firstWeekday - 1;
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = [];
        let i;
        for (i = 0; i < offset; i++) cells.push({ empty: true, key: 'e' + i });
        for (i = 1; i <= daysInMonth; i++) {
            const key = year + '-' + pad(month + 1) + '-' + pad(i);
            cells.push({
                empty: false,
                day: i,
                key: key,
                hasOrder: !!this._marked[key],
                isToday: key === todayKey,
            });
        }
        const prefix = year + '-' + pad(month + 1) + '-';
        let orderDayCount = 0;
        Object.keys(this._marked).forEach(function (k) {
            if (k.indexOf(prefix) === 0) orderDayCount += 1;
        });
        this.setData({
            monthLabel: year + '年' + (month + 1) + '月',
            calendarCells: cells,
            orderDayCount: orderDayCount,
        });
    },

    prevMonth() {
        this._viewMonth -= 1;
        if (this._viewMonth < 0) {
            this._viewMonth = 11;
            this._viewYear -= 1;
        }
        this.buildCalendar();
    },

    nextMonth() {
        this._viewMonth += 1;
        if (this._viewMonth > 11) {
            this._viewMonth = 0;
            this._viewYear += 1;
        }
        this.buildCalendar();
    },

    openDay(event) {
        const key = event.currentTarget.dataset.key;
        if (!key || !this._marked[key]) return;
        wx.navigateTo({ url: '/pages/customer/order-history/order-history?date=' + key });
    },
});
