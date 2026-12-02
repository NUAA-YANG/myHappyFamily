Page({
    data: {
        modules: [
            {
                id: 'timeline',
                name: '时光总览',
                desc: '所有欢乐时光，按日期一场场回看',
                icon: '◷',
                url: '/pages/memo/timeline/timeline',
                tone: 'overview',
            },
            {
                id: 'outings',
                name: '游玩记录',
                desc: '和谁去、去哪儿、那天玩了什么',
                icon: '❖',
                url: '/pages/memo/outings/outings',
                tone: 'outing',
            },
            {
                id: 'foodies',
                name: '美食探店',
                desc: '好吃的店和菜，值得认真记一笔',
                icon: '◈',
                url: '/pages/memo/foodies/foodies',
                tone: 'foodie',
            },
            {
                id: 'tickets',
                name: '出行车票',
                desc: '一张票，一段路，一次出发',
                icon: '▤',
                url: '/pages/memo/tickets/tickets',
                tone: 'ticket',
            },
        ],
    },

    goTo(event) {
        const url = event.currentTarget.dataset.url;
        if (url) wx.navigateTo({ url: url });
    },
});
