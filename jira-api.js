// Модуль для работы с Jira DC REST API

class JiraAPI {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Убираем trailing slash
    this.requestTimeout = 30000; // 30 секунд таймаут
  }

  /**
   * Fetch с таймаутом
   * @param {string} url - URL
   * @param {object} options - fetch options
   * @param {number} timeout - таймаут в миллисекундах
   * @returns {Promise<Response>}
   */
  async fetchWithTimeout(url, options, timeout = this.requestTimeout) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error(`Таймаут запроса (${timeout}мс): ${url}`);
      }
      throw error;
    }
  }

  /**
   * Выполняет запрос к Jira API
   * @param {string} endpoint - API endpoint
   * @param {object} options - fetch options
   * @returns {Promise<any>}
   */
  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    console.log(`Jira API запрос: ${url}`);
    
    const defaultOptions = {
      credentials: 'include', // Используем существующую сессию пользователя
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    };

    const mergedOptions = {
      ...defaultOptions,
      ...options,
      headers: {
        ...defaultOptions.headers,
        ...options.headers
      }
    };

    try {
      console.log(`Отправка запроса к ${endpoint}...`);
      const response = await this.fetchWithTimeout(url, mergedOptions);
      console.log(`Ответ получен. Статус: ${response.status}`);
      
      if (!response.ok) {
        let errorText;
        try {
          errorText = await response.text();
        } catch (e) {
          errorText = 'Не удалось прочитать тело ошибки';
        }
        console.error(`Jira API ошибка ${response.status}:`, errorText);
        throw new Error(`Jira API error: ${response.status} - ${errorText.substring(0, 200)}`);
      }

      // Проверяем, есть ли контент в ответе (204 No Content возвращается без тела)
      if (response.status === 204 || response.headers.get('content-length') === '0') {
        console.log(`Запрос успешен, контента нет (статус ${response.status})`);
        return null;
      }

      // Проверяем, что ответ содержит JSON
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        const data = await response.json();
        console.log(`Данные успешно получены от ${endpoint}`);
        return data;
      } else {
        // Если не JSON, возвращаем текст
        const text = await response.text();
        console.log(`Получен не-JSON ответ от ${endpoint}`);
        return text || null;
      }
    } catch (error) {
      console.error('Jira API request failed:', {
        url,
        endpoint,
        error: error.message,
        stack: error.stack
      });
      throw error;
    }
  }

  /**
   * Проверяет аутентификацию пользователя
   * @returns {Promise<object>} - Данные текущего пользователя
   */
  async getCurrentUser() {
    return await this.request('/rest/api/2/myself');
  }

  /**
   * Получает все задачи с доски
   * @param {string} boardId - ID доски
   * @param {boolean} expandChangelog - Загружать ли changelog (по умолчанию true)
   * @param {Array<string>} statusNames - Фильтр по названиям статусов (опционально)
   * @returns {Promise<Array>} - Массив задач
   */
  async getBoardIssues(boardId, expandChangelog = true, statusNames = null) {
    console.log(`Загрузка задач с доски ${boardId}, expandChangelog: ${expandChangelog}`);
    
    if (statusNames && statusNames.length > 0) {
      console.log(`С фильтром по статусам: [${statusNames.join(', ')}]`);
    }
    
    const allIssues = [];
    let startAt = 0;
    const maxResults = 50;
    let total = 0;

    do {
      const expandParam = expandChangelog ? '&expand=changelog' : '';
      
      // Добавляем JQL фильтр по статусам если указаны
      let jqlParam = '';
      if (statusNames && statusNames.length > 0) {
        // Экранируем кавычки в названиях статусов и формируем JQL
        const statusJql = statusNames.map(s => `"${s.replace(/"/g, '\\"')}"`).join(',');
        jqlParam = `&jql=status IN (${statusJql})`;
      }
      
      console.log(`Загрузка задач: ${startAt}-${startAt + maxResults}`);
      
      const response = await this.request(
        `/rest/agile/1.0/board/${boardId}/issue?startAt=${startAt}&maxResults=${maxResults}${expandParam}${jqlParam}`
      );
      
      allIssues.push(...response.issues);
      total = response.total;
      startAt += maxResults;
      
      console.log(`Загружено ${allIssues.length} из ${total} задач`);
    } while (startAt < total);

    console.log(`Всего загружено задач: ${allIssues.length}`);
    return allIssues;
  }

  /**
   * Получает детальную информацию о задаче с историей изменений
   * @param {string} issueKey - Ключ задачи (например, PROJ-123)
   * @returns {Promise<object>} - Данные задачи с changelog
   */
  async getIssueWithChangelog(issueKey) {
    return await this.request(`/rest/api/2/issue/${issueKey}?expand=changelog`);
  }

  /**
   * Обновляет приоритет задачи
   * @param {string} issueKey - Ключ задачи
   * @param {string} priorityId - ID или имя приоритета
   * @returns {Promise<void>}
   */
  async updateIssuePriority(issueKey, priorityId) {
    return await this.request(`/rest/api/2/issue/${issueKey}`, {
      method: 'PUT',
      body: JSON.stringify({
        fields: {
          priority: { id: priorityId }
        }
      })
    });
  }

  /**
   * Получает список доступных приоритетов
   * @returns {Promise<Array>} - Массив приоритетов
   */
  async getPriorities() {
    return await this.request('/rest/api/2/priority');
  }

  /**
   * Получает информацию о доске
   * @param {string} boardId - ID доски
   * @returns {Promise<object>} - Данные доски
   */
  async getBoard(boardId) {
    return await this.request(`/rest/agile/1.0/board/${boardId}`);
  }

  /**
   * Получает конфигурацию доски (колонки и статусы)
   * @param {string} boardId - ID доски
   * @returns {Promise<object>} - Конфигурация доски
   */
  async getBoardConfiguration(boardId) {
    return await this.request(`/rest/agile/1.0/board/${boardId}/configuration`);
  }

  /**
   * Получает список колонок доски
   * @param {string} boardId - ID доски
   * @returns {Promise<Array>} - Массив объектов с названиями колонок
   */
  async getBoardColumns(boardId) {
    try {
      const config = await this.getBoardConfiguration(boardId);
      const columns = [];
      
      // Извлекаем названия колонок из конфигурации
      if (config.columnConfig && config.columnConfig.columns) {
        for (const column of config.columnConfig.columns) {
          // Добавляем только название колонки, а не статусы внутри неё
          columns.push({
            name: column.name,
            id: column.name,
            statuses: column.statuses ? column.statuses.map(s => s.name) : []
          });
        }
      }
      
      return columns;
    } catch (error) {
      console.error('Ошибка получения колонок доски:', error);
      throw error;
    }
  }

  /**
   * Получает информацию о статусе по ID
   * @param {string} statusId - ID статуса
   * @returns {Promise<object>} - Данные статуса
   */
  async getStatus(statusId) {
    return await this.request(`/rest/api/2/status/${statusId}`);
  }

  /**
   * Получает статусы для конкретной колонки
   * @param {string} boardId - ID доски
   * @param {string} columnName - Название колонки
   * @returns {Promise<Array>} - Массив статусов в колонке
   */
  async getColumnStatuses(boardId, columnName) {
    try {
      const config = await this.getBoardConfiguration(boardId);
      console.log(`[DEBUG] Загрузка статусов для колонки "${columnName}"`);
      
      const statuses = [];
      
      if (config.columnConfig && config.columnConfig.columns) {
        const column = config.columnConfig.columns.find(c => c.name === columnName);
        
        if (column && column.statuses && column.statuses.length > 0) {
          console.log(`[DEBUG] Найдена колонка "${columnName}", статусов: ${column.statuses.length}`);
          
          for (const statusRef of column.statuses) {
            try {
              const status = await this.getStatus(statusRef.id);
              statuses.push({
                id: status.id,
                name: status.name,
                columnName: columnName
              });
              console.log(`[DEBUG] Статус загружен: "${status.name}" (ID: ${status.id})`);
            } catch (error) {
              console.error(`[DEBUG] Ошибка загрузки статуса ${statusRef.id}:`, error);
            }
          }
        } else {
          console.log(`[DEBUG] Колонка "${columnName}" не найдена или пуста`);
        }
      }
      
      console.log(`[DEBUG] Итого загружено статусов для "${columnName}": ${statuses.length}`);
      return statuses;
    } catch (error) {
      console.error(`Ошибка получения статусов колонки "${columnName}":`, error);
      throw error;
    }
  }

  /**
   * Получает mapping колонок и их реальных статусов
   * @param {string} boardId - ID доски
   * @returns {Promise<object>} - Объект с mapping колонок и списком всех статусов
   */
  async getBoardColumnsWithStatuses(boardId) {
    try {
      const config = await this.getBoardConfiguration(boardId);
      console.log('[DEBUG] Получение mapping колонок и статусов');
      
      const columnToStatuses = {};
      const allStatuses = [];
      
      if (config.columnConfig && config.columnConfig.columns) {
        console.log('[DEBUG] Количество колонок:', config.columnConfig.columns.length);
        
        for (const column of config.columnConfig.columns) {
          const columnName = column.name;
          columnToStatuses[columnName] = [];
          
          if (column.statuses && column.statuses.length > 0) {
            console.log(`[DEBUG] Колонка "${columnName}": загрузка ${column.statuses.length} статусов...`);
            
            // Загружаем информацию о каждом статусе
            for (const statusRef of column.statuses) {
              try {
                const status = await this.getStatus(statusRef.id);
                const statusData = {
                  id: status.id,
                  name: status.name,
                  columnName: columnName
                };
                
                columnToStatuses[columnName].push(statusData);
                allStatuses.push(statusData);
                
                console.log(`[DEBUG] Статус загружен: "${status.name}" (ID: ${status.id}) в колонке "${columnName}"`);
              } catch (error) {
                console.error(`[DEBUG] Ошибка загрузки статуса ${statusRef.id}:`, error);
              }
            }
          }
        }
      }
      
      console.log('[DEBUG] Итого загружено статусов:', allStatuses.length);
      console.log('[DEBUG] Mapping колонок:');
      for (const [columnName, statuses] of Object.entries(columnToStatuses)) {
        console.log(`[DEBUG]   "${columnName}": [${statuses.map(s => s.name).join(', ')}]`);
      }
      
      return {
        columnToStatuses,
        allStatuses
      };
    } catch (error) {
      console.error('Ошибка получения статусов доски:', error);
      throw error;
    }
  }

  /**
   * Получает список всех статусов с доски (плоский список)
   * @param {string} boardId - ID доски
   * @returns {Promise<Array>} - Массив всех статусов с их реальными названиями
   */
  async getBoardStatuses(boardId) {
    try {
      const result = await this.getBoardColumnsWithStatuses(boardId);
      return result.allStatuses;
    } catch (error) {
      console.error('Ошибка получения статусов доски:', error);
      throw error;
    }
  }

  /**
   * Получает возможные переходы для задачи
   * @param {string} issueKey - Ключ задачи
   * @returns {Promise<Array>} - Массив доступных переходов
   */
  async getIssueTransitions(issueKey) {
    return await this.request(`/rest/api/2/issue/${issueKey}/transitions`);
  }

  /**
   * Выполняет переход задачи в другой статус
   * @param {string} issueKey - Ключ задачи
   * @param {string} transitionId - ID перехода
   * @returns {Promise<void>}
   */
  async transitionIssue(issueKey, transitionId) {
    return await this.request(`/rest/api/2/issue/${issueKey}/transitions`, {
      method: 'POST',
      body: JSON.stringify({
        transition: {
          id: transitionId
        }
      })
    });
  }

  /**
   * Переводит задачу в указанный статус (находит нужный transition)
   * @param {string} issueKey - Ключ задачи
   * @param {string} targetStatusName - Название целевого статуса
   * @returns {Promise<boolean>} - true если переход выполнен
   */
  async moveIssueToStatus(issueKey, targetStatusName) {
    try {
      // Получаем доступные переходы
      const transitionsResponse = await this.getIssueTransitions(issueKey);
      const transitions = transitionsResponse.transitions || [];
      
      // Ищем переход в нужный статус
      const targetTransition = transitions.find(t => 
        t.to.name.toLowerCase() === targetStatusName.toLowerCase()
      );
      
      if (!targetTransition) {
        console.error(`Переход в статус "${targetStatusName}" не найден для задачи ${issueKey}`);
        console.log('Доступные переходы:', transitions.map(t => t.to.name).join(', '));
        return false;
      }
      
      // Выполняем переход
      await this.transitionIssue(issueKey, targetTransition.id);
      console.log(`Задача ${issueKey} переведена в статус "${targetStatusName}"`);
      return true;
    } catch (error) {
      console.error(`Ошибка при переводе задачи ${issueKey} в статус "${targetStatusName}":`, error);
      return false;
    }
  }

  /**
   * Добавляет комментарий к задаче
   * @param {string} issueKey - Ключ задачи
   * @param {string} comment - Текст комментария
   * @returns {Promise<object>}
   */
  async addComment(issueKey, comment) {
    return await this.request(`/rest/api/2/issue/${issueKey}/comment`, {
      method: 'POST',
      body: JSON.stringify({
        body: comment
      })
    });
  }
}

// Экспорт для использования в других модулях
if (typeof module !== 'undefined' && module.exports) {
  module.exports = JiraAPI;
}

