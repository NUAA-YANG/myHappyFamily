const { categories, materials, dishes, MATERIAL_TYPES } = require('../../utils/store');
const DEFAULT_IMAGE = require('../../utils/default-image');
const { buildGroups } = require('../../utils/dish-groups');

Page({
    data: {
        viewState: 'loading',
        errorMsg: '',
        categories: [],
        catNames: [],
        dishList: [],
        keyword: '',
        activeCatId: 0,
        viewMode: 'all',
        groupedDishes: [],
        catIntoView: '',
        showForm: false,
        catPickerOpen: false,
        editingId: null,
        form: { name: '', catIndex: -1, catName: '', price: '', unit: '份', images: [], description: '', materials: '' },
        // 菜品材料：按五种类型分页，左右滑动切换；selectedMaterials 是选中的名称数组
        materialPages: [],
        currentMaterialItems: [],
        matScrollTop: 0,
        matPageIndex: 0,
        currentMaterialType: MATERIAL_TYPES[0],
        selectedMaterials: [],
        saving: false,
        showDeleteConfirm: false,
        deleteId: null,
        deleteName: '',
        removing: false,
        toastText: '',
    },

    onLoad() {
        this._toastTimer = null;
        this._groupOffsets = [];
        this._virtualScrollTop = 0;
        this._touchY = undefined;
        try {
            const info = wx.getSystemInfoSync();
            this._ratio = (info && info.windowWidth ? info.windowWidth : 375) / 750;
        } catch (e) {
            this._ratio = 0.5;
        }
        this.loadData();
    },

    onShow() {
        this.syncCategoryByScroll(this._virtualScrollTop || 0);
    },

    onUnload() {
        if (this._toastTimer) {
            clearTimeout(this._toastTimer);
            this._toastTimer = null;
        }
    },

    // 页面顶部时记录各分组相对视口的偏移，整页滚动时该偏移保持不变
    measureGroups() {
        const self = this;
        const groups = this.data.groupedDishes || [];
        if (groups.length === 0 || typeof wx.createSelectorQuery !== 'function') return;
        wx.createSelectorQuery().selectAll('.dish-group').boundingClientRect().exec(function (res) {
            const rects = (res && res[0]) || [];
            self._groupOffsets = rects.map(function (rect, index) {
                return {
                    id: groups[index] && groups[index].id,
                    offset: Math.max(0, Math.round(rect.top)),
                };
            });
        });
    },

    // 真机：页面滚动事件给出真实 scrollTop
    onPageScroll(event) {
        const top = (event && event.scrollTop) || 0;
        this._virtualScrollTop = top;
        this.syncCategoryByScroll(top);
    },

    // 预览器不桥接页面滚动，用手指位移累加出当前滚动位置
    onDishTouchStart(event) {
        if (event.touches && event.touches[0]) {
            this._touchY = event.touches[0].clientY;
        }
    },

    onDishTouchMove(event) {
        if (this._touchY === undefined || !event.touches || !event.touches[0]) return;
        const y = event.touches[0].clientY;
        const delta = this._touchY - y;
        this._touchY = y;
        const top = Math.max(0, (this._virtualScrollTop || 0) + delta);
        this._virtualScrollTop = top;
        this.syncCategoryByScroll(top);
    },

    onDishTouchEnd() {
        this._touchY = undefined;
    },

    // 按滚动距离切换左侧分类；顶部区域保持“全部”高亮
    syncCategoryByScroll(scrollTop) {
        if (this.data.viewMode !== 'all') return;
        const offsets = this._groupOffsets || [];
        if (offsets.length === 0) return;
        let currentId = 0;
        if (scrollTop > 10) {
            // 搜索栏 116rpx，换算成 px 后作为顶部遮挡余量
            const topPx = Math.round(116 * (this._ratio || 0.5));
            const threshold = scrollTop + topPx + 20;
            for (let i = 0; i < offsets.length; i++) {
                if (offsets[i].offset <= threshold) currentId = offsets[i].id;
                else break;
            }
        }
        if (currentId !== this.data.activeCatId) {
            this.setData({
                activeCatId: currentId,
                catIntoView: currentId === 0 ? 'cat-0' : 'cat-' + currentId,
            });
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

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([categories.list(), dishes.list(), materials.list()])
            .then(function (results) {
                const cats = results[0];
                const catMap = {};
                cats.forEach(function (c) { catMap[c.id] = c.name; });
                const list = results[1].map(function (d) {
                    return Object.assign({}, d, { catName: catMap[d.categoryId] || '未分类' });
                });
                // 保存完整菜品列表，搜索基于它过滤，清空关键词时可恢复全部
                self._allDishList = list;
                // 材料列表供菜品表单多选
                self._materialList = results[2];
                self.setData({
                    categories: cats,
                    catNames: cats.map(function (c) { return c.name; }),
                    dishList: list,
                    viewState: 'ready',
                }, function () {
                    self.applyFilter();
                    self.buildMaterialOptions();
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    // 把旧文本材料按常见分隔符拆成名称数组（多选组件基于它回显）
    splitMaterials(text) {
        return String(text || '')
            .split(/[,，、;；\n]+/)
            .map(function (s) { return s.trim(); })
            .filter(function (s) { return !!s; });
    },

    // 用材料表数据 + 当前选中项生成五页带选中态的选项，每页对应一种材料类型
    buildMaterialOptions() {
        const selected = this.data.selectedMaterials || [];
        const list = this._materialList || [];
        const pages = MATERIAL_TYPES.map(function (type) {
            const items = list.filter(function (m) {
                return (m.type || '其他') === type;
            }).map(function (m) {
                return { id: m.id, name: m.name, selected: selected.indexOf(m.name) >= 0 };
            });
            return { type: type, items: items };
        });
        const index = Math.max(0, Math.min(pages.length - 1, this.data.matPageIndex || 0));
        this.setData({
            materialPages: pages,
            currentMaterialItems: pages[index] ? pages[index].items : [],
        }, this.measureMaterialScroll.bind(this));
    },

    // 测量材料内容与可视区高度，用于限制区域内小幅上下滑动的范围
    measureMaterialScroll() {
        const self = this;
        if (typeof wx.createSelectorQuery !== 'function') return;
        try {
            wx.createSelectorQuery().in(this).select('.material-scroll').boundingClientRect(function (rect) {
                if (rect && rect.height) self._matContentHeight = rect.height;
            }).exec();
            wx.createSelectorQuery().in(this).select('.material-viewport').boundingClientRect(function (rect) {
                if (rect && rect.height) self._matViewportHeight = rect.height;
            }).exec();
        } catch (e) {
            // 预览器不支持节点查询时保留已有高度，不阻断选择
        }
    },

    clampMatScroll(value) {
        // 外框上下各有 14rpx 内边距，计算可滚动距离时扣掉，避免多滑出空白
        const padding = 28 * (this._ratio || 0.5);
        const visible = Math.max(0, (this._matViewportHeight || 0) - padding);
        const max = Math.max(0, (this._matContentHeight || 0) - visible);
        return Math.max(0, Math.min(value, max));
    },

    // 切换材料类型页，只渲染当前页，避免滑动容器内容溢出到下方图片区
    setMaterialPage(index) {
        if (!Number.isFinite(index) || index < 0 || index >= this.data.materialPages.length) return;
        const page = this.data.materialPages[index];
        this.setData({
            matPageIndex: index,
            currentMaterialType: page.type,
            currentMaterialItems: page.items || [],
            matScrollTop: 0,
        }, this.measureMaterialScroll.bind(this));
    },

    // 左右滑动切换类型；超过三行时在区域内上下小幅滑动
    onMatTouchStart(event) {
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        this._matStartX = touch.clientX;
        this._matStartY = touch.clientY;
        this._matStartScroll = this.data.matScrollTop || 0;
    },

    onMatTouchMove(event) {
        if (this._matStartY === undefined || this._matStartX === undefined) return;
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        const dx = touch.clientX - this._matStartX;
        const dy = touch.clientY - this._matStartY;
        if (Math.abs(dy) <= Math.abs(dx) || Math.abs(dy) < 4) return;
        const next = this.clampMatScroll(this._matStartScroll + (this._matStartY - touch.clientY));
        if (next !== this.data.matScrollTop) this.setData({ matScrollTop: next });
    },

    onMatTouchEnd(event) {
        if (this._matStartX === undefined || this._matStartY === undefined) return;
        const touch = event && event.changedTouches && event.changedTouches[0];
        const endX = touch ? touch.clientX : this._matStartX;
        const endY = touch ? touch.clientY : this._matStartY;
        const dx = endX - this._matStartX;
        const dy = endY - this._matStartY;
        this._matStartX = undefined;
        this._matStartY = undefined;
        if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
        this.setMaterialPage(this.data.matPageIndex + (dx < 0 ? 1 : -1));
    },

    // 编辑时定位到第一个已选材料所在的类型页
    firstSelectedPage(selectedNames) {
        const selected = selectedNames || [];
        if (selected.length === 0) return 0;
        const list = this._materialList || [];
        for (let i = 0; i < selected.length; i++) {
            const found = list.find(function (m) { return m.name === selected[i]; });
            if (found) {
                const index = MATERIAL_TYPES.indexOf(found.type || '其他');
                if (index >= 0) return index;
            }
        }
        return 0;
    },

    // 点选/取消一个材料，同时同步到 form.materials 供保存使用
    toggleMaterial(event) {
        const name = event.currentTarget.dataset.name;
        if (!name) return;
        const selected = (this.data.selectedMaterials || []).slice();
        const idx = selected.indexOf(name);
        if (idx >= 0) selected.splice(idx, 1);
        else selected.push(name);
        const form = Object.assign({}, this.data.form);
        form.materials = selected.join('、');
        this.setData({ selectedMaterials: selected, form: form });
        this.buildMaterialOptions();
    },

    onSearchInput(event) {
        this.setData({ keyword: event.detail.value });
    },

    doSearch() {
        // 基于完整列表本地过滤：清空关键词时恢复全部菜品，不再残留上次搜索结果
        const full = this._allDishList || this.data.dishList;
        const kw = this.data.keyword.trim();
        const matched = kw
            ? full.filter(function (d) { return d.name.indexOf(kw) >= 0; })
            : full.slice();
        this.setData({ dishList: matched }, this.applyFilter.bind(this));
    },

    selectCat(event) {
        const id = Number(event.currentTarget.dataset.id);
        this.setData({
            viewMode: id === 0 ? 'all' : 'cat',
            activeCatId: id,
        }, this.applyFilter.bind(this));
    },

    applyFilter() {
        const self = this;
        const kw = this.data.keyword.trim();
        const catId = this.data.activeCatId;
        const all = this.data.viewMode === 'all';
        const matched = this.data.dishList.filter(function (d) {
            const matchCat = all || d.categoryId === catId;
            const matchKw = !kw || d.name.indexOf(kw) >= 0;
            return matchCat && matchKw;
        });

        let groups;
        if (all) {
            groups = buildGroups(this.data.categories, matched);
        } else {
            const cat = this.data.categories.find(function (c) { return c.id === catId; });
            groups = matched.length > 0
                ? [{ id: catId, name: cat ? cat.name : '菜品', dishes: matched }]
                : [];
        }

        this.setData({
            groupedDishes: groups,
            activeCatId: all ? 0 : catId,
            catIntoView: all ? 'cat-0' : 'cat-' + catId,
        }, function () {
            self._virtualScrollTop = 0;
            self._groupOffsets = [];
            if (typeof wx.pageScrollTo === 'function') {
                wx.pageScrollTo({ scrollTop: 0, duration: 0 });
            }
            setTimeout(self.measureGroups.bind(self), 80);
        });
    },

    openAdd() {
        const self = this;
        let catIndex = this.data.categories.length > 0 ? 0 : -1;
        if (this.data.activeCatId !== 0) {
            this.data.categories.forEach(function (c, i) {
                if (c.id === this.data.activeCatId) catIndex = i;
            }, this);
        }
        const catName = catIndex >= 0 ? this.data.categories[catIndex].name : '';
        this.setData({
            showForm: true,
            catPickerOpen: false,
            editingId: null,
            selectedMaterials: [],
            matScrollTop: 0,
            matPageIndex: 0,
            currentMaterialType: MATERIAL_TYPES[0],
            form: { name: '', catIndex: catIndex, catName: catName, price: '', unit: '份', images: [], description: '', materials: '' },
        }, function () {
            self.buildMaterialOptions();
        });
    },

    openEdit(event) {
        const self = this;
        const id = event.currentTarget.dataset.id;
        const d = self.data.dishList.find(function (x) { return x.id === id; });
        if (!d) return;
        let catIndex = -1;
        let catName = '';
        self.data.categories.forEach(function (c, i) {
            if (c.id === d.categoryId) {
                catIndex = i;
                catName = c.name;
            }
        });
        let images = Array.isArray(d.images) ? d.images.slice(0, 3) : [];
        if (images.length === 0 && d.imageUrl) images = [d.imageUrl];
        const selectedMaterials = self.splitMaterials(d.materials);
        const pageIndex = self.firstSelectedPage(selectedMaterials);
        self.setData({
            showForm: true,
            catPickerOpen: false,
            editingId: id,
            selectedMaterials: selectedMaterials,
            matScrollTop: 0,
            matPageIndex: pageIndex,
            currentMaterialType: MATERIAL_TYPES[pageIndex],
            form: {
                name: d.name,
                catIndex: catIndex,
                catName: catName,
                price: String(d.price),
                unit: d.unit,
                images: images,
                description: d.description || '',
                materials: selectedMaterials.join('、'),
            },
        }, function () {
            self.buildMaterialOptions();
        });
    },

    closeForm() {
        if (this.data.saving) return;
        this.setData({ showForm: false, catPickerOpen: false });
    },

    onFieldInput(event) {
        const field = event.currentTarget.dataset.field;
        const form = Object.assign({}, this.data.form);
        form[field] = event.detail.value;
        this.setData({ form: form });
    },

    toggleCatSelect() {
        this.setData({ catPickerOpen: !this.data.catPickerOpen });
    },

    pickCat(event) {
        const index = Number(event.currentTarget.dataset.index);
        const cat = this.data.categories[index];
        if (!cat) return;
        const form = Object.assign({}, this.data.form);
        form.catIndex = index;
        form.catName = cat.name;
        this.setData({ form: form, catPickerOpen: false });
    },

    chooseImages() {
        const self = this;
        const remain = 3 - self.data.form.images.length;
        if (remain <= 0) {
            self.showToast('最多上传 3 张图片');
            return;
        }
        if (typeof wx.chooseMedia !== 'function' && typeof wx.chooseImage !== 'function') {
            self.showToast('当前预览环境不支持选择本地图片');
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
            self.showToast('当前环境不支持读取本地图片');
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
            const form = Object.assign({}, self.data.form);
            form.images = form.images.concat(valid).slice(0, 3);
            self.setData({ form: form });
        });
    },

    removeImage(event) {
        const index = Number(event.currentTarget.dataset.index);
        const form = Object.assign({}, this.data.form);
        form.images = form.images.filter(function (_, i) { return i !== index; });
        this.setData({ form: form });
    },

    save() {
        const self = this;
        const f = self.data.form;
        const name = f.name.trim();
        if (!name) {
            self.showToast('请输入菜品名称');
            return;
        }
        if (f.catIndex < 0 || f.catIndex >= self.data.categories.length) {
            self.showToast('请选择类别');
            return;
        }
        const price = Number(f.price);
        if (!Number.isFinite(price) || price < 0) {
            self.showToast('请输入正确单价');
            return;
        }
        const images = Array.isArray(f.images) ? f.images.slice(0, 3) : [];
        if (self.data.saving) return;
        self.setData({ saving: true });

        const payload = {
            name: name,
            categoryId: self.data.categories[f.catIndex].id,
            price: price,
            unit: f.unit.trim() || '份',
            imageUrl: images.length > 0 ? images[0] : DEFAULT_IMAGE,
            images: images,
            description: f.description.trim(),
            materials: (f.materials || '').trim(),
        };

        let task;
        if (self.data.editingId) {
            task = dishes.update(self.data.editingId, payload);
        } else {
            task = dishes.create(payload);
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
        dishes.remove(id)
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
