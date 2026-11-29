/**
 * StudyTracker — Study Timer & Active Session Engine (Cloud Firestore)
 * Precision timestamp tracking with persistent cloud & local recovery.
 */

import { db, auth } from '../firebase/firebaseConfig.js';
import {
  getActiveSession as fsGetActiveSession,
  saveActiveSession as fsSaveActiveSession,
  clearActiveSession as fsClearActiveSession
} from '../firebase/firestoreService.js';
import { getSubjectById } from './subjectService.js';
import { saveSession } from './studyService.js';
import { formatDigitalTimer } from '../utils/timeUtils.js';

function getLocalStorageKey() {
  const uid = auth.currentUser?.uid || 'anon';
  return `studytracker_active_session_${uid}`;
}

class TimerService {
  constructor() {
    this.status = 'idle'; // 'idle' | 'running' | 'completed'
    this.mode = 'stopwatch'; // 'stopwatch' | 'pomodoro'
    this.pomodoroTargetSeconds = 1500; // 25 minutes default
    this.pomodoroPhase = 'work'; // 'work' | 'break'
    this.subjectId = null;
    this.subject = null;
    this.topic = '';
    this.taskId = null;
    this.startTime = null; // Timestamp ms
    this.endTime = null;   // Timestamp ms
    this.intervalId = null;
    this.listeners = new Set();
    this.originalDocTitle = document.title || 'StudyTracker — Study Time Tracker';
    this.isInitialized = false;
  }

  /**
   * Initializes timer service and restores any running or completed session from Firestore.
   * @returns {Promise<boolean>} True if active session was restored
   */
  async init() {
    this.recoveredStatus = null;
    const currentUid = auth.currentUser?.uid;

    try {
      let activeRecord = null;
      // 1. Primary storage: Cloud Firestore
      try {
        activeRecord = await fsGetActiveSession();
      } catch (err) {
        // Fall back to user-scoped local cache only if offline or network unavailable
        const key = getLocalStorageKey();
        const cached = localStorage.getItem(key);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (!currentUid || parsed.userId === currentUid || !parsed.userId) {
            activeRecord = parsed;
          }
        }
      }

      if (!activeRecord) {
        const key = getLocalStorageKey();
        const cached = localStorage.getItem(key);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (!currentUid || parsed.userId === currentUid || !parsed.userId) {
            activeRecord = parsed;
          }
        }
      }

      if (activeRecord && activeRecord.startTime) {
        this.mode = activeRecord.mode || 'stopwatch';
        this.pomodoroTargetSeconds = activeRecord.pomodoroTargetSeconds || 1500;
        this.pomodoroPhase = activeRecord.pomodoroPhase || 'work';

        if (activeRecord.status === 'running') {
          this.status = 'running';
          this.subjectId = activeRecord.subjectId;
          this.topic = activeRecord.topic || '';
          this.taskId = activeRecord.taskId || null;
          this.startTime = Number(activeRecord.startTime);
          this.endTime = null;
          this.subject = await getSubjectById(this.subjectId);
          this.recoveredStatus = 'running';

          this._startTicker();
          this._updateGlobalPill();
          this._notifyListeners();
          this.isInitialized = true;
          return true;
        } else if (activeRecord.status === 'completed' && activeRecord.endTime) {
          this.status = 'completed';
          this.subjectId = activeRecord.subjectId;
          this.topic = activeRecord.topic || '';
          this.taskId = activeRecord.taskId || null;
          this.startTime = Number(activeRecord.startTime);
          this.endTime = Number(activeRecord.endTime);
          this.subject = await getSubjectById(this.subjectId);
          this.recoveredStatus = 'completed';

          this._stopTicker();
          this._updateGlobalPill();
          this._notifyListeners();
          this.isInitialized = true;
          return true;
        }
      }
    } catch (err) {
      console.warn('StudyTracker: Could not restore active timer:', err);
    }

    this.isInitialized = true;
    return false;
  }

  /**
   * Starts a new study session (Stopwatch or Pomodoro).
   * @param {Object} options
   * @param {string} options.subjectId
   * @param {string} [options.topic]
   * @param {string} [options.taskId]
   * @param {'stopwatch'|'pomodoro'} [options.mode='stopwatch']
   * @param {number} [options.pomodoroTargetSeconds=1500]
   * @returns {Promise<void>}
   */
  async start({ subjectId, topic = '', taskId = null, mode = 'stopwatch', pomodoroTargetSeconds = 1500 }) {
    if (this.status === 'running') {
      console.warn('Timer is already running.');
      return;
    }

    if (!subjectId) {
      throw new Error('Please select a subject before starting the timer.');
    }

    const subject = await getSubjectById(subjectId);
    if (!subject) {
      throw new Error('Selected subject not found.');
    }

    this.subjectId = subjectId;
    this.subject = subject;
    this.topic = (topic || '').trim();
    this.taskId = taskId || null;
    this.mode = mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
    this.pomodoroTargetSeconds = Number(pomodoroTargetSeconds) || 1500;
    this.pomodoroPhase = 'work';
    this.startTime = Date.now();
    this.endTime = null;
    this.status = 'running';

    const sessionPayload = {
      id: 'current',
      userId: auth.currentUser?.uid || null,
      subjectId: this.subjectId,
      topic: this.topic,
      taskId: this.taskId,
      mode: this.mode,
      pomodoroTargetSeconds: this.pomodoroTargetSeconds,
      pomodoroPhase: this.pomodoroPhase,
      startTime: this.startTime,
      status: 'running',
      createdAt: new Date().toISOString()
    };

    // User-scoped cache
    localStorage.setItem(getLocalStorageKey(), JSON.stringify(sessionPayload));

    // Persist active session directly to Cloud Firestore users/{uid}/activeSession/current
    try {
      await fsSaveActiveSession(sessionPayload);
    } catch (err) {
      console.warn('Could not sync active session to Cloud Firestore:', err);
    }

    this._startTicker();
    this._updateGlobalPill();
    this._notifyListeners();
  }

  /**
   * Stops the active study timer and transitions to 'completed' review state.
   */
  async stop() {
    if (this.status !== 'running') return;

    this.endTime = Date.now();
    this.status = 'completed';
    this._stopTicker();

    const sessionPayload = {
      id: 'current',
      userId: auth.currentUser?.uid || null,
      subjectId: this.subjectId,
      topic: this.topic,
      taskId: this.taskId,
      mode: this.mode,
      pomodoroTargetSeconds: this.pomodoroTargetSeconds,
      pomodoroPhase: this.pomodoroPhase,
      startTime: this.startTime,
      endTime: this.endTime,
      status: 'completed',
      updatedAt: new Date().toISOString()
    };

    localStorage.setItem(getLocalStorageKey(), JSON.stringify(sessionPayload));

    try {
      await fsSaveActiveSession(sessionPayload);
    } catch (err) {
      console.warn('Could not sync stopped session to Cloud Firestore:', err);
    }

    this._updateGlobalPill();
    this._notifyListeners();
  }

  /**
   * Saves the completed study session to Cloud Firestore users/{uid}/studySessions.
   * @param {Object} [options]
   * @param {string} [options.notes]
   * @returns {Promise<Object>}
   */
  async saveCompletedSession({ notes = '' } = {}) {
    if (!this.startTime || !this.endTime) {
      throw new Error('No completed session to save.');
    }

    // Canonical duration in floor seconds
    const durationSec = Math.max(0, Math.floor((this.endTime - this.startTime) / 1000));

    const saved = await saveSession({
      subjectId: this.subjectId,
      topic: this.topic,
      taskId: this.taskId,
      startTime: this.startTime,
      endTime: this.endTime,
      duration: durationSec,
      notes: notes.trim()
    });

    // Clear active session record from Firestore & local storage
    try {
      await fsClearActiveSession();
    } catch (_) {}
    localStorage.removeItem(getLocalStorageKey());

    this._resetState();
    return saved;
  }

  /**
   * Discards the completed session without saving.
   */
  async discardCompletedSession() {
    try {
      await fsClearActiveSession();
    } catch (_) {}
    localStorage.removeItem(getLocalStorageKey());
    this._resetState();
  }

  /**
   * Returns current elapsed seconds.
   * @returns {number}
   */
  getElapsedSeconds() {
    if (this.status === 'running' && this.startTime) {
      return Math.max(0, Math.floor((Date.now() - this.startTime) / 1000));
    }
    if (this.status === 'completed' && this.startTime && this.endTime) {
      return Math.max(0, Math.floor((this.endTime - this.startTime) / 1000));
    }
    return 0;
  }

  /**
   * Returns remaining seconds for Pomodoro mode.
   * @returns {number}
   */
  getRemainingSeconds() {
    if (this.mode !== 'pomodoro') return 0;
    const elapsed = this.getElapsedSeconds();
    return Math.max(0, this.pomodoroTargetSeconds - elapsed);
  }

  /**
   * Returns a snapshot of current timer state.
   * @returns {Object}
   */
  getState() {
    return {
      status: this.status,
      mode: this.mode,
      pomodoroTargetSeconds: this.pomodoroTargetSeconds,
      pomodoroPhase: this.pomodoroPhase,
      elapsedSeconds: this.getElapsedSeconds(),
      remainingSeconds: this.getRemainingSeconds(),
      subjectId: this.subjectId,
      subject: this.subject,
      topic: this.topic,
      taskId: this.taskId,
      startTime: this.startTime,
      endTime: this.endTime
    };
  }

  /**
   * Resets internal state to idle and restores browser tab title.
   */
  _resetState() {
    this._stopTicker();
    this.status = 'idle';
    this.mode = 'stopwatch';
    this.subjectId = null;
    this.subject = null;
    this.topic = '';
    this.taskId = null;
    this.startTime = null;
    this.endTime = null;
    document.title = this.originalDocTitle;
    this._updateGlobalPill();
    this._notifyListeners();
  }

  _startTicker() {
    this._stopTicker();
    this.intervalId = setInterval(() => {
      // In Pomodoro mode, automatically complete when countdown reaches 0
      if (this.mode === 'pomodoro' && this.status === 'running') {
        const remaining = this.getRemainingSeconds();
        if (remaining <= 0) {
          this.stop();
          window.dispatchEvent(new CustomEvent('studytracker:pomodoro-completed'));
          return;
        }
      }

      this._updateGlobalPill();
      this._updateTabTitle();
      this._notifyListeners();
    }, 1000);
  }

  _stopTicker() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  _updateTabTitle() {
    if (this.status === 'running') {
      const displaySec = this.mode === 'pomodoro' ? this.getRemainingSeconds() : this.getElapsedSeconds();
      const timeStr = formatDigitalTimer(displaySec);
      const subName = this.subject?.name || 'Study';
      const modeLabel = this.mode === 'pomodoro' ? '[🍅 Pomodoro]' : '';
      document.title = `(${timeStr}) ${modeLabel} ${subName} — StudyTracker`;
    } else {
      document.title = this.originalDocTitle;
    }
  }

  _updateGlobalPill() {
    const pill = document.getElementById('global-active-pill');
    const timeEl = document.getElementById('global-active-time');
    if (!pill || !timeEl) return;

    if (this.status === 'running') {
      pill.classList.add('is-active');
      pill.classList.remove('is-completed-pending');
      const displaySec = this.mode === 'pomodoro' ? this.getRemainingSeconds() : this.getElapsedSeconds();
      timeEl.textContent = formatDigitalTimer(displaySec);
    } else if (this.status === 'completed') {
      pill.classList.add('is-active');
      pill.classList.add('is-completed-pending');
      timeEl.textContent = 'Session Review';
    } else {
      pill.classList.remove('is-active');
      pill.classList.remove('is-completed-pending');
    }
  }

  _notifyListeners() {
    const state = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (err) {
        console.error('TimerService listener error:', err);
      }
    }
  }

  /**
   * Subscribes a listener callback to timer state changes.
   * @param {Function} callback
   * @returns {Function} Unsubscribe function
   */
  subscribe(callback) {
    this.listeners.add(callback);
    callback(this.getState());
    return () => {
      this.listeners.delete(callback);
    };
  }
}

export const timerService = new TimerService();
