const { tickets } = require('../../../utils/store');
const memo = require('../../../utils/memo-common');

const MAX_IMAGES = 3;

Page(Object.assign({}, memo.carouselMethods, memo.recordMethods, {
    data: {
        viewState: 'loading',
        errorMsg: '',
        allList: [],
        list: [],
        dateField: 'travelDate',
        filterDate: '',
        maxImages: MAX_IMAGES,
        addedText: '已保存车票记录',
        showForm: false,
        editingId: null,
        saving: false,
        toast: '',
        form: {
            title: '',
            transport: '',
            origin: '',
            destination: '',
            travelDate: '',
            content: '',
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
        this._store = tickets;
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
        tickets.list()
            .then(function (list) {
                const all = (list || []).map(function (item) {
                    return Object.assign({}, item, {
                        dateText: item.travelDate || '未填日期',
                        titleText: item.title || ((item.origin || '') + ' → ' + (item.destination || '')),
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
                transport: '',
                origin: '',
                destination: '',
                travelDate: memo.dayKey(new Date()),
                content: '',
                images: [],
            },
        });
    },

    buildForm(item) {
        return {
            title: item.title || '',
            transport: item.transport || '',
            origin: item.origin || '',
            destination: item.destination || '',
            travelDate: item.travelDate || memo.dayKey(new Date()),
            content: item.content || '',
            images: (item.images || []).slice(),
        };
    },

    validateForm(f) {
        if (!String(f.title || '').trim()) return '请填写标题';
        if (!String(f.origin || '').trim() || !String(f.destination || '').trim()) return '请填写出发地和目的地';
        if (!String(f.travelDate || '').trim()) return '请选择日期';
        return '';
    },

    buildPayload(f) {
        return {
            title: String(f.title || '').trim(),
            transport: String(f.transport || '').trim(),
            origin: String(f.origin || '').trim(),
            destination: String(f.destination || '').trim(),
            travelDate: String(f.travelDate || '').trim(),
            content: String(f.content || '').trim(),
            images: (f.images || []).slice(0, MAX_IMAGES),
        };
    },
}));
