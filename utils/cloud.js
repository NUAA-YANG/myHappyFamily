const { createMiniProgramWorkBuddyCloud } = require('./vendor/workbuddy-cloud-sdk');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');

// 预览环境可能缺少完整的 wx，做最小兜底，避免模块加载中断
const runtimeWx = typeof wx !== 'undefined' && wx ? wx : {
    getAccountInfoSync() { return { miniProgram: { appId: '' } }; },
    request(options) {
        if (options && options.fail) options.fail({ errMsg: 'request:fail 预览环境不支持网络请求' });
        return {};
    },
    getStorageSync() { return undefined; },
    setStorageSync() {},
    removeStorageSync() {},
};

const cloud = createMiniProgramWorkBuddyCloud({
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_aX2nZVQOGTVRgtobgmTsi1_sqGCObSU2c7FSg5KE0JLPqlwkOp1q9Sm',
    wx: createDiagnosticWx(runtimeWx),
});

module.exports = { cloud };
