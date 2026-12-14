// =========================================================================
// GOOGLE TASKS SYNC PLUGIN (Side Panel Edition)
// =========================================================================

let config = {};

// Load config safely from host storage
function loadConfigSync() {
  try {
    const stored = localStorage.getItem('google_tasks_sync_config');
    return stored ? JSON.parse(stored) : {};
  } catch (e) {
    return {};
  }
}

// Initial load
config = loadConfigSync();

let iframeSource = null;
let iframeOrigin = '*';

// Listen for config messages from the Side Panel iframe
window.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GTASKS_SAVE_CONFIG') {
    config = { ...config, ...event.data.config };
    localStorage.setItem('google_tasks_sync_config', JSON.stringify(config));
  } else if (event.data && event.data.type === 'GTASKS_GET_CONFIG') {
    if (event.source) {
      iframeSource = event.source;
      iframeOrigin = event.origin || '*';
      (async () => {
        let spProjects = [];
        let hostLogs = [];
        try {
          if (typeof PluginAPI !== 'undefined') {
            hostLogs.push('PluginAPI is defined in host');
            let rawProjects = [];
            if (PluginAPI.getAllProjects) {
              hostLogs.push('PluginAPI.getAllProjects exists');
              rawProjects = await PluginAPI.getAllProjects();
              hostLogs.push('getAllProjects returned type: ' + typeof rawProjects + ', isArray: ' + Array.isArray(rawProjects));
            } else if (PluginAPI.getAppState) {
              hostLogs.push('PluginAPI.getAppState exists');
              const state = await PluginAPI.getAppState();
              if (state && state.project && state.project.entities) {
                rawProjects = Object.values(state.project.entities);
                hostLogs.push('getAppState projects found: ' + rawProjects.length);
              }
            } else {
              hostLogs.push('No known project API found on PluginAPI');
            }
            // Map to simple objects to avoid DataCloneError in postMessage
            if (rawProjects && Array.isArray(rawProjects)) {
              hostLogs.push('rawProjects length: ' + rawProjects.length);
              spProjects = rawProjects.map(p => ({ id: p.id, title: p.title }));
            }
          } else {
            hostLogs.push('PluginAPI is UNDEFINED in host!');
          }
        } catch (e) { 
          hostLogs.push('Error fetching SP projects in host: ' + e.message); 
        }
        
        event.source.postMessage({ 
          type: 'GTASKS_CONFIG_DATA', 
          config: config, 
          spProjects: spProjects,
          hostLogs: hostLogs
        }, '*');
      })();
    }
  }
});

async function getPluginConfig() {
  // Always return from in-memory config updated by localStorage or iframe
  return config;
}

async function refreshAccessToken() {
  const currentConfig = await getPluginConfig();
  if (!currentConfig || !currentConfig.refreshToken || !currentConfig.clientId || !currentConfig.clientSecret) return false;

  if (currentConfig.tokenExpiry && Date.now() < currentConfig.tokenExpiry - 60000) {
    return true; // Token is still valid
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: currentConfig.clientId,
        client_secret: currentConfig.clientSecret,
        refresh_token: currentConfig.refreshToken,
        grant_type: 'refresh_token',
      }).toString()
    });
    
    const data = await res.json();
    if (data && data.access_token) {
      currentConfig.accessToken = data.access_token;
      currentConfig.tokenExpiry = Date.now() + (data.expires_in * 1000);
      config = currentConfig;
      localStorage.setItem('google_tasks_sync_config', JSON.stringify(config));
      return true;
    }
    return false;
  } catch (e) {
    console.error('Failed to refresh token', e);
    return false;
  }
}

// --- ID Encoding Helpers ---
const ZW_PREFIX = '\u200D\u200D\u200D';
const ZW_SUFFIX = '\u200D\u200D\u200D';

function encodeId(idStr) {
  return Array.from(idStr).map(c => 
    c.charCodeAt(0).toString(2).padStart(8, '0').split('').map(b => b === '1' ? '\u200C' : '\u200B').join('')
  ).join('');
}

function decodeId(encodedStr) {
  const binary = Array.from(encodedStr).map(c => c === '\u200C' ? '1' : '0').join('');
  let str = '';
  for (let i = 0; i < binary.length; i += 8) {
    str += String.fromCharCode(parseInt(binary.slice(i, i+8), 2));
  }
  return str;
}

function embedId(title, idStr) {
  return title + ZW_PREFIX + encodeId(idStr) + ZW_SUFFIX;
}

function extractId(title) {
  if (!title) return null;
  const match = title.match(new RegExp(ZW_PREFIX + '([\\u200B\\u200C]+)' + ZW_SUFFIX));
  if (match) return decodeId(match[1]);
  return null;
}

function getSyncedDates() {
  try {
    const s = localStorage.getItem('google_tasks_synced_dates');
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

function saveSyncedDates(dates) {
  try {
    localStorage.setItem('google_tasks_synced_dates', JSON.stringify(dates));
  } catch (e) {
    console.error('Failed to save synced dates', e);
  }
}

function getSpDate(task, targetDateField) {
  if (!task) return null;
  if (targetDateField === 'deadlineDay') {
    return task.deadlineDay || null;
  }
  // When rescheduling in Super Productivity, the UI updates plannedAt!
  if (task.plannedAt) {
    const d = new Date(task.plannedAt);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  if (task.dueDay) {
    return task.dueDay;
  }
  if (targetDateField === 'both' && task.deadlineDay) {
    return task.deadlineDay;
  }
  return null;
}

// --- Sending Super Productivity tasks to Google Tasks ---

// Remembers SP tasks already created in Google Tasks but not yet linked, so a
// task is never created twice, even if renaming it in SP failed after the upload.
function getPushedTasks() {
  try {
    const s = localStorage.getItem('google_tasks_pushed_tasks');
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

function savePushedTasks(pushed) {
  try {
    localStorage.setItem('google_tasks_pushed_tasks', JSON.stringify(pushed));
  } catch (e) {
    console.error('Failed to save pushed tasks', e);
  }
}

function isLinkedToGoogle(task) {
  const id = task.issueId || extractId(task.title);
  return Boolean((id && id.startsWith('gtask_')) || getLinks()[task.id]);
}

// The Google task id an SP task is linked to in this list, from the id hidden
// in its title or, if the title was retyped, from the stored links.
function linkedGoogleId(task, listId, links) {
  const fromTitle = task.issueId || extractId(task.title);
  const prefix = `gtask_${listId}_`;
  if (fromTitle && fromTitle.startsWith(prefix)) return fromTitle.slice(prefix.length);
  const link = links[task.id];
  return link && link.listId === listId ? link.gId : null;
}

// Creates Google tasks for SP tasks that were created after the user turned on
// "Send new Super Productivity tasks to Google Tasks", are in the mapping's
// project, are not done and are not linked to Google yet. A subtask is sent
// once its parent is linked, and is created under the parent in Google Tasks.
async function pushNewSpTasks(mapping, spTasks, googleIdToSpTask, config, accessToken, sentThisRun) {
  const pushed = getPushedTasks();
  const spIdToGoogleId = new Map();
  for (const [gId, t] of googleIdToSpTask) spIdToGoogleId.set(t.id, gId);

  const candidates = spTasks.filter(t =>
    t.projectId === mapping.spProjectId &&
    !t.isDone &&
    typeof t.created === 'number' && t.created >= config.pushNewTasksSince &&
    !isLinkedToGoogle(t) &&
    (t.title || '').trim().length > 0
  );
  // Parents first, so subtasks can be created under them in the same run.
  candidates.sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));

  const targetDateField = config.dateSyncField || 'dueDay';
  let count = 0;

  for (const task of candidates) {
    let googleTaskId = pushed[task.id];

    if (!googleTaskId) {
      let parentGoogleId = null;
      if (task.parentId) {
        parentGoogleId = spIdToGoogleId.get(task.parentId) || pushed[task.parentId] || null;
        if (!parentGoogleId) continue; // parent not in Google yet: try on the next sync
      }

      const body = { title: task.title.trim() };
      if (task.notes) body.notes = task.notes;
      const dateStr = targetDateField === 'none' ? null : getSpDate(task, targetDateField);
      if (dateStr) body.due = `${dateStr}T00:00:00.000Z`;

      const url = `https://tasks.googleapis.com/tasks/v1/lists/${mapping.googleListId}/tasks` +
        (parentGoogleId ? `?parent=${encodeURIComponent(parentGoogleId)}` : '');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok || !data || !data.id) {
        console.error('Failed to create Google Task', data);
        continue;
      }
      googleTaskId = data.id;
      if (sentThisRun) sentThisRun.add(task.id);
      pushed[task.id] = googleTaskId;
      savePushedTasks(pushed);
      // Record the link right away, so even if renaming the SP task below
      // fails, the next sync matches the two tasks instead of duplicating.
      const earlyLinks = getLinks();
      earlyLinks[task.id] = { listId: mapping.googleListId, gId: googleTaskId };
      saveLinks(earlyLinks);

      if (dateStr) {
        const syncedDates = getSyncedDates();
        syncedDates[`gtask_${mapping.googleListId}_${googleTaskId}`] = dateStr;
        saveSyncedDates(syncedDates);
      }
      count++;
    }

    // Link the SP task to its Google task the same way imported tasks are linked,
    // so completion and date changes keep syncing in both directions.
    const linkId = `gtask_${mapping.googleListId}_${googleTaskId}`;
    try {
      await PluginAPI.updateTask(task.id, { title: embedId(task.title, linkId) });
      spIdToGoogleId.set(task.id, googleTaskId);
      googleIdToSpTask.set(googleTaskId, task);
      const links = getLinks();
      links[task.id] = { listId: mapping.googleListId, gId: googleTaskId };
      saveLinks(links);
      delete pushed[task.id];
      savePushedTasks(pushed);
    } catch (e) {
      console.error('Failed to link SP task to Google Task', e);
    }
  }

  return count;
}

// --- Deleting in Google Tasks when a linked task is deleted in Super Productivity ---

// spTaskId -> { listId, gId } for every SP task linked to a Google task.
// Needed because the taskDelete hook only receives the deleted task's id.
function getLinks() {
  try {
    const s = localStorage.getItem('google_tasks_links');
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

function saveLinks(links) {
  try {
    localStorage.setItem('google_tasks_links', JSON.stringify(links));
  } catch (e) {
    console.error('Failed to save links', e);
  }
}

// Google tasks still to delete, keyed "listId:gId". They are never re-imported,
// and deleting is retried on every sync until Google confirms it.
function getPendingDeletes() {
  try {
    const s = localStorage.getItem('google_tasks_pending_deletes');
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

function savePendingDeletes(pending) {
  try {
    localStorage.setItem('google_tasks_pending_deletes', JSON.stringify(pending));
  } catch (e) {
    console.error('Failed to save pending deletes', e);
  }
}

// Splits "gtask_<listId>_<taskId>" using the known list ids, because list and
// task ids can themselves contain "_".
function parseIssueId(issueIdStr, mappings) {
  if (!issueIdStr || !issueIdStr.startsWith('gtask_')) return null;
  for (const m of mappings || []) {
    const prefix = `gtask_${m.googleListId}_`;
    if (m.googleListId && issueIdStr.startsWith(prefix)) {
      return { listId: m.googleListId, gId: issueIdStr.slice(prefix.length) };
    }
  }
  const parts = issueIdStr.split('_');
  return parts.length >= 3 ? { listId: parts[1], gId: parts.slice(2).join('_') } : null;
}

function rememberLinks(tasks, mappings) {
  const links = getLinks();
  for (const t of tasks || []) {
    const link = parseIssueId(t.issueId || extractId(t.title), mappings);
    if (link) links[t.id] = link;
  }
  saveLinks(links);
}

async function processPendingDeletes(accessToken) {
  const pending = getPendingDeletes();
  let changed = false;
  for (const [key, link] of Object.entries(pending)) {
    try {
      const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${link.listId}/tasks/${link.gId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      // 404/410: already gone in Google
      if (res.ok || res.status === 404 || res.status === 410) {
        delete pending[key];
        changed = true;
      }
    } catch (e) {
      console.error('Failed to delete Google Task, will retry', e);
    }
  }
  if (changed) savePendingDeletes(pending);
}

// --- Sync Logic ---
let isSyncing = false;

async function runSync() {
  if (isSyncing) {
    console.log('Google Tasks Sync already in progress, skipping duplicate call.');
    return;
  }
  isSyncing = true;
  try {
    const hasToken = await refreshAccessToken();
    if (!hasToken) {
      PluginAPI.showSnack({ msg: 'Google Tasks Sync: Missing authentication', type: 'ERROR' });
      return;
    }

    const config = await getPluginConfig();
    const accessToken = config.accessToken;
    
    const mappings = config.mappings || [];
    if (mappings.length === 0) {
      return; // No mappings setup
    }

    const spTasks = await PluginAPI.getTasks();
    let archivedTasks = [];
    try {
      if (PluginAPI.getArchivedTasks) {
        archivedTasks = await PluginAPI.getArchivedTasks();
      }
    } catch (e) {
      console.error('Error fetching archived tasks', e);
    }
    const allSpTasks = [...(spTasks || []), ...(archivedTasks || [])];
    rememberLinks(allSpTasks, mappings);
    await processPendingDeletes(accessToken);
    const pendingDeletes = getPendingDeletes();
    let importedCount = 0;
    let completedCount = 0;
    let pushedCount = 0;
    
    for (const mapping of mappings) {
      if (!mapping.googleListId || !mapping.spProjectId) continue;

      let items = [];
      let pageToken = '';
      
      do {
        const url = `https://tasks.googleapis.com/tasks/v1/lists/${mapping.googleListId}/tasks?showCompleted=false${pageToken ? '&pageToken=' + pageToken : ''}`;
        const res = await fetch(url, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });

        const data = await res.json();
        if (!res.ok) {
          // Never continue with a partial or empty list: tasks would be
          // marked done in SP or imported twice.
          throw new Error(`Google Tasks returned ${res.status} for list ${mapping.googleListId}`);
        }
        if (data && data.items) {
          items = items.concat(data.items);
        }
        pageToken = data ? data.nextPageToken : null;
      } while (pageToken);

      // Never re-import tasks that were deleted in Super Productivity
      items = items.filter(item => !pendingDeletes[`${mapping.googleListId}:${item.id}`]);

      // Index existing SP tasks by their Google Task ID for quick parent lookups
      const googleIdToSpTask = new Map();
      for (const t of allSpTasks) {
        const tIssueId = t.issueId || extractId(t.title);
        if (tIssueId && tIssueId.startsWith(`gtask_${mapping.googleListId}_`)) {
          const gId = tIssueId.replace(`gtask_${mapping.googleListId}_`, '');
          googleIdToSpTask.set(gId, t);
        }
      }

      // Helper to process an individual item (used in Pass 1 for parents and Pass 2 for subtasks)
      const processTaskItem = async (item, parentSpTask = null) => {
        const issueIdStr = `gtask_${mapping.googleListId}_${item.id}`;
        let matchingTask = allSpTasks.find(t => 
           (t.issueId === issueIdStr) || 
           (extractId(t.title) === issueIdStr)
        );

        if (!matchingTask) {
          // The hidden id may have been lost when the title was retyped in SP.
          const links = getLinks();
          const linkedSpId = Object.keys(links).find(id =>
            links[id].listId === mapping.googleListId && links[id].gId === item.id);
          if (linkedSpId) {
            matchingTask = allSpTasks.find(t => t.id === linkedSpId);
            if (!matchingTask) {
              // Linked before, but the SP task is gone (deleted while the plugin
              // was not running, or removed from the archive): don't import it again.
              return;
            }
            if (!extractId(matchingTask.title)) {
              const newTitle = embedId(matchingTask.title, issueIdStr);
              await PluginAPI.updateTask(matchingTask.id, { title: newTitle });
              matchingTask.title = newTitle;
            }
          }
        }

        if (matchingTask) {
          // Retroactive subtask linking: If item has a parent in Google Tasks but was previously imported as a root task in SP
          if (parentSpTask && !matchingTask.parentId) {
            try {
              await PluginAPI.updateTask(matchingTask.id, { parentId: parentSpTask.id });
              matchingTask.parentId = parentSpTask.id;
              const currentSubTaskIds = Array.isArray(parentSpTask.subTaskIds) ? parentSpTask.subTaskIds : [];
              if (!currentSubTaskIds.includes(matchingTask.id)) {
                const updatedSubTaskIds = [...currentSubTaskIds, matchingTask.id];
                await PluginAPI.updateTask(parentSpTask.id, { subTaskIds: updatedSubTaskIds });
                parentSpTask.subTaskIds = updatedSubTaskIds;
              }
            } catch (err) {
              console.error('Failed to retroactively link subtask to parent in SP', err);
            }
          }

          // If task is completed or archived in SP (e.g. from mobile), complete in Google Tasks
          const isTaskCompletedInSp = matchingTask.isDone || (archivedTasks && archivedTasks.some(a => a.id === matchingTask.id));
          if (isTaskCompletedInSp) {
            try {
              await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${mapping.googleListId}/tasks/${item.id}`, {
                method: 'PATCH',
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ status: 'completed' })
              });
              completedCount++;
            } catch (err) {
              console.error('Failed to complete task in Google Tasks', err);
            }
          } else if (config.dateSyncField !== 'none') {
            const targetDateField = config.dateSyncField || 'dueDay';
            const currentSpDate = getSpDate(matchingTask, targetDateField);
            const gDate = item.due ? item.due.substring(0, 10) : null;
            const syncedDates = getSyncedDates();
            const lastSynced = syncedDates[issueIdStr];

            if (currentSpDate && lastSynced && currentSpDate !== lastSynced) {
              // User changed the date in Super Productivity!
              // SP date wins -> update Google Tasks!
              try {
                await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${mapping.googleListId}/tasks/${item.id}`, {
                  method: 'PATCH',
                  headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({ due: `${currentSpDate}T00:00:00.000Z` })
                });
                syncedDates[issueIdStr] = currentSpDate;
                saveSyncedDates(syncedDates);
              } catch (err) {
                console.error('Failed to update due date in Google Tasks', err);
              }
            } else if (gDate && gDate !== lastSynced && gDate !== currentSpDate) {
              // Date was updated in Google Tasks -> update Super Productivity!
              const adjustedDue = item.due.replace('T00:00:00.000Z', 'T12:00:00.000Z').replace('T00:00:00Z', 'T12:00:00Z');
              const timestamp = new Date(adjustedDue).getTime();
              const updates = {};

              if (targetDateField === 'dueDay' || targetDateField === 'both') {
                updates.dueDay = gDate;
                updates.plannedAt = timestamp;
              }
              if (targetDateField === 'deadlineDay' || targetDateField === 'both') {
                updates.deadlineDay = gDate;
              }

              if (Object.keys(updates).length > 0) {
                await PluginAPI.updateTask(matchingTask.id, updates);
              }
              syncedDates[issueIdStr] = gDate;
              saveSyncedDates(syncedDates);
            } else if (!lastSynced && currentSpDate && gDate && currentSpDate !== gDate) {
              // Existing task conflict on first run after upgrade -> SP date wins!
              try {
                await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${mapping.googleListId}/tasks/${item.id}`, {
                  method: 'PATCH',
                  headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({ due: `${currentSpDate}T00:00:00.000Z` })
                });
                syncedDates[issueIdStr] = currentSpDate;
                saveSyncedDates(syncedDates);
              } catch (err) {
                console.error('Failed to update due date in Google Tasks', err);
              }
            } else if (gDate) {
              syncedDates[issueIdStr] = gDate;
              saveSyncedDates(syncedDates);
            } else if (currentSpDate) {
              syncedDates[issueIdStr] = currentSpDate;
              saveSyncedDates(syncedDates);
            }
          }

          // Register in index if not already present
          if (!googleIdToSpTask.has(item.id)) {
            googleIdToSpTask.set(item.id, matchingTask);
          }
        } else {
          // New task from Google Tasks
          let taskNotes = item.notes || '';
          
          if (item.links && item.links.length > 0) {
            if (taskNotes.trim().length > 0) taskNotes += '\\n\\n';
            taskNotes += '--- Links ---\\n';
            item.links.forEach(link => {
              taskNotes += `- [${link.description || link.type}](${link.link})\\n`;
            });
          }

          const taskPayload = {
            title: embedId(item.title, issueIdStr),
            projectId: mapping.spProjectId,
            notes: taskNotes.trim()
          };

          if (parentSpTask) {
            taskPayload.parentId = parentSpTask.id;
          }

          const targetDateField = config.dateSyncField || 'dueDay';
          let dateStr = null;
          let timestamp = null;

          if (item.due) {
            dateStr = item.due.substring(0, 10);
            const adjustedDue = item.due.replace('T00:00:00.000Z', 'T12:00:00.000Z').replace('T00:00:00Z', 'T12:00:00Z');
            timestamp = new Date(adjustedDue).getTime();
          } else if (config.defaultToToday) {
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            dateStr = `${year}-${month}-${day}`;
            timestamp = new Date(`${dateStr}T12:00:00`).getTime();
          }

          if (dateStr && targetDateField !== 'none') {
            const syncedDates = getSyncedDates();
            syncedDates[issueIdStr] = dateStr;
            saveSyncedDates(syncedDates);

            if (targetDateField === 'dueDay' || targetDateField === 'both') {
              taskPayload.dueDay = dateStr;
              taskPayload.plannedAt = timestamp;
            }
            if (targetDateField === 'deadlineDay' || targetDateField === 'both') {
              taskPayload.deadlineDay = dateStr;
            }
          }

          const res = await PluginAPI.addTask(taskPayload);
          importedCount++;

          let createdTaskId = (typeof res === 'string') ? res : (res && res.id ? res.id : null);
          if (!createdTaskId) {
            const freshTasks = await PluginAPI.getTasks();
            const createdTask = freshTasks.find(t => 
              (t.issueId === issueIdStr) || 
              (extractId(t.title) === issueIdStr)
            );
            if (createdTask) createdTaskId = createdTask.id;
          }

          if (taskPayload.deadlineDay && createdTaskId) {
            await PluginAPI.updateTask(createdTaskId, { deadlineDay: taskPayload.deadlineDay });
          }

          const newTaskRecord = {
            id: createdTaskId || ('new_' + Date.now()),
            title: taskPayload.title,
            issueId: issueIdStr,
            dueDay: taskPayload.dueDay,
            deadlineDay: taskPayload.deadlineDay,
            parentId: taskPayload.parentId || null,
            subTaskIds: [],
            isDone: false
          };

          if (createdTaskId) {
            const links = getLinks();
            links[createdTaskId] = { listId: mapping.googleListId, gId: item.id };
            saveLinks(links);
          }

          // Register in allSpTasks and googleIdToSpTask
          allSpTasks.push(newTaskRecord);
          googleIdToSpTask.set(item.id, newTaskRecord);

          if (parentSpTask && createdTaskId) {
            parentSpTask.subTaskIds = parentSpTask.subTaskIds || [];
            if (!parentSpTask.subTaskIds.includes(createdTaskId)) {
              parentSpTask.subTaskIds.push(createdTaskId);
            }
          }
        }
      };

      // Pass 1: Process top-level tasks first (items without parent)
      const topLevelItems = items.filter(item => !item.parent);
      for (const item of topLevelItems) {
        await processTaskItem(item, null);
      }

      // Pass 2: Process subtasks (items with parent)
      const subtaskItems = items.filter(item => Boolean(item.parent));
      for (const item of subtaskItems) {
        let parentSpTask = googleIdToSpTask.get(item.parent);
        if (!parentSpTask) {
          const parentIssueId = `gtask_${mapping.googleListId}_${item.parent}`;
          parentSpTask = allSpTasks.find(t => 
            (t.issueId === parentIssueId) || 
            (extractId(t.title) === parentIssueId)
          );
          if (parentSpTask) {
            googleIdToSpTask.set(item.parent, parentSpTask);
          }
        }
        await processTaskItem(item, parentSpTask || null);
      }

      // 1b. Send new Super Productivity tasks to Google Tasks
      const sentThisRun = new Set();
      if (config.pushNewTasks && config.pushNewTasksSince) {
        pushedCount += await pushNewSpTasks(mapping, spTasks || [], googleIdToSpTask, config, accessToken, sentThisRun);
      }

      // 2. Mark tasks complete in SP if they were completed in Google Tasks
      const currentLinks = getLinks();
      for (const t of spTasks) {
        if (t.isDone || sentThisRun.has(t.id)) continue;
        
        const gId = linkedGoogleId(t, mapping.googleListId, currentLinks);
        if (gId) {
          const stillActive = items.find(item => item.id === gId) || pendingDeletes[`${mapping.googleListId}:${gId}`];
          if (!stillActive) {
            await PluginAPI.updateTask(t.id, { isDone: true });
            PluginAPI.showSnack({ msg: `Task completed via Google Tasks sync`, type: 'SUCCESS' });
            completedCount++;
          }
        }
      }
    }
    
    localStorage.setItem('google_tasks_sync_config', JSON.stringify(config));

    if (iframeSource) {
      iframeSource.postMessage({ 
        type: 'GTASKS_SYNC_RESULT', 
        message: `Sync complete: ${importedCount} imported, ${pushedCount} sent to Google, ${completedCount} marked complete.` 
      }, iframeOrigin);
    }
  } catch (e) {
    console.error('Error during background Google Tasks sync', e);
    if (iframeSource) {
      iframeSource.postMessage({ 
        type: 'GTASKS_SYNC_RESULT', 
        message: `Sync failed: ${e.message}` 
      }, iframeOrigin);
    }
  } finally {
    isSyncing = false;
  }
}

// Register Hooks and Timers
PluginAPI.registerHook(PluginAPI.Hooks.TASK_COMPLETE, async (payload) => {
  const hasToken = await refreshAccessToken();
  if (!hasToken) return;

  const task = payload.task;
  if (!task) return;

  let issueIdStr = extractId(task.title);

  const parsed = parseIssueId(issueIdStr, (config && config.mappings) || []) || getLinks()[task.id] || null;
  if (parsed) {
    const googleListId = parsed.listId;
    const googleTaskId = parsed.gId;

    try {
      const currentConfig = await getPluginConfig();
      await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${googleListId}/tasks/${googleTaskId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${currentConfig.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: 'completed' })
      });
      PluginAPI.showSnack({ msg: 'Google Task marked completed!', type: 'SUCCESS' });
    } catch (e) {
      console.error('Failed to update Google Task', e);
    }
  }
});

PluginAPI.registerHook(PluginAPI.Hooks.TASK_DELETE, async (payload) => {
  const ids = payload ? (payload.taskIds || (payload.taskId ? [payload.taskId] : [])) : [];
  if (ids.length === 0) return;

  const links = getLinks();
  const pending = getPendingDeletes();
  let found = 0;
  for (const id of ids) {
    const link = links[id];
    if (!link) continue;
    pending[`${link.listId}:${link.gId}`] = link;
    delete links[id];
    found++;
  }
  if (found === 0) return;
  saveLinks(links);
  savePendingDeletes(pending);

  const hasToken = await refreshAccessToken();
  if (!hasToken) return; // retried on the next sync
  const currentConfig = await getPluginConfig();
  await processPendingDeletes(currentConfig.accessToken);
  PluginAPI.showSnack({ msg: found === 1 ? 'Google Task deleted' : `${found} Google Tasks deleted`, type: 'SUCCESS' });
});

let lastSyncTime = 0;
let lastProcessedManualRequest = 0;

setInterval(async () => {
  const currentConfig = await getPluginConfig();
  const freqMinutes = currentConfig.syncFrequency || 1;
  const freqMs = freqMinutes * 60 * 1000;
  const now = Date.now();

  const manualRequest = currentConfig.lastManualSyncRequest || 0;
  const shouldSyncManual = manualRequest > lastProcessedManualRequest;
  const shouldSyncAuto = (lastSyncTime === 0) || (now - lastSyncTime >= freqMs);

  if (shouldSyncManual || shouldSyncAuto) {
    if (shouldSyncManual) {
      lastProcessedManualRequest = manualRequest;
    }
    lastSyncTime = now;
    await runSync();
  }
}, 3000);

console.log('Google Tasks Sync plugin loaded!');
