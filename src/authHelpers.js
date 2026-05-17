import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import Profile from './Profile';

export async function createPlayerDocIfNotExists(user, extra = {}) {
  if (!user?.uid) return;

  const docRef = doc(db, 'players', user.uid);
  const docSnap = await getDoc(docRef);
  if (docSnap.exists()) return;

  const defaultData = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    position: '',
    shirtNumber: '',
    nationality: '',
    // profilePicture: user.photoURL || '', // เราจะไม่ตั้งค่า profilePicture จาก Google โดยอัตโนมัติอีกต่อไป
    profilePicture: '', // เริ่มต้นเป็นค่าว่าง ให้ผู้ใช้เลือกเองในภายหลัง
    role: 'Player',
    createdAt: new Date(),
  };

  await setDoc(docRef, { ...defaultData, ...extra });
}
