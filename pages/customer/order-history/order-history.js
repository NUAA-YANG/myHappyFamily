const { orders, comments } = require('../../../utils/store');

// 家人对历史订单的评论：文字必填 + 图片最多 3 张（base64 内嵌，沿用免登录存库方案）
Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        orderList: [],
        commentMap: {},
        // 评论弹层
        showComment: false,
        commentOrderId: null,
        commentOrderLabel: '',
        commentName: '',
        commentText: '',
        commentImages: [],
        submitting: false,
        // 页面内提示
        showTip: false,
        tipKind: '',
        tipText: '',
        // 评论大图预览
        previewImage: '',
        // 日历入口传入的日期（YYYY-MM-DD），非空时只显示当天订单
        filterDate: '',
        // 备注修改弹层
        showNote: false,
        noteOrderId: null,
        noteOrderLabel: '',
        noteText: '',
        noteSaving: false,
    },

    onLoad(options) {
        const date = options && options.date ? options.date : '';
        this.setData({ filterDate: date });
        this.loadData();
    },

    onUnload() {
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
    },

    showTipMessage(text, kind) {
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
        const self = this;
        this.setData({ showTip: true, tipText: text, tipKind: kind || 'warn' });
        this.tipTimer = setTimeout(function () {
            self.setData({ showTip: false });
            self.tipTimer = null;
        }, 5000);
    },

    closeTip() {
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
        this.setData({ showTip: false });
    },

    formatTime(value) {
        if (!value) return '';
        const d = new Date(value);
        if (isNaN(d.getTime())) return String(value);
        function pad(n) { return n < 10 ? '0' + n : '' + n; }
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
            + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([orders.list(), comments.list()])
            .then(function (results) {
                let orderList = results[0].map(function (o) {
                    return Object.assign({}, o, { timeText: self.formatTime(o.createdAt) });
                });
                const filter = self.data.filterDate;
                if (filter) {
                    orderList = orderList.filter(function (o) {
                        return o.createdAt && self.formatTime(o.createdAt).indexOf(filter) === 0;
                    });
                }
                const commentMap = {};
                results[1].forEach(function (c) {
                    const key = String(c.orderId);
                    if (!commentMap[key]) commentMap[key] = [];
                    commentMap[key].push(Object.assign({}, c, { timeText: self.formatTime(c.createdAt) }));
                });
                self.setData({
                    orderList: orderList,
                    commentMap: commentMap,
                    viewState: 'ready',
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    openNote(event) {
        const ds = event.currentTarget.dataset;
        this.setData({
            showNote: true,
            noteOrderId: ds.id,
            noteOrderLabel: (ds.name || '') + ' · ' + (ds.time || ''),
            noteText: ds.note || '',
        });
    },

    closeNote() {
        if (this.data.noteSaving) return;
        this.setData({ showNote: false });
    },

    onNoteInput(event) {
        this.setData({ noteText: event.detail.value });
    },

    saveNote() {
        const self = this;
        if (self.data.noteSaving || self.data.noteOrderId === null || self.data.noteOrderId === undefined) return;
        self.setData({ noteSaving: true });
        orders.updateNote(self.data.noteOrderId, self.data.noteText.trim())
            .then(function () {
                self.setData({ showNote: false, noteSaving: false });
                self.loadData();
                self.showTipMessage('备注已保存', 'success');
            })
            .catch(function (err) {
                self.setData({ noteSaving: false });
                self.showTipMessage((err && err.message) || '保存失败，请稍后重试', 'warn');
            });
    },

    openComment(event) {
        const ds = event.currentTarget.dataset;
        const id = ds.id;
        if (id === undefined || id === null || id === '') return;
        this.setData({
            showComment: true,
            commentOrderId: id,
            commentOrderLabel: (ds.name || '') + ' · ' + (ds.time || ''),
            commentName: '',
            commentText: '',
            commentImages: [],
        });
    },

    closeComment() {
        if (this.data.submitting) return;
        this.setData({ showComment: false });
    },

    onNameInput(event) {
        this.setData({ commentName: event.detail.value });
    },

    onTextInput(event) {
        this.setData({ commentText: event.detail.value });
    },

    chooseImages() {
        const self = this;
        const remain = 3 - self.data.commentImages.length;
        if (remain <= 0) {
            self.showTipMessage('最多上传 3 张图片', 'warn');
            return;
        }
        if (typeof wx.chooseMedia !== 'function' && typeof wx.chooseImage !== 'function') {
            self.showTipMessage('当前预览环境不支持选择本地图片', 'warn');
            return;
        }
        const useMedia = typeof wx.chooseMedia === 'function';
        const options = {
            count: remain,
            sourceType: ['album', 'camera'],
            sizeType: ['compressed'],
            success: function (res) {
                const paths = res.tempFiles
                    ? res.tempFiles.map(function (f) { return f.tempFilePath || f.path; }).filter(Boolean)
                    : (res.tempFilePaths || []);
                self.readImages(paths);
            },
            fail: function () {},
        };
        if (useMedia) options.mediaType = ['image'];
        (useMedia ? wx.chooseMedia : wx.chooseImage)(options);
    },

    readImages(paths) {
        const self = this;
        const fm = typeof wx.getFileSystemManager === 'function' ? wx.getFileSystemManager() : null;
        if (!fm || typeof fm.readFile !== 'function') {
            self.showTipMessage('当前环境不支持读取本地图片', 'warn');
            return;
        }
        const tasks = (paths || []).map(function (p) {
            return new Promise(function (resolve) {
                fm.readFile({
                    filePath: p,
                    encoding: 'base64',
                    success: function (r) {
                        let mime = 'image/jpeg';
                        if (/\.png$/i.test(p)) mime = 'image/png';
                        else if (/\.gif$/i.test(p)) mime = 'image/gif';
                        resolve('data:' + mime + ';base64,' + r.data);
                    },
                    fail: function () { resolve(null); },
                });
            });
        });
        Promise.all(tasks).then(function (imgs) {
            const valid = imgs.filter(function (x) { return !!x; });
            const next = self.data.commentImages.concat(valid).slice(0, 3);
            self.setData({ commentImages: next });
        });
    },

    removeImage(event) {
        const index = Number(event.currentTarget.dataset.index);
        const next = this.data.commentImages.filter(function (_, i) { return i !== index; });
        this.setData({ commentImages: next });
    },

    previewCommentImage(event) {
        const src = event.currentTarget.dataset.src;
        if (src) this.setData({ previewImage: src });
    },

    closePreview() {
        this.setData({ previewImage: '' });
    },

    submitComment() {
        const self = this;
        const content = self.data.commentText.trim();
        if (!content) {
            self.showTipMessage('请填写评论内容', 'warn');
            return;
        }
        if (self.data.commentOrderId === null || self.data.submitting) return;
        self.setData({ submitting: true });
        comments.create({
            orderId: self.data.commentOrderId,
            name: self.data.commentName.trim() || '家人',
            content: content,
            images: self.data.commentImages,
        })
            .then(function () {
                self.setData({
                    showComment: false,
                    submitting: false,
                    commentText: '',
                    commentImages: [],
                });
                self.loadData();
                self.showTipMessage('评论已提交', 'success');
            })
            .catch(function (err) {
                self.setData({ submitting: false });
                self.showTipMessage((err && err.message) || '提交失败，请稍后重试', 'warn');
            });
    },
});
