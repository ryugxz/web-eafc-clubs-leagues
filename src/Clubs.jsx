import { useState, useEffect } from 'react';
import { Plus, ChevronDown, MapPin, Loader2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { db, auth } from './firebase';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';

function Clubs() {
  const { leagueId } = useParams();
  const [seasons, setSeasons] = useState([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const fetchSeasons = async () => {
      try {
        const q = query(collection(db, "seasons"), orderBy("year", "desc"));
        const snapshot = await getDocs(q);
        const seasonList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(seasonList);
        if (seasonList.length > 0) {
          setSelectedSeasonId(seasonList[0].id);
        }
      } catch (error) {
        console.error("Error fetching seasons:", error);
      }
    };
    fetchSeasons();
  }, []);

  useEffect(() => {
    const fetchClubs = async () => {
      if (!selectedSeasonId) return;
      setLoading(true);
      try {
        const clubsRef = collection(db, "clubs");
        let constraints = [where("status", "==", "active")];
        if (leagueId) {
          constraints.push(where("leagueId", "==", leagueId));
        }
        constraints.push(where("seasonId", "==", selectedSeasonId));

        const q = query(clubsRef, ...constraints);
        const querySnapshot = await getDocs(q);
        const fetchedClubs = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setClubs(fetchedClubs);
      } catch (error) {
        console.error("Error fetching clubs:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchClubs();
  }, [leagueId, selectedSeasonId]);

  const handleClubClick = (clubId) => {
    navigate(`/clubs/${clubId}`);
  };

  if (loading) return (
    <div className="min-h-screen bg-neutral-highest flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-highest font-sans text-white">
      {/* Header Section */}
      <div className="bg-neutral-higher border-b border-neutral-highest/50 pt-12 pb-10 px-4 sticky top-0 z-50 shadow-2xl">
        <div className="container mx-auto text-center max-w-4xl">
          <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter mb-3 text-white">
            CLU<span className="text-red-600">BS</span>
          </h1>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-8">
            {/* Season Dropdown */}
            <div className="relative group w-full sm:w-64">
              <select
                value={selectedSeasonId}
                onChange={(e) => setSelectedSeasonId(e.target.value)}
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 transition-all rounded-none"
              >
                {seasons.length === 0 ? (
                  <option>Loading Seasons...</option>
                ) : (
                  seasons.map((s) => (
                    <option key={s.id} value={s.id} className="bg-neutral-higher">
                      Season {s.year}
                    </option>
                  ))
                )}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>

            {/* Create Club Button */}
            {user && (
              <button 
                onClick={() => navigate('/club-creates')}
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-red-600 text-white px-8 py-3 font-black uppercase tracking-wider text-[12px] hover:bg-white hover:text-black transition-all duration-300 rounded-none shadow-lg active:scale-95"
              >
                <Plus size={18} strokeWidth={3} />
                Create Club
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Clubs Grid Section */}
      <div className="container mx-auto mt-4 md:mt-8 max-w-7xl">
        {loading ? (
          <div className="flex justify-center py-32">
            <Loader2 className="animate-spin text-red-600" size={48} />
          </div>
        ) : clubs.length === 0 ? (
          <div className="text-center py-20 bg-neutral-higher/30 border-2 border-dashed border-neutral-higher rounded-none">
            <p className="text-neutral-high font-bold uppercase tracking-widest">No clubs found in this league.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {clubs.map((club) => (
              <div
                key={club.id}
                onClick={() => handleClubClick(club.id)}
                className="group bg-neutral-higher p-6 shadow-xl border-2 border-transparent hover:border-red-600 transition-all duration-300 cursor-pointer rounded-none flex items-center space-x-6 relative overflow-hidden"
              >
                {/* Club Logo Container */}
                <div className="w-20 h-20 flex-shrink-0 bg-neutral-highest rounded-none p-2 border border-neutral-highest flex items-center justify-center overflow-hidden transition-transform group-hover:scale-105">
                  <img
                    src={club.logoUrl || 'https://via.placeholder.com/80'}
                    alt={club.nameEn}
                    className="max-w-full max-h-full object-contain filter drop-shadow-md"
                  />
                </div>

                {/* Club Info */}
                <div className="flex-1 min-w-0">
                  <h3 className="text-xl font-black uppercase tracking-tight text-white mb-1 truncate group-hover:text-red-600 transition-colors">
                    {club.nameEn}
                  </h3>
                  <div className="flex items-center gap-1.5 text-neutral-high">
                    <MapPin size={14} className="text-red-600" />
                    <p className="text-[11px] font-bold uppercase tracking-widest truncate">
                      {club.stadium || 'No Stadium Data'}
                    </p>
                  </div>
                </div>

                {/* Decorative Accent */}
                <div className="absolute -bottom-2 -right-2 text-white/5 font-black text-6xl group-hover:text-red-600/10 transition-colors uppercase select-none">
                  {club.shortName || 'CLUB'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Clubs;