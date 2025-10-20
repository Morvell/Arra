// Popup script для Jira Kanban Monitor

document.addEventListener('DOMContentLoaded', async function() {
  await initializePopup();
  setupEventListeners();
});

/**
 * Инициализация popup
 */
async function initializePopup() {
  try {
    // Загружаем настройки
    const { settings } = await chrome.storage.sync.get(['settings']);
    
    // Проверяем наличие настроек (поддержка старой и новой структуры)
    const hasBoard = settings?.boards?.length > 0 || settings?.boardId;
    const hasAnyRules = (settings?.rules && settings.rules.length > 0) || 
                        (settings?.countRules && settings.countRules.length > 0);
    
    if (!settings || !hasBoard || !hasAnyRules) {
      showEmptyState();
      updateMonitoringStatus('inactive', 'Не настроен');
      return;
    }
    
    // Загружаем данные мониторинга
    const response = await chrome.runtime.sendMessage({ action: 'getMonitoringData' });
    
    if (response.success && response.data) {
      updateUI(response.data, settings);
      
      // Обновляем статус в зависимости от режима
      const checkMode = settings?.checkMode || 'auto';
      if (checkMode === 'manual') {
        updateMonitoringStatus('active', 'Ручной режим');
      } else {
        const checkInterval = settings?.checkInterval || 15;
        updateMonitoringStatus('active', `Активен (${checkInterval} мин.)`);
      }
    } else {
      updateMonitoringStatus('inactive', 'Нет данных');
    }
    
  } catch (error) {
    console.error('Ошибка инициализации popup:', error);
    showStatus('error', 'Ошибка загрузки данных');
  }
}

/**
 * Настройка обработчиков событий
 */
function setupEventListeners() {
  // Кнопка "Проверить сейчас"
  document.getElementById('checkNowBtn').addEventListener('click', handleManualCheck);
  
  // Кнопка "Настройки"
  document.getElementById('settingsBtn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  
  // Кнопка "Перейти к настройкам" (в empty state)
  const setupBtn = document.getElementById('setupBtn');
  if (setupBtn) {
    setupBtn.addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });
  }
  
  // Ссылка "О расширении"
  document.getElementById('aboutLink').addEventListener('click', (e) => {
    e.preventDefault();
    showAboutDialog();
  });
  
  // Ссылка "Помощь"
  document.getElementById('helpLink').addEventListener('click', (e) => {
    e.preventDefault();
    showHelpDialog();
  });
  
  // Кнопка "Очистить список действий"
  const clearActionsBtn = document.getElementById('clearActionsBtn');
  if (clearActionsBtn) {
    clearActionsBtn.addEventListener('click', handleClearActions);
  }
}

/**
 * Обработчик ручной проверки
 */
async function handleManualCheck() {
  const button = document.getElementById('checkNowBtn');
  const originalText = button.innerHTML;
  
  try {
    button.disabled = true;
    button.innerHTML = '⏳ Проверка...';
    showStatus('info', '⏳ Выполняется проверка задач...');
    
    console.log('Отправка запроса на проверку...');
    const response = await chrome.runtime.sendMessage({ action: 'manualCheck' });
    console.log('Получен ответ:', response);
    
    if (response && response.success) {
      showStatus('success', '✅ Проверка завершена успешно!');
      
      // Обновляем UI через 1 секунду
      setTimeout(async () => {
        await initializePopup();
      }, 1000);
    } else {
      const errorMsg = response?.error || 'Неизвестная ошибка';
      console.error('Ошибка проверки:', errorMsg);
      showStatus('error', `❌ Ошибка: ${errorMsg}`);
    }
    
  } catch (error) {
    console.error('Исключение при проверке:', error);
    showStatus('error', `❌ Ошибка: ${error.message || 'Неизвестная ошибка'}`);
  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
}

/**
 * Обновляет UI с данными мониторинга
 */
function updateUI(monitoringData, settings) {
  // Обновляем статистику
  updateStats(monitoringData, settings);
  
  // Обновляем последние действия
  updateRecentActions(monitoringData.recentActions || []);
  
  // Скрываем empty state
  document.getElementById('emptyState').style.display = 'none';
  document.getElementById('statsSection').style.display = 'block';
}

/**
 * Обновляет статистику
 */
function updateStats(monitoringData, settings) {
  // Время последней проверки
  const lastCheckElement = document.getElementById('lastCheckTime');
  if (monitoringData.lastCheck) {
    const lastCheck = new Date(monitoringData.lastCheck);
    lastCheckElement.textContent = formatRelativeTime(lastCheck);
    
    // Добавляем информацию о режиме в тултип
    const checkMode = settings?.checkMode || 'auto';
    const checkInterval = settings?.checkInterval || 15;
    
    let tooltipText = lastCheck.toLocaleString('ru-RU');
    if (checkMode === 'manual') {
      tooltipText += '\nРежим: Только вручную';
    } else {
      tooltipText += `\nРежим: Автоматически (каждые ${checkInterval} мин.)`;
    }
    
    lastCheckElement.title = tooltipText;
  } else {
    lastCheckElement.textContent = 'Никогда';
    lastCheckElement.title = 'Проверка ещё не выполнялась';
  }
  
  // Количество обработанных задач
  const processedCountElement = document.getElementById('processedCount');
  const processedCount = monitoringData.processedIssues?.length || 0;
  processedCountElement.textContent = processedCount;
}

/**
 * Обновляет список последних действий
 */
function updateRecentActions(actions) {
  const section = document.getElementById('recentActionsSection');
  const list = document.getElementById('recentActionsList');
  
  if (!actions || actions.length === 0) {
    section.style.display = 'none';
    return;
  }
  
  section.style.display = 'block';
  list.innerHTML = '';
  
  // Показываем последние 5 действий
  const recentActions = actions.slice(0, 5);
  
  recentActions.forEach((action, index) => {
    const actionElement = document.createElement('div');
    actionElement.className = 'action-item';
    
    const timestamp = new Date(action.timestamp);
    
    actionElement.innerHTML = `
      <div class="action-header">
        <span class="action-issue">${action.issueKey}</span>
        <span class="action-time">${formatRelativeTime(timestamp)}</span>
      </div>
      <div class="action-details">
        <span class="action-status">${action.status}</span>
        <span class="action-arrow">→</span>
        <span class="action-priority">
          ${action.oldPriority} → ${action.newPriority}
        </span>
      </div>
      <div class="action-info">
        В статусе: ${action.timeInStatus}
      </div>
      <div class="action-controls">
        <button class="btn-undo" data-index="${index}" title="Отменить действие">
          ↩️ Отменить
        </button>
      </div>
    `;
    
    // Добавляем обработчик для кнопки отмены
    const undoBtn = actionElement.querySelector('.btn-undo');
    undoBtn.addEventListener('click', () => handleUndoAction(action, index));
    
    list.appendChild(actionElement);
  });
}

/**
 * Показывает empty state
 */
function showEmptyState() {
  document.getElementById('emptyState').style.display = 'block';
  document.getElementById('statsSection').style.display = 'none';
  document.getElementById('recentActionsSection').style.display = 'none';
}

/**
 * Обновляет статус мониторинга
 */
function updateMonitoringStatus(status, text) {
  const statusElement = document.getElementById('monitoringStatus');
  const statusDot = statusElement.querySelector('.status-dot');
  const statusText = statusElement.querySelector('.status-text');
  
  statusElement.className = `status-badge status-${status}`;
  statusText.textContent = text;
}

/**
 * Показывает статусное сообщение
 */
function showStatus(type, message) {
  const statusElement = document.getElementById('statusMessage');
  statusElement.textContent = message;
  statusElement.className = `status-message status-${type}`;
  statusElement.style.display = 'block';
  
  // Автоматически скрываем через 5 секунд
  setTimeout(() => {
    statusElement.style.display = 'none';
  }, 5000);
}

/**
 * Форматирует время в относительный формат
 */
function formatRelativeTime(date) {
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  
  if (diffMins < 1) {
    return 'только что';
  } else if (diffMins < 60) {
    return `${diffMins} ${pluralize(diffMins, 'минуту', 'минуты', 'минут')} назад`;
  } else if (diffHours < 24) {
    return `${diffHours} ${pluralize(diffHours, 'час', 'часа', 'часов')} назад`;
  } else if (diffDays < 7) {
    return `${diffDays} ${pluralize(diffDays, 'день', 'дня', 'дней')} назад`;
  } else {
    return date.toLocaleDateString('ru-RU');
  }
}

/**
 * Возвращает правильную форму слова
 */
function pluralize(number, one, few, many) {
  const mod10 = number % 10;
  const mod100 = number % 100;
  
  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }
  
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return few;
  }
  
  return many;
}

/**
 * Показывает диалог "О расширении"
 */
function showAboutDialog() {
  showStatus('info', 'Jira Kanban Monitor v1.0.0 - Мониторинг задач на Kanban досках');
}

/**
 * Показывает диалог помощи
 */
function showHelpDialog() {
  showStatus('info', 'Настройте параметры в разделе Настройки. Вы можете выбрать автоматическую проверку по расписанию или только ручную проверку.');
}

/**
 * Очистка списка последних действий
 */
async function handleClearActions() {
  try {
    const confirmed = confirm('Вы уверены, что хотите очистить список последних действий?');
    
    if (!confirmed) {
      return;
    }
    
    // Отправляем запрос на очистку в background script
    const response = await chrome.runtime.sendMessage({ action: 'clearRecentActions' });
    
    if (response && response.success) {
      showStatus('success', '✅ Список действий очищен');
      
      // Обновляем UI
      const section = document.getElementById('recentActionsSection');
      section.style.display = 'none';
    } else {
      showStatus('error', '❌ Ошибка при очистке списка');
    }
    
  } catch (error) {
    console.error('Ошибка при очистке действий:', error);
    showStatus('error', `❌ Ошибка: ${error.message}`);
  }
}

/**
 * Отмена действия - возврат старого приоритета
 */
async function handleUndoAction(action, actionIndex) {
  try {
    const confirmed = confirm(
      `Отменить действие для задачи ${action.issueKey}?\n\n` +
      `Приоритет будет возвращен: ${action.newPriority} → ${action.oldPriority}`
    );
    
    if (!confirmed) {
      return;
    }
    
    showStatus('info', '⏳ Отмена действия...');
    
    // Отправляем запрос на отмену действия
    const response = await chrome.runtime.sendMessage({
      action: 'undoAction',
      actionIndex: actionIndex,
      issueKey: action.issueKey,
      oldPriority: action.oldPriority,
      newPriority: action.newPriority
    });
    
    if (response && response.success) {
      showStatus('success', `✅ Действие отменено для ${action.issueKey}`);
      
      // Обновляем UI через 1 секунду
      setTimeout(async () => {
        await initializePopup();
      }, 1000);
    } else {
      const errorMsg = response?.error || 'Неизвестная ошибка';
      showStatus('error', `❌ Ошибка: ${errorMsg}`);
    }
    
  } catch (error) {
    console.error('Ошибка при отмене действия:', error);
    showStatus('error', `❌ Ошибка: ${error.message}`);
  }
}
