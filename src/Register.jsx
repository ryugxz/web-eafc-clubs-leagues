import { useState } from 'react';
import { auth, db, googleProvider } from './firebase';
import { createUserWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { doc, setDoc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';

function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [idType, setIdType] = useState('ea'); // 'ea' หรือ 'psn'
  const [gameID, setGameID] = useState('');
  const navigate = useNavigate();

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!gameID) return alert("กรุณากรอก ID เกมของคุณ");

    try {
      // Check for duplicate gameID across both psnID and eagameID fields
      const q1 = query(collection(db, "players"), where("eagameID", "==", gameID));
      const q2 = query(collection(db, "players"), where("psnID", "==", gameID));

      const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);

      if (!snap1.empty || !snap2.empty) {
        alert("Game ID นี้ถูกใช้ไปแล้ว กรุณาใช้ Game ID อื่น");
        return;
      }
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      await setDoc(doc(db, "players", user.uid), {
        uid: user.uid,
        email: email,
        eagameID: idType === 'ea' ? gameID : '',
        psnID: idType === 'psn' ? gameID : '',
        displayName: '',
        position: '',
        shirtNumber: '',
        nationality: '',
        profilePicture: '',
        role: 'Player',
        createdAt: new Date()
      });

      alert("สมัครสมาชิกสำเร็จ!");
      navigate('/profile');
    } catch (error) {
      alert(error.message);
    }
  };

  const handleSocialRegister = async (provider) => {
    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      const docRef = doc(db, "players", user.uid);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        await setDoc(doc(db, "players", user.uid), {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || '',
          profilePicture: user.photoURL || '',
          psnID: '',
          eagameID: '',
          role: 'Player',
          createdAt: new Date()
        });
        alert('ยินดีต้อนรับ! กรุณาระบุ Game ID ของคุณในหน้า Profile');
        navigate('/profile');
      } else {
        const data = docSnap.data();
        if (!data.psnID && !data.eagameID) {
          alert('กรุณาระบุ Game ID ของคุณ');
          navigate('/profile');
        } else {
          alert('เข้าสู่ระบบสำเร็จ!');
          navigate('/');
        }
      }
    } catch (error) {
      console.error(error);
      alert('เกิดข้อผิดพลาดในการลงทะเบียน');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-highest p-4 font-sans">
      
      {/* Card สี */}
      <div className="bg-neutral-higher p-8 rounded-none shadow-2xl w-full max-w-md border-t-8 border-red-600 border-x border-b border-white/5">
        <h2 className="text-3xl font-black mb-6 text-center text-white uppercase tracking-tighter">
          Create Account
        </h2>

        <div className="grid grid-cols-1 gap-3 mb-5">
          <button
            type="button"
            onClick={() => handleSocialRegister(googleProvider)}
            className="py-2 px-2 rounded-none border border-white/10 text-sm font-bold text-neutral-high hover:bg-white/5 transition"
          >
            Continue with Google
          </button>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          {/* Switch เลือกประเภท ID */}
          <div className="flex bg-neutral-highest p-1 rounded-none border border-white/5">
            <button 
              type="button"
              className={`flex-1 py-2 text-xs font-black uppercase transition ${idType === 'ea' ? 'bg-orange-600 text-white' : 'text-neutral-high hover:text-white'}`}
              onClick={() => setIdType('ea')}
            >EA ID</button>
            <button 
              type="button"
              className={`flex-1 py-2 text-xs font-black uppercase transition ${idType === 'psn' ? 'bg-blue-700 text-white' : 'text-neutral-high hover:text-white'}`}
              onClick={() => setIdType('psn')}
            >PSN ID</button>
          </div>

          <input 
            type="text" 
            value={gameID}
            placeholder={idType === 'ea' ? "EA Game ID" : "PlayStation Network ID"} 
            className="w-full p-3 bg-neutral-highest border rounded-none border-white/10 text-white placeholder-neutral-high focus:ring-2 focus:ring-red-600 outline-none font-bold transition"
            onChange={(e) => setGameID(e.target.value.replace(/[^a-zA-Z0-9_.-]/g, ''))}
            required
          />

          <input 
            type="email" 
            value={email}
            placeholder="Email" 
            className="w-full p-3 bg-neutral-highest border rounded-none border-white/10 text-white placeholder-neutral-high focus:ring-2 focus:ring-red-600 outline-none transition"
            onChange={(e) => setEmail(e.target.value.replace(/[^a-zA-Z0-9@._-]/g, ''))}
            required
          />

          <input 
            type="password" 
            placeholder="Password (6+ characters)" 
            className="w-full p-3 bg-neutral-highest border rounded-none border-white/10 text-white placeholder-neutral-high focus:ring-2 focus:ring-red-600 outline-none transition"
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button className="w-full bg-red-600 text-white font-black py-4 rounded-none uppercase hover:bg-red-700 transition tracking-widest shadow-lg">
            Start Your Career
          </button>
        </form>
      </div>
    </div>
  );
}

export default Register;