(() => {
  'use strict';
  const canvas = document.getElementById('teacherDashboardCanvas');
  const statsCanvas = document.getElementById('teacherDashboardStatsCanvas');
  if (!canvas || !statsCanvas) return;
  const STORAGE_KEY = 'melodyVoiceTeacherDashboardLayoutV1';
  const definitions = [
    { id: 'students-count', title: 'Aktive elever', selector: '.teacher-stat-grid .stat-card:nth-child(1)', size: 'small' },
    { id: 'weekly-hours', title: 'Timer denne uken', selector: '.teacher-stat-grid .stat-card:nth-child(2)', size: 'small' },
    { id: 'active-packages', title: 'Aktive pakker', selector: '.teacher-stat-grid .stat-card:nth-child(3)', size: 'small' },
    { id: 'renewal-packages', title: 'Pakker nærmer seg slutten', selector: '.teacher-stat-grid .stat-card:nth-child(4)', size: 'small' },
    { id: 'students', title: 'Elever', selector: '.teacher-students-panel', size: 'full' },
    { id: 'packages', title: 'Pakkeoversikt', selector: '.teacher-packages-panel', size: 'medium' },
    { id: 'materials', title: 'Sist lagt til materiell', selector: '.teacher-materials-panel', size: 'medium' }
  ];
  const nodes = new Map();
  const widgets = new Map();
  const statWidgetIds = new Set(['students-count', 'weekly-hours', 'active-packages', 'renewal-packages']);
  const containerFor = id => statWidgetIds.has(id) ? statsCanvas : canvas;
  const placeWidget = (id, widget) => {
    const target = containerFor(id);
    if (statWidgetIds.has(id)) {
      const overviewRow = target.querySelector(':scope > .teacher-dashboard-overview-layout');
      target.insertBefore(widget, overviewRow || null);
    } else {
      target.append(widget);
    }
  };
  const statGrid = document.querySelector('.teacher-stat-grid');
  const statCards = statGrid ? [...statGrid.querySelectorAll(':scope > .stat-card')] : [];
  const mainGrid = document.querySelector('.teacher-main-grid');
  const rightColumn = document.querySelector('.teacher-right-column');
  const lowerGrid = document.querySelector('.teacher-lower-grid');
  const overviewSide = document.getElementById('teacherDashboardOverviewSide');
  const planCard = document.querySelector('.teacher-plan-card');
  const inboxCard = document.querySelector('.teacher-inbox-preview');
  // These two persistent cards are direct grid children so they share the
  // exact height of the calendar column without inheriting old widget wrappers.
  if (overviewSide) {
    if (inboxCard) overviewSide.append(inboxCard);
    if (planCard) overviewSide.append(planCard);
  }

  definitions.forEach(def => {
    const statIndex = ['students-count', 'weekly-hours', 'active-packages', 'renewal-packages'].indexOf(def.id);
    const node = statIndex >= 0 ? statCards[statIndex] : document.querySelector(def.selector);
    if (!node) return;
    const widget = document.createElement('article');
    widget.className = 'teacher-dashboard-widget';
    widget.dataset.widgetId = def.id;
    widget.dataset.size = def.size;
    widget.append(node);
    nodes.set(def.id, widget);
    widgets.set(def.id, def);
  });

  // Move the existing dashboard sections into one consistent responsive grid.
  if (statGrid) statGrid.remove();
  if (mainGrid) mainGrid.remove();
  if (rightColumn) rightColumn.remove();
  if (lowerGrid) lowerGrid.remove();
  if (widgets.size) {
    const initialOrder = ['students-count', 'active-packages', 'weekly-hours', 'renewal-packages', 'students', 'packages', 'materials'];
    initialOrder.forEach(id => { if (nodes.has(id)) placeWidget(id, nodes.get(id)); });
    if (!overviewSide && (inboxCard || planCard)) {
      const fallback = document.createElement('div');
      fallback.className = 'teacher-dashboard-overview-side';
      if (inboxCard) fallback.append(inboxCard);
      if (planCard) fallback.append(planCard);
      canvas.before(fallback);
    }
  }

})();