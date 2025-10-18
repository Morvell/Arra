// Модуль для управления уведомлениями

class NotificationManager {
  /**
   * Создает уведомление о повышении приоритета задачи
   * @param {object} issue - Данные задачи
   * @param {string} oldPriority - Старый приоритет
   * @param {string} newPriority - Новый приоритет
   * @param {string} timeInStatus - Отформатированное время
   * @param {string} jiraUrl - Базовый URL Jira
   */
  static async notifyPriorityChanged(issue, oldPriority, newPriority, timeInStatus, jiraUrl) {
    const issueKey = issue.key;
    const issueSummary = issue.fields.summary;
    const status = issue.fields.status.name;
    
    const notificationId = `priority-changed-${issueKey}-${Date.now()}`;
    
    await chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `Приоритет повышен: ${issueKey}`,
      message: `${issueSummary}\n\nВ статусе "${status}" уже ${timeInStatus}\nПриоритет: ${oldPriority} → ${newPriority}`,
      priority: 2,
      requireInteraction: true,
      buttons: [
        { title: 'Открыть задачу' }
      ]
    });
    
    // Сохраняем URL задачи для обработки клика
    await chrome.storage.local.set({
      [`notification_${notificationId}`]: {
        issueKey: issueKey,
        url: `${jiraUrl}/browse/${issueKey}`
      }
    });
    
    return notificationId;
  }

  /**
   * Создает групповое уведомление о нескольких задачах
   * @param {Array} issues - Массив задач
   * @param {string} jiraUrl - Базовый URL Jira
   */
  static async notifyMultipleIssues(issues, jiraUrl) {
    const count = issues.length;
    const notificationId = `multiple-issues-${Date.now()}`;
    
    const issuesList = issues.slice(0, 3).map(issue => 
      `• ${issue.key}: ${issue.fields.summary.substring(0, 50)}...`
    ).join('\n');
    
    const moreText = count > 3 ? `\n...и еще ${count - 3}` : '';
    
    await chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `Обработано задач: ${count}`,
      message: `Приоритет повышен для следующих задач:\n\n${issuesList}${moreText}`,
      priority: 2,
      requireInteraction: false
    });
    
    return notificationId;
  }

  /**
   * Создает уведомление об ошибке
   * @param {string} errorMessage - Текст ошибки
   */
  static async notifyError(errorMessage) {
    const notificationId = `error-${Date.now()}`;
    
    await chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Ошибка мониторинга Jira',
      message: errorMessage,
      priority: 2,
      requireInteraction: false
    });
    
    return notificationId;
  }

  /**
   * Создает уведомление о успешной проверке без изменений
   * @param {number} checkedCount - Количество проверенных задач
   */
  static async notifyCheckComplete(checkedCount) {
    const notificationId = `check-complete-${Date.now()}`;
    
    await chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Проверка завершена',
      message: `Проверено задач: ${checkedCount}\nПревышений не обнаружено.`,
      priority: 0,
      requireInteraction: false
    });
    
    // Автоматически закрыть через 5 секунд
    setTimeout(() => {
      chrome.notifications.clear(notificationId);
    }, 5000);
    
    return notificationId;
  }

  /**
   * Инициализирует обработчики событий уведомлений
   */
  static initializeHandlers() {
    // Обработка клика по уведомлению
    chrome.notifications.onClicked.addListener(async (notificationId) => {
      const key = `notification_${notificationId}`;
      const result = await chrome.storage.local.get([key]);
      
      if (result[key] && result[key].url) {
        // Открываем задачу в новой вкладке
        await chrome.tabs.create({ url: result[key].url });
        
        // Удаляем сохраненные данные
        await chrome.storage.local.remove([key]);
      }
      
      // Закрываем уведомление
      chrome.notifications.clear(notificationId);
    });
    
    // Обработка клика по кнопке в уведомлении
    chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
      if (buttonIndex === 0) { // Кнопка "Открыть задачу"
        const key = `notification_${notificationId}`;
        const result = await chrome.storage.local.get([key]);
        
        if (result[key] && result[key].url) {
          await chrome.tabs.create({ url: result[key].url });
          await chrome.storage.local.remove([key]);
        }
      }
      
      chrome.notifications.clear(notificationId);
    });
    
    // Обработка закрытия уведомления
    chrome.notifications.onClosed.addListener(async (notificationId, byUser) => {
      const key = `notification_${notificationId}`;
      await chrome.storage.local.remove([key]);
    });
  }
}

// Экспорт для использования в других модулях
if (typeof module !== 'undefined' && module.exports) {
  module.exports = NotificationManager;
}

