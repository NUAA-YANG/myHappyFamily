// 本地门禁式登录态：头像 + 昵称仅存本机，不上传云端，不采集 openid/手机号
// 注意：这是"门禁"而非强身份校验；真身份校验需服务端 code2Session（当前架构无服务端）
const STORAGE_KEY = 'xiange_login_profile';

// 8 位随机数字用户 ID：本机生成，与微信头像昵称登录态绑定，重装小程序会变（按设备隔离）
function makeUid() {
    let id = '';
    for (let i = 0; i < 8; i++) id += Math.floor(Math.random() * 10);
    return id;
}

// ===== 测试期开关 =====
// true  = 默认登录测试账号，全部功能可直接访问
// false = 恢复正常门禁：未登录必须先点右上角登录（当前状态，2026-12-04 用户通知恢复）
const TEST_AUTO_LOGIN = false;
const TEST_PROFILE = { nickname: '测试家人', avatar: '', uid: '00000000', loginAt: '' };

const UID_KEY_LEGACY = 'xiange_user_uid';

// 用户 ID 独立持久化在 UID_KEY_LEGACY，与登录档案解耦：
// 退出登录只清头像昵称（登录档案），不清 UID —— 保证重新登录后仍是同一个用户，家庭不丢。
function writeUid(uid) {
    const value = String(uid || '').trim();
    if (!value) return;
    try { wx.setStorageSync(UID_KEY_LEGACY, value); } catch (e) {}
    try {
        const cur = wx.getStorageSync(STORAGE_KEY) || {};
        cur.uid = value;
        wx.setStorageSync(STORAGE_KEY, cur);
    } catch (e) {}
}

function getUid() {
    // 1) 独立 key（主存储）
    try {
        const standalone = wx.getStorageSync(UID_KEY_LEGACY);
        if (standalone) {
            const uid = String(standalone);
            writeUid(uid); // 同步镜像到登录档案（若存在）
            return uid;
        }
    } catch (e) {}
    // 2) 登录档案里的 uid（旧数据兼容）
    try {
        const raw = wx.getStorageSync(STORAGE_KEY);
        if (raw && raw.uid) {
            const uid = String(raw.uid);
            writeUid(uid); // 升级为独立存储
            return uid;
        }
    } catch (e) {}
    // 3) 都没有：生成 8 位数字，写入独立 key
    const uid = makeUid();
    writeUid(uid);
    return uid;
}

function normalizeRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!raw.nickname && !raw.avatar) return null;
    return {
        nickname: String(raw.nickname || '').trim(),
        avatar: String(raw.avatar || '').trim(),
        uid: String(raw.uid || '').trim(),
        loginAt: raw.loginAt || '',
    };
}

function readProfile() {
    try {
        const raw = wx.getStorageSync(STORAGE_KEY);
        const profile = normalizeRaw(raw);
        if (profile) return profile;
    } catch (e) {}
    // 测试期：本地无登录态时自动登录测试账号
    if (TEST_AUTO_LOGIN) return TEST_PROFILE;
    return null;
}

function isLoggedIn() {
    if (TEST_AUTO_LOGIN) return true;
    const p = readProfile();
    return !!(p && p.nickname);
}

function saveProfile(nickname, avatar) {
    const profile = {
        nickname: String(nickname || '').trim(),
        avatar: String(avatar || '').trim(),
        uid: getUid(),
        loginAt: new Date().toISOString(),
    };
    try {
        wx.setStorageSync(STORAGE_KEY, profile);
    } catch (e) {}
    return profile;
}

function clearProfile() {
    // 退出登录只清头像昵称等登录态，UID 独立保存在 UID_KEY_LEGACY，不清——
    // 这样重新登录后 getUid() 仍返回同一个 ID，家庭成员身份不丢。
    const uid = getUid();
    try {
        wx.removeStorageSync(STORAGE_KEY);
    } catch (e) {}
    // 确保退出后 UID 仍在（getUid 已写入独立 key，这里再兜底一次）
    try {
        wx.setStorageSync(UID_KEY_LEGACY, uid);
    } catch (e) {}
}

// 把微信头像临时路径转成 base64 持久化（临时路径下次启动会失效）
function normalizeAvatar(filePath, done) {
    if (!filePath) {
        done('');
        return;
    }
    const fm = wx.getFileSystemManager && wx.getFileSystemManager();
    if (!fm || typeof fm.readFile !== 'function') {
        done(String(filePath));
        return;
    }
    fm.readFile({
        filePath: filePath,
        encoding: 'base64',
        success: function (res) {
            let mime = 'image/jpeg';
            if (/\.png$/i.test(filePath)) mime = 'image/png';
            else if (/\.gif$/i.test(filePath)) mime = 'image/gif';
            done('data:' + mime + ';base64,' + res.data);
        },
        fail: function () { done(String(filePath)); },
    });
}

module.exports = {
    STORAGE_KEY: STORAGE_KEY,
    getUid: getUid,
    makeUid: makeUid,
    readProfile: readProfile,
    isLoggedIn: isLoggedIn,
    saveProfile: saveProfile,
    clearProfile: clearProfile,
    normalizeAvatar: normalizeAvatar,
};
