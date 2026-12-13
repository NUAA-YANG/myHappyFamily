const auth = require('../../utils/auth');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

Page({
    // 转发给朋友：统一分享小程序名片，别人点开先进首页
    onShareAppMessage() {
        return {
            title: '我的欢乐小家庭 - 家人一起点菜',
            path: '/pages/home/home',
            imageUrl: '/assets/share-cover.jpg',
        };
    },

    data: {
        // 朝花夕拾暂时隐藏（个人主体不支持UGC类目），日后恢复改为 true
        showMemo: false,
        dateText: '',
        timeText: '',
        primary: {
            id: 'xiange',
            name: '家味小厨',
            desc: '家用点餐小程序',
            glyph: '❖',
            url: '/pages/index/index',
        },
        secondary: {
            id: 'memo',
            name: '朝花夕拾',
            desc: '收藏家里的每一段时光',
            glyph: '✦',
            url: '/pages/memo/memo',
        },
        others: [
            { id: 'todo', name: '家庭待办', desc: '敬请期待', icon: '', url: '', emoji: '✎' },
            { id: 'bill', name: '家庭账本', desc: '敬请期待', icon: '', url: '', emoji: '◇' },
            { id: 'album', name: '家庭相册', desc: '敬请期待', icon: '', url: '', emoji: '◎' },
        ],
        tip: '',
        isLoggedIn: false,
        userNickname: '',
        userAvatar: '',
        userId: '',
        showUserMenu: false,
        showLogin: false,
        formNickname: '',
        formAvatar: '',
        logging: false,
        showLogoutConfirm: false,
    },

    onLoad() {
        this._tipTimer = null;
        this.refreshClock();
    },

    onShow() {
        this.refreshClock();
        this.refreshAuth();
    },

    onUnload() {
        if (this._tipTimer) {
            clearTimeout(this._tipTimer);
            this._tipTimer = null;
        }
    },

    refreshClock() {
        const now = new Date();
        this.setData({
            dateText: (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + weekdays[now.getDay()],
            timeText: pad(now.getHours()) + ':' + pad(now.getMinutes()),
        });
    },

    // ===== 登录门禁 =====
    refreshAuth() {
        const logged = auth.isLoggedIn();
        const profile = auth.readProfile() || {};
        this.setData({
            isLoggedIn: logged,
            userNickname: profile.nickname || '',
            userAvatar: profile.avatar || '',
            userId: profile.uid || auth.getUid(),
            showUserMenu: false,
        });
    },

    openLogin() {
        this.setData({
            showLogin: true,
            showUserMenu: false,
            formNickname: '',
            formAvatar: '',
            logging: false,
        });
    },

    closeLogin() {
        this.setData({ showLogin: false });
    },

    // 微信头像填写能力：拿到临时路径后转 base64 存本机
    onChooseAvatar(event) {
        const avatarUrl = event.detail && event.detail.avatarUrl;
        if (!avatarUrl) return;
        const self = this;
        auth.normalizeAvatar(avatarUrl, function (base64) {
            self.setData({ formAvatar: base64 });
        });
    },

    onNicknameInput(event) {
        this.setData({ formNickname: (event.detail && event.detail.value) || '' });
    },

    doLogin() {
        const self = this;
        const nickname = String(this.data.formNickname || '').trim();
        if (!nickname) {
            this.showTip('请先填写昵称');
            return;
        }
        if (this.data.logging) return;
        this.setData({ logging: true });
        auth.saveProfile(nickname, this.data.formAvatar);
        this.setData({
            logging: false,
            showLogin: false,
            formNickname: '',
            formAvatar: '',
        });
        this.refreshAuth();
        self.showTip('登录成功，欢迎回家');
    },

    toggleUserMenu() {
        this.setData({ showUserMenu: !this.data.showUserMenu });
    },

    closeUserMenu() {
        this.setData({ showUserMenu: false });
    },

    copyUserId() {
        const self = this;
        this.setData({ showUserMenu: false });
        if (typeof wx.setClipboardData !== 'function') {
            this.showTip('当前环境不支持复制');
            return;
        }
        // setClipboardData 成功时自带 toast，不再重复弹提示
        wx.setClipboardData({
            data: String(this.data.userId || ''),
            fail: function () { self.showTip('复制失败，请重试'); },
        });
    },

    goProfile() {
        this.setData({ showUserMenu: false });
        wx.navigateTo({ url: '/pages/profile/profile' });
    },

    goFamily() {
        this.setData({ showUserMenu: false });
        wx.navigateTo({ url: '/pages/family/family' });
    },

    goMyFeedback() {
        this.setData({ showUserMenu: false });
        wx.navigateTo({ url: '/pages/admin/feedback/feedback' });
    },

    goDocs() {
        this.setData({ showUserMenu: false });
        wx.navigateTo({ url: '/pages/docs/docs' });
    },

    confirmLogout() {
        this.setData({ showUserMenu: false, showLogoutConfirm: true });
    },

    cancelLogout() {
        this.setData({ showLogoutConfirm: false });
    },

    doLogout() {
        auth.clearProfile();
        this.setData({ showLogoutConfirm: false });
        this.refreshAuth();
        this.showTip('已退出登录');
    },

    openApp(event) {
        const ds = event.currentTarget.dataset;
        const url = ds.url;
        if (!url) {
            this.showTip('该应用即将上线');
            return;
        }
        // 小炒 / 朝花夕拾需先登录（门禁）
        if (!auth.isLoggedIn()) {
            this.showTip('请先登录，再进入应用');
            this.openLogin();
            return;
        }
        wx.navigateTo({ url: url });
    },

    showTip(message) {
        const self = this;
        if (this._tipTimer) clearTimeout(this._tipTimer);
        this.setData({ tip: message });
        this._tipTimer = setTimeout(function () {
            self.setData({ tip: '' });
            self._tipTimer = null;
        }, 2200);
    },
});
