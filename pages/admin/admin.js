const { orders } = require('../../utils/store');
const orderUnread = require('../../utils/order-unread');

Page({
    data: {
        unreadOrders: 0,
    },

    onShow() {
        this.refreshUnread();
    },

    refreshUnread() {
        const self = this;
        orders.list()
            .then(function (list) {
                self.setData({ unreadOrders: orderUnread.countUnread(list) });
            })
            .catch(function () {
                self.setData({ unreadOrders: 0 });
            });
    },

    goTo(event) {
        wx.navigateTo({ url: event.currentTarget.dataset.url });
    },

    goHome() {
        wx.navigateBack({ delta: 1 });
    },
});
