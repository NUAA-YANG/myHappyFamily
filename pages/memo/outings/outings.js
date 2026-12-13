const { outings, outingComments } = require('../../../utils/store');
const memo = require('../../../utils/memo-common');

const MAX_IMAGES = 6;

Page(Object.assign({}, memo.carouselMethods, memo.imageMeasureMethods, memo.imagePreviewMethods, memo.recordMethods, {
    // 转发给朋友：统一分享小程序名片，别人点开先进首页
    onShareAppMessage() {
        return {
            title: '我的欢乐小家庭 - 家人一起点菜',
            path: '/pages/home/home',
            imageUrl: '/assets/share-cover.jpg',
        };
    },

    data: {
        viewState: 'loading',
        errorMsg: '',
        allList: [],
        list: [],
        leftList: [],
        rightList: [],
        dateField: 'visitDate',
        filterDate: '',
        searchKeyword: '',
        maxImages: MAX_IMAGES,
        addedText: '已保存时光记录',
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
        showImagePreview: false,
        previewImages: [],
        previewIndex: 0,
        carouselImageSizes: {},
        carouselImageHeight: 480,
        // 评论
        commentGroups: {},
        commentNickname: '',
        commentText: '',
        replyTo: null,
        submittingComment: false,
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
        Promise.all([outings.list(), outingComments.list()])
            .then(function (results) {
                const list = results[0] || [];
                const all = list.map(function (item) {
                    return Object.assign({}, item, {
                        dateText: item.visitDate || '未填日期',
                        titleText: item.title || item.location || '一次游玩',
                    });
                });
                // 评论按记录分组；每条记录下评论按时间正序（根评论在前，回复紧随其后）
                const groups = {};
                (results[1] || []).forEach(function (c) {
                    const key = String(c.outingId);
                    if (!groups[key]) groups[key] = [];
                    groups[key].push(Object.assign({}, c, {
                        timeText: self.formatCommentTime(c.createdAt),
                    }));
                });
                Object.keys(groups).forEach(function (key) {
                    groups[key].sort(function (a, b) {
                        return String(a.createdAt).localeCompare(String(b.createdAt));
                    });
                });
                // 读取本机记忆的昵称
                let nickname = '';
                try { nickname = wx.getStorageSync('xiange_outing_nickname') || ''; } catch (e) {}
                self.setData({ allList: all, commentGroups: groups, commentNickname: nickname, viewState: 'ready' }, function () {
                    self.applyFilter();
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    // 高级搜索：日期 + 标题/地点模糊匹配，双列瀑布流奇偶分流
    onSearchInput(event) {
        this.setData({ searchKeyword: (event.detail && event.detail.value) || '' }, this.applyFilter.bind(this));
    },

    doSearch() {
        wx.hideKeyboard && wx.hideKeyboard();
        this.applyFilter();
    },

    clearKeyword() {
        this.setData({ searchKeyword: '' }, this.applyFilter.bind(this));
    },

    applyFilter() {
        const date = String(this.data.filterDate || '').trim();
        const keyword = String(this.data.searchKeyword || '').trim().toLowerCase();
        const all = this.data.allList || [];
        const list = all.filter(function (item) {
            if (date && String(item.visitDate || '').indexOf(date) !== 0) return false;
            if (!keyword) return true;
            const title = String(item.title || item.location || '').toLowerCase();
            const location = String(item.location || '').toLowerCase();
            return title.indexOf(keyword) >= 0 || location.indexOf(keyword) >= 0;
        });
        const left = [];
        const right = [];
        list.forEach(function (item, i) {
            const card = Object.assign({}, item, {
                coverHeight: 300,
                initial: (String(item.companions || '家').trim().charAt(0) || '家'),
                hasCover: (item.images && item.images.length > 0),
            });
            if (i % 2 === 0) left.push(card); else right.push(card);
        });
        this.setData({ list: list, leftList: left, rightList: right });
    },

    clearFilter() {
        this.setData({ filterDate: '', searchKeyword: '' }, this.applyFilter.bind(this));
    },

    openDetail(event) {
        const id = event.currentTarget.dataset.id;
        const item = (this.data.list || []).find(function (x) { return String(x.id) === String(id); });
        if (!item) return;
        this.setData({ showDetail: true, detailItem: item, commentText: '', replyTo: null });
        this.openCarousel(item.images || []);
    },

    // ===== 评论与回复 =====
    formatCommentTime(value) {
        if (!value) return '';
        const d = new Date(value);
        if (isNaN(d.getTime())) return '';
        const pad = function (n) { return n < 10 ? '0' + n : String(n); };
        return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },

    onCommentNicknameInput(event) {
        const value = (event.detail && event.detail.value) || '';
        this.setData({ commentNickname: value });
        try { wx.setStorageSync('xiange_outing_nickname', value); } catch (e) {}
    },

    onCommentTextInput(event) {
        this.setData({ commentText: (event.detail && event.detail.value) || '' });
    },

    replyComment(event) {
        const id = event.currentTarget.dataset.id;
        const item = (this.data.commentGroups[String(this.data.detailItem.id)] || []).find(function (c) {
            return String(c.id) === String(id);
        });
        if (!item) return;
        this.setData({ replyTo: { id: item.id, nickname: item.nickname || '家人' } });
    },

    cancelReply() {
        this.setData({ replyTo: null });
    },

    submitComment() {
        const self = this;
        const content = String(this.data.commentText || '').trim();
        if (!content) {
            self.notify('请填写评论内容');
            return;
        }
        const detail = this.data.detailItem;
        if (!detail || this.data.submittingComment) return;
        const nickname = String(this.data.commentNickname || '').trim() || '家人';
        const replyTo = this.data.replyTo;
        self.setData({ submittingComment: true });
        outingComments.create({
            outingId: detail.id,
            nickname: nickname,
            content: replyTo ? ('回复 @' + replyTo.nickname + '：' + content) : content,
            parentId: replyTo ? replyTo.id : null,
        })
            .then(function () {
                try { wx.setStorageSync('xiange_outing_nickname', nickname); } catch (e) {}
                self.setData({
                    submittingComment: false,
                    commentText: '',
                    replyTo: null,
                });
                self.notify('评论已提交');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ submittingComment: false });
                self.notify((err && err.message) || '提交失败');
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
