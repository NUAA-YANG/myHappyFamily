const { categories, materials, MATERIAL_TYPES } = require('../../utils/store');

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        activeTab: 'cat',
        catList: [],
        matList: [],
        list: [],
        // 菜品材料固定五种类型，每个类型独立展示、独立新增
        materialTypes: MATERIAL_TYPES,
        activeMatType: MATERIAL_TYPES[0],
        formType: MATERIAL_TYPES[0],
        draggingId: null,
        showForm: false,
        editingId: null,
        formName: '',
        saving: false,
        showDeleteConfirm: false,
        deleteId: null,
        deleteName: '',
        removing: false,
        toastText: '',
    },

    onLoad() {
        this._rowHeight = 50;
        this._dragging = false;
        this._dragTimer = null;
        this._toastTimer = null;
        this.loadData();
    },

    onUnload() {
        this.cancelDragTimer();
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    showToast(text) {
        const self = this;
        this.setData({ toastText: text });
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(function () {
            self.setData({ toastText: '' });
        }, 1800);
    },

    // 当前 Tab 对应的数据接口：菜品类别或菜品材料
    accessFor() {
        return this.data.activeTab === 'cat' ? categories : materials;
    },

    // 写入时带上材料类型；类别保持原有两参接口
    createRecord(name, sortOrder) {
        if (this.data.activeTab === 'cat') return categories.create(name, sortOrder);
        return materials.create(name, sortOrder, this.data.formType || this.data.activeMatType);
    },

    updateRecord(item, sortOrder, typeOverride) {
        if (this.data.activeTab === 'cat') return categories.update(item.id, item.name, sortOrder);
        return materials.update(item.id, item.name, sortOrder, typeOverride || item.type || this.data.activeMatType);
    },

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([categories.list(), materials.list()])
            .then(function (results) {
                self.setData({
                    catList: results[0],
                    matList: results[1],
                    viewState: 'ready',
                });
                self.applyList();
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    // 按当前 Tab 渲染对应列表；材料只显示当前选中的类型
    applyList() {
        const list = this.data.activeTab === 'cat'
            ? this.data.catList
            : (this.data.matList || []).filter(function (m) { return m.type === this.data.activeMatType; }, this);
        this.setData({ list: list });
    },

    switchTab(event) {
        const tab = event.currentTarget.dataset.tab;
        if (!tab || tab === this.data.activeTab) return;
        this.setData({ activeTab: tab });
        this.applyList();
    },

    switchMatType(event) {
        const type = event.currentTarget.dataset.type;
        if (!type || type === this.data.activeMatType) return;
        this.setData({ activeMatType: type, formType: type });
        this.applyList();
    },

    pickFormType(event) {
        const type = event.currentTarget.dataset.type;
        if (type) this.setData({ formType: type });
    },

    openAdd() {
        this.setData({
            showForm: true,
            editingId: null,
            formName: '',
            formType: this.data.activeTab === 'mat' ? this.data.activeMatType : '',
        });
    },

    openEdit(event) {
        const ds = event.currentTarget.dataset;
        const item = this.data.list.find(function (x) { return x.id === ds.id; });
        this.setData({
            showForm: true,
            editingId: ds.id,
            formName: ds.name,
            formType: this.data.activeTab === 'mat' ? (item && item.type) || this.data.activeMatType : '',
        });
    },

    closeForm() {
        if (this.data.saving) return;
        this.setData({ showForm: false });
    },

    onNameInput(event) {
        this.setData({ formName: event.detail.value });
    },

    save() {
        const self = this;
        const name = self.data.formName.trim();
        if (!name) {
            self.showToast(self.data.activeTab === 'cat' ? '请输入类别名称' : '请输入材料名称');
            return;
        }
        if (self.data.saving) return;
        self.setData({ saving: true });

        let task;
        if (self.data.editingId) {
            const current = self.data.list.find(function (c) { return c.id === self.data.editingId; });
            const patch = Object.assign({}, current || {}, { id: self.data.editingId, name: name });
            task = self.updateRecord(patch, current ? current.sortOrder : 0, self.data.formType);
        } else {
            const maxOrder = self.data.list.reduce(function (m, c) { return Math.max(m, c.sortOrder); }, 0);
            task = self.createRecord(name, maxOrder + 1);
        }

        task.then(function () {
            self.showToast('已保存');
            self.setData({ showForm: false, saving: false });
            self.loadData();
        }).catch(function (err) {
            self.setData({ saving: false });
            self.showToast((err && err.message) || '保存失败');
        });
    },

    getTouch(event) {
        if (event && event.touches && event.touches[0]) return event.touches[0];
        if (event && event.changedTouches && event.changedTouches[0]) return event.changedTouches[0];
        return event || {};
    },

    cancelDragTimer() {
        if (this._dragTimer) {
            clearTimeout(this._dragTimer);
            this._dragTimer = null;
        }
    },

    measureRowHeight() {
        const self = this;
        try {
            wx.createSelectorQuery().in(this).selectAll('.cat-row').boundingClientRect(function (rects) {
                if (rects && rects.length) {
                    let total = 0;
                    for (let i = 0; i < rects.length; i++) {
                        total += rects[i].height || 0;
                    }
                    if (total > 0) self._rowHeight = total / rects.length;
                }
            }).exec();
        } catch (e) {
            // 预览环境不支持节点查询时保留默认行高
        }
    },

    onDragStart(event) {
        const self = this;
        const touch = this.getTouch(event);
        this.cancelDragTimer();
        this._dragging = false;
        this._dragIndex = Number(event.currentTarget.dataset.index);
        this._dragBaseIndex = this._dragIndex;
        this._startY = touch.clientY || 0;
        this._startX = touch.clientX || 0;
        this._dragTimer = setTimeout(function () {
            self._dragTimer = null;
            self._dragging = true;
            const item = self.data.list[self._dragIndex];
            self.setData({ draggingId: item ? item.id : null });
            self.measureRowHeight();
            if (wx.vibrateShort) {
                try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
            }
        }, 350);
    },

    onDragMove(event) {
        const touch = this.getTouch(event);
        const y = touch.clientY || 0;
        const x = touch.clientX || 0;
        if (!this._dragging) {
            if (Math.abs(y - this._startY) > 12 || Math.abs(x - this._startX) > 12) {
                this.cancelDragTimer();
            }
            return;
        }

        const list = this.data.list.slice();
        if (list.length < 2) return;
        const delta = y - this._startY;
        let target = this._dragBaseIndex + Math.round(delta / (this._rowHeight || 50));
        target = Math.max(0, Math.min(list.length - 1, target));
        if (target === this._dragIndex) return;

        const moved = list.splice(this._dragIndex, 1)[0];
        list.splice(target, 0, moved);
        this._dragIndex = target;
        this.setData({ list: list });
    },

    onDragEnd() {
        this.cancelDragTimer();
        if (!this._dragging) return;
        this._dragging = false;
        this.setData({ draggingId: null });

        const self = this;
        const list = this.data.list.slice();
        const tasks = list.map(function (item, i) {
            return self.updateRecord(item, i + 1);
        });
        Promise.all(tasks)
            .then(function () {
                self.showToast('顺序已保存');
                self.loadData();
            })
            .catch(function (err) {
                self.showToast((err && err.message) || '排序失败');
                self.loadData();
            });
    },

    remove(event) {
        const ds = event.currentTarget.dataset;
        this.setData({ showDeleteConfirm: true, deleteId: ds.id, deleteName: ds.name });
    },

    cancelRemove() {
        if (this.data.removing) return;
        this.setData({ showDeleteConfirm: false });
    },

    confirmRemove() {
        const self = this;
        const id = this.data.deleteId;
        if (!id || this.data.removing) return;
        this.setData({ removing: true });
        self.accessFor().remove(id)
            .then(function () {
                self.setData({ showDeleteConfirm: false, removing: false });
                self.showToast('已删除');
                self.loadData();
            })
            .catch(function (err) {
                self.setData({ removing: false });
                self.showToast((err && err.message) || '删除失败');
            });
    },
});
