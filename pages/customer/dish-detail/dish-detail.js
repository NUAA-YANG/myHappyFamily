const { dishes } = require('../../../utils/store');
const DEFAULT_IMAGE = require('../../../utils/default-image');

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        dish: null,
    },

    onLoad(options) {
        this.dishId = options && options.id;
        this.loadDish();
    },

    loadDish() {
        const self = this;
        dishes.list()
            .then(function (list) {
                const found = list.find(function (d) { return String(d.id) === String(self.dishId); });
                if (!found) {
                    self.setData({ viewState: 'error', errorMsg: '菜品不存在或已下架' });
                    return;
                }
                self.setData({
                    viewState: 'ready',
                    dish: Object.assign({}, found, {
                        cover: found.imageUrl || DEFAULT_IMAGE,
                        materialsText: found.materials || '暂无',
                        descriptionText: found.description || '暂无',
                    }),
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    goBack() {
        wx.navigateBack();
    },
});
