Page({
    onShareAppMessage() {
        return {
            title: '家味小厨 - 家人一起点菜',
            path: '/pages/home/home',
        };
    },

    data: {
        logoGlyph: '❖',
    },

    goTo(event) {
        const ds = event.currentTarget.dataset;
        if (ds.url) {
            wx.navigateTo({ url: ds.url });
            return;
        }
        if (ds.role === 'customer') {
            wx.navigateTo({ url: '/pages/customer/customer' });
        } else if (ds.role === 'admin') {
            wx.navigateTo({ url: '/pages/admin/admin' });
        }
    },
});
