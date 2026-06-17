// Firebase Configuration
// Firestore disabled to avoid billing requirements

import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, OAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY", // PLACEHOLDER: Replace with your Firebase API Key
  authDomain: "YOUR_FIREBASE_AUTH_DOMAIN", // PLACEHOLDER: Replace with your Firebase Auth Domain
  projectId: "YOUR_FIREBASE_PROJECT_ID", // PLACEHOLDER: Replace with your Firebase Project ID
  storageBucket: "YOUR_FIREBASE_STORAGE_BUCKET", // PLACEHOLDER: Replace with your Firebase Storage Bucket
  messagingSenderId: "YOUR_FIREBASE_MESSAGING_SENDER_ID", // PLACEHOLDER: Replace with your Firebase Messaging Sender ID
  appId: "YOUR_FIREBASE_APP_ID", // PLACEHOLDER: Replace with your Firebase App ID
  measurementId: "YOUR_FIREBASE_MEASUREMENT_ID", // PLACEHOLDER: Replace with your Firebase Measurement ID (optional)
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth only (Firestore disabled)
export const auth = getAuth(app);

// OAuth Providers
export const googleProvider = new GoogleAuthProvider();
export const microsoftProvider = new OAuthProvider("microsoft.com");

export default app;
