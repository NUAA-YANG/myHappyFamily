const logoImage = require('../../utils/logo-image');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

Page({
    data: {
        dateText: '',
        timeText: '',
        primary: {
            id: 'xiange',
            name: '贤哥江西小炒',
            desc: '家用点餐小程序',
            icon: logoImage,
            url: '/pages/index/index',
        },
        secondary: {
            id: 'memo',
            name: '朝花夕拾',
            desc: '收藏家里的每一段时光',
            glyph: '✦',
            url: '/pages/memo/memo',
        },
        others: [
            { id: 'todo', name: '家庭待办', desc: '敬请期待', icon: '', url: '', emoji: '✎' },
            { id: 'bill', name: '家庭账本', desc: '敬请期待', icon: '', url: '', emoji: '◇' },
            { id: 'album', name: '家庭相册', desc: '敬请期待', icon: '', url: '', emoji: '◎' },
        ],
        tip: '',
    },

    onLoad() {
        this._tipTimer = null;
        this.refreshClock();
    },

    onShow() {
        this.refreshClock();
    },

    onUnload() {
        if (this._tipTimer) {
            clearTimeout(this._tipTimer);
            this._tipTimer = null;
        }
    },

    refreshClock() {
        const now = new Date();
        this.setData({
            dateText: (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + weekdays[now.getDay()],
            timeText: pad(now.getHours()) + ':' + pad(now.getMinutes()),
        });
    },

    openApp(event) {
        const ds = event.currentTarget.dataset;
        const url = ds.url;
        if (!url) {
            this.showTip('该应用即将上线');
            return;
        }
        wx.navigateTo({ url: url });
    },

    showTip(message) {
        const self = this;
        if (this._tipTimer) clearTimeout(this._tipTimer);
        this.setData({ tip: message });
        this._tipTimer = setTimeout(function () {
            self.setData({ tip: '' });
            self._tipTimer = null;
        }, 2200);
    },
});
