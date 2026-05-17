import { useState } from 'react';
import { auth, googleProvider } from './firebase';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { createPlayerDocIfNotExists } from './authHelpers';
import { Link, useNavigate, useLocation } from 'react-router-dom';


function Login({ onSwitchToRegister, setView }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, email, password);
      alert("เข้าสู่ระบบสำเร็จ!");
      navigate('/');
    } catch (error) {
      alert("Email หรือ Password ไม่ถูกต้อง");
    }
  };

  const handleSocialSignIn = async (provider) => {
    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      await createPlayerDocIfNotExists(user);
      alert('เข้าสู่ระบบสำเร็จ!');
      navigate('/');
    } catch (error) {
      console.error(error);
      alert('Login ไม่สำเร็จ โปรดลองอีกครั้ง');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-highest p-4 font-sans">
      
      <div className="bg-neutral-higher p-8 rounded-none shadow-2xl w-full max-w-md border-t-8 border-red-600 border-x border-b border-white/5">
        
        <h2 className="text-3xl font-black mb-6 text-center text-white uppercase tracking-tighter">
          Player Login
        </h2>

        <div className="grid grid-cols-1 gap-3 mb-5">
          <button
            type="button"
            onClick={() => handleSocialSignIn(googleProvider)}
            className="py-2 px-2 rounded-none border border-white/10 text-sm font-bold text-neutral-high hover:bg-white/5 transition"
          >
            Login with Google
          </button>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <input 
            type="email" 
            placeholder="Email Address" 
            className="w-full p-3 bg-neutral-highest border rounded-none border-white/10 text-white placeholder-neutral-high focus:ring-2 focus:ring-red-600 outline-none transition"
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input 
            type="password" 
            placeholder="Password" 
            className="w-full p-3 bg-neutral-highest border rounded-none border-white/10 text-white placeholder-neutral-high focus:ring-2 focus:ring-red-600 outline-none transition"
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button className="w-full bg-red-600 text-white font-black py-4 rounded-none uppercase hover:bg-red-700 transition tracking-widest shadow-lg">
            Sign In
          </button>
        </form>

        <p className="text-center mt-6 text-sm text-neutral-high">
          Don't have an account? {' '}
          <button 
            onClick={onSwitchToRegister}
            className="font-bold text-red-500 hover:text-red-400 underline uppercase transition"
          >
            <Link to="/register">
              Join Now
            </Link>
          </button>
        </p>
      </div>
    </div>
  );
}

export default Login;