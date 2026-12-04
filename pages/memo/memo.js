Page({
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

    goTo(event) {
        const url = event.currentTarget.dataset.url;
        if (url) wx.navigateTo({ url: url });
    },
});
