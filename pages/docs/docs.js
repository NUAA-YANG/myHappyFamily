Page({
    // 转发给朋友：统一分享小程序名片，别人点开先进首页
    onShareAppMessage() {
        return {
            title: '我的欢乐小家庭 - 家人一起点菜',
            path: '/pages/home/home',
            imageUrl: '/assets/share-cover.jpg',
        };
    },

    data: {},
    noop() {},
});
