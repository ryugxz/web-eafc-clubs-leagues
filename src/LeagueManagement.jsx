import { useState, useEffect } from 'react';
import { db, auth } from './firebase';
import { collection, addDoc, getDocs, deleteDoc, doc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Trophy, Plus, Trash2, Loader2, ChevronLeft, LayoutGrid } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function LeagueManagement() {
  const navigate = useNavigate();
  const [leagues, setLeagues] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [newLeagueName, setNewLeagueName] = useState("");
  const [selectedSeason, setSelectedSeason] = useState("");
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      await Promise.all([fetchLeagues(), fetchSeasons()]);
      setLoading(false);
    };
    loadData();
  }, []);

  const fetchSeasons = async () => {
    try {
      const q = query(collection(db, "seasons"), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const list = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setSeasons(list);
      if (list.length > 0) setSelectedSeason(list[0].id);
    } catch (error) {
      console.error("Error fetching seasons:", error);
    }
  };

  const fetchLeagues = async () => {
    try {
      const querySnapshot = await getDocs(collection(db, "leagues"));
      const list = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLeagues(list);
    } catch (error) {
      console.error("Error fetching leagues:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateLeague = async (e) => {
    e.preventDefault();
    if (!newLeagueName.trim() || !selectedSeason) {
        alert("Please select a season!");
        return;
    }

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, "leagues"), {
        name: newLeagueName,
        seasonId: selectedSeason,
        level: newLeagueName.includes("1") ? 1 : 2, 
        status: "active",
        maxTeams: newLeagueName.includes("1") ? 16 : 20,
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid || "admin",
        active: true
      });
      setNewLeagueName("");
      await fetchLeagues();
      alert("League Created Successfully!");
    } catch (error) {
      console.error("Error adding league:", error);
      alert("Failed to create league");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteLeague = async (id) => {
    if (!window.confirm("Are you sure? This might affect clubs assigned to this league.")) return;
    try {
      await deleteDoc(doc(db, "leagues", id));
      setLeagues(prev => prev.filter(l => l.id !== id));
    } catch (error) {
      console.error("Error deleting league:", error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-highest text-white">
        <Loader2 className="animate-spin text-red-600" size={48} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-highest text-white p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        {/* Navigation */}
        <button 
          onClick={() => navigate('/admin/approve')} 
          className="flex items-center text-neutral-high hover:text-white mb-6 transition-colors text-xs font-black uppercase tracking-widest"
        >
          <ChevronLeft size={16} className="mr-1" /> Back to Dashboard
        </button>

        <header className="flex items-center justify-between mb-10">
          <div className="flex items-center space-x-4">
            <Trophy className="text-red-600" size={40} />
            <div>
              <h1 className="text-3xl font-black uppercase tracking-tighter leading-none">
                League <span className="text-red-600">Management</span>
              </h1>
              <p className="text-neutral-high text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Create and organize competitions</p>
            </div>
          </div>
        </header>

        {/* Create Form Card */}
        <div className="bg-neutral-higher border border-white/5 p-6 rounded-none mb-8 shadow-2xl">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] mb-6 flex items-center text-white">
            <Plus size={16} className="mr-2 text-red-600" /> Create New League
          </h2>
          <form onSubmit={handleCreateLeague} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Dropdown เลือก Season */}
              <div className="md:col-span-1">
                <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Select Season</label>
                <div className="relative">
                  <select
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(e.target.value)}
                    className="w-full bg-neutral-highest border border-white/10 px-4 py-3 rounded-none text-xs font-bold uppercase tracking-widest focus:border-red-600 outline-none transition-all text-white appearance-none"
                    required
                  >
                    <option value="" className="bg-neutral-higher">-- CHOOSE --</option>
                    {seasons.map((s) => (
                      <option key={s.id} value={s.id} className="bg-neutral-higher">{s.year}</option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-red-600">
                    <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
                  </div>
                </div>
              </div>

              {/* Input ชื่อลีค */}
              <div className="md:col-span-2">
                <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">League Name</label>
                <input
                  type="text"
                  value={newLeagueName}
                  onChange={(e) => setNewLeagueName(e.target.value)}
                  placeholder="E.G. LEAGUE 1, LEAGUE 2..."
                  className="w-full bg-neutral-highest border border-white/10 px-4 py-3 rounded-none text-xs font-bold uppercase tracking-widest focus:border-red-600 outline-none transition-all placeholder:text-neutral-high/30"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-red-600 hover:bg-red-700 py-4 font-black uppercase text-xs tracking-[0.2em] transition-all disabled:opacity-50 flex items-center justify-center shadow-lg"
            >
              {isSubmitting ? <Loader2 className="animate-spin text-white" size={18} /> : "Add League"}
            </button>
          </form>
        </div>

        {/* League List */}
        <div className="space-y-3">
          <h2 className="text-[10px] font-black text-neutral-high uppercase tracking-[0.3em] mb-4 ml-1">Existing Leagues</h2>
          {leagues.length === 0 ? (
            <div className="bg-neutral-higher/50 border border-white/5 p-10 text-center rounded-none">
              <p className="text-neutral-high/50 italic text-sm font-bold uppercase tracking-widest">No leagues created yet.</p>
            </div>
          ) : (
            leagues.map((league) => (
              <div key={league.id} className="bg-neutral-higher border border-white/5 p-5 flex items-center justify-between group hover:border-red-600/30 transition-all shadow-md">
                <div className="flex items-center space-x-5">
                  <div className="p-2.5 bg-neutral-highest border border-white/5 rounded-none text-neutral-high group-hover:text-red-600 group-hover:border-red-600/20 transition-all">
                    <LayoutGrid size={20} />
                  </div>
                  <div>
                    <span className="font-black uppercase tracking-wider text-base text-white group-hover:text-red-500 transition-colors">
                      {league.name}
                    </span>
                    <p className="text-[9px] text-neutral-high font-black uppercase mt-1 tracking-tighter opacity-70">
                      Season Reference: <span className="text-white">{league.seasonId}</span>
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => handleDeleteLeague(league.id)} 
                  className="p-2 text-neutral-high hover:text-red-600 hover:bg-red-600/10 transition-all rounded-none"
                  title="Delete League"
                >
                  <Trash2 size={20} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default LeagueManagement;