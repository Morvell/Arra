// Background Service Worker для Jira Kanban Monitor

// Импорт необходимых скриптов
importScripts('jira-api.js', 'time-calculator.js', 'notifications.js');

console.log('Jira Kanban Monitor background service worker запущен');

// Константы
const ALARM_NAME = 'jira-monitor';
const DEFAULT_CHECK_INTERVAL = 15; // минут по умолчанию

// Инициализация обработчиков уведомлений
NotificationManager.initializeHandlers();

// Обработка установки расширения
chrome.runtime.onInstalled.addListener(async function(details) {
  if (details.reason === 'install') {
    console.log('Расширение установлено');
    
    // Инициализация начальных данных
    await chrome.storage.sync.set({
      settings: {
        jiraUrl: 'https://jira.tochka.com/',
        boardId: '2358',
        checkMode: 'auto',
        checkInterval: 15,
        rules: []
      }
    });
    
    await chrome.storage.local.set({
      monitoringData: {
        lastCheck: null,
        processedIssues: {},
        recentActions: []
      }
    });
    
    // Создаем alarm для периодической проверки
    await createMonitoringAlarm();
    
  } else if (details.reason === 'update') {
    console.log('Расширение обновлено');
    await createMonitoringAlarm();
  }
});

/**
 * Создает alarm для периодического мониторинга
 */
async function createMonitoringAlarm() {
  // Удаляем существующий alarm если есть
  await chrome.alarms.clear(ALARM_NAME);
  
  // Получаем настройки
  const { settings } = await chrome.storage.sync.get(['settings']);
  
  // Проверяем режим проверки
  const checkMode = settings?.checkMode || 'auto';
  const checkInterval = settings?.checkInterval || DEFAULT_CHECK_INTERVAL;
  
  if (checkMode === 'manual') {
    console.log('Режим мониторинга: Только вручную. Alarm не создан.');
    return;
  }
  
  // Создаем новый alarm для автоматического режима
  await chrome.alarms.create(ALARM_NAME, {
    periodInMinutes: checkInterval
  });
  
  console.log(`Monitoring alarm создан с интервалом ${checkInterval} минут (режим: ${checkMode})`);
}

/**
 * Обработчик срабатывания alarm
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    console.log('Alarm сработал, проверяем условия для мониторинга');
    await checkAndMonitor();
  }
});

/**
 * Проверяет условия и запускает мониторинг если подходит
 */
async function checkAndMonitor() {
  try {
    // Проверяем, есть ли настройки
    const { settings } = await chrome.storage.sync.get(['settings']);
    
    if (!settings || !settings.boardId || !settings.rules || settings.rules.length === 0) {
      console.log('Мониторинг пропущен: не настроены параметры');
      return;
    }
    
    // Проверяем, открыта ли вкладка с Jira доской
    const tabs = await chrome.tabs.query({ url: `${settings.jiraUrl}/*` });
    
    if (tabs.length === 0) {
      console.log('Мониторинг пропущен: нет открытых вкладок с Jira');
      return;
    }
    
    // Проверяем, находится ли пользователь на странице доски
    const boardTabs = tabs.filter(tab => 
      tab.url.includes('/secure/RapidBoard.jspa') || 
      tab.url.includes('/boards/') ||
      tab.url.includes(`rapidView=${settings.boardId}`)
    );
    
    if (boardTabs.length === 0) {
      console.log('Мониторинг пропущен: пользователь не на странице доски');
      return;
    }
    
    console.log('Условия выполнены, запускаем мониторинг');
    await monitorBoard(settings);
    
  } catch (error) {
    console.error('Ошибка при проверке условий мониторинга:', error);
  }
}

/**
 * Основная функция мониторинга доски
 */
async function monitorBoard(settings) {
  console.log('[DEBUG] ========== НАЧАЛО МОНИТОРИНГА ДОСКИ ==========');
  console.log('[DEBUG] BoardId:', settings.boardId);
  console.log('[DEBUG] JiraUrl:', settings.jiraUrl);
  console.log('[DEBUG] Количество правил:', settings.rules?.length || 0);
  console.log('[DEBUG] Правила:', JSON.stringify(settings.rules, null, 2));
  
  try {
    // Создаем экземпляр API
    const jiraApi = new JiraAPI(settings.jiraUrl);
    
    // Шаг 1: Определяем какие колонки нам нужны из правил (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 1: Определение нужных колонок из правил ===');
    const requiredColumns = new Set();
    settings.rules.forEach(rule => {
      if (rule.columnName) {
        requiredColumns.add(rule.columnName);
      }
    });
    console.log(`[DEBUG] Нужные колонки: [${Array.from(requiredColumns).join(', ')}]`);
    
    // Шаг 2: Загружаем статусы ТОЛЬКО для нужных колонок (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 2: Загрузка статусов только для нужных колонок ===');
    const columnToStatuses = {};
    
    for (const columnName of requiredColumns) {
      console.log(`[DEBUG] Загрузка статусов для колонки "${columnName}"...`);
      try {
        const statuses = await jiraApi.getColumnStatuses(settings.boardId, columnName);
        columnToStatuses[columnName] = statuses;
        console.log(`[DEBUG] Колонка "${columnName}": загружено ${statuses.length} статусов [${statuses.map(s => s.name).join(', ')}]`);
      } catch (error) {
        console.error(`[DEBUG] Ошибка загрузки статусов для колонки "${columnName}":`, error);
        columnToStatuses[columnName] = [];
      }
    }
    
    // Шаг 3: Определяем конкретные статусы для загрузки задач (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 3: Определение конкретных статусов для загрузки задач ===');
    const relevantStatuses = new Set();
    
    settings.rules.forEach(rule => {
      const columnName = rule.columnName;
      
      if (rule.sourceStatus) {
        // Если указан конкретный статус - используем ТОЛЬКО его (ОПТИМИЗАЦИЯ)
        relevantStatuses.add(rule.sourceStatus);
        console.log(`[DEBUG] Добавлен конкретный статус из правила: "${rule.sourceStatus}"`);
      } else {
        // Если статус не указан - добавляем все статусы из колонки
        const statusesInColumn = columnToStatuses[columnName] || [];
        statusesInColumn.forEach(statusData => {
          relevantStatuses.add(statusData.name);
          console.log(`[DEBUG] Добавлен статус "${statusData.name}" из колонки "${columnName}"`);
        });
      }
    });
    
    const statusNamesArray = Array.from(relevantStatuses);
    console.log(`[DEBUG] Итого статусов для загрузки задач: ${statusNamesArray.length}`);
    console.log(`[DEBUG] Список статусов: [${statusNamesArray.join(', ')}]`);
    
    // Шаг 4: Загружаем ТОЛЬКО задачи с нужными статусами и changelog (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 4: Загрузка задач с фильтром по статусам ===');
    const issues = await jiraApi.getBoardIssues(settings.boardId, true, statusNamesArray);
    console.log(`[DEBUG] Загружено задач: ${issues.length}`);
    
    // Показываем первые несколько задач для отладки
    if (issues.length > 0) {
      console.log('[DEBUG] Пример первых 3 задач:');
      for (let i = 0; i < Math.min(3, issues.length); i++) {
        const issue = issues[i];
        console.log(`[DEBUG] Задача ${i + 1}:`, {
          key: issue.key,
          summary: issue.fields.summary?.substring(0, 50),
          status: issue.fields.status?.name,
          priority: issue.fields.priority?.name,
          created: issue.fields.created,
          hasChangelog: !!issue.changelog
        });
      }
    }
    
    // Шаг 5: Проверяем задачи по правилам (передаем columnToStatuses для правильной проверки)
    console.log('[DEBUG] === ШАГ 5: Проверка задач по правилам ===');
    const issuesRequiringAction = TimeCalculator.checkAllIssues(issues, settings.rules, columnToStatuses);
    console.log(`[DEBUG] Задач требующих действий: ${issuesRequiringAction.length}`);
    
    if (issuesRequiringAction.length === 0) {
      console.log('Нет задач, требующих повышения приоритета');
      await updateMonitoringData({
        lastCheck: new Date().toISOString(),
        checkedCount: issues.length
      });
      return;
    }
    
    // Получаем обработанные задачи из хранилища
    const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
    const processedIssues = monitoringData?.processedIssues || {};
    
    // Обрабатываем каждую задачу
    const processedResults = [];
    
    for (const item of issuesRequiringAction) {
      const issue = item.issue;
      const issueKey = issue.key;
      const rule = item.rule;
      
      // Проверяем тип правила
      if (rule.ruleType === 'priority-chain') {
        // Обработка правила цепочки
        console.log(`[DEBUG] ${issueKey}: обработка по правилу цепочки`);
        
        const chainStep = item.chainStep;
        const currentPriority = item.timeInfo.priority;
        const targetPriority = chainStep.targetPriority;
        const currentStatus = item.timeInfo.status;
        
        // Создаем ключ состояния для отслеживания
        const stateKey = `${currentStatus}|${currentPriority}`;
        
        // Проверяем, не обрабатывали ли уже эту задачу в ТЕКУЩЕМ состоянии
        const lastProcessedState = processedIssues[issueKey];
        if (lastProcessedState === stateKey) {
          console.log(`Задача ${issueKey} уже была обработана в состоянии (${currentStatus}, ${currentPriority}), пропускаем`);
          continue;
        }
        
        try {
          // Меняем приоритет
          const priorities = await jiraApi.getPriorities();
          const targetPriorityObj = priorities.find(p => p.name === targetPriority);
          
          if (targetPriorityObj) {
            console.log(`Изменение приоритета для ${issueKey}: ${currentPriority} → ${targetPriority} (цепочка)`);
            await jiraApi.updateIssuePriority(issueKey, targetPriorityObj.id);
            
            await NotificationManager.notifyPriorityChanged(
              issue,
              currentPriority,
              targetPriority,
              item.formattedTime,
              settings.jiraUrl
            );
            
            // Сохраняем в историю
            processedResults.push({
              issueKey,
              oldPriority: currentPriority,
              newPriority: targetPriority,
              status: currentStatus,
              timeInStatus: item.formattedTime,
              timestamp: new Date().toISOString()
            });
            
            // Обновляем состояние обработки
            const newStateKey = `${currentStatus}|${targetPriority}`;
            processedIssues[issueKey] = newStateKey;
            
            console.log(`✅ Задача ${issueKey}: приоритет изменен ${currentPriority} → ${targetPriority}`);
          }
        } catch (error) {
          console.error(`Ошибка при обработке задачи ${issueKey} по цепочке:`, error);
          await NotificationManager.notifyError(`Ошибка обработки ${issueKey}: ${error.message}`);
        }
        
        continue;
      }
      
      // Обработка стандартных правил
      const currentStatus = item.timeInfo.status;
      const currentPriority = issue.fields.priority?.name || 'Medium';
      
      // Создаем ключ состояния для отслеживания
      const stateKey = `${currentStatus}|${currentPriority}`;
      
      // Проверяем, не обрабатывали ли уже эту задачу в ТЕКУЩЕМ состоянии
      const lastProcessedState = processedIssues[issueKey];
      if (lastProcessedState === stateKey) {
        console.log(`Задача ${issueKey} уже была обработана в состоянии (${currentStatus}, ${currentPriority}), пропускаем`);
        continue;
      }
      
      if (lastProcessedState) {
        console.log(`Задача ${issueKey} была обработана ранее в состоянии ${lastProcessedState}, но сейчас в ${stateKey} - обрабатываем снова`);
      }
      
      try {
        const actionType = rule.actionType || 'priority';
        const currentPriority = issue.fields.priority?.name || 'Medium';
        const currentStatus = item.timeInfo.status;
        
        let priorityChanged = false;
        let statusChanged = false;
        let newPriority = currentPriority;
        let newStatus = currentStatus;
        let actionMessages = [];
        
        // Выполняем действия согласно типу
        if (actionType === 'priority' || actionType === 'both') {
          // Меняем приоритет
          const targetPriority = rule.targetPriority;
          
          // Если в правиле указан начальный приоритет (sourcePriority), 
          // значит задача уже отфильтрована по нему и можно менять приоритет без доп. проверок
          const hasSourcePriorityFilter = rule.sourcePriority;
          
          let shouldChangePriority = false;
          
          if (hasSourcePriorityFilter) {
            // Если есть фильтр по начальному приоритету - меняем всегда
            // (задача попала сюда только если она имеет нужный начальный приоритет)
            shouldChangePriority = true;
            console.log(`Задача ${issueKey}: фильтр по приоритету ${rule.sourcePriority}, меняем на ${targetPriority}`);
          } else {
            // Если фильтра нет - проверяем, нужно ли повышать
            shouldChangePriority = shouldIncreasePriority(currentPriority, targetPriority);
            if (!shouldChangePriority) {
              console.log(`Задача ${issueKey}: приоритет уже ${currentPriority}, не требует повышения до ${targetPriority}`);
            }
          }
          
          if (shouldChangePriority) {
            const priorities = await jiraApi.getPriorities();
            const targetPriorityObj = priorities.find(p => p.name === targetPriority);
            
            if (targetPriorityObj) {
              console.log(`Изменение приоритета для ${issueKey}: ${currentPriority} → ${targetPriority}`);
              await jiraApi.updateIssuePriority(issueKey, targetPriorityObj.id);
              newPriority = targetPriority;
              priorityChanged = true;
              
              const action = hasSourcePriorityFilter ? 'изменён' : 'повышен';
              actionMessages.push(`приоритет ${action} до ${targetPriority}`);
            }
          }
        }
        
        if (actionType === 'status' || actionType === 'both') {
          // Переводим в другой статус
          const targetStatus = rule.targetStatus;
          
          if (targetStatus && targetStatus.toLowerCase() !== currentStatus.toLowerCase()) {
            console.log(`Перевод задачи ${issueKey} в статус: ${currentStatus} → ${targetStatus}`);
            const moved = await jiraApi.moveIssueToStatus(issueKey, targetStatus);
            
            if (moved) {
              newStatus = targetStatus;
              statusChanged = true;
              actionMessages.push(`переведена в статус "${targetStatus}"`);
            } else {
              console.error(`Не удалось перевести задачу ${issueKey} в статус ${targetStatus}`);
            }
          }
        }
        
        // Если были выполнены какие-то действия
        if (priorityChanged || statusChanged) {
          // Формируем комментарий
          let reasonParts = [`статус "${currentStatus}"`];
          
          // Добавляем информацию о начальном приоритете если он был в фильтре
          if (rule.sourcePriority) {
            reasonParts.push(`приоритет "${currentPriority}"`);
          }
          
          const reason = `задача находится в ${reasonParts.join(' с ')} уже ${item.formattedTime}`;
          const comment = `Автоматические изменения: ${actionMessages.join(', ')}.\nПричина: ${reason}.`;
          await jiraApi.addComment(issueKey, comment);
          
          // Отправляем уведомление
          if (priorityChanged && statusChanged) {
            // Оба действия
            await NotificationManager.notifyPriorityChanged(
              issue,
              currentPriority,
              newPriority,
              item.formattedTime,
              settings.jiraUrl
            );
          } else if (priorityChanged) {
            await NotificationManager.notifyPriorityChanged(
              issue,
              currentPriority,
              newPriority,
              item.formattedTime,
              settings.jiraUrl
            );
          } else if (statusChanged) {
            // Для перехода статуса тоже отправим уведомление (можно позже создать отдельное)
            await NotificationManager.notifyPriorityChanged(
              issue,
              currentStatus,
              newStatus,
              item.formattedTime,
              settings.jiraUrl
            );
          }
          
          // Сохраняем результат
          processedResults.push({
            issueKey,
            oldPriority: currentPriority,
            newPriority: newPriority,
            oldStatus: currentStatus,
            newStatus: newStatus,
            status: item.timeInfo.status,
            timeInStatus: item.formattedTime,
            actionType: actionType,
            timestamp: new Date().toISOString()
          });
          
          // Сохраняем состояние обработанной задачи
          // Используем НОВОЕ состояние после обработки
          const newStateKey = `${newStatus}|${newPriority}`;
          processedIssues[issueKey] = newStateKey;
          console.log(`Задача ${issueKey} обработана, сохранено состояние: ${newStateKey}`);
        }
        
      } catch (error) {
        console.error(`Ошибка при обработке задачи ${issueKey}:`, error);
      }
    }
    
    // Если были обработаны задачи, показываем групповое уведомление
    if (processedResults.length > 1) {
      const processedIssuesObjects = processedResults.map(r => ({
        key: r.issueKey,
        fields: { summary: issues.find(i => i.key === r.issueKey)?.fields.summary || '' }
      }));
      await NotificationManager.notifyMultipleIssues(processedIssuesObjects, settings.jiraUrl);
    }
    
    // Обновляем данные мониторинга
    await updateMonitoringData({
      lastCheck: new Date().toISOString(),
      processedIssues: processedIssues,
      recentActions: [...processedResults, ...(monitoringData?.recentActions || [])].slice(0, 50)
    });
    
    console.log(`Мониторинг завершен. Обработано задач: ${processedResults.length}`);
    
  } catch (error) {
    console.error('Ошибка при мониторинге доски:', error);
    await NotificationManager.notifyError(`Ошибка мониторинга: ${error.message}`);
  }
}

/**
 * Проверяет нужно ли повышать приоритет
 */
function shouldIncreasePriority(currentPriority, targetPriority) {
  const priorityLevels = {
    'Highest': 1,
    'High': 2,
    'Medium': 3,
    'Low': 4,
    'Lowest': 5
  };
  
  const currentLevel = priorityLevels[currentPriority] || 3;
  const targetLevel = priorityLevels[targetPriority] || 3;
  
  // Повышаем только если целевой приоритет выше текущего
  return targetLevel < currentLevel;
}

/**
 * Получает ID приоритета по его имени
 * @param {JiraAPI} jiraApi - Экземпляр JiraAPI
 * @param {string} priorityName - Название приоритета
 * @returns {Promise<string|null>} - ID приоритета или null если не найден
 */
async function getPriorityIdByName(jiraApi, priorityName) {
  try {
    const priorities = await jiraApi.getPriorities();
    const priority = priorities.find(p => p.name === priorityName);
    return priority ? priority.id : null;
  } catch (error) {
    console.error('Ошибка получения приоритетов:', error);
    return null;
  }
}

/**
 * Обновляет данные мониторинга в storage
 */
async function updateMonitoringData(data) {
  const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
  
  const updated = {
    ...monitoringData,
    ...data
  };
  
  await chrome.storage.local.set({ monitoringData: updated });
}

/**
 * Обработка сообщений от popup и content scripts
 */
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  console.log('Получено сообщение:', request);
  
  if (request.action === 'manualCheck') {
    // Ручной запуск проверки из popup
    (async () => {
      try {
        console.log('Получен запрос на ручную проверку');
        const { settings } = await chrome.storage.sync.get(['settings']);
        
        console.log('Настройки загружены:', settings);
        
        if (!settings || !settings.boardId || !settings.rules || settings.rules.length === 0) {
          console.error('Настройки не заданы или некорректны');
          sendResponse({ success: false, error: 'Настройки не заданы' });
          return;
        }
        
        console.log('Запуск мониторинга доски...');
        await monitorBoard(settings);
        console.log('Мониторинг завершен успешно');
        sendResponse({ success: true });
      } catch (error) {
        console.error('Ошибка при ручной проверке:', error);
        sendResponse({ success: false, error: error.message || 'Неизвестная ошибка' });
      }
    })().catch(error => {
      console.error('Критическая ошибка в обработчике manualCheck:', error);
      sendResponse({ success: false, error: error.message || 'Критическая ошибка' });
    });
    
    return true; // Для асинхронного ответа
  }
  
  if (request.action === 'testConnection') {
    // Тестирование подключения к Jira
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        
        // Проверяем аутентификацию
        const user = await jiraApi.getCurrentUser();
        
        let boardInfo = null;
        if (request.boardId) {
          try {
            boardInfo = await jiraApi.getBoard(request.boardId);
          } catch (e) {
            console.error('Ошибка получения информации о доске:', e);
          }
        }
        
        sendResponse({
          success: true,
          userName: user.displayName,
          boardName: boardInfo?.name
        });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'settingsUpdated') {
    // Настройки обновлены, перезапускаем alarm
    createMonitoringAlarm();
    sendResponse({ success: true });
    return true;
  }
  
  if (request.action === 'getMonitoringData') {
    // Получение данных мониторинга для popup
    (async () => {
      const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
      sendResponse({ success: true, data: monitoringData });
    })();
    
    return true;
  }
  
  if (request.action === 'clearRecentActions') {
    // Очистка списка последних действий
    (async () => {
      try {
        const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
        
        if (monitoringData) {
          monitoringData.recentActions = [];
          await chrome.storage.local.set({ monitoringData });
        }
        
        sendResponse({ success: true });
      } catch (error) {
        console.error('Ошибка при очистке списка действий:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'undoAction') {
    // Отмена действия - возврат старого приоритета
    (async () => {
      try {
        console.log('Получен запрос на отмену действия:', request);
        
        const { settings } = await chrome.storage.sync.get(['settings']);
        const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
        
        if (!settings || !settings.jiraUrl) {
          sendResponse({ success: false, error: 'Настройки не заданы' });
          return;
        }
        
        // Инициализируем API
        const jiraApi = new JiraAPI(settings.jiraUrl);
        
        // Получаем информацию о старом приоритете
        const oldPriorityId = await getPriorityIdByName(jiraApi, request.oldPriority);
        
        if (!oldPriorityId) {
          sendResponse({ success: false, error: `Не найден приоритет: ${request.oldPriority}` });
          return;
        }
        
        // Возвращаем старый приоритет
        console.log(`Возвращаем приоритет для ${request.issueKey}: ${request.newPriority} → ${request.oldPriority} (ID: ${oldPriorityId})`);
        await jiraApi.updateIssuePriority(request.issueKey, oldPriorityId);
        
        // Удаляем действие из списка
        if (monitoringData && monitoringData.recentActions) {
          monitoringData.recentActions = monitoringData.recentActions.filter((_, index) => index !== request.actionIndex);
          
          // Удаляем задачу из обработанных, чтобы её можно было обработать снова
          if (monitoringData.processedIssues && monitoringData.processedIssues[request.issueKey]) {
            delete monitoringData.processedIssues[request.issueKey];
          }
          
          await chrome.storage.local.set({ monitoringData });
        }
        
        console.log('Действие успешно отменено');
        sendResponse({ success: true });
        
      } catch (error) {
        console.error('Ошибка при отмене действия:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'loadBoardColumns') {
    // Загрузка колонок с доски
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        const columns = await jiraApi.getBoardColumns(request.boardId);
        
        console.log('Загружено колонок:', columns.length);
        console.log('Колонки:', columns.map(c => c.name).join(', '));
        
        sendResponse({
          success: true,
          columns: columns
        });
      } catch (error) {
        console.error('Ошибка загрузки колонок:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'loadBoardStatuses') {
    // Загрузка статусов с доски (устаревший метод, оставлен для совместимости)
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        const statuses = await jiraApi.getBoardStatuses(request.boardId);
        
        console.log('Загружено статусов:', statuses.length);
        console.log('Статусы:', statuses.map(s => s.name).join(', '));
        
        sendResponse({
          success: true,
          statuses: statuses
        });
      } catch (error) {
        console.error('Ошибка загрузки статусов:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'loadColumnStatuses') {
    // Загрузка статусов для конкретной колонки
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        const statuses = await jiraApi.getColumnStatuses(request.boardId, request.columnName);
        
        console.log(`Загружено статусов для колонки "${request.columnName}":`, statuses.length);
        console.log('Статусы:', statuses.map(s => s.name).join(', '));
        
        sendResponse({
          success: true,
          statuses: statuses
        });
      } catch (error) {
        console.error(`Ошибка загрузки статусов колонки "${request.columnName}":`, error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
  
  if (request.action === 'loadPriorities') {
    // Загрузка приоритетов из Jira
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        const priorities = await jiraApi.getPriorities();
        
        console.log('Загружено приоритетов:', priorities.length);
        console.log('Приоритеты:', priorities.map(p => p.name).join(', '));
        
        sendResponse({
          success: true,
          priorities: priorities
        });
      } catch (error) {
        console.error('Ошибка загрузки приоритетов:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
});

// Первоначальная проверка при запуске
console.log('Background worker готов к работе');
