const logoImage = require('../../utils/logo-image');

Page({
    data: {
        logoUrl: logoImage,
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
