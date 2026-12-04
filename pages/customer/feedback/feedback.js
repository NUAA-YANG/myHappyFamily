const { feedbacks } = require('../../../utils/store');

Page({
    data: {
        name: '',
        content: '',
        submitting: false,
        showTip: false,
        tipKind: 'warn',
        tipText: '',
    },

    onUnload() {
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
    },

    showTip(text, kind) {
        const self = this;
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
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

    onNameInput(event) {
        this.setData({ name: event.detail.value });
    },

    onContentInput(event) {
        this.setData({ content: event.detail.value });
    },

    submit() {
        const self = this;
        const name = self.data.name.trim();
        const content = self.data.content.trim();
        if (!name) {
            self.showTip('请填写反馈人姓名', 'warn');
            return;
        }
        if (!content) {
            self.showTip('请填写反馈内容', 'warn');
            return;
        }
        if (self.data.submitting) return;
        self.setData({ submitting: true });
        feedbacks.create({ name: name, content: content })
            .then(function () {
                self.setData({ name: '', content: '', submitting: false });
                self.showTip('提交成功，感谢你的反馈', 'success');
            })
            .catch(function (err) {
                self.setData({ submitting: false });
                self.showTip((err && err.message) || '提交失败，请稍后重试', 'warn');
            });
    },
});
