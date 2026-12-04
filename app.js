const { refreshFamilyContext } = require('./utils/store');

App({
    globalData: {
        appName: '我的欢乐小家庭',
    },

    onLaunch() {
        refreshFamilyContext();
    },

    onShow() {
        // 从后台切回时刷新，保证新建/加入家庭后数据可见
        refreshFamilyContext();
    },
});
