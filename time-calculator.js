// Модуль для расчета времени пребывания задач в колонках

class TimeCalculator {
  /**
   * Парсит changelog Jira и находит когда задача попала в текущий статус
   * @param {object} issue - Объект задачи с changelog
   * @returns {object} - Информация о времени в текущем статусе
   */
  static getTimeInCurrentStatus(issue) {
    const currentStatus = issue.fields.status.name;
    const changelog = issue.changelog?.histories || [];
    
    // Ищем последний переход в текущий статус
    let transitionTime = null;
    
    // Changelog отсортирован хронологически (от старого к новому), поэтому идем от начала к концу
    // чтобы найти ПОСЛЕДНИЙ переход в текущий статус
    for (let i = 0; i < changelog.length; i++) {
      const history = changelog[i];
      const statusChange = history.items.find(item => 
        item.field === 'status' && item.toString === currentStatus
      );
      
      if (statusChange) {
        transitionTime = new Date(history.created);
        // НЕ делаем break - продолжаем искать более поздние переходы
      }
    }
    
    // Если не найден переход, значит задача создана в этом статусе
    if (!transitionTime) {
      transitionTime = new Date(issue.fields.created);
    }
    
    const now = new Date();
    const timeInStatus = now - transitionTime;
    
    return {
      status: currentStatus,
      enteredAt: transitionTime,
      timeInStatusMs: timeInStatus,
      timeInStatusHours: timeInStatus / (1000 * 60 * 60),
      timeInStatusDays: timeInStatus / (1000 * 60 * 60 * 24)
    };
  }

  /**
   * Определяет время нахождения задачи в текущем приоритете
   * @param {object} issue - Объект задачи с changelog
   * @returns {object} - Информация о времени в приоритете
   */
  static getTimeInCurrentPriority(issue) {
    const currentPriority = issue.fields.priority?.name || 'Medium';
    const changelog = issue.changelog?.histories || [];
    
    // Ищем последнее изменение приоритета
    let priorityChangeTime = null;
    
    // Changelog отсортирован хронологически (от старого к новому), поэтому идем от начала к концу
    // чтобы найти ПОСЛЕДНЕЕ изменение приоритета
    for (let i = 0; i < changelog.length; i++) {
      const history = changelog[i];
      const priorityChange = history.items.find(item => 
        item.field === 'priority' && item.toString === currentPriority
      );
      
      if (priorityChange) {
        priorityChangeTime = new Date(history.created);
        // НЕ делаем break - продолжаем искать более поздние изменения
      }
    }
    
    // Если не найдено изменение, используем дату создания
    if (!priorityChangeTime) {
      priorityChangeTime = new Date(issue.fields.created);
    }
    
    const now = new Date();
    const timeInPriority = now - priorityChangeTime;
    
    return {
      priority: currentPriority,
      enteredAt: priorityChangeTime,
      timeInPriorityMs: timeInPriority,
      timeInPriorityHours: timeInPriority / (1000 * 60 * 60),
      timeInPriorityDays: timeInPriority / (1000 * 60 * 60 * 24)
    };
  }

  /**
   * Проверяет превышает ли время пребывания пороговое значение
   * @param {number} timeInMs - Время в миллисекундах
   * @param {number} maxTime - Максимальное время
   * @param {string} timeUnit - Единица измерения ('minutes', 'hours' или 'days')
   * @returns {boolean}
   */
  static exceedsThreshold(timeInMs, maxTime, timeUnit) {
    if (timeUnit === 'minutes') {
      const timeInMinutes = timeInMs / (1000 * 60);
      return timeInMinutes >= maxTime;
    } else if (timeUnit === 'hours') {
      const timeInHours = timeInMs / (1000 * 60 * 60);
      return timeInHours >= maxTime;
    } else if (timeUnit === 'days') {
      const timeInHours = timeInMs / (1000 * 60 * 60);
      const timeInDays = timeInHours / 24;
      return timeInDays >= maxTime;
    }
    
    return false;
  }

  /**
   * Форматирует время для отображения пользователю
   * @param {number} timeInMs - Время в миллисекундах
   * @returns {string} - Отформатированная строка
   */
  static formatTime(timeInMs) {
    const hours = Math.floor(timeInMs / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    
    if (days > 0) {
      if (remainingHours > 0) {
        return `${days} ${this.pluralize(days, 'день', 'дня', 'дней')} ${remainingHours} ${this.pluralize(remainingHours, 'час', 'часа', 'часов')}`;
      }
      return `${days} ${this.pluralize(days, 'день', 'дня', 'дней')}`;
    }
    
    if (hours > 0) {
      return `${hours} ${this.pluralize(hours, 'час', 'часа', 'часов')}`;
    }
    
    const minutes = Math.floor(timeInMs / (1000 * 60));
    return `${minutes} ${this.pluralize(minutes, 'минуту', 'минуты', 'минут')}`;
  }

  /**
   * Возвращает правильную форму слова в зависимости от числа
   * @param {number} number - Число
   * @param {string} one - Форма для 1
   * @param {string} few - Форма для 2-4
   * @param {string} many - Форма для 5+
   * @returns {string}
   */
  static pluralize(number, one, few, many) {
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
   * Находит правило мониторинга для данной задачи
   * @param {string} statusName - Название текущего статуса задачи
   * @param {string} columnName - Название колонки (если известно)
   * @param {Array} rules - Массив правил
   * @returns {object|null} - Найденное правило или null
   */
  static findRuleForIssue(statusName, columnName, rules) {
    // Ищем правило, которое подходит для задачи
    for (const rule of rules) {
      // Проверяем совпадение колонки (если указана)
      if (columnName && rule.columnName.toLowerCase() !== columnName.toLowerCase()) {
        continue;
      }
      
      // Если в правиле указан конкретный начальный статус
      if (rule.sourceStatus) {
        if (rule.sourceStatus.toLowerCase() === statusName.toLowerCase()) {
          return rule;
        }
      } else {
        // Если начальный статус не указан, правило применяется к любому статусу в колонке
        // Здесь мы не можем проверить принадлежность к колонке без дополнительной информации
        // Поэтому проверяем по названию статуса == названию колонки
        if (rule.columnName.toLowerCase() === statusName.toLowerCase()) {
          return rule;
        }
      }
    }
    
    return null;
  }

  /**
   * Проверяет задачу по правилу цепочки приоритетов
   * @param {object} issue - Объект задачи
   * @param {object} rule - Правило цепочки
   * @param {object} columnToStatuses - Mapping колонок к статусам
   * @returns {object|null} - Результат проверки
   */
  static checkChainRule(issue, rule, columnToStatuses) {
    const issueKey = issue.key;
    const currentStatus = issue.fields.status.name;
    const currentPriority = issue.fields.priority?.name || 'Medium';
    
    // Пропускаем отключенные правила
    if (rule.disabled) {
      console.log(`[DEBUG] ${issueKey}: правило цепочки отключено, пропускаем`);
      return null;
    }
    
    console.log(`[DEBUG] ${issueKey}: Проверка по правилу цепочки приоритетов`);
    
    // Проверка по статусу (как в обычных правилах)
    let statusMatch = false;
    if (rule.sourceStatus) {
      statusMatch = rule.sourceStatus.toLowerCase() === currentStatus.toLowerCase();
      console.log(`[DEBUG] ${issueKey}: проверка sourceStatus: "${rule.sourceStatus}" === "${currentStatus}" ? ${statusMatch}`);
    } else if (columnToStatuses && columnToStatuses[rule.columnName]) {
      const statusesInColumn = columnToStatuses[rule.columnName];
      statusMatch = statusesInColumn.some(s => s.name.toLowerCase() === currentStatus.toLowerCase());
      console.log(`[DEBUG] ${issueKey}: проверка принадлежности к колонке "${rule.columnName}": ${statusMatch}`);
    }
    
    if (!statusMatch) {
      console.log(`[DEBUG] ${issueKey}: статус не подходит для цепочки`);
      return null;
    }
    
    // Получаем время в текущем приоритете
    const priorityInfo = this.getTimeInCurrentPriority(issue);
    console.log(`[DEBUG] ${issueKey}: приоритет="${currentPriority}", время в приоритете=${priorityInfo.timeInPriorityHours.toFixed(2)}ч`);
    
    // Ищем подходящий шаг в цепочке
    const matchingStep = rule.steps.find(step => 
      step.sourcePriority.toLowerCase() === currentPriority.toLowerCase()
    );
    
    if (!matchingStep) {
      console.log(`[DEBUG] ${issueKey}: приоритет "${currentPriority}" не входит в цепочку`);
      return null; // Текущий приоритет не входит в цепочку
    }
    
    console.log(`[DEBUG] ${issueKey}: найден шаг цепочки: ${matchingStep.sourcePriority} → ${matchingStep.targetPriority} (${matchingStep.maxTime} ${matchingStep.timeUnit})`);
    
    // Проверяем превышение порога
    const exceeds = this.exceedsThreshold(
      priorityInfo.timeInPriorityMs,
      matchingStep.maxTime,
      matchingStep.timeUnit
    );
    
    console.log(`[DEBUG] ${issueKey}: превышен порог? ${exceeds}`);
    
    if (!exceeds) {
      return null;
    }
    
    console.log(`[DEBUG] ${issueKey}: ✅ ТРЕБУЕТСЯ ДЕЙСТВИЕ ПО ЦЕПОЧКЕ!`);
    
    return {
      issue: issue,
      timeInfo: {
        status: currentStatus,
        priority: currentPriority,
        enteredAt: priorityInfo.enteredAt,
        timeInPriorityMs: priorityInfo.timeInPriorityMs
      },
      rule: rule,
      chainStep: matchingStep,
      exceeded: true,
      formattedTime: this.formatTime(priorityInfo.timeInPriorityMs)
    };
  }

  /**
   * Проверяет задачу по правилам мониторинга
   * @param {object} issue - Объект задачи
   * @param {Array} rules - Массив правил мониторинга
   * @param {object} columnToStatuses - Mapping колонок к их статусам (опционально)
   * @returns {object|null} - Результат проверки или null если правило не применимо
   */
  static checkIssueAgainstRules(issue, rules, columnToStatuses = null) {
    const issueKey = issue.key;
    console.log(`[DEBUG] Проверка задачи ${issueKey}`);
    
    // Проходим по всем правилам
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      
      // Пропускаем отключенные правила
      if (rule.disabled) {
        console.log(`[DEBUG] ${issueKey}: правило ${i + 1} отключено, пропускаем`);
        continue;
      }
      
      // Если это правило цепочки - используем специальную логику
      if (rule.ruleType === 'priority-chain') {
        console.log(`[DEBUG] ${issueKey}: обработка правила ${i + 1} (цепочка приоритетов)`);
        const result = this.checkChainRule(issue, rule, columnToStatuses);
        if (result) {
          return result;
        }
        continue;
      }
      
      // Существующая логика для обычных правил
      console.log(`[DEBUG] ${issueKey}: обработка правила ${i + 1} (стандартное)`);
    }
    
    const timeInfo = this.getTimeInCurrentStatus(issue);
    const currentStatus = timeInfo.status;
    const currentPriority = issue.fields.priority?.name || 'Medium';
    
    console.log(`[DEBUG] ${issueKey}: статус="${currentStatus}", приоритет="${currentPriority}", время в статусе=${timeInfo.timeInStatusHours.toFixed(2)}ч`);
    
    // Ищем подходящее правило
    let matchedRule = null;
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      
      // Пропускаем отключенные правила
      if (rule.disabled) {
        console.log(`[DEBUG] ${issueKey}: правило ${i + 1} отключено, пропускаем`);
        continue;
      }
      
      // Пропускаем правила цепочки (они уже обработаны)
      if (rule.ruleType === 'priority-chain') {
        continue;
      }
      console.log(`[DEBUG] ${issueKey}: проверка правила ${i + 1}:`, {
        columnName: rule.columnName,
        sourceStatus: rule.sourceStatus || '(любой в колонке)',
        sourcePriority: rule.sourcePriority || '(любой)',
        maxTime: rule.maxTime,
        timeUnit: rule.timeUnit
      });
      
      // Проверка по статусу
      let statusMatch = false;
      
      if (rule.sourceStatus) {
        // Если указан конкретный начальный статус - проверяем точное совпадение
        statusMatch = rule.sourceStatus.toLowerCase() === currentStatus.toLowerCase();
        console.log(`[DEBUG] ${issueKey}: проверка sourceStatus: "${rule.sourceStatus}" === "${currentStatus}" ? ${statusMatch}`);
      } else if (columnToStatuses && columnToStatuses[rule.columnName]) {
        // Если статус не указан, но есть mapping - проверяем принадлежность к колонке
        const statusesInColumn = columnToStatuses[rule.columnName];
        statusMatch = statusesInColumn.some(s => s.name.toLowerCase() === currentStatus.toLowerCase());
        console.log(`[DEBUG] ${issueKey}: проверка принадлежности к колонке "${rule.columnName}": ${statusMatch}`);
        if (statusMatch) {
          console.log(`[DEBUG] ${issueKey}: статус "${currentStatus}" найден в колонке "${rule.columnName}"`);
        }
      } else {
        // Fallback: проверяем совпадение с названием колонки
        statusMatch = rule.columnName.toLowerCase() === currentStatus.toLowerCase();
        console.log(`[DEBUG] ${issueKey}: проверка columnName (fallback): "${rule.columnName}" === "${currentStatus}" ? ${statusMatch}`);
      }
      
      if (!statusMatch) {
        console.log(`[DEBUG] ${issueKey}: правило ${i + 1} не подходит по статусу`);
        continue; // Статус не совпадает, пропускаем правило
      }
      
      // Проверка по приоритету (если указан в правиле)
      if (rule.sourcePriority) {
        const priorityMatch = rule.sourcePriority.toLowerCase() === currentPriority.toLowerCase();
        console.log(`[DEBUG] ${issueKey}: проверка sourcePriority: "${rule.sourcePriority}" === "${currentPriority}" ? ${priorityMatch}`);
        if (!priorityMatch) {
          console.log(`[DEBUG] ${issueKey}: правило ${i + 1} не подходит по приоритету`);
          continue; // Приоритет не совпадает, пропускаем правило
        }
      }
      
      // Если дошли до сюда - правило подходит
      console.log(`[DEBUG] ${issueKey}: правило ${i + 1} ПОДХОДИТ!`);
      matchedRule = rule;
      break;
    }
    
    if (!matchedRule) {
      console.log(`[DEBUG] ${issueKey}: не найдено подходящее правило`);
      return null; // Нет подходящего правила
    }
    
    const exceeds = this.exceedsThreshold(
      timeInfo.timeInStatusMs,
      matchedRule.maxTime,
      matchedRule.timeUnit
    );
    
    console.log(`[DEBUG] ${issueKey}: превышен порог? ${exceeds} (время: ${timeInfo.timeInStatusHours.toFixed(2)}ч, порог: ${matchedRule.maxTime} ${matchedRule.timeUnit})`);
    
    if (!exceeds) {
      console.log(`[DEBUG] ${issueKey}: порог не превышен`);
      return null; // Не превышен порог
    }
    
    console.log(`[DEBUG] ${issueKey}: ✅ ТРЕБУЕТСЯ ДЕЙСТВИЕ!`);
    
    return {
      issue: issue,
      timeInfo: timeInfo,
      rule: matchedRule,
      exceeded: true,
      formattedTime: this.formatTime(timeInfo.timeInStatusMs)
    };
  }

  /**
   * Проверяет все задачи по правилам
   * @param {Array} issues - Массив задач
   * @param {Array} rules - Массив правил
   * @param {object} columnToStatuses - Mapping колонок к их статусам (опционально)
   * @returns {Array} - Задачи, требующие действий
   */
  static checkAllIssues(issues, rules, columnToStatuses = null) {
    console.log(`[DEBUG] ========== НАЧАЛО ПРОВЕРКИ ВСЕХ ЗАДАЧ ==========`);
    console.log(`[DEBUG] Всего задач для проверки: ${issues.length}`);
    console.log(`[DEBUG] Всего правил: ${rules.length}`);
    console.log(`[DEBUG] Правила:`, rules);
    
    const results = [];
    
    for (let i = 0; i < issues.length; i++) {
      const issue = issues[i];
      console.log(`[DEBUG] --- Проверка задачи ${i + 1}/${issues.length} ---`);
      
      const result = this.checkIssueAgainstRules(issue, rules, columnToStatuses);
      if (result) {
        console.log(`[DEBUG] ✅ Задача ${issue.key} добавлена в результаты`);
        results.push(result);
      } else {
        console.log(`[DEBUG] ❌ Задача ${issue.key} не требует действий`);
      }
    }
    
    console.log(`[DEBUG] ========== КОНЕЦ ПРОВЕРКИ ==========`);
    console.log(`[DEBUG] Найдено задач, требующих действий: ${results.length}`);
    
    return results;
  }
}

// Экспорт для использования в других модулях
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TimeCalculator;
}

