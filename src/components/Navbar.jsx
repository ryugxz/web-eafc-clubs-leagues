import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { Menu, X, LogOut, UserCircle, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import logoEtc from '../images/logo-etc.png';

function Navbar({ user }) {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await signOut(auth);
    setIsOpen(false);
    navigate('/');
  };

  const navItems = [
    { name: 'Home', path: '/' },
    { name: 'Matches', path: '/matches' },
    { name: 'Tables', path: '/standings' },
    { name: 'Clubs', path: '/clubs' },
    { name: 'Players', path: '/players' },
    { name: 'Statistics', path: '/statistics' },
    { name: 'Transfers', path: '/transfers' },
  ];

  return (
    <header className="bg-neutral-higher shadow-2xl sticky top-0 z-[100] font-sans border-b border-neutral-highest/50">
      {/* League Selection */}
      <div className="bg-neutral-highest/50 text-white text-[10px] font-bold uppercase tracking-[0.2em] overflow-x-auto no-scrollbar">
        <div className="flex min-w-max md:container md:mx-auto">
          <div className="px-5 py-2.5 bg-red-600 cursor-pointer hover:bg-red-700 transition duration-300">League 1</div>
          <div className="px-5 py-2.5 border-r border-neutral-highest cursor-pointer hover:bg-neutral-higher transition text-neutral-high">League 2</div>
          <div className="px-5 py-2.5 border-r border-neutral-highest cursor-pointer hover:bg-neutral-higher transition text-yellow-500">🏆 League Cup</div>
        </div>
      </div>

      {/* Main Nav */}
      <nav className="px-4 py-3 bg-neutral-higher">
        <div className="container mx-auto flex justify-between items-center relative">
          
          {/* Mobile Button */}
          <button className="lg:hidden p-2 text-white hover:bg-neutral-highest rounded-none transition" onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? <X size={26} /> : <Menu size={26} />}
          </button>

          {/* Left Side: Branding (Moved to Left) */}
          <Link to="/" className="flex items-center gap-2 cursor-pointer group">
            <img src={logoEtc} alt="EAFC THAILAND CLUB" className="h-8 md:h-10 w-auto object-contain transition-transform group-hover:scale-110" />
          </Link>

          {/* Center: Desktop Link (Moved to Center) */}
          <div className="hidden lg:flex items-center space-x-8 text-[13px] font-black uppercase tracking-wider absolute left-1/2 -translate-x-1/2">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`transition-all duration-300 ${
                  location.pathname === item.path 
                    ? "text-red-600 underline underline-offset-8 decoration-2" 
                    : "text-neutral-high hover:text-white"
                }`}
              >
                {item.name}
              </Link>
            ))}
          </div>

          {/* Right Side: Profile/Auth */}
          <div className="flex items-center space-x-4">
            {user ? (
              <>
                {user.role === 'system_admin' && (
                  <Link 
                    to="/admin/approve"
                    className={`flex items-center gap-1.5 px-3 py-1.5 bg-white text-black rounded-none text-[10px] font-black uppercase transition hover:bg-red-600 hover:text-white ${location.pathname === "/admin/approve" ? "bg-red-600 text-neutral-higher" : ""}`}
                  >
                    <ShieldCheck size={14} /> Admin
                  </Link>
                )}

                <Link to="/profile" className={`hidden sm:block text-[13px] font-black uppercase border-b-2 transition-colors ${location.pathname === "/profile" ? "border-red-600 text-red-600" : "border-transparent text-neutral-high hover:text-white"}`}>
                  Profile
                </Link>
                <button onClick={handleLogout} className="text-neutral-high hover:text-red-600 transition-colors p-1"><LogOut size={20} /></button>
              </>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block text-[12px] font-black uppercase text-neutral-high hover:text-white transition">Sign In</Link>
                <Link to="/register" className="bg-red-600 text-white px-4 py-2 text-[12px] font-black uppercase hover:bg-white hover:text-black transition duration-300 shadow-xl">Join</Link>
              </>
            )}
          </div>
        </div>

        {/* --- Mobile Menu Overlay --- */}
        {isOpen && (
          <div className="lg:hidden absolute top-full left-0 w-full bg-neutral-highest border-b-4 border-red-600 shadow-2xl z-[110] p-6 flex flex-col space-y-4 font-black uppercase text-center animate-slide-up">
            {navItems.map((item) => (
              <Link 
                key={item.path} 
                to={item.path} 
                onClick={() => setIsOpen(false)} 
                className={`py-3 text-lg ${location.pathname === item.path ? "text-red-600" : "text-white"}`}
              >
                {item.name}
              </Link>
            ))}
            
            <div className="h-[1px] bg-neutral-higher w-full my-2"></div>

            {user && user.role === 'system_admin' && (
              <Link to="/admin/approve" onClick={() => setIsOpen(false)} className="py-4 bg-red-600/10 text-red-600 flex items-center justify-center gap-2 border border-red-600/20">
                <ShieldCheck size={20} /> Admin Dashboard
              </Link>
            )}

            {user ? (
              <Link to="/profile" onClick={() => setIsOpen(false)} className="py-4 bg-neutral-higher text-white flex items-center justify-center gap-2"><UserCircle size={20} /> My Profile</Link>
            ) : (
              <Link to="/login" onClick={() => setIsOpen(false)} className="py-4 border-2 border-white text-white">Sign In</Link>
            )}
          </div>
        )}
      </nav>
    </header>
  );
}

export default Navbar;