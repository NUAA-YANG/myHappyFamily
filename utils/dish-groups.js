// 按左侧类别顺序把菜品分组；“全部”视图与滚动联动共用
function buildGroups(categories, dishes, decorate) {
    const byCat = {};
    const uncategorized = { id: 'none', name: '未分类', dishes: [] };

    (categories || []).forEach(function (c) {
        byCat[c.id] = { id: c.id, name: c.name, dishes: [] };
    });

    (dishes || []).forEach(function (d) {
        const group = byCat[d.categoryId] || uncategorized;
        group.dishes.push(typeof decorate === 'function' ? decorate(d) : d);
    });

    const groups = (categories || []).map(function (c) { return byCat[c.id]; })
        .filter(function (g) { return g && g.dishes.length > 0; });

    if (uncategorized.dishes.length > 0) groups.push(uncategorized);
    return groups;
}

module.exports = { buildGroups: buildGroups };
