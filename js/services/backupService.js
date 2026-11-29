/**
 * StudyTracker — Backup & Restore (Export / Import) Service (Cloud Firestore)
 * Safe JSON backup export and validated Merge/Replace import via Firestore.
 */

import {
  getAllSubjects,
  getSettings,
  saveSettings,
  getAllSessions,
  getAllPlannedTasks,
  clearUserCollections,
  batchSaveRecords
} from '../firebase/firestoreService.js';
import {
  validateSubject,
  validateSession,
  validateSettings,
  validatePlannedTask,
  DEFAULT_SETTINGS
} from '../models/validators.js';
import { getLocalDateString } from '../utils/dateUtils.js';

export const SCHEMA_VERSION = 2;

/**
 * Triggers a global notification when backup alters data.
 */
function notifyDataRestored() {
  window.dispatchEvent(new CustomEvent('studytracker:sessions-changed'));
  window.dispatchEvent(new CustomEvent('studytracker:subjects-changed'));
  window.dispatchEvent(new CustomEvent('studytracker:settings-changed'));
  window.dispatchEvent(new CustomEvent('studytracker:tasks-changed'));
}

/**
 * Exports all authenticated user data to a downloadable JSON backup file.
 * @returns {Promise<{ filename: string, subjectsCount: number, sessionsCount: number, tasksCount: number }>}
 */
export async function exportBackup() {
  const [subjects, studySessions, settings, plannedTasks] = await Promise.all([
    getAllSubjects({ includeArchived: true }),
    getAllSessions(),
    getSettings(),
    getAllPlannedTasks()
  ]);

  const backupData = {
    appName: 'StudyTracker',
    platform: 'firebase-firestore',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    subjects: subjects || [],
    studySessions: studySessions || [],
    plannedTasks: plannedTasks || [],
    settings: settings || { ...DEFAULT_SETTINGS }
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const todayStr = getLocalDateString(new Date()) || 'backup';
  const filename = `study-tracker-backup-${todayStr}.json`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();

  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 250);

  return {
    filename,
    subjectsCount: backupData.subjects.length,
    sessionsCount: backupData.studySessions.length,
    tasksCount: backupData.plannedTasks.length
  };
}

/**
 * Validates a parsed backup object.
 * Protects database against malformed or corrupt files.
 * @param {any} data
 * @returns {{ valid: boolean, errors: string[], summary?: Object, cleanData?: Object }}
 */
export function validateBackupData(data) {
  const errors = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, errors: ['File content is not a valid JSON object.'] };
  }

  // 1. Schema version check
  const schemaVer = typeof data.schemaVersion === 'number' ? data.schemaVersion : (typeof data.version === 'number' ? data.version : null);
  if (!schemaVer || schemaVer <= 0) {
    errors.push('Missing or invalid schemaVersion in backup file.');
  }

  // 2. Arrays check
  if (!Array.isArray(data.subjects)) {
    errors.push('Backup must contain a "subjects" array.');
  }

  if (!Array.isArray(data.studySessions)) {
    errors.push('Backup must contain a "studySessions" array.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // 3. Entity-level validation
  const validSubjects = [];
  for (let i = 0; i < data.subjects.length; i++) {
    const s = data.subjects[i];
    const res = validateSubject(s);
    if (!res.valid) {
      errors.push(`Subject at index ${i} is invalid: ${res.errors.join(', ')}`);
    } else {
      validSubjects.push({
        id: s.id,
        name: s.name.trim(),
        color: s.color || '#3b82f6',
        archived: Boolean(s.archived),
        createdAt: s.createdAt || new Date().toISOString(),
        updatedAt: s.updatedAt || new Date().toISOString()
      });
    }
  }

  const validSessions = [];
  for (let i = 0; i < data.studySessions.length; i++) {
    const sess = data.studySessions[i];
    const res = validateSession(sess);
    if (!res.valid) {
      errors.push(`Study session at index ${i} is invalid: ${res.errors.join(', ')}`);
    } else {
      validSessions.push({
        id: sess.id,
        subjectId: sess.subjectId,
        topic: (sess.topic || '').trim(),
        taskId: sess.taskId || null,
        startTime: new Date(sess.startTime).toISOString(),
        endTime: new Date(sess.endTime).toISOString(),
        duration: Math.max(0, Math.round(Number(sess.duration))),
        date: sess.date,
        notes: (sess.notes || '').trim(),
        createdAt: sess.createdAt || new Date().toISOString(),
        updatedAt: sess.updatedAt || new Date().toISOString()
      });
    }
  }

  // 3b. Planned Tasks validation (optional in backup for backwards compatibility)
  const validPlannedTasks = [];
  if (Array.isArray(data.plannedTasks)) {
    for (let i = 0; i < data.plannedTasks.length; i++) {
      const t = data.plannedTasks[i];
      const res = validatePlannedTask(t);
      if (!res.valid) {
        errors.push(`Planned task at index ${i} is invalid: ${res.errors.join(', ')}`);
      } else {
        validPlannedTasks.push({
          id: t.id,
          title: t.title.trim(),
          subjectId: t.subjectId ? String(t.subjectId) : null,
          description: (t.description || '').trim(),
          targetDate: t.targetDate,
          targetDurationSeconds: (typeof t.targetDurationSeconds === 'number' && t.targetDurationSeconds > 0)
            ? Math.floor(t.targetDurationSeconds) : null,
          priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
          status: t.status === 'completed' ? 'completed' : 'pending',
          completedAt: t.completedAt || null,
          sourceTaskId: t.sourceTaskId ? String(t.sourceTaskId) : null,
          createdAt: t.createdAt || new Date().toISOString(),
          updatedAt: t.updatedAt || new Date().toISOString()
        });
      }
    }
  } else if (data.plannedTasks !== undefined && !Array.isArray(data.plannedTasks)) {
    errors.push('Backup "plannedTasks" must be an array if present.');
  }

  // 4. Settings validation
  let validSettings = { ...DEFAULT_SETTINGS };
  if (data.settings && typeof data.settings === 'object') {
    const sRes = validateSettings(data.settings);
    if (sRes.valid) {
      validSettings = {
        ...DEFAULT_SETTINGS,
        ...data.settings
      };
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    summary: {
      schemaVersion: data.schemaVersion,
      exportedAt: data.exportedAt || 'Unknown',
      subjectsCount: validSubjects.length,
      sessionsCount: validSessions.length,
      tasksCount: validPlannedTasks.length
    },
    cleanData: {
      subjects: validSubjects,
      studySessions: validSessions,
      plannedTasks: validPlannedTasks,
      settings: validSettings
    }
  };
}

/**
 * Executes data import into Cloud Firestore.
 * Supports 'replace' and 'merge' modes.
 * @param {Object} options
 * @param {Object} options.cleanData - Validated backup data
 * @param {'merge'|'replace'} [options.mode='merge']
 * @returns {Promise<{ importedSubjects: number, importedSessions: number, importedTasks: number, mode: string }>}
 */
export async function importBackup({ cleanData, mode = 'merge' }) {
  if (!cleanData) {
    throw new Error('No validated backup data provided.');
  }

  const { subjects, studySessions, settings, plannedTasks = [] } = cleanData;

  if (mode === 'replace') {
    // 1. Full Replace Mode: Clear user collections and write new records
    await clearUserCollections();

    if (subjects.length > 0) {
      await batchSaveRecords('subjects', subjects);
    }
    if (studySessions.length > 0) {
      await batchSaveRecords('studySessions', studySessions);
    }
    if (plannedTasks.length > 0) {
      await batchSaveRecords('plannedTasks', plannedTasks);
    }
    if (settings) {
      await saveSettings(settings);
    }
  } else {
    // 2. Merge Mode: Deterministic ID-based upsert without duplicate creation
    const existingSubjects = await getAllSubjects({ includeArchived: true });
    const existingSessions = await getAllSessions();
    const existingTasks = await getAllPlannedTasks();

    const subjectIdMap = new Map(); // Old ID -> Effective ID
    const existingSubByName = new Map(existingSubjects.map((s) => [s.name.toLowerCase(), s]));
    const existingSubById = new Map(existingSubjects.map((s) => [s.id, s]));

    const subjectsToSave = [];
    const seenSubjectNames = new Set(existingSubjects.map((s) => s.name.toLowerCase()));
    const seenSubjectIds = new Set(existingSubjects.map((s) => s.id));

    for (const sub of subjects) {
      if (existingSubById.has(sub.id)) {
        subjectIdMap.set(sub.id, sub.id);
        const existing = existingSubById.get(sub.id);
        const incomingUpdated = new Date(sub.updatedAt || 0).getTime();
        const existingUpdated = new Date(existing.updatedAt || 0).getTime();
        if (incomingUpdated > existingUpdated) {
          subjectsToSave.push(sub);
        }
      } else if (existingSubByName.has(sub.name.toLowerCase())) {
        const existing = existingSubByName.get(sub.name.toLowerCase());
        subjectIdMap.set(sub.id, existing.id);
      } else if (!seenSubjectNames.has(sub.name.toLowerCase()) && !seenSubjectIds.has(sub.id)) {
        subjectIdMap.set(sub.id, sub.id);
        seenSubjectNames.add(sub.name.toLowerCase());
        seenSubjectIds.add(sub.id);
        subjectsToSave.push(sub);
      }
    }

    const existingSessionById = new Map(existingSessions.map((s) => [s.id, s]));
    const sessionsToSave = [];
    const processedSessionIds = new Set();

    for (const sess of studySessions) {
      if (processedSessionIds.has(sess.id)) continue;
      processedSessionIds.add(sess.id);

      const effectiveSubjectId = subjectIdMap.get(sess.subjectId) || sess.subjectId;
      const preparedSession = {
        ...sess,
        subjectId: effectiveSubjectId
      };

      if (existingSessionById.has(sess.id)) {
        const existing = existingSessionById.get(sess.id);
        const incomingUpdated = new Date(sess.updatedAt || 0).getTime();
        const existingUpdated = new Date(existing.updatedAt || 0).getTime();
        if (incomingUpdated > existingUpdated) {
          sessionsToSave.push(preparedSession);
        }
      } else {
        sessionsToSave.push(preparedSession);
      }
    }

    if (subjectsToSave.length > 0) {
      await batchSaveRecords('subjects', subjectsToSave);
    }
    if (sessionsToSave.length > 0) {
      await batchSaveRecords('studySessions', sessionsToSave);
    }

    // Merge planned tasks deterministically by ID
    const existingTaskById = new Map(existingTasks.map((t) => [t.id, t]));
    const tasksToSave = [];
    const processedTaskIds = new Set();

    for (const t of plannedTasks) {
      if (processedTaskIds.has(t.id)) continue;
      processedTaskIds.add(t.id);

      const effectiveSubjectId = t.subjectId ? (subjectIdMap.get(t.subjectId) || t.subjectId) : null;
      const preparedTask = {
        ...t,
        subjectId: effectiveSubjectId
      };

      if (existingTaskById.has(t.id)) {
        const existing = existingTaskById.get(t.id);
        const incomingUpdated = new Date(t.updatedAt || 0).getTime();
        const existingUpdated = new Date(existing.updatedAt || 0).getTime();
        if (incomingUpdated > existingUpdated) {
          tasksToSave.push(preparedTask);
        }
      } else {
        tasksToSave.push(preparedTask);
      }
    }

    if (tasksToSave.length > 0) {
      await batchSaveRecords('plannedTasks', tasksToSave);
    }

    // Merge settings
    if (settings) {
      await saveSettings(settings);
    }
  }

  notifyDataRestored();

  return {
    importedSubjects: subjects.length,
    importedSessions: studySessions.length,
    importedTasks: plannedTasks.length,
    mode
  };
}
