// Firebase Configuration
// Firestore disabled to avoid billing requirements

import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, OAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyCdBXm6_Z7nX71zTWLwjTM36xl0yPfcxnI",
  authDomain: "connectvee-a5902.firebaseapp.com",
  projectId: "connectvee-a5902",
  storageBucket: "connectvee-a5902.firebasestorage.app",
  messagingSenderId: "162299714658",
  appId: "1:162299714658:web:1289c170b68efa76ed453b",
  measurementId: "G-FGEELKY411",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth only (Firestore disabled)
export const auth = getAuth(app);

// OAuth Providers
export const googleProvider = new GoogleAuthProvider();
export const microsoftProvider = new OAuthProvider("microsoft.com");

export default app;
