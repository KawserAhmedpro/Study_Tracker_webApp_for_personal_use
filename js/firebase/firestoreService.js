/**
 * StudyTracker — Cloud Firestore Service
 * User-scoped database operations under users/{userId}/*
 * Uses Firebase Modular JavaScript SDK (v10.14.1)
 */

import { db, auth } from './firebaseConfig.js';
import {
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

import { DEFAULT_SETTINGS } from '../models/validators.js';

/**
 * Resolves the target user ID, defaulting to current authenticated user.
 * @param {string} [userId]
 * @returns {string}
 */
export function requireUserId(userId) {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required: No user is currently signed in.');
  }
  return uid;
}

// ==========================================
// User Profile Operations
// Stored at users/{userId} directly
// ==========================================

export async function getUserProfile(userId) {
  const uid = requireUserId(userId);
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    const data = snap.data();
    return { id: snap.id, uid: data.uid || snap.id, ...data };
  }
  // Fallback to legacy path users/{userId}/profile/main if present
  try {
    const legacyRef = doc(db, 'users', uid, 'profile', 'main');
    const legacySnap = await getDoc(legacyRef);
    if (legacySnap.exists()) {
      const legacyData = legacySnap.data();
      return { id: legacySnap.id, uid: legacyData.uid || snap.id, ...legacyData };
    }
  } catch (_) {}
  return null;
}

export async function saveUserProfile(profileData, userId) {
  const uid = requireUserId(userId);
  const userRef = doc(db, 'users', uid);
  const now = new Date().toISOString();
  const data = {
    ...profileData,
    uid,
    updatedAt: now
  };
  await setDoc(userRef, data, { merge: true });
  return data;
}

/**
 * Ensures a user profile exists at users/{uid} upon any successful sign-in
 * (Email/Password or Google Sign-In) without duplicating profiles or overwriting createdAt.
 * @param {Object} user - Firebase user object
 * @param {string} [defaultProvider='password']
 * @param {Object} [extraData={}]
 * @returns {Promise<Object>}
 */
export async function syncUserProfileOnSignIn(user, defaultProvider = 'password', extraData = {}) {
  if (!user || !user.uid) return null;

  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  const now = new Date().toISOString();

  let provider = defaultProvider;
  if (user.providerData && user.providerData.length > 0) {
    provider = user.providerData[0].providerId || defaultProvider;
  }

  if (!snap.exists()) {
    // 1. New registration: create users/{uid} profile
    const newProfile = {
      uid: user.uid,
      displayName: extraData.displayName || user.displayName || user.email?.split('@')[0] || 'User',
      email: user.email || '',
      photoURL: user.photoURL || null,
      provider: provider,
      createdAt: now,
      lastLoginAt: now
    };
    await setDoc(userRef, newProfile);

    // Initialize default settings at users/{uid}/settings/main
    const settingsRef = doc(db, 'users', user.uid, 'settings', 'main');
    await setDoc(settingsRef, {
      ...DEFAULT_SETTINGS,
      theme: 'system',
      updatedAt: now
    }, { merge: true });

    return newProfile;
  } else {
    // 2. Existing user: update lastLoginAt and any fresh metadata without overwriting createdAt
    const existing = snap.data();
    const updates = {
      lastLoginAt: now
    };
    if (!existing.uid) {
      updates.uid = user.uid;
    }
    if ((user.displayName || extraData.displayName) && !existing.displayName) {
      updates.displayName = extraData.displayName || user.displayName;
    }
    if (user.photoURL && user.photoURL !== existing.photoURL) {
      updates.photoURL = user.photoURL;
    }
    if (provider && !existing.provider) {
      updates.provider = provider;
    }

    await setDoc(userRef, updates, { merge: true });
    return { ...existing, ...updates };
  }
}

// ==========================================
// Settings Operations
// users/{userId}/settings/main
// ==========================================

export async function getSettings(userId) {
  const uid = requireUserId(userId);
  const settingsRef = doc(db, 'users', uid, 'settings', 'main');
  const snap = await getDoc(settingsRef);
  if (!snap.exists()) {
    return { ...DEFAULT_SETTINGS, id: 'main' };
  }
  return { ...DEFAULT_SETTINGS, id: snap.id, ...snap.data() };
}

export async function saveSettings(settingsData, userId) {
  const uid = requireUserId(userId);
  const settingsRef = doc(db, 'users', uid, 'settings', 'main');
  const payload = {
    ...settingsData,
    id: 'main',
    updatedAt: new Date().toISOString()
  };
  await setDoc(settingsRef, payload, { merge: true });
  return payload;
}

// ==========================================
// Subject Operations
// users/{userId}/subjects/{subjectId}
// ==========================================

export async function getSubject(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return null;
  const subRef = doc(db, 'users', uid, 'subjects', id);
  const snap = await getDoc(subRef);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function getAllSubjects(userId) {
  const uid = requireUserId(userId);
  const colRef = collection(db, 'users', uid, 'subjects');
  const snap = await getDocs(colRef);
  const subjects = [];
  snap.forEach(docSnap => {
    subjects.push({ id: docSnap.id, ...docSnap.data() });
  });
  return subjects;
}

export async function saveSubject(subject, userId) {
  const uid = requireUserId(userId);
  if (!subject.id) {
    throw new Error('Subject must have a valid string id');
  }
  const subRef = doc(db, 'users', uid, 'subjects', subject.id);
  const payload = {
    ...subject,
    updatedAt: new Date().toISOString()
  };
  await setDoc(subRef, payload, { merge: true });
  return payload;
}

export async function deleteSubject(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return;
  const subRef = doc(db, 'users', uid, 'subjects', id);
  await deleteDoc(subRef);
}

// ==========================================
// Study Session Operations
// users/{userId}/studySessions/{sessionId}
// ==========================================

export async function getSession(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return null;
  const sessionRef = doc(db, 'users', uid, 'studySessions', id);
  const snap = await getDoc(sessionRef);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function getAllSessions(userId) {
  const uid = requireUserId(userId);
  const colRef = collection(db, 'users', uid, 'studySessions');
  const snap = await getDocs(colRef);
  const sessions = [];
  snap.forEach(docSnap => {
    sessions.push({ id: docSnap.id, ...docSnap.data() });
  });
  // Sort descending by startTime by default
  return sessions.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
}

export async function saveSession(session, userId) {
  const uid = requireUserId(userId);
  if (!session.id) {
    throw new Error('Session must have a valid string id');
  }
  const sessionRef = doc(db, 'users', uid, 'studySessions', session.id);
  const payload = {
    ...session,
    updatedAt: new Date().toISOString()
  };
  await setDoc(sessionRef, payload, { merge: true });
  return payload;
}

export async function deleteSession(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return;
  const sessionRef = doc(db, 'users', uid, 'studySessions', id);
  await deleteDoc(sessionRef);
}

// ==========================================
// Planned Task Operations
// users/{userId}/plannedTasks/{taskId}
// ==========================================

export async function getPlannedTask(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return null;
  const taskRef = doc(db, 'users', uid, 'plannedTasks', id);
  const snap = await getDoc(taskRef);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function getAllPlannedTasks(userId) {
  const uid = requireUserId(userId);
  const colRef = collection(db, 'users', uid, 'plannedTasks');
  const snap = await getDocs(colRef);
  const tasks = [];
  snap.forEach(docSnap => {
    tasks.push({ id: docSnap.id, ...docSnap.data() });
  });
  return tasks;
}

export async function savePlannedTask(task, userId) {
  const uid = requireUserId(userId);
  if (!task.id) {
    throw new Error('Planned task must have a valid string id');
  }
  const taskRef = doc(db, 'users', uid, 'plannedTasks', task.id);
  const payload = {
    ...task,
    updatedAt: new Date().toISOString()
  };
  await setDoc(taskRef, payload, { merge: true });
  return payload;
}

export async function deletePlannedTask(id, userId) {
  const uid = requireUserId(userId);
  if (!id) return;
  const taskRef = doc(db, 'users', uid, 'plannedTasks', id);
  await deleteDoc(taskRef);
}

// ==========================================
// Active Session Recovery Operations
// users/{userId}/activeSession/current
// ==========================================

export async function getActiveSession(userId) {
  const uid = requireUserId(userId);
  const activeRef = doc(db, 'users', uid, 'activeSession', 'current');
  const snap = await getDoc(activeRef);
  return snap.exists() ? snap.data() : null;
}

export async function saveActiveSession(sessionData, userId) {
  const uid = requireUserId(userId);
  const activeRef = doc(db, 'users', uid, 'activeSession', 'current');
  const payload = {
    ...sessionData,
    id: 'current',
    updatedAt: new Date().toISOString()
  };
  await setDoc(activeRef, payload);
  return payload;
}

export async function clearActiveSession(userId) {
  const uid = requireUserId(userId);
  const activeRef = doc(db, 'users', uid, 'activeSession', 'current');
  await deleteDoc(activeRef);
}

// ==========================================
// Batch Operations & Backup Management
// ==========================================

/**
 * Clear all study data for a user (used before full restore)
 * @param {string} [userId]
 */
export async function clearUserCollections(userId) {
  const uid = requireUserId(userId);
  const subcollections = ['subjects', 'studySessions', 'plannedTasks'];
  
  for (const sub of subcollections) {
    const colRef = collection(db, 'users', uid, sub);
    const snap = await getDocs(colRef);
    if (snap.size > 0) {
      const batch = writeBatch(db);
      snap.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
    }
  }
  await clearActiveSession(uid).catch(() => {});
}

/**
 * Batch write an array of entities to a user subcollection.
 * Handles chunks up to 450 items (Firestore limit is 500 operations per batch).
 * @param {string} subcollectionName
 * @param {Array<Object>} records
 * @param {string} [userId]
 */
export async function batchSaveRecords(subcollectionName, records, userId) {
  const uid = requireUserId(userId);
  if (!records || !Array.isArray(records) || records.length === 0) return;

  const CHUNK_SIZE = 450;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach(record => {
      if (record && record.id) {
        const docRef = doc(db, 'users', uid, subcollectionName, record.id);
        batch.set(docRef, record, { merge: true });
      }
    });
    await batch.commit();
  }
}

/**
 * Fetch all user data for JSON export / backup
 * @param {string} [userId]
 */
export async function getAllUserDataForExport(userId) {
  const uid = requireUserId(userId);
  const [profile, settings, subjects, sessions, tasks] = await Promise.all([
    getUserProfile(uid),
    getSettings(uid),
    getAllSubjects(uid),
    getAllSessions(uid),
    getAllPlannedTasks(uid)
  ]);

  return {
    version: 2,
    schemaVersion: 2,
    platform: 'firebase-firestore',
    exportedAt: new Date().toISOString(),
    userId: uid,
    profile,
    settings,
    subjects,
    studySessions: sessions,
    plannedTasks: tasks
  };
}
