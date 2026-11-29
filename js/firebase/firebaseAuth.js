/**
 * StudyTracker — Firebase Authentication Module
 * Manages Email/Password, Google Sign-In, Password Reset, and Session Tracking
 * Uses Firebase Modular JavaScript SDK (v10.14.1)
 */

import { auth } from './firebaseConfig.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

import { syncUserProfileOnSignIn, saveSettings } from './firestoreService.js';
import { DEFAULT_SETTINGS } from '../models/validators.js';

/**
 * Maps Firebase Auth error codes to helpful, user-friendly messages.
 * @param {Error|Object} error
 * @returns {string}
 */
export function formatAuthError(error) {
  if (!error) return 'An unexpected error occurred. Please try again.';
  const code = error.code || '';
  
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Console. Please enable Email/Password or Google provider.';
    case 'auth/weak-password':
      return 'Your password is too weak. Please use at least 6 characters.';
    case 'auth/user-disabled':
      return 'This user account has been disabled. Please contact support.';
    case 'auth/user-not-found':
      return 'No account was found with this email address. Please check your email or create an account.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please verify your credentials.';
    case 'auth/too-many-requests':
      return 'Access temporarily disabled due to many failed attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network connection failed. Please check your internet connection.';
    case 'auth/popup-blocked':
      return 'The Google sign-in popup was blocked by your browser. Please allow popups for this site or try again.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before completing. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in window is already open. Please complete or close it.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with that provider.';
    case 'auth/unauthorized-domain':
      return 'This domain (or localhost) is not authorized in Firebase Console. Add it in Authentication > Settings > Authorized domains.';
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'Invalid Firebase API key. Please verify your project credentials in firebaseConfig.js.';
    case 'auth/in-app-browser':
      return 'মেসেঞ্জার বা ইনস্টাগ্রাম ব্রাউজারে Google Sign-In কাজ করে না। অনুগ্রহ করে উপরের ৩টি ডট (...) চেপে "Open in Chrome" বা "Open in Safari" করুন, অথবা নিচে Email ও Password দিয়ে সাইন ইন করুন।';
    case 'auth/invalid-initial-state':
    case 'auth/missing-initial-state':
      return 'ব্রাউজারে সেশন স্টেট সংরক্ষিত না থাকায় সাইন-ইন সম্পন্ন হয়নি। অনুগ্রহ করে মূল ব্রাউজারে (Chrome বা Safari) সাইটটি ওপেন করুন।';
    default:
      return error.message || 'Authentication failed. Please try again.';
  }
}

/**
 * Register a new user with full name, email, and password.
 * Automatically saves user profile in users/{uid} and default settings in Firestore.
 * @param {string} fullName
 * @param {string} email
 * @param {string} password
 * @returns {Promise<Object>} user
 */
export async function signUpWithEmail(fullName, email, password) {
  if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
    throw new Error('Please enter your full name.');
  }
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  // Ensure default persistence is browserLocalPersistence
  await setPersistence(auth, browserLocalPersistence);

  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;

  // Update profile display name on auth object
  try {
    await updateProfile(user, { displayName: fullName.trim() });
  } catch (err) {
    console.warn('Failed to update display name on auth object:', err);
  }

  // Synchronize user profile in Cloud Firestore at users/{uid}
  try {
    await syncUserProfileOnSignIn(user, 'password', { displayName: fullName.trim() });
  } catch (err) {
    console.error('Failed to initialize Firestore user profile:', err);
  }

  return user;
}

/**
 * Log in an existing user with email and password.
 * @param {string} email
 * @param {string} password
 * @param {boolean} rememberMe
 * @returns {Promise<Object>} user
 */
export async function loginWithEmail(email, password, rememberMe = true) {
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const persistence = rememberMe ? browserLocalPersistence : browserSessionPersistence;
  await setPersistence(auth, persistence);

  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;

  // Update last login timestamp in users/{uid}
  try {
    await syncUserProfileOnSignIn(user, 'password');
  } catch (err) {
    console.warn('Failed to update user profile on login:', err);
  }

  return user;
}

/**
 * Detects if the current environment is an In-App Browser (e.g. Facebook Messenger, Instagram, TikTok)
 * where third-party OAuth popups and redirects fail due to partitioned storage.
 * @returns {boolean}
 */
export function isInAppBrowser() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || navigator.vendor || window.opera || '';
  return /(FBAN|FBAV|FB_IAB|FB4A|FBIOS|Messenger|Instagram|Line|MicroMessenger|musical_ly|BytedanceWebview|Snapchat)/i.test(ua);
}

/**
 * Sign in or sign up with Google.
 * Uses signInWithPopup, falling back to signInWithRedirect when popups are blocked.
 * Stores / updates user profile in Cloud Firestore users/{uid}.
 * @returns {Promise<Object|null>} user (or null if redirecting)
 */
export async function signInWithGoogle() {
  if (isInAppBrowser()) {
    const err = new Error('In-app browsers do not support Google Sign-In.');
    err.code = 'auth/in-app-browser';
    throw err;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('profile');
  provider.addScope('email');
  provider.setCustomParameters({ prompt: 'select_account' });

  // Default to local persistence across browser restarts
  await setPersistence(auth, browserLocalPersistence);

  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    // Save or update user profile in Firestore
    await syncUserProfileOnSignIn(user, 'google.com');
    return user;
  } catch (error) {
    // If popup was blocked by browser or is unsupported in the current context
    if (error.code === 'auth/popup-blocked') {
      if (isInAppBrowser()) {
        const err = new Error('In-app browsers do not support Google Sign-In.');
        err.code = 'auth/in-app-browser';
        throw err;
      }
      console.warn('Popup blocked by browser. Falling back to signInWithRedirect...');
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw error;
  }
}

/**
 * Checks for any pending redirect result when page loads after signInWithRedirect.
 * @returns {Promise<Object|null>} user
 */
export async function checkRedirectResult() {
  try {
    const result = await getRedirectResult(auth);
    if (result && result.user) {
      await syncUserProfileOnSignIn(result.user, 'google.com');
      return result.user;
    }
  } catch (error) {
    console.warn('Google redirect result check error:', error);
    throw error;
  }
  return null;
}

/**
 * Send password reset email to a user.
 * @param {string} email
 * @returns {Promise<void>}
 */
export async function sendPasswordReset(email) {
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  await sendPasswordResetEmail(auth, email.trim());
}

/**
 * Log out the currently authenticated user.
 * @returns {Promise<void>}
 */
export async function logOut() {
  await signOut(auth);
}

/**
 * Get the currently authenticated user (or null).
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return auth.currentUser;
}

/**
 * Subscribe to authentication state changes.
 * @param {Function} callback
 * @returns {Function} unsubscribe function
 */
export function onAuthStateChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export default {
  signUpWithEmail,
  loginWithEmail,
  signInWithGoogle,
  isInAppBrowser,
  checkRedirectResult,
  sendPasswordReset,
  logOut,
  getCurrentUser,
  onAuthStateChange,
  formatAuthError
};
