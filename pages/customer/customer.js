const { categories, dishes, orders } = require('../../utils/store');
const { buildGroups } = require('../../utils/dish-groups');
const historyIcon = require('../../utils/history-icon');
const { imagePreviewMethods, imageMeasureMethods } = require('../../utils/memo-common');

// 点菜草稿：购物车 + 备注，存本机缓存，未下单前退出再进可恢复
const CART_KEY = 'xiange_customer_cart';
const NOTE_KEY = 'xiange_customer_note';

Page(Object.assign({}, imageMeasureMethods, imagePreviewMethods, {
    data: {
        viewState: 'loading',
        errorMsg: '',
        categories: [],
        dishes: [],
        activeCatId: 0,
        viewMode: 'all',
        groupedDishes: [],
        catIntoView: '',
        // 菜品区最小高度按窗口高度加余量，保证筛选后仍有滚动空间
        panelMinHeight: 700,
        cart: {},
        totalCount: 0,
        totalPrice: 0,
        cartLines: [],
        showCartDetail: false,
        showSubmit: false,
        customerName: '',
        note: '',
        submitting: false,
        showTip: false,
        tipKind: '',
        tipText: '',
        lastCount: 0,
        // 菜品名称模糊搜索：searchKeyword 为输入框内容，appliedKeyword 为已生效的过滤词
        searchKeyword: '',
        appliedKeyword: '',
        searchActive: false,
        showDishModal: false,
        modalDish: null,
        modalImages: [],
        modalImageIndex: 0,
        modalCurrentImage: '',
        modalHeight: 560,
        showImagePreview: false,
        previewImages: [],
        previewIndex: 0,
        carouselImageSizes: {},
        carouselImageHeight: 480,
        historyIcon: historyIcon,
    },

    onLoad() {
        this._groupOffsets = [];
        this._virtualScrollTop = 0;
        this._touchY = undefined;
        let windowWidth = 375;
        let windowHeight = 667;
        try {
            const info = wx.getSystemInfoSync();
            if (info && info.windowWidth) windowWidth = info.windowWidth;
            if (info && info.windowHeight) windowHeight = info.windowHeight;
        } catch (e) {
            // 取不到系统信息时用常见机型尺寸兜底
        }
        this._ratio = windowWidth / 750;
        // 菜品区至少比可视区高出一截，单类别菜品少时页面也能上下滚动
        // 菜品详情弹窗用固定 px 高度，避免 vh 在预览器失效导致内容区无法滚动
        this.setData({
            panelMinHeight: windowHeight + 120,
            modalHeight: Math.min(windowHeight - 32, Math.round(windowHeight * 0.86)),
        });
        this.restoreDraft();
        this.loadData();
    },

    onShow() {
        // 从其他页面返回后按当前滚动位置恢复联动
        this.syncCategoryByScroll(this._virtualScrollTop || 0);
    },

    onUnload() {
        this.stopModalAutoPlay();
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
    },

    // 页面顶部时记录各分组相对视口的偏移；整页滚动时该偏移不变，可直接比对滚动距离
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
            // 固定头部 = 96rpx 标题栏 + 96rpx 搜索栏
            const topPx = Math.round(192 * (this._ratio || 0.5));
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

    // 恢复本机草稿：缓存不可用时静默降级，不影响点菜主流程
    restoreDraft() {
        let cart = {};
        let note = '';
        try {
            const savedCart = wx.getStorageSync(CART_KEY);
            if (savedCart && typeof savedCart === 'object' && !Array.isArray(savedCart)) {
                Object.keys(savedCart).forEach(function (key) {
                    const qty = Number(savedCart[key]);
                    if (Number.isFinite(qty) && qty > 0) cart[key] = Math.floor(qty);
                });
            }
            note = wx.getStorageSync(NOTE_KEY) || '';
        } catch (e) {
            cart = {};
            note = '';
        }
        this.setData({ cart: cart, note: String(note) });
    },

    // 保存草稿：显式传参，避免 setData 异步导致读到旧值
    saveDraft(cart, note) {
        try {
            wx.setStorageSync(CART_KEY, cart || this.data.cart);
            wx.setStorageSync(NOTE_KEY, note === undefined ? this.data.note : note);
        } catch (e) {
            // 存储不可用时不阻断点菜
        }
    },

    // 清空草稿（下单成功或用户主动清空后调用）
    clearDraft() {
        this.saveDraft({}, '');
    },

    // 通用页面内提示：5 秒自动关闭；点击遮罩可提前关闭
    showTipMessage(text, kind) {
        if (this.tipTimer) {
            clearTimeout(this.tipTimer);
            this.tipTimer = null;
        }
        const self = this;
        this.setData({
            showTip: true,
            tipText: text,
            tipKind: kind || 'warn',
        });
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

    loadData() {
        const self = this;
        self.setData({ viewState: 'loading', errorMsg: '' });
        Promise.all([categories.list(), dishes.list()])
            .then(function (results) {
                const cats = results[0];
                const dishList = results[1];
                self.setData({
                    categories: cats,
                    dishes: dishList,
                    activeCatId: 0,
                    viewMode: 'all',
                    viewState: 'ready',
                }, function () {
                    // 菜品加载完成后重算草稿：自动剔除已下架菜品
                    self.updateCart(self.data.cart, true);
                });
            })
            .catch(function (err) {
                self.setData({ viewState: 'error', errorMsg: (err && err.message) || '未知错误' });
            });
    },

    // 搜索框输入：只记录文字，点击「搜索」后才生效
    onSearchInput(event) {
        this.setData({ searchKeyword: (event && event.detail && event.detail.value) || '' });
    },

    // 点击搜索：按菜名模糊匹配；留空则恢复显示全部菜品
    doSearch() {
        const keyword = String(this.data.searchKeyword || '').trim();
        this.setData({
            appliedKeyword: keyword,
            searchActive: !!keyword,
            viewMode: 'all',
            activeCatId: 0,
            catIntoView: 'cat-0',
        }, function () {
            this.updateCart(this.data.cart, true);
        }.bind(this));
    },

    // 清空搜索框并恢复全部菜品
    clearSearch() {
        this.setData({
            searchKeyword: '',
            appliedKeyword: '',
            searchActive: false,
            viewMode: 'all',
            activeCatId: 0,
            catIntoView: 'cat-0',
        }, function () {
            this.updateCart(this.data.cart, true);
        }.bind(this));
    },

    // 点击左侧分类：筛选只显示该分类菜品；搜索词仍生效，在结果内继续按分类筛选
    selectCategory(event) {
        const id = Number(event.currentTarget.dataset.id);
        this.setData({
            viewMode: id === 0 ? 'all' : 'cat',
            activeCatId: id,
            catIntoView: id === 0 ? 'cat-0' : 'cat-' + id,
        }, this.refreshActiveDishes.bind(this));
    },

    refreshActiveDishes() {
        this.updateCart(this.data.cart, true);
    },

    // 点击菜品图片打开页面内悬浮窗，展示大图与完整信息（不依赖页面跳转）
    openDishModal(event) {
        const id = event.currentTarget.dataset.id;
        if (id === undefined || id === null || id === '') return;
        const dish = this.data.dishes.find(function (d) { return String(d.id) === String(id); });
        if (!dish) return;
        let images = Array.isArray(dish.images) ? dish.images.slice(0, 3) : [];
        if (images.length === 0 && dish.imageUrl) images = [dish.imageUrl];
        this.setData({
            showDishModal: true,
            modalImages: images,
            modalImageIndex: 0,
            modalCurrentImage: images[0] || '',
            modalDish: {
                id: dish.id,
                name: dish.name,
                imageUrl: dish.imageUrl || '',
                price: dish.price,
                unit: dish.unit || '份',
                materials: dish.materials || '',
                description: dish.description || '',
                quantity: this.data.cart[dish.id] || 0,
            },
        }, function () {
            this._modalStopped = false;
            this.startModalAutoPlay();
        }.bind(this));
    },

    closeDishModal() {
        this.stopModalAutoPlay();
        this.setData({ showDishModal: false });
    },

    // 多张图片每 3 秒自动切换到下一张，首尾循环
    startModalAutoPlay() {
        this.stopModalAutoPlay();
        if (this._modalStopped) return;
        const images = this.data.modalImages || [];
        if (images.length <= 1) return;
        const self = this;
        this._modalTimer = setInterval(function () {
            if (!self.data.showDishModal) {
                self.stopModalAutoPlay();
                return;
            }
            const next = (self.data.modalImageIndex + 1) % images.length;
            self.setData({
                modalImageIndex: next,
                modalCurrentImage: images[next] || '',
            });
        }, 3000);
    },

    stopModalAutoPlay() {
        if (this._modalTimer) {
            clearInterval(this._modalTimer);
            this._modalTimer = null;
        }
    },

    // 手动切换图片后重新计时，避免刚划完立刻又自动跳
    setModalImage(index) {
        const images = this.data.modalImages || [];
        if (images.length <= 1) return;
        const next = (index + images.length) % images.length;
        this.setData({
            modalImageIndex: next,
            modalCurrentImage: images[next] || '',
        });
    },

    onModalImgTouchStart(event) {
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        this._modalTouchX = touch.clientX;
        this._modalTouchY = touch.clientY;
    },

    onModalImgTouchEnd(event) {
        if (this._modalTouchX === undefined || this._modalTouchY === undefined) return;
        const touch = event && event.changedTouches && event.changedTouches[0];
        const endX = touch ? touch.clientX : this._modalTouchX;
        const endY = touch ? touch.clientY : this._modalTouchY;
        const dx = endX - this._modalTouchX;
        const dy = endY - this._modalTouchY;
        this._modalTouchX = undefined;
        this._modalTouchY = undefined;
        if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
        // 用户手动滑动后停止自动轮播
        this._modalStopped = true;
        this.stopModalAutoPlay();
        this.setModalImage(this.data.modalImageIndex + (dx < 0 ? 1 : -1));
    },

    increase(event) {
        const id = event.currentTarget.dataset.id;
        const cart = Object.assign({}, this.data.cart);
        cart[id] = (cart[id] || 0) + 1;
        this.updateCart(cart);
    },

    decrease(event) {
        const id = event.currentTarget.dataset.id;
        const cart = Object.assign({}, this.data.cart);
        const next = (cart[id] || 0) - 1;
        if (next <= 0) {
            delete cart[id];
        } else {
            cart[id] = next;
        }
        this.updateCart(cart);
    },

    // 从已选清单移除菜品（不影响云端菜品档案）
    removeLine(event) {
        const id = event.currentTarget.dataset.id;
        const cart = Object.assign({}, this.data.cart);
        delete cart[id];
        this.updateCart(cart);
    },

    updateCart(cart, resetScroll) {
        let totalCount = 0;
        let totalPrice = 0;
        const lines = [];
        const self = this;
        const validIds = {};
        this.data.dishes.forEach(function (d) { validIds[d.id] = true; });

        // 草稿可能含已下架菜品，按当前菜品表过滤后再参与计算
        const cleanCart = {};
        Object.keys(cart || {}).forEach(function (key) {
            const qty = Number(cart[key]);
            if (validIds[key] && Number.isFinite(qty) && qty > 0) cleanCart[key] = Math.floor(qty);
        });

        this.data.dishes.forEach(function (d) {
            const qty = cleanCart[d.id] || 0;
            if (qty > 0) {
                totalCount += qty;
                const amount = Math.round(d.price * qty * 100) / 100;
                totalPrice += amount;
                lines.push({ id: d.id, name: d.name, price: d.price, quantity: qty, amount: amount });
            }
        });
        totalPrice = Math.round(totalPrice * 100) / 100;

        // “全部”视图按左侧类别顺序分组；单类别视图只保留当前类别一组
        const all = this.data.viewMode === 'all';
        let source = this.data.dishes;
        // 菜名模糊搜索：大小写不敏感的子串匹配；关键词为空时不筛选（显示全部）
        const keyword = String(self.data.appliedKeyword || '').trim().toLowerCase();
        if (keyword) {
            source = source.filter(function (d) {
                return String(d.name || '').toLowerCase().indexOf(keyword) >= 0;
            });
        }
        if (!all) {
            source = source.filter(function (d) { return d.categoryId === self.data.activeCatId; });
        }
        const groups = buildGroups(this.data.categories, source, function (d) {
            return Object.assign({}, d, { quantity: cleanCart[d.id] || 0 });
        });

        const patch = {
            cart: cleanCart,
            totalCount: totalCount,
            totalPrice: totalPrice,
            cartLines: lines,
            groupedDishes: groups,
        };
        // 悬浮窗打开时同步数量，保证弹窗内加减与列表一致
        if (self.data.showDishModal && self.data.modalDish) {
            patch['modalDish.quantity'] = cleanCart[self.data.modalDish.id] || 0;
        }
        if (resetScroll) {
            patch.catIntoView = all ? 'cat-0' : 'cat-' + self.data.activeCatId;
        }
        self.setData(patch, function () {
            if (resetScroll) {
                self._virtualScrollTop = 0;
                self._groupOffsets = [];
                if (typeof wx.pageScrollTo === 'function') {
                    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
                }
                setTimeout(self.measureGroups.bind(self), 80);
            }
        });
        self.saveDraft(cleanCart);
    },

    toggleCartDetail() {
        this.setData({ showCartDetail: !this.data.showCartDetail });
    },

    closeCartDetail() {
        this.setData({ showCartDetail: false });
    },

    openSubmit() {
        if (this.data.totalCount === 0) return;
        this.setData({ showSubmit: true });
    },

    closeSubmit() {
        if (this.data.submitting) return;
        this.setData({ showSubmit: false });
    },

    onNameInput(event) {
        this.setData({ customerName: event.detail.value });
    },

    onNoteInput(event) {
        const value = event.detail.value;
        this.setData({ note: value });
        this.saveDraft(this.data.cart, value);
    },

    confirmSubmit() {
        const self = this;
        const name = self.data.customerName.trim();
        if (!name) {
            self.showTipMessage('请填写点餐人姓名', 'warn');
            return;
        }
        if (self.data.submitting) return;
        self.setData({ submitting: true });

        const items = self.data.cartLines.map(function (line) {
            return {
                dishId: line.id,
                name: line.name,
                price: line.price,
                unit: self.unitOf(line.id),
                quantity: line.quantity,
                amount: line.amount,
            };
        });

        orders.create({
            customerName: name,
            note: self.data.note.trim(),
            total: self.data.totalPrice,
            items: items,
        })
            .then(function () {
                const submittedCount = self.data.totalCount;
                // 下单成功后立即清空当前选择与草稿，提示消失后直接回到点菜页
                self.updateCart({});
                self.clearDraft();
                if (self.successTimer) {
                    clearTimeout(self.successTimer);
                }
                self.setData({
                    showSubmit: false,
                    showCartDetail: false,
                    lastCount: submittedCount,
                    customerName: '',
                    note: '',
                    submitting: false,
                });
                self.showTipMessage('提交成功', 'success');
            })
            .catch(function (err) {
                self.setData({ submitting: false });
                wx.showModal({
                    title: '提交失败',
                    content: (err && err.message) || '请稍后重试',
                    showCancel: false,
                });
            });
    },

    unitOf(id) {
        const d = this.data.dishes.find(function (x) { return x.id === id; });
        return d ? d.unit : '份';
    },

    resetAndReload() {
        this.setData({
            cart: {},
            totalCount: 0,
            totalPrice: 0,
            cartLines: [],
            customerName: '',
            note: '',
        }, this.loadData.bind(this));
        this.clearDraft();
    },

    // 进入历史点单记录（可查看并对每单发表评论）
    goHistory() {
        wx.navigateTo({ url: '/pages/customer/order-history/order-history' });
    },

    goHome() {
        wx.navigateBack({ delta: 1 });
    },

    // 菜品详情点图放大：把当前轮播图交给公共看图层
    openDishImagePreview(event) {
        const src = event && event.currentTarget && event.currentTarget.dataset.src;
        const images = this.data.modalImages || [];
        if (!src && !images.length) return;
        const current = src ? images.indexOf(src) : this.data.modalImageIndex;
        this.setData({
            showImagePreview: true,
            previewImages: images,
            previewIndex: current >= 0 ? current : 0,
            previewStartX: undefined,
        });
    },
}));
