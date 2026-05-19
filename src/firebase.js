// ฟังก์ชันที่จำเป็น
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth"; // สำหรับระบบสมาชิก
import { getFirestore } from "firebase/firestore"; // สำหรับเก็บข้อมูลนักเตะ
import { getStorage } from "firebase/storage";

// Config
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

// การทำงาน (Initialize)
const app = initializeApp(firebaseConfig);

// Providers
export const googleProvider = new GoogleAuthProvider();

// ตัวแปรส่งออกไปให้ไฟล์อื่นใช้ (Export) **สำคัญมาก**
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);