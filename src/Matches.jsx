import { useState, useEffect, useMemo } from 'react';
import { db, auth} from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, query, where, orderBy, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { ChevronDown, Calendar, Loader2, MapPin, ArrowLeft, ArrowRight, Edit3, Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function Matches() {
  const [seasons, setSeasons] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState("");
  const [selectedClub, setSelectedClub] = useState("All Clubs");
  const [currentRound, setCurrentRound] = useState(1);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const navigate = useNavigate();

  const colors = {
    neutralHigh: '#a7a6a1',
    neutralHigher: '#262624',
    neutralHighest: '#161616',
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const sSnapshot = await getDocs(query(collection(db, "seasons"), orderBy("createdAt", "desc")));
        const sList = sSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(sList);
        if (sList.length > 0) setSelectedSeason(sList[0].year);

        const cSnapshot = await getDocs(collection(db, "clubs"));
        const cList = cSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setClubs(cList);
      } catch (error) {
        console.error("Error fetching initial data:", error);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (!selectedSeason || seasons.length === 0) {
        setMatches([]);
        return;
    };
    
    setLoading(true);
    const seasonDoc = seasons.find(s => s.year === selectedSeason);
    if (!seasonDoc) {
        setMatches([]);
        setLoading(false);
        return;
    }

    const q = query(
      collection(db, "matches"),
      where("seasonId", "==", seasonDoc.id),
      orderBy("matchDate", "asc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setMatches(list);
      
      const newRounds = [...new Set(list.map(m => m.round))].sort((a, b) => a - b);
      if (newRounds.length > 0 && !newRounds.includes(currentRound)) {
          setCurrentRound(newRounds[0]);
      }

      setLoading(false);
    }, (error) => {
      console.error("Error fetching matches with onSnapshot:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [selectedSeason, seasons]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const userDoc = await getDoc(doc(db, "players", user.uid));
        if (userDoc.exists()) {
          setUserProfile(userDoc.data());
        }
      } else {
        setCurrentUser(null);
        setUserProfile(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const canReportMatch = (match) => {
    if (!userProfile) return false;
    
    // เช็คสิทธิ์ Admin
    const isAdmin = userProfile.role === 'admin' || userProfile.role === 'system_admin';
    
    // เช็คสิทธิ์ Captain (อ้างอิงฟิลด์ clubRole และ clubId)
    const userClubId = userProfile.clubId?.toString();
    const hasPermission = userProfile.clubRole === 'captain' || userProfile.clubRole === 'vice_captain';

    const homeId = match.homeTeamId?.toString();
    const awayId = match.awayTeamId?.toString();

    const isAuthOfHome = hasPermission && userClubId === homeId;
    const isAuthOfAway = hasPermission && userClubId === awayId;

    return isAdmin || isAuthOfHome || isAuthOfAway;
  };

  const availableRounds = useMemo(() => {
    return [...new Set(matches.map(m => m.round))].sort((a, b) => a - b);
  }, [matches]);

  const currentIndex = availableRounds.indexOf(currentRound);
  const prevRound = currentIndex > 0 ? availableRounds[currentIndex - 1] : null;
  const nextRound = currentIndex < availableRounds.length - 1 ? availableRounds[currentIndex + 1] : null;

  const filteredMatches = matches.filter((match) => {
    const isRoundMatch = match.round === currentRound;
    const isClubMatch = selectedClub === "All Clubs" || 
                        match.homeTeamName === selectedClub || 
                        match.awayTeamName === selectedClub;
    return isRoundMatch && isClubMatch;
  });

  const formatMatchDate = (timestamp) => {
    if (!timestamp) return "";
    const date = new Date(timestamp.seconds * 1000);
    return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  };

  const formatMatchTime = (timestamp) => {
    if (!timestamp) return "--:--";
    const date = new Date(timestamp.seconds * 1000);
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const clubsMap = useMemo(() => {
    return clubs.reduce((acc, club) => {
      acc[club.id] = club;
      return acc;
    }, {});
  }, [clubs]);

  if (loading) return (
    <div style={{ backgroundColor: colors.neutralHighest }} className="min-h-screen flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div
      style={{ backgroundColor: colors.neutralHighest }}
      className="min-h-screen font-sans text-white pb-32"
    >
      {/* HEADER SECTION */}
      <div
        style={{ backgroundColor: colors.neutralHigher }}
        className="border-b border-white/5 pt-12 pb-10 px-4 sticky top-0 z-50 shadow-2xl"
      >
        <div className="container mx-auto max-w-6xl">
          {/* Title */}
          <div className="text-center mb-8">
            <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter leading-none">
              MATCH<span className="text-red-600">ES</span>
            </h1>
          </div>

          {/* Filters Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto">
            {[
              {
                label: "Season",
                value: selectedSeason,
                onChange: setSelectedSeason,
                options:
                  seasons.length === 0
                    ? [{ val: "", lab: "Loading Seasons..." }]
                    : seasons.map((s) => ({
                        val: s.year,
                        lab: `Season ${s.year}`,
                      })),
              },
              {
                label: "Matchday",
                value: currentRound,
                onChange: (v) => setCurrentRound(parseInt(v)),
                options: availableRounds.map((r) => ({
                  val: r,
                  lab: `Matchday ${r}`,
                })),
              },
              {
                label: "Club",
                value: selectedClub,
                onChange: setSelectedClub,
                options: [
                  { val: "All Clubs", lab: "All Clubs" },
                  ...clubs.map((c) => ({ val: c.nameEn, lab: c.nameEn })),
                ],
              },
            ].map((filter, idx) => (
              <div key={idx} className="flex flex-col">
                <label className="text-[10px] font-black uppercase text-red-600 mb-2 block tracking-[0.25em] pl-1">
                  {filter.label}
                </label>

                <div className="relative group w-full">
                  <select
                    value={filter.value}
                    onChange={(e) => filter.onChange(e.target.value)}
                    style={{ backgroundColor: colors.neutralHighest }}
                    className="w-full text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                  >
                    {filter.options.map((opt, i) => (
                      <option
                        key={i}
                        value={opt.val}
                        className="bg-[#262624] text-white"
                      >
                        {opt.lab}
                      </option>
                    ))}
                  </select>

                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* MATCHES LIST */}
      <div className="container mx-auto mt-8 max-w-3xl px-4">
        <div className="space-y-3">
          {filteredMatches.length > 0 ? (
            filteredMatches.map((match) => (
              <div
                key={match.id}
                style={{ backgroundColor: colors.neutralHigher }}
                className="border border-white/5 group hover:border-red-600/30 transition-all"
              >
                {/* Compact Header */}
                <div
                  style={{ backgroundColor: colors.neutralHighest }}
                  className="px-6 py-2.5 border-b border-white/5 flex justify-between items-center"
                >
                  <span
                    style={{ color: colors.neutralHigh }}
                    className="text-[12px] font-bold uppercase tracking-widest flex items-center gap-2"
                  >
                    <Calendar size={12} className="text-red-600" />
                    {formatMatchDate(match.matchDate)}
                  </span>
                  <div className="flex items-center gap-3">
                    {/* livestream matches */}
                    {/* {match.liveLink && match.status !== "finished" && (
                      <a href={match.liveLink} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 animate-pulse">
                        <div className="w-1.5 h-1.5 bg-red-600 rounded-full shadow-[0_0_8px_#dc2626]"></div>
                        <span className="text-[10px] font-black text-red-600 uppercase tracking-widest">LIVE</span>
                      </a>
                    )} */}
                    <span className="text-[12px] font-black text-white uppercase opacity-70">
                      Matchday {match.round}
                    </span>
                  </div>
                </div>

                {/* Compact Scoreboard */}
                <div className="px-6 py-5 md:py-7 grid grid-cols-3 items-center">
                  <div className="flex items-center justify-end gap-3 text-right">
                    <span className="text-[12px] md:text-sm font-black uppercase tracking-tight">
                      {clubsMap[match.homeTeamId]?.nameEn || match.homeTeamName}
                    </span>
                    <img
                      src={clubsMap[match.homeTeamId]?.logoUrl || match.homeLogo}
                      alt=""
                      className="w-12 h-12 object-contain group-hover:scale-110 transition-transform"
                    />
                  </div>

                  <div className="flex flex-col items-center">
                    <div
                      style={{ backgroundColor: colors.neutralHighest }}
                      className="px-4 py-2 border border-white/5 min-w-[80px] text-center"
                    >
                      {(match.status === "finished" || match.updatedAt) ? (
                        <div className="flex items-center justify-center gap-3">
                          <span className="text-xl font-black">
                            {match.homeScore}
                          </span>
                          <span className="text-red-600 font-black">-</span>
                          <span className="text-xl font-black">
                            {match.awayScore}
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm font-black text-red-600 tracking-tighter">
                          {formatMatchTime(match.matchDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-start gap-3 text-left">
                    <img
                      src={clubsMap[match.awayTeamId]?.logoUrl || match.awayLogo}
                      alt=""
                      className="w-12 h-12 object-contain group-hover:scale-110 transition-transform"
                    />
                    <span className="text-[12px] md:text-sm font-black uppercase tracking-tight">
                      {clubsMap[match.awayTeamId]?.nameEn || match.awayTeamName}
                    </span>
                  </div>
                </div>

                {/* Compact Footer */}
                <div
                  style={{ backgroundColor: `${colors.neutralHighest}80` }}
                  className="px-5 py-1.5 flex justify-center items-center gap-4"
                >
                  <div
                    style={{ color: colors.neutralHigh }}
                    className="flex items-center gap-1.5"
                  >
                    <MapPin size={10} className="text-red-600" />
                    <span className="text-[10px] font-bold uppercase">
                      {match.venue || "Stadium"}
                    </span>
                  </div>

                  {canReportMatch(match) ? (
                    <button
                      onClick={() => navigate(`/match-report/${match.id}`)}
                      className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-3 py-1 text-[10px] font-black uppercase tracking-tighter transition-all"
                    >
                      <Edit3 size={12} />
                      {match.status === "finished" ? "Edit Report" : "Report Score"}
                    </button>
                  ) : (
                    <button
                      onClick={() => navigate(`/match-report/${match.id}`)}
                      className="flex items-center gap-2 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white px-3 py-1 text-[10px] font-black uppercase tracking-tighter transition-all border border-white/5"
                    >
                      <Eye size={12} />
                      View Report
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div
              style={{ backgroundColor: colors.neutralHigher }}
              className="text-center py-20 border border-dashed border-white/5"
            >
              <p
                style={{ color: colors.neutralHigh }}
                className="text-[10px] font-black uppercase tracking-[0.3em]"
              >
                No matches found
              </p>
            </div>
          )}
        </div>

        {/* BOTTOM NAVIGATION */}
        <div className="mt-12 flex justify-center gap-6">
          {prevRound && (
            <button
              onClick={() => setCurrentRound(prevRound)}
              className="flex items-center gap-4 bg-white text-black px-6 py-3 font-black text-[10px] uppercase tracking-widest hover:bg-red-600 hover:text-white transition-all shadow-lg"
            >
              <ArrowLeft size={16} />
              MATCHDAY {prevRound}
            </button>
          )}

          {nextRound && (
            <button
              onClick={() => setCurrentRound(nextRound)}
              className="flex items-center gap-4 bg-white text-black px-6 py-3 font-black text-[10px] uppercase tracking-widest hover:bg-red-600 hover:text-white transition-all shadow-lg"
            >
              MATCHDAY {nextRound}
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default Matches;