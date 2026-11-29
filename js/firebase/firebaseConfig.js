/**
 * StudyTracker — Centralized Firebase Configuration & SDK Initialization
 * Uses Firebase Modular JavaScript SDK (v10.14.1 via official CDN for vanilla ES Modules)
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

// User's project configuration
export const firebaseConfig = {
  apiKey: "AIzaSyBSBOBotCZR7WjQBBoPv9Nl5kqiLBnBIUY",
  authDomain: "studytraker-a7ed7.firebaseapp.com",
  projectId: "studytraker-a7ed7",
  storageBucket: "studytraker-a7ed7.firebasestorage.app",
  messagingSenderId: "649397038738",
  appId: "1:649397038738:web:c5fd708394264d0864404b",
  measurementId: "G-8Z24H9STF4"
};

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Initialize Firebase Authentication & Cloud Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);

export default { app, auth, db, firebaseConfig };
