const { families, applications, refreshFamilyContext, switchFamily, getCurrentFamilyId } = require('../../utils/store');
const auth = require('../../utils/auth');

function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        families: [],
        showCreate: false,
        createName: '',
        creating: false,
        showJoin: false,
        joinName: '',
        joinId: '',
        joining: false,
        toast: '',
        currentNickname: '',
        currentUid: '',
        roleOptions: ['管理员', '普通用户'],
        pendingCount: 0,
        showApplications: false,
        applications: [],
        applicationBusy: false,
        myApplications: [],
        showMyApplications: false,
        applying: false,
        // 家庭操作弹层
        showRename: false,
        renameFamilyId: '',
        renameValue: '',
        renaming: false,
        roleSaving: false,
        showRemoveMember: false,
        removeMemberFamilyId: '',
        removeMemberName: '',
        removeMemberUid: '',
        removingMember: false,
        showRemoveFamily: false,
        removeFamilyId: '',
        removingFamily: false,
    },

    onLoad() {
        const profile = auth.readProfile() || {};
        this.setData({
            currentNickname: profile.nickname || '',
            currentUid: auth.getUid(),
        });
        this.loadData();
    },

    onShow() {
        if (this._loaded) refreshFamilyContext();
        this._loaded = true;
    },

    onUnload() {
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    notify(message) {
        const self = this;
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.setData({ toast: message });
        this._toastTimer = setTimeout(function () {
            self.setData({ toast: '' });
            self._toastTimer = null;
        }, 2200);
    },

    loadData() {
        const self = this;
        const me = this.data.currentNickname;
        const uid = this.data.currentUid;
        self.setData({ viewState: 'loading', errorMsg: '' });
        refreshFamilyContext()
            .then(function () {
                return families.listByMember(uid, me);
            })
            .then(function (list) {
                const currentId = getCurrentFamilyId();
                const rows = (list || []).map(function (f) {
                    const isAdmin = families.isAdmin(f.members, uid, me);
                    const isMe = function (m) {
                        return (uid && m.uid === uid) || (!m.uid && m.name === me);
                    };
                    const others = f.members.filter(function (m) { return !isMe(m); });
                    return Object.assign({}, f, {
                        timeText: self.formatTime(f.createdAt),
                        memberCount: f.members.length,
                        isCurrent: f.familyId === currentId,
                        membersView: f.members.map(function (m) {
                            return {
                                name: m.name,
                                uid: m.uid || '',
                                role: m.role,
                                roleText: m.role === 'admin' ? '管理员' : '普通用户',
                                roleIndex: m.role === 'admin' ? 0 : 1,
                                isMe: isMe(m),
                                selfAdmin: isAdmin,
                            };
                        }),
                        isAdmin: isAdmin,
                        canDelete: isAdmin && others.length === 0,
                    });
                });
                self.setData({ families: rows, viewState: 'ready' });
                return self.loadApplications(rows);
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    // 加载：我管理的家庭的待审批申请 + 我提交的申请状态
    loadApplications(rows) {
        const self = this;
        const uid = this.data.currentUid;
        const adminFamilies = (rows || []).filter(function (f) { return f.isAdmin; });
        const pendingTasks = adminFamilies.map(function (f) {
            return applications.listPending(f.familyId).then(function (list) {
                return list.map(function (a) {
                    return Object.assign({}, a, {
                        timeText: self.formatTime(a.createdAt),
                        familyName: f.name,
                    });
                });
            });
        });
        return Promise.all(pendingTasks)
            .then(function (groups) {
                const all = [].concat.apply([], groups);
                // 每张卡片的待审批数量
                const counts = {};
                all.forEach(function (a) {
                    counts[a.familyId] = (counts[a.familyId] || 0) + 1;
                });
                const familiesView = (rows || []).map(function (f) {
                    return Object.assign({}, f, { pendingCount: counts[f.familyId] || 0 });
                });
                self.setData({
                    families: familiesView,
                    applications: all,
                    pendingCount: all.length,
                });
                return applications.listByApplicant(uid);
            })
            .then(function (mine) {
                const familyMap = {};
                (rows || []).forEach(function (f) { familyMap[f.familyId] = f.name; });
                self.setData({
                    myApplications: (mine || []).map(function (a) {
                        return Object.assign({}, a, {
                            timeText: self.formatTime(a.createdAt),
                            familyName: familyMap[a.familyId] || '',
                            statusText: a.status === 'approved' ? '已通过' : (a.status === 'rejected' ? '未通过' : '待审批'),
                        });
                    }),
                });
            })
            .catch(function () {});
    },

    formatTime(value) {
        if (!value) return '';
        const d = new Date(value);
        if (isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
            ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },

    // ===== 复制家庭信息（家庭名称 + ID）=====
    copyFamilyInfo(event) {
        const ds = event.currentTarget.dataset;
        const name = String(ds.name || '').trim();
        const id = String(ds.id || '').trim();
        const text = '家庭名称：' + name + '\n家庭ID：' + id;
        const self = this;
        if (typeof wx.setClipboardData !== 'function') {
            this.notify('当前环境不支持复制');
            return;
        }
        // setClipboardData 成功时自带 toast，不再重复弹提示
        wx.setClipboardData({
            data: text,
            fail: function () { self.notify('复制失败，请重试'); },
        });
    },

    // ===== 切换当前家庭 =====
    switchToFamily(event) {
        const self = this;
        const fid = String(event.currentTarget.dataset.id || '').trim();
        if (!fid || fid === getCurrentFamilyId()) return;
        switchFamily(fid)
            .then(function () {
                self.notify('已切换到该家庭');
                self.loadData();
            })
            .catch(function (err) {
                self.notify((err && err.message) || '切换失败');
            });
    },

    // ===== 创建家庭 =====
    openCreate() {
        this.setData({ showCreate: true, createName: '', creating: false });
    },

    closeCreate() {
        this.setData({ showCreate: false });
    },

    onCreateNameInput(event) {
        this.setData({ createName: (event.detail && event.detail.value) || '' });
    },

    confirmCreate() {
        const self = this;
        const name = String(this.data.createName || '').trim();
        if (!name) {
            this.notify('请填写家庭名称');
            return;
        }
        if (this.data.creating) return;
        this.setData({ creating: true });
        families.create(name, this.data.currentNickname || '家人', this.data.currentUid)
            .then(function () {
                self.setData({ creating: false, showCreate: false });
                self.notify('家庭创建成功，你已成为管理员');
                refreshFamilyContext();
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ creating: false });
                self.notify((err && err.message) || '创建失败，请重试');
            });
    },

    // ===== 加入家庭 =====
    openJoin() {
        this.setData({ showJoin: true, joinName: '', joinId: '', joining: false });
    },

    closeJoin() {
        this.setData({ showJoin: false });
    },

    onJoinNameInput(event) {
        this.setData({ joinName: (event.detail && event.detail.value) || '' });
    },

    onJoinIdInput(event) {
        this.setData({ joinId: (event.detail && event.detail.value) || '' });
    },

    confirmJoin() {
        const self = this;
        const name = String(this.data.joinName || '').trim();
        const id = String(this.data.joinId || '').trim();
        if (!name) {
            this.notify('请填写家庭名称');
            return;
        }
        if (!/^\d{8}$/.test(id)) {
            this.notify('家庭 ID 为 8 位数字');
            return;
        }
        if (this.data.joining) return;
        this.setData({ joining: true });
        applications.apply(id, name, this.data.currentNickname || '家人', this.data.currentUid)
            .then(function () {
                self.setData({ joining: false, showJoin: false });
                self.notify('申请已提交，请等待管理员审批');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ joining: false });
                self.notify((err && err.message) || '提交失败，请重试');
            });
    },

    // ===== 管理员审批 =====
    openApplications() {
        this.setData({ showApplications: true });
    },

    closeApplications() {
        this.setData({ showApplications: false });
    },

    approveApplication(event) {
        const self = this;
        const id = event.currentTarget.dataset.id;
        if (this.data.applicationBusy) return;
        this.setData({ applicationBusy: true });
        applications.approve(id, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ applicationBusy: false });
                self.notify('已通过，该用户已加入家庭');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ applicationBusy: false });
                self.notify((err && err.message) || '审批失败');
            });
    },

    rejectApplication(event) {
        const self = this;
        const id = event.currentTarget.dataset.id;
        if (this.data.applicationBusy) return;
        this.setData({ applicationBusy: true });
        applications.reject(id, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ applicationBusy: false });
                self.notify('已拒绝该申请');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ applicationBusy: false });
                self.notify((err && err.message) || '处理失败');
            });
    },

    // ===== 我的申请状态 =====
    openMyApplications() {
        this.setData({ showMyApplications: true });
    },

    closeMyApplications() {
        this.setData({ showMyApplications: false });
    },

    // ===== 修改家庭名称（仅管理员） =====
    openRename(event) {
        const ds = event.currentTarget.dataset;
        this.setData({
            showRename: true,
            renameFamilyId: ds.id || '',
            renameValue: ds.name || '',
            renaming: false,
        });
    },

    closeRename() {
        this.setData({ showRename: false });
    },

    onRenameInput(event) {
        this.setData({ renameValue: (event.detail && event.detail.value) || '' });
    },

    confirmRename() {
        const self = this;
        const name = String(this.data.renameValue || '').trim();
        if (!name) {
            this.notify('请填写家庭名称');
            return;
        }
        if (this.data.renaming) return;
        this.setData({ renaming: true });
        families.rename(this.data.renameFamilyId, name, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ renaming: false, showRename: false });
                self.notify('家庭名称已修改');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ renaming: false });
                self.notify((err && err.message) || '修改失败');
            });
    },

    // ===== 设置成员身份（仅管理员）：下拉选择后直接保存 =====
    onRolePickerChange(event) {
        const self = this;
        const ds = event.currentTarget.dataset;
        const index = Number(event.detail && event.detail.value);
        const role = index === 0 ? 'admin' : 'member';
        const name = ds.name || '';
        const fid = ds.fid || '';
        const current = ds.role || 'member';
        if (role === current || this.data.roleSaving) return;
        this.setData({ roleSaving: true });
        families.setRole(fid, ds.uid || name, role, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ roleSaving: false });
                self.notify('成员身份已更新');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ roleSaving: false });
                self.notify((err && err.message) || '设置失败');
                self.loadData();
            });
    },

    // ===== 移出成员（仅管理员） =====
    openRemoveMember(event) {
        const ds = event.currentTarget.dataset;
        this.setData({
            showRemoveMember: true,
            removeMemberFamilyId: ds.fid || '',
            removeMemberName: ds.name || '',
            removeMemberUid: ds.uid || '',
            removingMember: false,
        });
    },

    closeRemoveMember() {
        this.setData({ showRemoveMember: false });
    },

    confirmRemoveMember() {
        const self = this;
        if (this.data.removingMember) return;
        this.setData({ removingMember: true });
        families.removeMember(this.data.removeMemberFamilyId, this.data.removeMemberUid || this.data.removeMemberName, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ removingMember: false, showRemoveMember: false });
                self.notify('成员已移出');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ removingMember: false });
                self.notify((err && err.message) || '移出失败');
            });
    },

    // ===== 删除家庭（仅管理员，且无其他成员） =====
    openRemoveFamily(event) {
        const ds = event.currentTarget.dataset;
        this.setData({
            showRemoveFamily: true,
            removeFamilyId: ds.id || '',
            removingFamily: false,
        });
    },

    closeRemoveFamily() {
        this.setData({ showRemoveFamily: false });
    },

    confirmRemoveFamily() {
        const self = this;
        if (this.data.removingFamily) return;
        this.setData({ removingFamily: true });
        families.remove(this.data.removeFamilyId, this.data.currentUid, this.data.currentNickname)
            .then(function () {
                self.setData({ removingFamily: false, showRemoveFamily: false });
                self.notify('家庭已删除');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ removingFamily: false });
                self.notify((err && err.message) || '删除失败');
            });
    },

    noop() {},
});
