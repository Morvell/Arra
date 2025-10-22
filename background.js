// Background Service Worker для Jira Kanban Monitor

// Импорт необходимых скриптов
importScripts('jira-api.js', 'time-calculator.js', 'notifications.js', 'swimlane-monitor.js');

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
        boards: [
          {
            id: '2358',
            name: 'Основная доска',
            isDefault: true
          }
        ],
        checkMode: 'auto',
        checkInterval: 15,
        autoCheckOnBoardVisit: false,
        rules: [],
        countRules: []
      }
    });
    
    await chrome.storage.local.set({
      monitoringData: {
        lastCheck: null,
        processedIssues: {},
        recentActions: [],
        countCheckResults: []
      }
    });
    
    // Создаем alarm для периодической проверки
    await createMonitoringAlarm();
    
  } else if (details.reason === 'update') {
    console.log('Расширение обновлено');
    
    // Миграция настроек со старой структуры на новую
    await migrateSettings();
    
    await createMonitoringAlarm();
  }
});

/**
 * Миграция настроек со старой структуры на новую
 */
async function migrateSettings() {
  try {
    const { settings } = await chrome.storage.sync.get(['settings']);
    
    if (!settings) {
      console.log('Настройки не найдены, миграция не требуется');
      return;
    }
    
    let needsSave = false;
    
    // Миграция boardId -> boards
    if (settings.boardId && !settings.boards) {
      console.log('Миграция: конвертация boardId в boards[]');
      settings.boards = [{
        id: settings.boardId,
        name: 'Основная доска',
        isDefault: true
      }];
      delete settings.boardId;
      needsSave = true;
    }
    
    // Добавление countRules если отсутствует
    if (!settings.countRules) {
      console.log('Миграция: добавление countRules[]');
      settings.countRules = [];
      needsSave = true;
    }
    
    // Добавление autoCheckOnBoardVisit если отсутствует
    if (settings.autoCheckOnBoardVisit === undefined) {
      console.log('Миграция: добавление autoCheckOnBoardVisit');
      settings.autoCheckOnBoardVisit = false;
      needsSave = true;
    }
    
    // Инициализация monitoringData.countCheckResults
    const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
    if (monitoringData && !monitoringData.countCheckResults) {
      console.log('Миграция: добавление countCheckResults[]');
      monitoringData.countCheckResults = [];
      await chrome.storage.local.set({ monitoringData });
    }
    
    if (needsSave) {
      await chrome.storage.sync.set({ settings });
      console.log('Настройки успешно мигрированы');
    } else {
      console.log('Миграция не требуется');
    }
  } catch (error) {
    console.error('Ошибка при миграции настроек:', error);
  }
}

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
    
    if (!settings) {
      console.log('Мониторинг пропущен: настройки не найдены');
      return;
    }
    
    // Определяем основную доску (поддержка старой и новой структуры)
    const defaultBoard = settings.boards?.find(b => b.isDefault) || 
                         settings.boards?.[0] || 
                         { id: settings.boardId };
    
    if (!defaultBoard || !defaultBoard.id) {
      console.log('Мониторинг пропущен: не указана доска');
      return;
    }
    
    // Проверяем есть ли хоть какие-то правила (обычные или подсчета)
    const hasRules = (settings.rules && settings.rules.length > 0) || 
                     (settings.countRules && settings.countRules.length > 0);
    
    if (!hasRules) {
      console.log('Мониторинг пропущен: не настроены правила');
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
      tab.url.includes(`rapidView=${defaultBoard.id}`)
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
  
  // Определяем основную доску (поддержка старой и новой структуры)
  const defaultBoard = settings.boards?.find(b => b.isDefault) || 
                       settings.boards?.[0] || 
                       { id: settings.boardId };
  
  if (!defaultBoard || !defaultBoard.id) {
    console.error('[DEBUG] Основная доска не найдена в настройках');
    await NotificationManager.notifyError('Основная доска не настроена');
    return;
  }
  
  console.log('[DEBUG] BoardId:', defaultBoard.id);
  console.log('[DEBUG] JiraUrl:', settings.jiraUrl);
  console.log('[DEBUG] Количество правил:', settings.rules?.length || 0);
  console.log('[DEBUG] Правила:', JSON.stringify(settings.rules, null, 2));
  
  try {
    // Создаем экземпляр API
    const jiraApi = new JiraAPI(settings.jiraUrl);
    
    // Шаг 1: Определяем какие колонки нам нужны из правил (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 1: Определение нужных колонок из правил ===');
    const requiredColumns = new Set();
    const activeRules = settings.rules.filter(rule => !rule.disabled); // Фильтруем отключенные правила
    console.log(`[DEBUG] Активных правил: ${activeRules.length} из ${settings.rules.length}`);
    
    // Проверяем есть ли правила подсчета задач
    const hasCountRules = settings.countRules && settings.countRules.length > 0;
    
    // Если нет активных правил приоритетов И нет правил подсчета - завершаем мониторинг
    if (activeRules.length === 0 && !hasCountRules) {
      console.log('[DEBUG] Нет активных правил мониторинга и правил подсчета, завершаем мониторинг');
      await updateMonitoringData({
        lastCheck: new Date().toISOString(),
        checkedCount: 0,
        message: 'Нет активных правил для мониторинга'
      });
      return;
    }
    
    // Если нет активных правил приоритетов, но есть правила подсчета - пропускаем мониторинг приоритетов
    if (activeRules.length === 0) {
      console.log('[DEBUG] Нет активных правил приоритетов, пропускаем мониторинг приоритетов');
      console.log('[DEBUG] Переходим к проверке правил подсчета задач');
    }
    
    // Выполняем мониторинг приоритетов только если есть активные правила
    if (activeRules.length > 0) {
      activeRules.forEach(rule => {
        if (rule.columnName) {
          requiredColumns.add(rule.columnName);
        }
      });
      console.log(`[DEBUG] Нужные колонки: [${Array.from(requiredColumns).join(', ')}]`);
      
      // Если нет нужных колонок - пропускаем мониторинг приоритетов
      if (requiredColumns.size === 0) {
        console.log('[DEBUG] Нет колонок для мониторинга приоритетов, пропускаем');
      } else {
    
    // Шаг 2: Загружаем статусы ТОЛЬКО для нужных колонок (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 2: Загрузка статусов только для нужных колонок ===');
    const columnToStatuses = {};
    
    for (const columnName of requiredColumns) {
      console.log(`[DEBUG] Загрузка статусов для колонки "${columnName}"...`);
      try {
        const statuses = await jiraApi.getColumnStatuses(defaultBoard.id, columnName);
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
    
    activeRules.forEach(rule => {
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
    
    // Если нет статусов для загрузки - завершаем мониторинг
    if (statusNamesArray.length === 0) {
      console.log('[DEBUG] Нет статусов для загрузки задач, пропускаем загрузку');
      await updateMonitoringData({
        lastCheck: new Date().toISOString(),
        checkedCount: 0,
        message: 'Нет статусов для загрузки задач'
      });
      return;
    }
    
    // Шаг 4: Загружаем ТОЛЬКО задачи с нужными статусами и changelog (ОПТИМИЗАЦИЯ)
    console.log('[DEBUG] === ШАГ 4: Загрузка задач с фильтром по статусам ===');
    const issues = await jiraApi.getBoardIssues(defaultBoard.id, true, statusNamesArray);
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
    const issuesRequiringAction = TimeCalculator.checkAllIssues(issues, activeRules, columnToStatuses);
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
        
        console.log(`Мониторинг приоритетов завершен. Обработано задач: ${processedResults.length}`);
      }
    } else {
      console.log('[DEBUG] Мониторинг приоритетов пропущен - нет активных правил');
      
      // Обновляем данные мониторинга даже если мониторинг приоритетов пропущен
      await updateMonitoringData({
        lastCheck: new Date().toISOString(),
        checkedCount: 0,
        message: 'Мониторинг приоритетов пропущен - нет активных правил'
      });
    }
    
    // Проверка правил подсчета задач (swimlanes)
    if (settings.countRules && settings.countRules.length > 0) {
      console.log('[DEBUG] === ПРОВЕРКА ПРАВИЛ ПОДСЧЕТА ЗАДАЧ ===');
      await checkCountRules(settings);
    }
    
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
 * Проверяет правила подсчета задач (swimlanes + колонки)
 */
async function checkCountRules(settings) {
  console.log('[COUNT] Начало проверки правил подсчета');
  
  try {
    const jiraApi = new JiraAPI(settings.jiraUrl);
    const countRules = settings.countRules || [];
    
    // Группируем правила по доскам (фильтруем правила без boardId)
    const rulesByBoard = {};
    countRules.forEach(rule => {
      const boardId = rule.boardId;
      
      // Пропускаем правила без boardId
      if (!boardId || boardId === 'undefined' || boardId === '') {
        console.warn(`[COUNT] Пропущено правило без boardId:`, rule);
        return;
      }
      
      if (!rulesByBoard[boardId]) {
        rulesByBoard[boardId] = [];
      }
      rulesByBoard[boardId].push(rule);
    });
    
    console.log(`[COUNT] Правила сгруппированы по ${Object.keys(rulesByBoard).length} доскам`);
    
    // Проверяем правила для каждой доски
    const allResults = [];
    
    for (const [boardId, rules] of Object.entries(rulesByBoard)) {
      console.log(`[COUNT] Проверка доски ${boardId}, правил: ${rules.length}`);
      
      // Дополнительная проверка boardId
      if (!boardId || boardId === 'undefined' || boardId === '') {
        console.warn(`[COUNT] Пропущена доска с некорректным boardId: "${boardId}"`);
        continue;
      }
      
      try {
        // Загружаем конфигурацию доски (колонки и статусы)
        const columnToStatuses = {};
        const requiredColumns = new Set();
        
        rules.forEach(rule => {
          rule.columnNames.forEach(colName => requiredColumns.add(colName));
        });
        
        console.log(`[COUNT] Требуемые колонки для доски ${boardId}: [${Array.from(requiredColumns).join(', ')}]`);
        
        // Загружаем статусы для нужных колонок
        for (const columnName of requiredColumns) {
          try {
            const statuses = await jiraApi.getColumnStatuses(boardId, columnName);
            columnToStatuses[columnName] = statuses;
            console.log(`[COUNT] Колонка "${columnName}": загружено ${statuses.length} статусов`);
          } catch (error) {
            console.error(`[COUNT] Ошибка загрузки статусов для колонки "${columnName}":`, error);
            columnToStatuses[columnName] = [];
          }
        }
        
        // Проверяем правила подсчета и получаем результаты для всех правил
        const allRuleResults = await checkAllCountRules(
          boardId,
          jiraApi,
          rules,
          columnToStatuses
        );
        
        console.log(`[COUNT] Для доски ${boardId} проверено ${allRuleResults.length} правил`);
        
        // Логируем результаты
        for (const result of allRuleResults) {
          const board = settings.boards?.find(b => b.id === boardId) || { name: `Доска ${boardId}` };
          const status = result.count > result.threshold ? 'превышен' : 'норма';
          console.log(`[COUNT] Правило: ${result.rule.swimlaneName} / ${result.rule.columnNames.join(',')} - ${result.count}/${result.threshold} (${status})`);
        }
        
        allResults.push(...allRuleResults);
        
      } catch (error) {
        console.error(`[COUNT] Ошибка при проверке доски ${boardId}:`, error);
      }
    }
    
    // Сохраняем только превышения в историю
    const exceededResults = allResults.filter(result => result.count >= result.threshold);
    if (exceededResults.length > 0) {
      const { monitoringData } = await chrome.storage.local.get(['monitoringData']);
      const countCheckResults = monitoringData?.countCheckResults || [];
      
      await updateMonitoringData({
        countCheckResults: [...exceededResults, ...countCheckResults].slice(0, 50)
      });
    }
    
    // Отправляем все результаты в content script для отображения плашек
    await sendCountResultsToContentScript(allResults, settings);
    
    console.log(`[COUNT] Проверка правил подсчета завершена. Всего превышений: ${exceededResults.length}`);
    
  } catch (error) {
    console.error('[COUNT] Ошибка при проверке правил подсчета:', error);
    await NotificationManager.notifyError(`Ошибка проверки правил подсчета: ${error.message}`);
  }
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
        
        // Проверяем наличие настроек (поддержка старой и новой структуры)
        const hasBoard = settings?.boards?.length > 0 || settings?.boardId;
        const hasAnyRules = (settings?.rules && settings.rules.length > 0) || 
                            (settings?.countRules && settings.countRules.length > 0);
        
        if (!settings || !hasBoard || !hasAnyRules) {
          console.error('Настройки не заданы или некорректны:', { 
            hasSettings: !!settings, 
            hasBoard, 
            hasAnyRules,
            boards: settings?.boards,
            boardId: settings?.boardId,
            rulesCount: settings?.rules?.length || 0,
            countRulesCount: settings?.countRules?.length || 0
          });
          sendResponse({ success: false, error: 'Настройки не заданы. Добавьте доску и хотя бы одно правило.' });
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
  
  if (request.action === 'loadBoardSwimlanes') {
    // Загрузка swimlanes с доски
    (async () => {
      try {
        const jiraApi = new JiraAPI(request.jiraUrl);
        const swimlanes = await jiraApi.getBoardSwimlanes(request.boardId);
        
        console.log(`Загружено swimlanes для доски ${request.boardId}:`, swimlanes.length);
        console.log('Swimlanes:', swimlanes.map(s => s.name).join(', '));
        
        sendResponse({
          success: true,
          swimlanes: swimlanes
        });
      } catch (error) {
        console.error('Ошибка загрузки swimlanes:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    
    return true;
  }
});

/**
 * Проверяет все правила подсчета и возвращает результаты для всех правил (не только превышений)
 * @param {string} boardId - ID доски
 * @param {JiraAPI} jiraApi - Экземпляр JiraAPI
 * @param {Array} countRules - Массив правил подсчета
 * @param {object} columnToStatuses - Mapping колонок к статусам
 * @returns {Promise<Array>} - Массив объектов с информацией о всех правилах
 */
async function checkAllCountRules(boardId, jiraApi, countRules, columnToStatuses) {
  console.log(`[COUNT] Проверка ${countRules.length} правил подсчета для доски ${boardId}`);
  
  // Загружаем конфигурацию swimlanes для доски
  let swimlanesConfig = null;
  try {
    swimlanesConfig = await jiraApi.getBoardSwimlanes(boardId);
    console.log(`[COUNT] Загружена конфигурация swimlanes: ${swimlanesConfig.length} swimlanes`);
    if (swimlanesConfig.length > 0) {
      console.log(`[COUNT] Swimlanes: ${swimlanesConfig.map(s => s.name).join(', ')}`);
    }
  } catch (error) {
    console.error(`[COUNT] Ошибка загрузки конфигурации swimlanes:`, error);
  }
  
  const results = [];
  
  for (const rule of countRules) {
    try {
      console.log(`[COUNT] Проверка правила:`, rule);
      
      // Собираем статусы из указанных колонок
      const relevantStatuses = new Set();
      rule.columnNames.forEach(columnName => {
        const statusesInColumn = columnToStatuses[columnName] || [];
        statusesInColumn.forEach(statusData => {
          relevantStatuses.add(statusData.name);
        });
      });
      
      const statusNamesArray = Array.from(relevantStatuses);
      console.log(`[COUNT] Загрузка задач для статусов: [${statusNamesArray.join(', ')}]`);
      
      // Ищем swimlane query для оптимизации запроса
      let swimlaneQuery = null;
      if (swimlanesConfig && rule.swimlaneName) {
        const swimlane = swimlanesConfig.find(s => 
          s.name.toLowerCase() === rule.swimlaneName.toLowerCase()
        );
        
        if (swimlane && swimlane.query) {
          swimlaneQuery = swimlane.query;
          console.log(`[COUNT] Найден query для swimlane "${rule.swimlaneName}": ${swimlaneQuery}`);
        }
      }
      
      // Загружаем задачи с доски с фильтром по статусам и swimlane query
      const issues = await jiraApi.getBoardIssues(boardId, false, statusNamesArray, swimlaneQuery);
      console.log(`[COUNT] Загружено задач: ${issues.length}${swimlaneQuery ? ' ⚡ (с оптимизацией через JQL)' : ''}`);
      
      // Подсчитываем задачи в указанном swimlane и колонках
      // Если swimlane query был использован, задачи уже отфильтрованы по swimlane
      const alreadyFilteredBySwimlane = swimlaneQuery !== null && swimlaneQuery !== '';
      const count = SwimlaneMonitor.countIssuesInSwimlaneColumns(
        issues,
        rule.swimlaneName,
        rule.columnNames,
        columnToStatuses,
        swimlanesConfig,
        alreadyFilteredBySwimlane
      );
      
      console.log(`[COUNT] Подсчет завершен: ${count} задач (порог: ${rule.threshold})`);
      
      // Добавляем результат для всех правил (не только превышений)
      results.push({
        rule,
        count,
        threshold: rule.threshold,
        operator: rule.operator || '>=',
        boardId,
        timestamp: new Date().toISOString()
      });
      
    } catch (error) {
      console.error(`[COUNT] Ошибка при проверке правила:`, rule, error);
    }
  }
  
  console.log(`[COUNT] Проверка завершена. Всего правил проверено: ${results.length}`);
  return results;
}

/**
 * Отправляет результаты проверки правил подсчета в content script
 */
async function sendCountResultsToContentScript(results, settings) {
  try {
    // Находим основную доску
    const defaultBoard = settings.boards?.find(b => b.isDefault) || settings.boards?.[0];
    
    if (!defaultBoard) {
      console.log('[COUNT] Основная доска не найдена, не отправляем результаты в content script');
      return;
    }
    
    // Ищем вкладки с основной доской
    const tabs = await chrome.tabs.query({ url: `${settings.jiraUrl}/*` });
    const boardTabs = tabs.filter(tab => 
      tab.url.includes('/secure/RapidBoard.jspa') || 
      tab.url.includes('/boards/') ||
      tab.url.includes(`rapidView=${defaultBoard.id}`)
    );
    
    if (boardTabs.length === 0) {
      console.log('[COUNT] Нет открытых вкладок с основной доской');
      return;
    }
    
    // Отправляем результаты во все вкладки с основной доской
    for (const tab of boardTabs) {
      try {
        await chrome.tabs.sendMessage(tab.id, {
          action: 'updateCountWidgets',
          results: results,
          defaultBoardId: defaultBoard.id
        });
        console.log(`[COUNT] Результаты отправлены в content script (вкладка ${tab.id})`);
      } catch (error) {
        console.log(`[COUNT] Не удалось отправить в content script (вкладка ${tab.id}):`, error.message);
        
        // Если content script не отвечает, попробуем перезагрузить его
        if (error.message.includes('Could not establish connection')) {
          try {
            console.log(`[COUNT] Попытка перезагрузки content script для вкладки ${tab.id}`);
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['content.js']
            });
            
            // Ждем немного и пробуем снова
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            await chrome.tabs.sendMessage(tab.id, {
              action: 'updateCountWidgets',
              results: results,
              defaultBoardId: defaultBoard.id
            });
            console.log(`[COUNT] Результаты отправлены после перезагрузки content script (вкладка ${tab.id})`);
          } catch (retryError) {
            console.log(`[COUNT] Не удалось перезагрузить content script (вкладка ${tab.id}):`, retryError.message);
            
            // Последняя попытка - отправка через DOM событие
            try {
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: (results, defaultBoardId) => {
                  const event = new CustomEvent('jiraCountWidgetsUpdate', {
                    detail: { results, defaultBoardId }
                  });
                  window.dispatchEvent(event);
                },
                args: [results, defaultBoard.id]
              });
              console.log(`[COUNT] Результаты отправлены через DOM событие (вкладка ${tab.id})`);
            } catch (domError) {
              console.log(`[COUNT] Не удалось отправить через DOM событие (вкладка ${tab.id}):`, domError.message);
            }
          }
        }
      }
    }
    
  } catch (error) {
    console.error('[COUNT] Ошибка при отправке результатов в content script:', error);
  }
}

// Первоначальная проверка при запуске
console.log('Background worker готов к работе');
