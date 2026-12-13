Page({
    goTo(event) {
        wx.navigateTo({ url: event.currentTarget.dataset.url });
    },

    goHome() {
        wx.navigateBack({ delta: 1 });
    },
});
