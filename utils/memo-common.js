// 朝花夕拾公共工具：日期格式化、本地选图转 data URL、详情弹窗多图轮播
function pad(n) {
    return n < 10 ? '0' + n : String(n);
}

function dayKey(value) {
    if (!value) return '';
    const d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function formatDateTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return dayKey(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

// 从相册/相机选图并读成 data URL，done(imgs, errMsg)
function pickImages(max, done) {
    const finish = typeof done === 'function' ? done : function () {};
    if (typeof wx.chooseMedia !== 'function' && typeof wx.chooseImage !== 'function') {
        finish([], '当前预览环境不支持选择本地图片');
        return;
    }
    const useMedia = typeof wx.chooseMedia === 'function';
    const options = {
        count: max,
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: function (res) {
            const paths = res.tempFiles
                ? res.tempFiles.map(function (f) { return f.tempFilePath || f.path; }).filter(Boolean)
                : (res.tempFilePaths || []);
            readImages(paths, max, finish);
        },
        fail: function () { finish([], ''); },
    };
    if (useMedia) options.mediaType = ['image'];
    (useMedia ? wx.chooseMedia : wx.chooseImage)(options);
}

function readImages(paths, max, done) {
    const fm = typeof wx.getFileSystemManager === 'function' ? wx.getFileSystemManager() : null;
    if (!fm || typeof fm.readFile !== 'function') {
        done([], '当前环境不支持读取本地图片');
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
        done(imgs.filter(function (x) { return !!x; }).slice(0, max), '');
    });
}

// 详情弹窗轮播：按 3 秒自动切换，支持左右滑动；页面内字段 detailImages/detailImageIndex/detailCurrentImage
const carouselMethods = {
    openCarousel(images) {
        const list = Array.isArray(images) ? images.slice() : [];
        this.stopCarousel();
        this._carouselStopped = false;
        this.setData({
            detailImages: list,
            detailImageIndex: 0,
            detailCurrentImage: list[0] || '',
        }, this.startCarousel.bind(this));
    },

    startCarousel() {
        this.stopCarousel();
        if (this._carouselStopped) return;
        const images = this.data.detailImages || [];
        if (images.length <= 1) return;
        const self = this;
        this._carouselTimer = setInterval(function () {
            if (!self.data.showDetail) {
                self.stopCarousel();
                return;
            }
            const next = (self.data.detailImageIndex + 1) % images.length;
            self.setData({ detailImageIndex: next, detailCurrentImage: images[next] || '' });
        }, 3000);
    },

    stopCarousel() {
        if (this._carouselTimer) {
            clearInterval(this._carouselTimer);
            this._carouselTimer = null;
        }
    },

    setCarouselImage(index) {
        const images = this.data.detailImages || [];
        if (images.length <= 1) return;
        const next = (index + images.length) % images.length;
        this.setData({ detailImageIndex: next, detailCurrentImage: images[next] || '' });
    },

    onCarouselTouchStart(event) {
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        this._carouselStartX = touch.clientX;
    },

    onCarouselTouchEnd(event) {
        if (this._carouselStartX === undefined) return;
        const touch = event && event.changedTouches && event.changedTouches[0];
        const endX = touch ? touch.clientX : this._carouselStartX;
        const dx = endX - this._carouselStartX;
        this._carouselStartX = undefined;
        if (Math.abs(dx) < 40) return;
        // 用户手动滑动后停止自动轮播，之后只手动切换
        this._carouselStopped = true;
        this.stopCarousel();
        this.setCarouselImage(this.data.detailImageIndex + (dx < 0 ? 1 : -1));
    },
};

// 详情图片容器：用隐藏图片实测每张宽高比，取最大值决定容器高度；
// 容器宽约 600rpx，高度按最大比例换算并限制在 360~720rpx，避免弹窗被撑爆
const imageMeasureMethods = {
    onCarouselImageLoad(event) {
        const index = Number(event.currentTarget.dataset.index);
        const info = event.detail || {};
        if (!info.width || !info.height || isNaN(index)) return;
        const sizes = Object.assign({}, this.data.carouselImageSizes || {});
        sizes[index] = Number(info.height) / Number(info.width);
        let maxRatio = 0;
        Object.keys(sizes).forEach(function (k) {
            const r = Number(sizes[k]);
            if (r > maxRatio) maxRatio = r;
        });
        if (!maxRatio) return;
        let height = Math.round(600 * maxRatio);
        height = Math.max(360, Math.min(720, height));
        const patch = { carouselImageSizes: sizes };
        if (this.data.carouselImageHeight !== height) patch.carouselImageHeight = height;
        this.setData(patch);
    },
};

// 详情页点图放大查看：页面内全屏，支持左右切换与计数（兼容预览器）
const imagePreviewMethods = {
    openImagePreview(event) {
        const src = event && event.currentTarget && event.currentTarget.dataset.src;
        const images = this.data.detailImages || [];
        if (!src && !images.length) return;
        const current = src ? images.indexOf(src) : 0;
        this.setData({
            showImagePreview: true,
            previewImages: images,
            previewIndex: current >= 0 ? current : 0,
            previewStartX: undefined,
        });
    },

    closeImagePreview() {
        this.setData({ showImagePreview: false });
    },

    previewNoop() {},

    onPreviewTouchStart(event) {
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        this._previewStartX = touch.clientX;
    },

    onPreviewTouchEnd(event) {
        if (this._previewStartX === undefined) return;
        const touch = event && event.changedTouches && event.changedTouches[0];
        const endX = touch ? touch.clientX : this._previewStartX;
        const dx = endX - this._previewStartX;
        this._previewStartX = undefined;
        if (Math.abs(dx) < 40) return;
        this.switchPreview(dx < 0 ? 1 : -1);
    },

    switchPreview(step) {
        const images = this.data.previewImages || [];
        if (images.length <= 1) return;
        const next = (this.data.previewIndex + step + images.length) % images.length;
        this.setData({ previewIndex: next });
    },

    previewPrev() {
        this.switchPreview(-1);
    },

    previewNext() {
        this.switchPreview(1);
    },
};

// 三个记录页共用逻辑：表单输入、日期选择、新增/编辑/删除、详情
const recordMethods = {
    notify(message) {
        const self = this;
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.setData({ toast: message });
        this._toastTimer = setTimeout(function () {
            self.setData({ toast: '' });
            self._toastTimer = null;
        }, 2200);
    },

    applyFilter() {
        const date = String(this.data.filterDate || '').trim();
        const field = this.data.dateField;
        const all = this.data.allList || [];
        const list = date ? all.filter(function (item) {
            return String(item[field] || '').indexOf(date) === 0;
        }) : all;
        this.setData({ list: list });
    },

    onFieldInput(event) {
        const field = event.currentTarget.dataset.field;
        if (!field) return;
        const patch = {};
        patch['form.' + field] = (event.detail && event.detail.value) || '';
        this.setData(patch);
    },

    onDateChange(event) {
        const field = event.currentTarget.dataset.field;
        if (!field) return;
        const patch = {};
        patch['form.' + field] = (event.detail && event.detail.value) || '';
        this.setData(patch);
    },

    onFilterDateChange(event) {
        this.setData({ filterDate: (event.detail && event.detail.value) || '' }, this.applyFilter.bind(this));
    },

    clearFilter() {
        this.setData({ filterDate: '' }, this.applyFilter.bind(this));
    },

    useToday() {
        const patch = {};
        patch['form.' + this.data.dateField] = dayKey(new Date());
        this.setData(patch);
    },

    closeForm() {
        if (this.data.saving) return;
        this.setData({ showForm: false, editingId: null });
    },

    chooseImages() {
        const self = this;
        const max = this.data.maxImages || 3;
        const remain = max - (this.data.form.images || []).length;
        if (remain <= 0) {
            this.notify('最多上传 ' + max + ' 张图片');
            return;
        }
        pickImages(remain, function (imgs, errMsg) {
            if (errMsg) {
                self.notify(errMsg);
                return;
            }
            if (!imgs || imgs.length === 0) return;
            const form = Object.assign({}, self.data.form);
            form.images = form.images.concat(imgs).slice(0, max);
            self.setData({ form: form });
        });
    },

    removeImage(event) {
        const index = Number(event.currentTarget.dataset.index);
        const form = Object.assign({}, this.data.form);
        form.images = (form.images || []).filter(function (_, i) { return i !== index; });
        this.setData({ form: form });
    },

    openEdit(event) {
        const id = event.currentTarget.dataset.id;
        const item = (this.data.list || []).find(function (x) { return String(x.id) === String(id); });
        if (!item) return;
        this.setData({
            showForm: true,
            saving: false,
            editingId: item.id,
            form: this.buildForm(item),
        });
    },

    save() {
        const self = this;
        if (this.data.saving) return;
        const f = this.data.form;
        const errorText = this.validateForm(f);
        if (errorText) {
            this.notify(errorText);
            return;
        }
        const payload = this.buildPayload(f);
        this.setData({ saving: true });
        const task = this.data.editingId
            ? this._store.update(this.data.editingId, payload)
            : this._store.create(payload);
        task.then(function () {
            const editing = !!self.data.editingId;
            self.setData({ saving: false, showForm: false, editingId: null });
            self.notify(editing ? '已保存修改' : self.data.addedText);
            self.loadData();
        }).catch(function (err) {
            self.setData({ saving: false });
            self.notify((err && err.message) || '保存失败');
        });
    },

    askDelete(event) {
        const id = event.currentTarget.dataset.id;
        const item = (this.data.list || []).find(function (x) { return String(x.id) === String(id); });
        if (!item) return;
        this.setData({ showConfirm: true, deleteTarget: item });
    },

    cancelDelete() {
        this.setData({ showConfirm: false, deleteTarget: null });
    },

    confirmDelete() {
        const self = this;
        const target = this.data.deleteTarget;
        if (!target || this.data.deleting) return;
        this.setData({ deleting: true });
        this._store.remove(target.id).then(function () {
            self.setData({ deleting: false, showConfirm: false, deleteTarget: null });
            self.notify('已删除记录');
            self.loadData();
        }).catch(function (err) {
            self.setData({ deleting: false });
            self.notify((err && err.message) || '删除失败');
        });
    },

    openDetail(event) {
        const id = event.currentTarget.dataset.id;
        const item = (this.data.list || []).find(function (x) { return String(x.id) === String(id); });
        if (!item) return;
        this.setData({ showDetail: true, detailItem: item });
        this.openCarousel(item.images || []);
    },

    closeDetail() {
        this.stopCarousel();
        this.setData({ showDetail: false });
    },

    noop() {},
};

module.exports = {
    pad: pad,
    dayKey: dayKey,
    formatDateTime: formatDateTime,
    pickImages: pickImages,
    carouselMethods: carouselMethods,
    imageMeasureMethods: imageMeasureMethods,
    imagePreviewMethods: imagePreviewMethods,
    recordMethods: recordMethods,
};
