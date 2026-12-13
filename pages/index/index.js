const { refreshFamilyContext, getCurrentFamilyId } = require('../../utils/store');

Page({
    onShow() {
        // 进入模块页时先解析家庭上下文，保证门禁判断准确
        refreshFamilyContext();
    },

    // 转发给朋友：统一分享小程序名片，别人点开先进首页
    onShareAppMessage() {
        return {
            title: '我的欢乐小家庭 - 家人一起点菜',
            path: '/pages/home/home',
            imageUrl: '/assets/share-cover.jpg',
        };
    },

    data: {
        logoGlyph: '❖',
    },

    // 家庭门禁：进入二级功能前必须有家庭
    goWithFamily(url) {
        const self = this;
        const open = function () {
            wx.navigateTo({ url: url });
        };
        if (getCurrentFamilyId()) {
            open();
            return;
        }
        // 缓存里没有，强制解析一次再判断
        refreshFamilyContext().then(function () {
            if (getCurrentFamilyId()) {
                open();
            } else {
                wx.showModal({
                    title: '还没有家庭',
                    content: '请先创建或加入家庭，再使用家味小厨',
                    confirmText: '去创建',
                    cancelText: '知道了',
                    success: function (res) {
                        if (res.confirm) wx.navigateTo({ url: '/pages/family/family' });
                    },
                });
            }
        });
    },

    goTo(event) {
        const ds = event.currentTarget.dataset;
        if (ds.url) {
            this.goWithFamily(ds.url);
            return;
        }
        if (ds.role === 'customer') {
            this.goWithFamily('/pages/customer/customer');
        } else if (ds.role === 'admin') {
            this.goWithFamily('/pages/admin/admin');
        }
    },
});
