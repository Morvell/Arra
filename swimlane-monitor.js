// Модуль для мониторинга количества задач по swimlanes и колонкам

class SwimlaneMonitor {
  /**
   * Подсчитывает количество задач в указанном swimlane и колонках
   * @param {Array} issues - Массив задач
   * @param {string} swimlaneName - Название swimlane
   * @param {Array<string>} columnNames - Массив названий колонок
   * @param {object} columnToStatuses - Mapping колонок к статусам
   * @param {Array} swimlanesConfig - Конфигурация swimlanes (опционально)
   * @param {boolean} alreadyFilteredBySwimlane - Задачи уже отфильтрованы по swimlane через JQL (опционально)
   * @returns {number} - Количество задач
   */
  static countIssuesInSwimlaneColumns(issues, swimlaneName, columnNames, columnToStatuses, swimlanesConfig = null, alreadyFilteredBySwimlane = false) {
    console.log(`[SWIMLANE] Подсчет задач: swimlane="${swimlaneName}", колонки=[${columnNames.join(', ')}]`);
    console.log(`[SWIMLANE] Всего задач для проверки: ${issues.length}`);
    
    if (alreadyFilteredBySwimlane) {
      console.log(`[SWIMLANE] ⚡ Оптимизация: задачи уже отфильтрованы по swimlane через JQL, пропускаем фильтрацию в памяти`);
    }
    
    // Собираем все статусы из указанных колонок
    const relevantStatuses = new Set();
    columnNames.forEach(columnName => {
      const statusesInColumn = columnToStatuses[columnName] || [];
      statusesInColumn.forEach(statusData => {
        relevantStatuses.add(statusData.name);
      });
    });
    
    console.log(`[SWIMLANE] Статусы для фильтрации: [${Array.from(relevantStatuses).join(', ')}]`);
    
    // Фильтруем задачи
    let filteredIssues = issues;
    
    // Фильтр по статусам (колонкам)
    if (relevantStatuses.size > 0) {
      filteredIssues = filteredIssues.filter(issue => {
        const currentStatus = issue.fields.status.name;
        return relevantStatuses.has(currentStatus);
      });
    }
    
    console.log(`[SWIMLANE] После фильтрации по статусам: ${filteredIssues.length} задач`);
    
    // Фильтр по swimlane (пропускаем если уже отфильтровано через JQL)
    if (swimlaneName && !alreadyFilteredBySwimlane) {
      console.log(`[SWIMLANE] Начинаем фильтрацию по swimlane "${swimlaneName}"...`);
      
      // Находим конфигурацию для данного swimlane
      let swimlaneConfig = null;
      if (swimlanesConfig) {
        swimlaneConfig = swimlanesConfig.find(s => s.name === swimlaneName);
        if (swimlaneConfig) {
          console.log(`[SWIMLANE] Найдена конфигурация swimlane:`, swimlaneConfig);
        } else {
          console.log(`[SWIMLANE] Конфигурация для swimlane "${swimlaneName}" не найдена`);
        }
      }
      
      const matchingIssues = [];
      
      filteredIssues.forEach(issue => {
        if (this._isIssueInSwimlane(issue, swimlaneName, swimlaneConfig)) {
          matchingIssues.push(issue);
        }
      });
      
      filteredIssues = matchingIssues;
      console.log(`[SWIMLANE] Найдено задач в swimlane "${swimlaneName}": ${filteredIssues.length}`);
      
      // Логируем найденные задачи для отладки
      if (filteredIssues.length > 0) {
        console.log(`[SWIMLANE] Найденные задачи:`);
        filteredIssues.forEach(issue => {
          const epicName = issue.fields.epic?.name || 'Нет Epic';
          const parentSummary = issue.fields.parent?.fields?.summary || 'Нет Parent';
          const labels = issue.fields.labels?.join(', ') || 'Нет Labels';
          console.log(`[SWIMLANE] - ${issue.key}: Epic="${epicName}", Parent="${parentSummary}", Labels=[${labels}]`);
        });
      }
    } else if (swimlaneName && alreadyFilteredBySwimlane) {
      console.log(`[SWIMLANE] ⚡ Фильтрация по swimlane "${swimlaneName}" пропущена (уже отфильтровано через JQL)`);
    }
    
    console.log(`[SWIMLANE] Итоговый результат: ${filteredIssues.length} задач`);
    
    return filteredIssues.length;
  }

  /**
   * Проверяет, находится ли задача в указанном swimlane
   * @private
   * @param {object} issue - Задача
   * @param {string} swimlaneName - Название swimlane
   * @param {object} swimlaneConfig - Конфигурация swimlane (опционально)
   * @returns {boolean}
   */
  static _isIssueInSwimlane(issue, swimlaneName, swimlaneConfig = null) {
    const swimlaneNameLower = swimlaneName.toLowerCase();
    
    console.log(`[SWIMLANE] Проверка задачи ${issue.key} на принадлежность к swimlane "${swimlaneName}"`);
    
    // Если есть конфигурация swimlane, используем её
    if (swimlaneConfig && swimlaneConfig.query) {
      console.log(`[SWIMLANE] Используем query из конфигурации swimlane: "${swimlaneConfig.query}"`);
      
      // Парсим JQL query и проверяем соответствие задачи
      const queryResult = this._matchIssueToJQL(issue, swimlaneConfig.query);
      
      if (queryResult) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ соответствует query "${swimlaneConfig.query}"`);
        return true;
      } else {
        console.log(`[SWIMLANE] ${issue.key}: ❌ не соответствует query "${swimlaneConfig.query}"`);
        return false;
      }
    }
    
    // Для field-based swimlanes (если есть поле, но нет query)
    if (swimlaneConfig && swimlaneConfig.field && swimlaneConfig.values) {
      console.log(`[SWIMLANE] Field-based swimlane: поле="${swimlaneConfig.field}", значения=[${swimlaneConfig.values.join(', ')}]`);
      
      const fieldValue = this._getFieldValue(issue, swimlaneConfig.field);
      if (fieldValue) {
        const fieldValueStr = fieldValue.toString().toLowerCase();
        const matches = swimlaneConfig.values.some(value => 
          value.toLowerCase() === fieldValueStr || 
          fieldValueStr.includes(value.toLowerCase())
        );
        
        if (matches) {
          console.log(`[SWIMLANE] ${issue.key}: ✅ найден через поле "${swimlaneConfig.field}" = "${fieldValue}"`);
          return true;
        }
      }
    }
    
    // Fallback логика (старая) - если нет конфигурации или она не сработала
    console.log(`[SWIMLANE] Используем fallback логику для определения swimlane`);
    
    // Проверяем различные поля, которые могут определять swimlane:
    
    // 1. Epic name
    const epicName = issue.fields.epic?.name || 
                     issue.fields.customfield_10008?.name ||
                     issue.fields.customfield_10011?.name;
    
    if (epicName) {
      const epicNameLower = epicName.toLowerCase();
      console.log(`[SWIMLANE] ${issue.key}: Epic "${epicName}" (${epicNameLower})`);
      
      // Проверяем точное совпадение или совпадение по словам
      if (this._isSwimlaneMatch(epicNameLower, swimlaneNameLower)) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден в Epic "${epicName}"`);
        return true;
      }
    }
    
    // 2. Parent issue (для subtasks)
    const parentSummary = issue.fields.parent?.fields?.summary;
    if (parentSummary) {
      const parentSummaryLower = parentSummary.toLowerCase();
      console.log(`[SWIMLANE] ${issue.key}: Parent "${parentSummary}" (${parentSummaryLower})`);
      
      if (this._isSwimlaneMatch(parentSummaryLower, swimlaneNameLower)) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден через parent "${parentSummary}"`);
        return true;
      }
    }
    
    // 3. Labels
    const labels = issue.fields.labels || [];
    if (labels.length > 0) {
      console.log(`[SWIMLANE] ${issue.key}: Labels [${labels.join(', ')}]`);
      
      if (labels.some(label => this._isSwimlaneMatch(label.toLowerCase(), swimlaneNameLower))) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден через label`);
        return true;
      }
    }
    
    // 4. Components
    const components = issue.fields.components || [];
    if (components.length > 0) {
      const componentNames = components.map(c => c.name);
      console.log(`[SWIMLANE] ${issue.key}: Components [${componentNames.join(', ')}]`);
      
      if (components.some(comp => this._isSwimlaneMatch(comp.name.toLowerCase(), swimlaneNameLower))) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден через component`);
        return true;
      }
    }
    
    // 5. Summary (для query-based swimlanes)
    const summary = issue.fields.summary || '';
    if (summary) {
      const summaryLower = summary.toLowerCase();
      console.log(`[SWIMLANE] ${issue.key}: Summary "${summary}" (${summaryLower})`);
      
      if (this._isSwimlaneMatch(summaryLower, swimlaneNameLower)) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден через summary`);
        return true;
      }
    }
    
    // 6. Assignee (если swimlane по assignee)
    const assignee = issue.fields.assignee?.displayName || issue.fields.assignee?.name;
    if (assignee) {
      const assigneeLower = assignee.toLowerCase();
      console.log(`[SWIMLANE] ${issue.key}: Assignee "${assignee}" (${assigneeLower})`);
      
      if (this._isSwimlaneMatch(assigneeLower, swimlaneNameLower)) {
        console.log(`[SWIMLANE] ${issue.key}: ✅ найден через assignee "${assignee}"`);
        return true;
      }
    }
    
    console.log(`[SWIMLANE] ${issue.key}: ❌ не найден в swimlane "${swimlaneName}"`);
    return false;
  }

  /**
   * Проверяет соответствие задачи JQL запросу
   * @private
   * @param {object} issue - Задача
   * @param {string} jql - JQL запрос
   * @returns {boolean}
   */
  static _matchIssueToJQL(issue, jql) {
    if (!jql || jql.trim() === '') {
      // Пустой query означает "все остальные" (default swimlane)
      return true;
    }
    
    const jqlLower = jql.toLowerCase().trim();
    
    // Парсим простые JQL запросы
    // Формат: "field = value" или "field in (value1, value2)"
    
    // 1. Проверка типа задачи: type = Ошибка
    if (jqlLower.match(/type\s*=\s*['""]?ошибка['""]?/i) || jqlLower.match(/type\s*=\s*['""]?ошибка['""]?\s*$/i)) {
      const issueType = issue.fields.issuetype?.name;
      console.log(`[SWIMLANE] ${issue.key}: Проверка типа задачи. Тип: "${issueType}"`);
      return issueType === 'Ошибка';
    }
    
    // 2. Проверка типа задачи: type = "User Story"
    if (jqlLower.match(/type\s*=\s*['""]user story['""]?/i)) {
      const issueType = issue.fields.issuetype?.name;
      console.log(`[SWIMLANE] ${issue.key}: Проверка типа задачи. Тип: "${issueType}"`);
      return issueType === 'User Story';
    }
    
    // 3. Проверка типа задачи: type = Техдолг
    if (jqlLower.match(/type\s*=\s*['""]?техдолг['""]?/i)) {
      const issueType = issue.fields.issuetype?.name;
      console.log(`[SWIMLANE] ${issue.key}: Проверка типа задачи. Тип: "${issueType}"`);
      return issueType === 'Техдолг';
    }
    
    // 4. Проверка приоритета: priority in (Blocker, Critical)
    if (jqlLower.match(/priority\s+in\s*\(/i)) {
      const match = jqlLower.match(/priority\s+in\s*\(([^)]+)\)/i);
      if (match) {
        const priorities = match[1].split(',').map(p => p.trim().replace(/['"]/g, ''));
        const issuePriority = issue.fields.priority?.name;
        console.log(`[SWIMLANE] ${issue.key}: Проверка приоритета. Приоритет: "${issuePriority}", Список: [${priorities.join(', ')}]`);
        return priorities.some(p => p.toLowerCase() === issuePriority?.toLowerCase());
      }
    }
    
    // 5. Проверка компонента: component = "Название"
    if (jqlLower.match(/component\s*=\s*/i)) {
      const match = jqlLower.match(/component\s*=\s*['""]?([^'""\s]+)['""]?\s*$/i);
      if (match) {
        const componentName = match[1].trim();
        const issueComponents = issue.fields.components?.map(c => c.name.toLowerCase()) || [];
        console.log(`[SWIMLANE] ${issue.key}: Проверка компонента. Компоненты: [${issueComponents.join(', ')}], Искомый: "${componentName}"`);
        return issueComponents.some(c => c === componentName.toLowerCase());
      }
    }
    
    // 6. Проверка assignee
    if (jqlLower.match(/assignee\s*=\s*/i)) {
      const match = jqlLower.match(/assignee\s*=\s*['""]?([^'""\s]+)['""]?/i);
      if (match) {
        const assigneeName = match[1].trim();
        const issueAssignee = issue.fields.assignee?.name || issue.fields.assignee?.displayName;
        console.log(`[SWIMLANE] ${issue.key}: Проверка assignee. Assignee: "${issueAssignee}", Искомый: "${assigneeName}"`);
        return issueAssignee?.toLowerCase() === assigneeName.toLowerCase();
      }
    }
    
    console.log(`[SWIMLANE] ${issue.key}: JQL запрос "${jql}" не поддерживается или не распознан`);
    return false;
  }

  /**
   * Вспомогательный метод для получения значения поля задачи
   * @private
   * @param {object} issue - Задача
   * @param {string} fieldName - Название поля
   * @returns {any} - Значение поля
   */
  static _getFieldValue(issue, fieldName) {
    const fields = issue.fields;
    
    // Стандартные поля
    switch (fieldName) {
      case 'assignee':
        return fields.assignee?.displayName || fields.assignee?.name;
      case 'priority':
        return fields.priority?.name;
      case 'components':
        return fields.components?.map(c => c.name).join(', ');
      case 'labels':
        return fields.labels?.join(', ');
      case 'epic':
        return fields.epic?.name || fields.customfield_10008?.name || fields.customfield_10011?.name;
      case 'fixVersions':
        return fields.fixVersions?.map(v => v.name).join(', ');
      case 'versions':
        return fields.versions?.map(v => v.name).join(', ');
      default:
        // Пытаемся найти поле по имени
        if (fields[fieldName]) {
          return fields[fieldName];
        }
        
        // Пытаемся найти custom field
        const customFieldKeys = Object.keys(fields).filter(key => key.startsWith('customfield_'));
        for (const key of customFieldKeys) {
          const field = fields[key];
          if (field && typeof field === 'object' && field.name === fieldName) {
            return field.name;
          }
          if (field && typeof field === 'string') {
            return field;
          }
        }
        
        return null;
    }
  }

  /**
   * Проверяет, соответствует ли текст названию swimlane
   * Использует более точную логику для избежания ложных срабатываний
   * @private
   * @param {string} text - Текст для проверки
   * @param {string} swimlaneName - Название swimlane
   * @returns {boolean}
   */
  static _isSwimlaneMatch(text, swimlaneName) {
    // 1. Точное совпадение
    if (text === swimlaneName) {
      return true;
    }
    
    // 2. Совпадение по словам (разделяем по пробелам и знакам препинания)
    const textWords = text.split(/[\s\-_.,;:!?]+/).filter(word => word.length > 0);
    const swimlaneWords = swimlaneName.split(/[\s\-_.,;:!?]+/).filter(word => word.length > 0);
    
    // Если все слова из swimlane найдены в тексте
    if (swimlaneWords.every(swimlaneWord => 
      textWords.some(textWord => textWord === swimlaneWord)
    )) {
      return true;
    }
    
    // 3. Проверяем, что swimlane является началом слова (избегаем частичных совпадений)
    const words = text.split(/[\s\-_.,;:!?]+/).filter(word => word.length > 0);
    if (words.some(word => word.startsWith(swimlaneName))) {
      return true;
    }
    
    // 4. Проверяем, что swimlane является концом слова
    if (words.some(word => word.endsWith(swimlaneName))) {
      return true;
    }
    
    // 5. Специальная логика для swimlane "Ошибки" - ищем синонимы и связанные понятия
    if (swimlaneName.toLowerCase() === 'ошибки') {
      const errorKeywords = [
        'ошибка', 'ошибки', 'ошибок', 'ошибку', 'ошибке',
        'баг', 'баги', 'багов', 'багу', 'баге',
        'не работает', 'не работают', 'не функционирует', 'не функционируют',
        'сломан', 'сломана', 'сломано', 'сломаны',
        'недоступен', 'недоступна', 'недоступно', 'недоступны',
        'нельзя', 'невозможно', 'не удается', 'не удаётся',
        'проблема', 'проблемы', 'проблем', 'проблему', 'проблеме',
        'некорректно', 'некорректная', 'некорректный', 'некорректное',
        'неправильно', 'неправильная', 'неправильный', 'неправильное',
        'сбой', 'сбои', 'сбоев', 'сбою', 'сбое',
        'глюк', 'глюки', 'глюков', 'глюку', 'глюке',
        'критический', 'критическая', 'критическое', 'критические',
        'критично', 'критична', 'критично', 'критичны'
      ];
      
      const textLower = text.toLowerCase();
      if (errorKeywords.some(keyword => textLower.includes(keyword))) {
        console.log(`[SWIMLANE] Найдено ключевое слово ошибки в тексте: "${text}"`);
        return true;
      }
    }
    
    return false;
  }

  /**
   * Проверяет правила подсчета и возвращает правила с превышением порога
   * @param {string} boardId - ID доски
   * @param {JiraAPI} jiraApi - Экземпляр JiraAPI
   * @param {Array} countRules - Массив правил подсчета
   * @param {object} columnToStatuses - Mapping колонок к статусам
   * @param {Array} swimlanesConfig - Конфигурация swimlanes (опционально)
   * @returns {Promise<Array>} - Массив объектов с информацией о превышении
   */
  static async checkCountRules(boardId, jiraApi, countRules, columnToStatuses, swimlanesConfig = null) {
    console.log(`[SWIMLANE] Проверка ${countRules.length} правил подсчета для доски ${boardId}`);
    
    const results = [];
    
    for (const rule of countRules) {
      try {
        console.log(`[SWIMLANE] Проверка правила:`, rule);
        
        // Собираем статусы из указанных колонок
        const relevantStatuses = new Set();
        rule.columnNames.forEach(columnName => {
          const statusesInColumn = columnToStatuses[columnName] || [];
          statusesInColumn.forEach(statusData => {
            relevantStatuses.add(statusData.name);
          });
        });
        
        const statusNamesArray = Array.from(relevantStatuses);
        console.log(`[SWIMLANE] Загрузка задач для статусов: [${statusNamesArray.join(', ')}]`);
        
        // Ищем swimlane query для оптимизации запроса
        let swimlaneQuery = null;
        if (swimlanesConfig && rule.swimlaneName) {
          const swimlane = swimlanesConfig.find(s => 
            s.name.toLowerCase() === rule.swimlaneName.toLowerCase()
          );
          
          if (swimlane && swimlane.query) {
            swimlaneQuery = swimlane.query;
            console.log(`[SWIMLANE] Найден query для swimlane "${rule.swimlaneName}": ${swimlaneQuery}`);
          }
        }
        
        // Загружаем задачи с доски с фильтром по статусам и swimlane query
        const issues = await jiraApi.getBoardIssues(boardId, false, statusNamesArray, swimlaneQuery);
        console.log(`[SWIMLANE] Загружено задач: ${issues.length}${swimlaneQuery ? ' ⚡ (с оптимизацией через JQL)' : ''}`);
        
        // Подсчитываем задачи в указанном swimlane и колонках
        const alreadyFilteredBySwimlane = swimlaneQuery !== null && swimlaneQuery !== '';
        const count = this.countIssuesInSwimlaneColumns(
          issues,
          rule.swimlaneName,
          rule.columnNames,
          columnToStatuses,
          swimlanesConfig,
          alreadyFilteredBySwimlane
        );
        
        console.log(`[SWIMLANE] Подсчет завершен: ${count} задач (порог: ${rule.threshold})`);
        
        // Проверяем превышение порога
        const operator = rule.operator || '>=';
        let thresholdExceeded = false;
        
        switch (operator) {
          case '>=':
            thresholdExceeded = count >= rule.threshold;
            break;
          case '>':
            thresholdExceeded = count > rule.threshold;
            break;
          case '==':
          case '=':
            thresholdExceeded = count === rule.threshold;
            break;
          case '<':
            thresholdExceeded = count < rule.threshold;
            break;
          case '<=':
            thresholdExceeded = count <= rule.threshold;
            break;
          default:
            thresholdExceeded = count >= rule.threshold;
        }
        
        if (thresholdExceeded) {
          console.log(`[SWIMLANE] ✅ Порог превышен для правила`);
          results.push({
            rule,
            count,
            threshold: rule.threshold,
            operator,
            boardId,
            timestamp: new Date().toISOString()
          });
        } else {
          console.log(`[SWIMLANE] ❌ Порог не превышен для правила`);
        }
        
      } catch (error) {
        console.error(`[SWIMLANE] Ошибка при проверке правила:`, rule, error);
      }
    }
    
    console.log(`[SWIMLANE] Проверка завершена. Правил с превышением: ${results.length}`);
    return results;
  }
}

// Экспорт для использования в других модулях
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SwimlaneMonitor;
}

