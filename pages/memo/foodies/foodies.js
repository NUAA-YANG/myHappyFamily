const { foodies } = require('../../../utils/store');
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
        addedText: '已保存探店记录',
        showForm: false,
        editingId: null,
        saving: false,
        toast: '',
        form: {
            title: '',
            shopName: '',
            spender: '',
            totalAmount: '',
            recommended: '',
            visitDate: '',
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
        this._store = foodies;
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
        foodies.list()
            .then(function (list) {
                const all = (list || []).map(function (item) {
                    return Object.assign({}, item, {
                        dateText: item.visitDate || '未填日期',
                        amountText: Number(item.totalAmount || 0).toFixed(2),
                        titleText: item.title || item.shopName || '一次探店',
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
                shopName: '',
                spender: '',
                totalAmount: '',
                recommended: '',
                visitDate: memo.dayKey(new Date()),
                content: '',
                images: [],
            },
        });
    },

    buildForm(item) {
        return {
            title: item.title || '',
            shopName: item.shopName || '',
            spender: item.spender || '',
            totalAmount: item.totalAmount ? String(item.totalAmount) : '',
            recommended: item.recommended || '',
            visitDate: item.visitDate || memo.dayKey(new Date()),
            content: item.content || '',
            images: (item.images || []).slice(),
        };
    },

    validateForm(f) {
        if (!String(f.title || '').trim()) return '请填写标题';
        if (!String(f.shopName || '').trim()) return '请填写店名';
        if (!String(f.visitDate || '').trim()) return '请选择日期';
        if (f.totalAmount && (!Number.isFinite(Number(f.totalAmount)) || Number(f.totalAmount) < 0)) {
            return '请输入正确的消费总额';
        }
        return '';
    },

    buildPayload(f) {
        return {
            title: String(f.title || '').trim(),
            shopName: String(f.shopName || '').trim(),
            spender: String(f.spender || '').trim(),
            totalAmount: Number(f.totalAmount) || 0,
            recommended: String(f.recommended || '').trim(),
            visitDate: String(f.visitDate || '').trim(),
            content: String(f.content || '').trim(),
            images: (f.images || []).slice(0, MAX_IMAGES),
        };
    },
}));
