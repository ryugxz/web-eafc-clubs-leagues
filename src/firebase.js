// ฟังก์ชันที่จำเป็น
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth"; // สำหรับระบบสมาชิก
import { getFirestore } from "firebase/firestore"; // สำหรับเก็บข้อมูลนักเตะ
import { getStorage } from "firebase/storage";

// Config
const firebaseConfig = {
  apiKey: "AIzaSyAQ_bn1MhaFZW59eJgEq7DFoc5a5-HwunE",
  authDomain: "eafc-clubs-hub.firebaseapp.com",
  projectId: "eafc-clubs-hub",
  storageBucket: "eafc-clubs-hub.firebasestorage.app",
  messagingSenderId: "585078696627",
  appId: "1:585078696627:web:d0faf01cfd5f576a955ec6",
  measurementId: "G-SCQPTGLQDK"
};

// การทำงาน (Initialize)
const app = initializeApp(firebaseConfig);

// Providers
export const googleProvider = new GoogleAuthProvider();

// ตัวแปรส่งออกไปให้ไฟล์อื่นใช้ (Export) **สำคัญมาก**
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);