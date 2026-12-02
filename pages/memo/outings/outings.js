const { outings } = require('../../../utils/store');
const memo = require('../../../utils/memo-common');

const MAX_IMAGES = 6;

Page(Object.assign({}, memo.carouselMethods, memo.recordMethods, {
    data: {
        viewState: 'loading',
        errorMsg: '',
        allList: [],
        list: [],
        dateField: 'visitDate',
        filterDate: '',
        maxImages: MAX_IMAGES,
        addedText: '已保存游玩记录',
        showForm: false,
        editingId: null,
        saving: false,
        toast: '',
        form: {
            title: '',
            companions: '',
            location: '',
            content: '',
            visitDate: '',
            images: [],
        },
        showDetail: false,
        detailItem: null,
        showConfirm: false,
        deleteTarget: null,
        deleting: false,
        detailImages: [],
        detailImageIndex: 0,
        detailCurrentImage: '',
        modalHeight: 560,
        formModalHeight: 560,
    },

    onLoad() {
        this._store = outings;
        let windowHeight = 667;
        try {
            const info = wx.getSystemInfoSync();
            if (info && info.windowHeight) windowHeight = info.windowHeight;
        } catch (e) {}
        this.setData({
            modalHeight: Math.min(windowHeight - 40, Math.round(windowHeight * 0.86)),
            formModalHeight: Math.min(windowHeight - 60, Math.round(windowHeight * 0.84)),
        });
        this.loadData();
    },

    onUnload() {
        this.stopCarousel();
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        outings.list()
            .then(function (list) {
                const all = (list || []).map(function (item) {
                    return Object.assign({}, item, {
                        dateText: item.visitDate || '未填日期',
                        titleText: item.title || item.location || '一次游玩',
                    });
                });
                self.setData({ allList: all, viewState: 'ready' }, function () {
                    self.applyFilter();
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    openAdd() {
        this.setData({
            showForm: true,
            saving: false,
            editingId: null,
            form: {
                title: '',
                companions: '',
                location: '',
                content: '',
                visitDate: memo.dayKey(new Date()),
                images: [],
            },
        });
    },

    buildForm(item) {
        return {
            title: item.title || '',
            companions: item.companions || '',
            location: item.location || '',
            content: item.content || '',
            visitDate: item.visitDate || memo.dayKey(new Date()),
            images: (item.images || []).slice(),
        };
    },

    validateForm(f) {
        if (!String(f.title || '').trim()) return '请填写标题';
        if (!String(f.location || '').trim()) return '请填写游玩地点';
        if (!String(f.visitDate || '').trim()) return '请选择日期';
        return '';
    },

    buildPayload(f) {
        return {
            title: String(f.title || '').trim(),
            companions: String(f.companions || '').trim(),
            location: String(f.location || '').trim(),
            content: String(f.content || '').trim(),
            visitDate: String(f.visitDate || '').trim(),
            images: (f.images || []).slice(0, MAX_IMAGES),
        };
    },
}));
