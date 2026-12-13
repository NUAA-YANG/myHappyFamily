const { refreshFamilyContext, getCurrentFamilyId } = require('../../utils/store');

Page({
    onShow() {
        // 进入模块页时先解析家庭上下文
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
        modules: [
            {
                id: 'timeline',
                name: '时光总览',
                desc: '所有走过的日子，按日期一页页翻看',
                icon: '◷',
                url: '/pages/memo/timeline/timeline',
                tone: 'overview',
            },
            {
                id: 'outings',
                name: '时光记录',
                desc: '把走过的路，过成故事',
                icon: '❖',
                url: '/pages/memo/outings/outings',
                tone: 'outing',
            },
        ],
    },

    // 家庭门禁：进入二级功能前必须有家庭
    goTo(event) {
        const url = event.currentTarget.dataset.url;
        if (!url) return;
        if (getCurrentFamilyId()) {
            wx.navigateTo({ url: url });
            return;
        }
        refreshFamilyContext().then(function () {
            if (getCurrentFamilyId()) {
                wx.navigateTo({ url: url });
            } else {
                wx.showModal({
                    title: '还没有家庭',
                    content: '请先创建或加入家庭，再使用朝花夕拾',
                    confirmText: '去创建',
                    cancelText: '知道了',
                    success: function (res) {
                        if (res.confirm) wx.navigateTo({ url: '/pages/family/family' });
                    },
                });
            }
        });
    },
});
