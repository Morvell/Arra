// Content Script для Jira Kanban Monitor

console.log('Jira Kanban Monitor content script загружен');

let currentBoardId = null;
let isOnBoardPage = false;

/**
 * Проверяет, находится ли пользователь на странице Kanban доски
 */
function checkIfOnBoardPage() {
  const url = window.location.href;
  
  // Проверяем различные паттерны URL досок в Jira
  const boardPatterns = [
    /\/secure\/RapidBoard\.jspa/i,
    /\/boards\/\d+/i,
    /rapidView=(\d+)/i
  ];
  
  const wasOnBoard = isOnBoardPage;
  isOnBoardPage = boardPatterns.some(pattern => pattern.test(url));
  
  // Извлекаем ID доски если есть
  const rapidViewMatch = url.match(/rapidView=(\d+)/i);
  const boardPathMatch = url.match(/\/boards\/(\d+)/i);
  
  const newBoardId = rapidViewMatch ? rapidViewMatch[1] : (boardPathMatch ? boardPathMatch[1] : null);
  
  // Если статус изменился, уведомляем background
  if (isOnBoardPage !== wasOnBoard || (newBoardId && newBoardId !== currentBoardId)) {
    currentBoardId = newBoardId;
    notifyBoardStatus();
  }
  
  return isOnBoardPage;
}

/**
 * Уведомляет background о статусе доски
 */
function notifyBoardStatus() {
  chrome.runtime.sendMessage({
    action: 'boardStatusChanged',
    isOnBoard: isOnBoardPage,
    boardId: currentBoardId,
    url: window.location.href
  }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('Ошибка отправки сообщения:', chrome.runtime.lastError);
    }
  });
}

/**
 * Извлекает ID доски из текущей страницы
 */
function extractBoardId() {
  // Из URL
  const url = window.location.href;
  const rapidViewMatch = url.match(/rapidView=(\d+)/i);
  if (rapidViewMatch) return rapidViewMatch[1];
  
  const boardPathMatch = url.match(/\/boards\/(\d+)/i);
  if (boardPathMatch) return boardPathMatch[1];
  
  // Из data-атрибутов или мета-тегов
  const boardElement = document.querySelector('[data-board-id]');
  if (boardElement) return boardElement.dataset.boardId;
  
  return null;
}

/**
 * Добавляет индикатор мониторинга на страницу
 * ОТКЛЮЧЕНО: индикатор не отображается
 */
function addMonitoringIndicator() {
  // Индикатор отключен
  return;
  
  // Проверяем, не добавлен ли уже индикатор
  if (document.getElementById('jira-monitor-indicator')) {
    return;
  }
  
  const indicator = document.createElement('div');
  indicator.id = 'jira-monitor-indicator';
  indicator.className = 'jira-monitor-indicator';
  indicator.innerHTML = `
    <div class="jira-monitor-badge">
      <span class="jira-monitor-icon">👁️</span>
      <span class="jira-monitor-text">Мониторинг активен</span>
    </div>
  `;
  
  document.body.appendChild(indicator);
}

/**
 * Удаляет индикатор мониторинга
 */
function removeMonitoringIndicator() {
  const indicator = document.getElementById('jira-monitor-indicator');
  if (indicator) {
    indicator.remove();
  }
}

/**
 * Обновляет индикатор в зависимости от настроек
 */
async function updateIndicator() {
  if (!isOnBoardPage) {
    removeMonitoringIndicator();
    return;
  }
  
  // Проверяем настройки
  const { settings } = await chrome.storage.sync.get(['settings']);
  
  if (settings && settings.boardId && settings.rules && settings.rules.length > 0) {
    // Если настройки есть и мы на нужной доске, показываем индикатор
    if (currentBoardId === settings.boardId || !settings.boardId) {
      addMonitoringIndicator();
    } else {
      removeMonitoringIndicator();
    }
  } else {
    removeMonitoringIndicator();
  }
}

// Слушатель сообщений от popup или background
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  console.log('Content script получил сообщение:', request);
  
  if (request.action === 'getBoardInfo') {
    // Возвращаем информацию о текущей доске
    sendResponse({
      success: true,
      isOnBoard: isOnBoardPage,
      boardId: currentBoardId,
      url: window.location.href
    });
  }
  
  if (request.action === 'extractBoardId') {
    // Извлекаем ID доски
    const boardId = extractBoardId();
    sendResponse({
      success: !!boardId,
      boardId: boardId
    });
  }
  
  if (request.action === 'updateIndicator') {
    // Обновляем индикатор
    updateIndicator();
    sendResponse({ success: true });
  }
  
  if (request.action === 'updateCountWidgets') {
    // Обновляем плашки с количеством задач
    updateCountWidgets(request.results, request.defaultBoardId);
    sendResponse({ success: true });
  }
  
  return true;
});

// Наблюдение за изменениями URL (для SPA)
let lastUrl = window.location.href;

const urlObserver = new MutationObserver(() => {
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    console.log('URL изменился:', currentUrl);
    checkIfOnBoardPage();
    updateIndicator();
  }
});

// Запускаем наблюдатель
urlObserver.observe(document.body, {
  childList: true,
  subtree: true
});

// Также слушаем события навигации
window.addEventListener('popstate', () => {
  checkIfOnBoardPage();
  updateIndicator();
});

// Первоначальная проверка при загрузке
window.addEventListener('load', () => {
  checkIfOnBoardPage();
  updateIndicator();
});

// Проверка при загрузке скрипта
checkIfOnBoardPage();
updateIndicator();

// Обработчик DOM события для обновления плашек (резервный способ)
window.addEventListener('jiraCountWidgetsUpdate', (event) => {
  console.log('[WIDGET] Получено DOM событие для обновления плашек:', event.detail);
  updateCountWidgets(event.detail.results, event.detail.defaultBoardId);
});

/**
 * Обновляет плашки с количеством задач
 * @param {Array} results - Результаты проверки правил подсчета
 * @param {string} defaultBoardId - ID основной доски
 */
function updateCountWidgets(results, defaultBoardId) {
  console.log('[WIDGET] Обновление плашек с количеством задач:', results);
  console.log('[WIDGET] Текущий boardId:', currentBoardId);
  console.log('[WIDGET] Основной boardId:', defaultBoardId);
  
  // Проверяем, находимся ли мы на основной доске
  if (currentBoardId !== defaultBoardId) {
    console.log('[WIDGET] Не на основной доске, скрываем плашки');
    removeCountWidgets();
    return;
  }
  
  // Удаляем старые плашки
  removeCountWidgets();
  
  if (!results || results.length === 0) {
    console.log('[WIDGET] Нет результатов для отображения');
    return;
  }
  
  console.log(`[WIDGET] Создаем ${results.length} плашек`);
  
  // Создаем плашки для каждого результата
  results.forEach((result, index) => {
    createCountWidget(result, index);
  });
}

/**
 * Создает плашку с количеством задач
 * @param {object} result - Результат проверки правила
 * @param {number} index - Индекс для позиционирования
 */
function createCountWidget(result, index) {
  const widget = document.createElement('div');
  widget.className = 'jira-count-widget';
  widget.dataset.ruleId = `${result.rule.swimlaneName}-${result.rule.columnNames.join('-')}`;
  
  // Определяем цвет в зависимости от количества задач
  let colorClass = 'green';
  if (result.count > result.threshold) {
    colorClass = 'red';
  } else if (result.count === result.threshold) {
    colorClass = 'yellow';
  }
  
  widget.classList.add(colorClass);
  
  // Формируем текст для отображения
  const ruleName = result.rule.swimlaneName || 'Правило';
  const columnsText = result.rule.columnNames.length > 2 
    ? `${result.rule.columnNames.slice(0, 2).join(', ')} +${result.rule.columnNames.length - 2}`
    : result.rule.columnNames.join(', ');
  
  widget.innerHTML = `
    <div class="widget-header">
      <span class="widget-title">${ruleName}</span>
      <span class="widget-count">${result.count}/${result.threshold}</span>
    </div>
    <div class="widget-details">
      <span class="widget-columns">${columnsText}</span>
    </div>
  `;
  
  // Позиционируем плашку (вертикальный стек)
  widget.style.bottom = `${20 + index * 80}px`;
  
  document.body.appendChild(widget);
  
  console.log(`[WIDGET] Создана плашка для правила: ${ruleName} (${result.count}/${result.threshold})`);
}

/**
 * Удаляет все плашки с количеством задач
 */
function removeCountWidgets() {
  const widgets = document.querySelectorAll('.jira-count-widget');
  widgets.forEach(widget => widget.remove());
}

console.log('Content script инициализирован');
