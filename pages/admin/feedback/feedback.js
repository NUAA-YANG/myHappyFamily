const { feedbacks } = require('../../../utils/store');
const auth = require('../../../utils/auth');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

function formatTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
        + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        list: [],
        refreshing: false,
        unreadCount: 0,
        // 页面内提示与删除确认弹层（预览器不支持原生弹窗）
        localToast: '',
        showConfirm: false,
        confirmContent: '',
        confirmBusy: false,
        // 我要反馈弹窗
        showSubmit: false,
        submitName: '',
        submitContent: '',
        submitting: false,
    },

    onLoad() {
        const profile = auth.readProfile() || {};
        this.setData({ submitName: profile.nickname || '' });
    },

    onShow() {
        this.loadData();
    },

    onUnload() {
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '', refreshing: true });
        feedbacks.list()
            .then(function (list) {
                const formatted = (list || []).map(function (f) {
                    return Object.assign({}, f, {
                        timeText: formatTime(f.createdAt),
                        isRead: f.isRead === true,
                    });
                });
                const unreadCount = formatted.filter(function (f) { return !f.isRead; }).length;
                self.setData({
                    list: formatted,
                    unreadCount: unreadCount,
                    viewState: 'ready',
                    refreshing: false,
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误', refreshing: false });
            });
    },

    // 页面内轻提示，不依赖 wx.showToast（预览器可能未实现）
    notify(message) {
        const self = this;
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.setData({ localToast: message });
        this._toastTimer = setTimeout(function () {
            self.setData({ localToast: '' });
            self._toastTimer = null;
        }, 2500);
    },

    // ===== 我要反馈：弹窗提交 =====
    openSubmit() {
        const profile = auth.readProfile() || {};
        this.setData({
            showSubmit: true,
            submitName: profile.nickname || this.data.submitName || '',
            submitContent: '',
            submitting: false,
        });
    },

    closeSubmit() {
        if (this.data.submitting) return;
        this.setData({ showSubmit: false });
    },

    onSubmitNameInput(event) {
        this.setData({ submitName: (event.detail && event.detail.value) || '' });
    },

    onSubmitContentInput(event) {
        this.setData({ submitContent: (event.detail && event.detail.value) || '' });
    },

    submitFeedback() {
        const self = this;
        const name = String(this.data.submitName || '').trim();
        const content = String(this.data.submitContent || '').trim();
        if (!name) {
            self.notify('请填写反馈人姓名');
            return;
        }
        if (!content) {
            self.notify('请填写反馈内容');
            return;
        }
        if (this.data.submitting) return;
        this.setData({ submitting: true });
        feedbacks.create({ name: name, content: content })
            .then(function () {
                self.setData({ submitting: false, showSubmit: false });
                self.notify('提交成功，感谢你的反馈');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ submitting: false });
                self.notify((err && err.message) || '提交失败，请稍后重试');
            });
    },

    noop() {},

    // 标注已读 / 取消已读
    toggleRead(event) {
        const id = Number(event.currentTarget.dataset.id);
        const item = this.data.list.find(function (f) { return f.id === id; });
        if (!item || this._busy) return;
        const self = this;
        const nextRead = !item.isRead;
        this._busy = true;
        feedbacks.markRead(id, nextRead)
            .then(function () {
                self._busy = false;
                self.notify(nextRead ? '已标注为已读' : '已标为未读');
                self.loadData();
            })
            .catch(function (err) {
                self._busy = false;
                self.notify((err && err.message) || '操作失败');
            });
    },

    // 删除反馈：先弹页面内确认
    askDelete(event) {
        const id = Number(event.currentTarget.dataset.id);
        const item = this.data.list.find(function (f) { return f.id === id; });
        if (!item) return;
        this._pendingDeleteId = id;
        this.setData({
            showConfirm: true,
            confirmContent: '确定删除「' + (item.name || '这条') + '」的反馈吗？删除后不可恢复。',
            confirmBusy: false,
        });
    },

    closeConfirm() {
        if (this.data.confirmBusy) return;
        this._pendingDeleteId = null;
        this.setData({ showConfirm: false });
    },

    confirmDelete() {
        const self = this;
        const id = self._pendingDeleteId;
        if (id === null || id === undefined || self.data.confirmBusy) return;
        self.setData({ confirmBusy: true });
        feedbacks.remove(id)
            .then(function () {
                self._pendingDeleteId = null;
                self.setData({ confirmBusy: false, showConfirm: false });
                self.notify('已删除反馈');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ confirmBusy: false });
                self.notify((err && err.message) || '删除失败');
            });
    },
});
