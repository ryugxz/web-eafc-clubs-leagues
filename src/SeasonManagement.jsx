import { useState, useEffect } from 'react';
import { db, auth } from './firebase';
import { collection, addDoc, getDocs, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Calendar, Plus, Loader2, ChevronLeft, CheckCircle2, History } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function SeasonManagement() {
  const navigate = useNavigate();
  const [seasons, setSeasons] = useState([]);
  const [newSeasonYear, setNewSeasonYear] = useState(""); 
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => { fetchSeasons(); }, []);

  const fetchSeasons = async () => {
    try {
      const q = query(collection(db, "seasons"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      setSeasons(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const handleCreateSeason = async (e) => {
    e.preventDefault();
    if (!newSeasonYear.trim()) return;
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, "seasons"), {
        year: newSeasonYear,
        status: 'active',
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid
      });
      setNewSeasonYear("");
      fetchSeasons();
      alert("Season Started!");
    } catch (e) { alert("Error!"); } finally { setIsSubmitting(false); }
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-highest">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-highest text-white p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        {/* Navigation */}
        <button 
          onClick={() => navigate('/admin/approve')} 
          className="flex items-center text-neutral-high hover:text-white mb-6 text-xs font-black uppercase tracking-[0.2em] transition-colors"
        >
          <ChevronLeft size={16} className="mr-1" /> Back to Admin
        </button>

        <header className="flex items-center space-x-4 mb-10">
          <Calendar className="text-red-600" size={40} />
          <div>
            <h1 className="text-3xl font-black uppercase tracking-tighter leading-none">
              Season <span className="text-red-600">Control</span>
            </h1>
            <p className="text-neutral-high text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Manage football seasons and transitions</p>
          </div>
        </header>

        {/* Create Season Card */}
        <div className="bg-neutral-higher border border-white/5 p-6 rounded-none mb-10 shadow-2xl">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] mb-6 flex items-center text-white">
            <Plus size={16} className="mr-2 text-red-600" /> Start New Season
          </h2>
          <form onSubmit={handleCreateSeason} className="flex flex-col md:flex-row gap-4">
            <input 
              type="text" 
              value={newSeasonYear} 
              onChange={(e) => setNewSeasonYear(e.target.value)}
              placeholder="E.G. 2026-2027" 
              className="flex-1 bg-neutral-highest border border-white/10 px-4 py-3 rounded-none text-sm font-bold uppercase tracking-widest focus:border-red-600 outline-none transition-all placeholder:text-neutral-high/30 text-white" 
              required 
            />
            <button 
              disabled={isSubmitting} 
              className="bg-red-600 hover:bg-red-700 px-8 py-3 font-black uppercase text-xs tracking-[0.2em] transition-all disabled:opacity-50 min-w-[180px] text-white shadow-lg"
            >
              {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : "Launch Season"}
            </button>
          </form>
        </div>

        {/* Season History List */}
        <div className="space-y-3">
          <h2 className="text-[10px] font-black text-neutral-high uppercase tracking-[0.3em] mb-4 ml-1">Season History</h2>
          {seasons.length === 0 ? (
            <p className="text-neutral-high/50 text-sm font-bold uppercase tracking-widest ml-1">No history found.</p>
          ) : (
            seasons.map((s) => (
              <div key={s.id} className="bg-neutral-higher border border-white/5 p-5 flex items-center justify-between group hover:border-red-600/30 transition-all shadow-md">
                <div className="flex items-center space-x-5">
                  <div className={`p-2.5 rounded-none border transition-all ${
                    s.status === 'active' 
                    ? 'bg-green-500/10 border-green-500/20 text-green-500' 
                    : 'bg-neutral-highest border-white/5 text-neutral-high'
                  }`}>
                    {s.status === 'active' ? <CheckCircle2 size={20} /> : <History size={20} />}
                  </div>
                  <div>
                    <span className="font-black uppercase tracking-wider text-base text-white group-hover:text-red-500 transition-colors">
                      {s.year}
                    </span>
                    {s.status === 'active' && (
                      <span className="ml-3 text-[8px] bg-red-600 text-white px-2 py-0.5 font-black uppercase tracking-tighter italic">
                        Live Now
                      </span>
                    )}
                  </div>
                </div>
                
                <div className="text-[10px] font-black uppercase tracking-widest text-neutral-high/50 italic">
                  {s.status === 'active' ? 'Active' : 'Closed'}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default SeasonManagement;