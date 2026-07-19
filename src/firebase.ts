import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getMessaging, isSupported } from "firebase/messaging";

export const firebaseConfig = {
  apiKey: "AIzaSyAhd27Fv3AjmoaNMsno3IOmhx_ZGKKlmxM",
  authDomain: "abbas-notifications.firebaseapp.com",
  projectId: "abbas-notifications",
  storageBucket: "abbas-notifications.firebasestorage.app",
  messagingSenderId: "787767394762",
  appId: "1:787767394762:web:f6d6d5fc637648bb7bcf33"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Safe initialization of FCM messaging
export const messagingPromise = isSupported()
  .then((supported) => {
    if (supported) {
      return getMessaging(app);
    }
    return null;
  })
  .catch(() => null);

// Firestore Error Handlers according to standard rules
export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write"
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified
    },
    operationType,
    path
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
