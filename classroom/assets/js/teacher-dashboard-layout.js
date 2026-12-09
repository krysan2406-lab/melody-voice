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
  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
  } catch (_) {}
  if (!Array.isArray(saved.order)) saved.order = [];
  if (!Array.isArray(saved.hidden)) saved.hidden = [];
  if (!saved.sizes || typeof saved.sizes !== 'object' || Array.isArray(saved.sizes)) saved.sizes = {};
  const allowedSizes = new Set(['small', 'medium', 'large', 'full']);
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
  const orderedWidgets = () => [
    ...statsCanvas.querySelectorAll(':scope > .teacher-dashboard-widget'),
    ...canvas.querySelectorAll(':scope > .teacher-dashboard-widget')
  ];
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
    widget.dataset.size = allowedSizes.has(saved.sizes[def.id]) ? saved.sizes[def.id] : def.size;
    const bar = document.createElement('div');
    bar.className = 'teacher-widget-toolbar';
    bar.innerHTML = '<span class="teacher-widget-drag" draggable="true" title="Dra for å flytte" aria-label="Flytt blokk">⠿</span><div class="teacher-widget-actions"><button type="button" class="teacher-widget-size" aria-label="Endre blokkstørrelse" title="Endre størrelse">⤢</button><button type="button" class="teacher-widget-hide" aria-label="Skjul blokk" title="Skjul blokk">−</button></div>';
    widget.append(bar, node);
    nodes.set(def.id, widget);
    widgets.set(def.id, def);
  });

  // Move the existing dashboard sections into one consistent responsive grid.
  if (statGrid) statGrid.remove();
  if (mainGrid) mainGrid.remove();
  if (rightColumn) rightColumn.remove();
  if (lowerGrid) lowerGrid.remove();
  if (widgets.size) {
    const initialOrder = (saved.order || []).filter(id => nodes.has(id));
    definitions.forEach(def => { if (nodes.has(def.id) && !initialOrder.includes(def.id)) initialOrder.push(def.id); });
    initialOrder.forEach(id => {
      const widget = nodes.get(id);
      if (!saved.hidden || !saved.hidden.includes(id)) placeWidget(id, widget);
    });
    if (!overviewSide && (inboxCard || planCard)) {
      const fallback = document.createElement('div');
      fallback.className = 'teacher-dashboard-overview-side';
      if (inboxCard) fallback.append(inboxCard);
      if (planCard) fallback.append(planCard);
      canvas.before(fallback);
    }
  }

  function persist() {
    const order = orderedWidgets().map(el => el.dataset.widgetId);
    const sizes = {};
    nodes.forEach((el, id) => { sizes[id] = el.dataset.size; });
    const hidden = [...nodes.keys()].filter(id => !containerFor(id).contains(nodes.get(id)));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ order, sizes, hidden })); } catch (_) {}
  }
  function sizeLabel(size) { return ({ small: 'Liten', medium: 'Mellom', large: 'Stor', full: 'Full bredde' })[size] || 'Mellom'; }
  function cycleSize(widget) {
    const sequence = ['small', 'medium', 'large', 'full'];
    const current = sequence.indexOf(widget.dataset.size);
    widget.dataset.size = sequence[(current + 1) % sequence.length];
    const button = widget.querySelector('.teacher-widget-size');
    button.title = 'Størrelse: ' + sizeLabel(widget.dataset.size) + ' — trykk for å endre';
    persist();
  }
  nodes.forEach(widget => {
    const sizeButton = widget.querySelector('.teacher-widget-size');
    sizeButton.title = 'Størrelse: ' + sizeLabel(widget.dataset.size) + ' — trykk for å endre';
    sizeButton.addEventListener('click', () => cycleSize(widget));
    widget.querySelector('.teacher-widget-hide').addEventListener('click', () => {
      widget.remove();
      persist();
      renderAddMenu();
    });
    const handle = widget.querySelector('.teacher-widget-drag');
    handle.addEventListener('dragstart', event => {
      widget.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', widget.dataset.widgetId);
    });
    handle.addEventListener('dragend', () => {
      widget.classList.remove('is-dragging');
      [statsCanvas, canvas].forEach(container => {
        container.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
      });
      persist();
    });
    widget.addEventListener('dragover', event => {
      const container = containerFor(widget.dataset.widgetId);
      if (!container.querySelector('.is-dragging') || widget.classList.contains('is-dragging')) return;
      event.preventDefault();
      widget.classList.add('drop-target');
    });
    widget.addEventListener('dragleave', event => {
      if (!widget.contains(event.relatedTarget)) widget.classList.remove('drop-target');
    });
    widget.addEventListener('drop', event => {
      event.preventDefault();
      const container = containerFor(widget.dataset.widgetId);
      const source = container.querySelector('.is-dragging');
      widget.classList.remove('drop-target');
      if (!source || source === widget) return;
      const sourceNext = source.nextElementSibling;
      const targetNext = widget.nextElementSibling;
      const sourceBeforeTarget = !!(sourceNext === widget);
      if (sourceBeforeTarget) {
        container.insertBefore(widget, source);
      } else if (targetNext === source) {
        container.insertBefore(source, widget);
      } else {
        const sourceMarker = document.createComment('source-position');
        container.insertBefore(sourceMarker, source);
        container.insertBefore(source, widget);
        container.insertBefore(widget, sourceMarker);
        sourceMarker.remove();
      }
      persist();
    });
  });

  const addButton = document.getElementById('addDashboardWidget');
  let addMenu;
  function renderAddMenu() {
    if (!addButton) return;
    if (!addMenu) {
      addMenu = document.createElement('div');
      addMenu.className = 'teacher-widget-library';
      addMenu.hidden = true;
      addButton.insertAdjacentElement('afterend', addMenu);
    }
    addMenu.replaceChildren();
    const heading = document.createElement('strong');
    heading.textContent = 'Tilgjengelige blokker';
    addMenu.append(heading);
    const hiddenIds = [...nodes.keys()].filter(id => !containerFor(id).contains(nodes.get(id)));
    if (!hiddenIds.length) {
      const note = document.createElement('p');
      note.textContent = 'Alle tilgjengelige blokker er allerede lagt til.';
      addMenu.append(note);
    } else hiddenIds.forEach(id => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '+ ' + widgets.get(id).title;
      button.addEventListener('click', () => {
        placeWidget(id, nodes.get(id));
        addMenu.hidden = true;
        persist();
        renderAddMenu();
      });
      addMenu.append(button);
    });
  }
  if (addButton) {
    renderAddMenu();
    addButton.addEventListener('click', () => { renderAddMenu(); addMenu.hidden = !addMenu.hidden; });
    document.addEventListener('click', event => {
      if (addMenu && !addMenu.contains(event.target) && event.target !== addButton) addMenu.hidden = true;
    });
  }
  persist();
})();