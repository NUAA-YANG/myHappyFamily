const auth = require('../../utils/auth');
const { families } = require('../../utils/store');

Page({
    data: {
        avatar: '',
        nickname: '',
        userId: '',
        editing: false,
        saving: false,
        showLogoutConfirm: false,
    },

    onShow() {
        const profile = auth.readProfile() || {};
        this.setData({
            avatar: profile.avatar || '',
            nickname: profile.nickname || '',
            userId: auth.getUid(),
            editing: false,
        });
    },

    onNicknameInput(e) {
        this.setData({ nickname: e.detail.value });
    },

    startEdit() {
        this.setData({ editing: true });
    },

    cancelEdit() {
        const profile = auth.readProfile() || {};
        this.setData({ editing: false, nickname: profile.nickname || '' });
    },

    // 保存昵称：本地登录档案 + 云端家庭成员同步
    saveNickname() {
        const self = this;
        const newName = String(this.data.nickname || '').trim();
        if (!newName) {
            this.notify('昵称不能为空');
            return;
        }
        if (this.data.saving) return;
        const oldProfile = auth.readProfile() || {};
        const oldName = String(oldProfile.nickname || '').trim();
        if (newName === oldName) {
            this.setData({ editing: false });
            return;
        }
        this.setData({ saving: true });
        families.updateMyNickname(auth.getUid(), oldName, newName)
            .then(function () {
                // 云端同步成功后更新本地档案
                auth.saveProfile(newName, oldProfile.avatar || '');
                self.setData({ editing: false, saving: false, nickname: newName });
                self.notify('昵称已保存并同步到家庭');
            })
            .catch(function (err) {
                self.setData({ saving: false });
                self.notify((err && err.message) || '保存失败，请重试');
            });
    },

    copyUserId() {
        const self = this;
        if (typeof wx.setClipboardData !== 'function') {
            this.notify('当前环境不支持复制');
            return;
        }
        wx.setClipboardData({
            data: this.data.userId,
            fail: function () { self.notify('复制失败，请重试'); },
        });
    },

    confirmLogout() {
        this.setData({ showLogoutConfirm: true });
    },

    cancelLogout() {
        this.setData({ showLogoutConfirm: false });
    },

    doLogout() {
        auth.clearProfile();
        this.setData({ showLogoutConfirm: false });
        wx.showToast({ title: '已退出登录', icon: 'success' });
        setTimeout(function () {
            wx.navigateBack();
        }, 600);
    },

    notify(message) {
        wx.showToast({ title: message, icon: 'none' });
    },

    noop() {},
});
