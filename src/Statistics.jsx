import { useState, useEffect, useMemo } from 'react';
import { db } from './firebase';
import { collection, getDocs, query, orderBy, where } from 'firebase/firestore';
import { Loader2, ChevronDown, X, Trophy, Activity, Users, Shield, Footprints, Goal, HandMetal } from 'lucide-react';
import defaultProfile from './images/player-profile.png';

function Statistics() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview'); // overview, players, clubs
  const [seasons, setSeasons] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState("");
  const [matches, setMatches] = useState([]);
  const [clubs, setClubs] = useState({}); // Map: clubId -> clubData
  const [players, setPlayers] = useState({}); // Map: playerId -> playerData

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState("");
  const [modalData, setModalData] = useState([]);
  const [modalType, setModalType] = useState("player"); // 'player' or 'club'
  const [modalUnit, setModalUnit] = useState("");

  // --- Fetch Data ---
  useEffect(() => {
    const init = async () => {
      try {
        setLoading(true);
        
        // 1. Seasons
        const seasonsSnap = await getDocs(query(collection(db, "seasons"), orderBy("createdAt", "desc")));
        const seasonsList = seasonsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        setSeasons(seasonsList);
        if (seasonsList.length > 0) setSelectedSeason(seasonsList[0].id);

        // 2. Clubs & Players (Cache for names/images)
        const [clubsSnap, playersSnap] = await Promise.all([
          getDocs(collection(db, "clubs")),
          getDocs(collection(db, "players"))
        ]);

        const clubsMap = {};
        clubsSnap.docs.forEach(d => { clubsMap[d.id] = { id: d.id, ...d.data() }; });
        setClubs(clubsMap);

        const playersMap = {};
        playersSnap.docs.forEach(d => { playersMap[d.id] = { id: d.id, ...d.data() }; });
        setPlayers(playersMap);

      } catch (err) {
        console.error("Error fetching init data:", err);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  // --- Fetch Matches when Season Changes ---
  useEffect(() => {
    if (!selectedSeason) return;
    
    const fetchMatches = async () => {
      setLoading(true);
      try {
        const q = query(collection(db, "matches"), where("seasonId", "==", selectedSeason));
        const snap = await getDocs(q);
        const matchesList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setMatches(matchesList);
      } catch (err) {
        console.error("Error fetching matches:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchMatches();
  }, [selectedSeason]);

  // --- Calculate Stats ---
  const stats = useMemo(() => {
    const playerStats = {};
    const clubStats = {};

    matches.forEach(m => {
      const isFinished = m.status === 'finished' || m.updatedAt;
      if (!isFinished) return;

      // --- Process Club Stats ---
      [m.homeTeamId, m.awayTeamId].forEach(clubId => {
        if (!clubId) return;
        if (!clubStats[clubId]) {
          clubStats[clubId] = {
            id: clubId,
            name: clubs[clubId]?.nameEn || "Unknown",
            logo: clubs[clubId]?.logoUrl,
            clubColor: clubs[clubId]?.primaryColor || clubs[clubId]?.themeColor || clubs[clubId]?.color || "#262626",
            goals: 0, assists: 0, shots: 0, penalties: 0, 
            passes: 0, passSuccessSum: 0, matchesPlayed: 0,
            possessionSum: 0, tackles: 0, fouls: 0, yellow: 0, red: 0,
            distance: 0, saves: 0
          };
        }
      });

      // Home Club
      if (clubStats[m.homeTeamId]) {
        const c = clubStats[m.homeTeamId];
        c.matchesPlayed++;
        c.goals += parseInt(m.homeScore || 0);
        if (m.matchStats?.home) {
          c.shots += parseInt(m.matchStats.home.shots || 0);
          c.passes += parseInt(m.matchStats.home.passes || 0);
          c.tackles += parseInt(m.matchStats.home.tackles || 0);
          c.fouls += parseInt(m.matchStats.home.fouls || 0);
          c.yellow += parseInt(m.matchStats.home.yellowCards || 0);
          c.red += parseInt(m.matchStats.home.redCards || 0);
          c.saves += parseInt(m.matchStats.home.saves || 0);
          c.possessionSum += parseInt(m.matchStats.home.possession || 50);
        }
      }

      // Away Club
      if (clubStats[m.awayTeamId]) {
        const c = clubStats[m.awayTeamId];
        c.matchesPlayed++;
        c.goals += parseInt(m.awayScore || 0);
        if (m.matchStats?.away) {
          c.shots += parseInt(m.matchStats.away.shots || 0);
          c.passes += parseInt(m.matchStats.away.passes || 0);
          c.tackles += parseInt(m.matchStats.away.tackles || 0);
          c.fouls += parseInt(m.matchStats.away.fouls || 0);
          c.yellow += parseInt(m.matchStats.away.yellowCards || 0);
          c.red += parseInt(m.matchStats.away.redCards || 0);
          c.saves += parseInt(m.matchStats.away.saves || 0);
          c.possessionSum += parseInt(m.matchStats.away.possession || 50);
        }
      }

      // --- Process Player Stats ---
      const processLineup = (lineup, clubId) => {
        if (!lineup) return;
        lineup.forEach(p => {
          if (!playerStats[p.playerId]) {
            playerStats[p.playerId] = {
              id: p.playerId,
              name: players[p.playerId]?.psnID || players[p.playerId]?.eagameID || p.name,
              photo: players[p.playerId]?.profilePicture || p.photo || defaultProfile,
              clubId: clubId,
              clubLogo: clubs[clubId]?.logoUrl,
              clubName: clubs[clubId]?.nameEn || "Unknown",
              clubColor: clubs[clubId]?.primaryColor || clubs[clubId]?.themeColor || clubs[clubId]?.color || "#262626",
              goals: 0, assists: 0, shots: 0, penalties: 0,
              passes: 0, passAccSum: 0, matchesPlayed: 0,
              tackles: 0, fouls: 0, yellow: 0, red: 0,
              distance: 0, saves: 0
            };
          }
          const ps = playerStats[p.playerId];
          const s = p.stats || {};

          ps.matchesPlayed++;
          ps.goals += parseInt(s.goals || 0);
          ps.assists += parseInt(s.assists || 0);
          ps.shots += parseInt(s.shots || 0);
          ps.passes += parseInt(s.passes || 0);
          ps.passAccSum += parseFloat(s.passAcc || 0);
          ps.tackles += parseInt(s.tackles || 0);
          ps.fouls += parseInt(s.fouls || 0);
          ps.yellow += parseInt(s.yellow || 0);
          ps.red += parseInt(s.red || 0);
          ps.saves += parseInt(s.saves || 0);
          
          // Club Assists Aggregation
          if (clubStats[clubId]) {
            clubStats[clubId].assists += parseInt(s.assists || 0);
            clubStats[clubId].passSuccessSum += parseFloat(s.passAcc || 0); // Sum up for average later
          }
        });
      };

      processLineup(m.homeLineup, m.homeTeamId);
      processLineup(m.awayLineup, m.awayTeamId);
    });

    // Finalize Averages
    const playerList = Object.values(playerStats).map(p => ({
      ...p,
      passAccAvg: p.matchesPlayed ? (p.passAccSum / p.matchesPlayed).toFixed(1) : 0
    }));

    const clubList = Object.values(clubStats).map(c => {
      const totalPlayersPlayed = playerList.filter(p => p.clubId === c.id).reduce((sum, p) => sum + p.matchesPlayed, 0);
      return {
        ...c,
        possessionAvg: c.matchesPlayed ? (c.possessionSum / c.matchesPlayed).toFixed(1) : 0,
        passSuccessAvg: totalPlayersPlayed ? (c.passSuccessSum / totalPlayersPlayed).toFixed(1) : 0
      };
    });

    return { players: playerList, clubs: clubList };
  }, [matches, clubs, players]);

  // --- Helper to sort and get top N ---
  const getTop = (data, key, count = 3) => {
    return [...data].sort((a, b) => parseFloat(b[key]) - parseFloat(a[key])).slice(0, count);
  };

  const openFullList = (title, data, type, dataKey, unit = "") => {
    setModalTitle(title);
    setModalData([]);
    setModalType(type);
    setModalUnit(unit);
    
    const sortedData = [...data].sort((a, b) => parseFloat(b[dataKey]) - parseFloat(a[dataKey]));
    const mappedData = sortedData.map(item => ({
      ...item,
      displayValue: item[dataKey]
    }));
    
    setModalData(mappedData);
    setModalOpen(true);
  };

  // --- Render Components ---
  const StatCard = ({ title, data, dataKey, type, unit = "" }) => {
    const top3 = getTop(data, dataKey, 3);
    const rank1 = top3[0];
    const rank2 = top3[1];
    const rank3 = top3[2];

    const themeColor = rank1?.clubColor || rank1?.color || "#262626";

    return (
      <div className="bg-[#1a1a1a] border border-white/5 shadow-xl flex flex-col h-full overflow-hidden">
        
        {/* ================= RANK 1 SECTION ================= */}
        {rank1 ? (
          <div className="flex flex-col select-none">
            <div 
              className="h-32 p-4 relative overflow-hidden flex flex-col justify-between transition-all duration-300 group"
              style={{ backgroundColor: themeColor }}
            >
              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-white via-transparent to-transparent pointer-events-none"></div>

              <div className="flex justify-between items-start relative z-20">
                <h2 className="text-xl font-black uppercase tracking-wider text-white drop-shadow-sm">{title}</h2>
              </div>

              <div className="flex justify-between items-start relative z-20">
                {(rank1.clubLogo) && (
                  <img src={type === 'player' ? rank1.clubLogo : rank1.logo} className="w-10 h-10 object-contain drop-shadow-md" alt="" />
                )}
              </div>

              <div className={`absolute bottom-0 z-10 h-[90%] flex items-end ${type === 'player' ? 'right-2 justify-end w-auto' : 'left-1/2 -translate-x-1/2 justify-center w-full'}`}>
                <img 
                  src={type === 'player' ? rank1.photo : rank1.logo} 
                  className={`h-full w-auto object-contain object-bottom transition-transform duration-300 group-hover:scale-105 ${type === 'club' ? 'opacity-40 p-2' : ''}`} 
                  style={type === 'player' ? { maskImage: 'linear-gradient(to top, transparent 0%, black 15%)', WebkitMaskImage: 'linear-gradient(to top, transparent 0%, black 15%)' } : {}}
                  alt="" 
                />
              </div>
            </div>

            <div 
              className="flex justify-between px-4 py-3 border-b border-white/5"
              style={{ backgroundColor: `${themeColor}cc`, backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.2), rgba(0,0,0,0))' }}
            >
              <div className="flex items-baseline gap-2 min-w-0 relative z-20">
                <span className="text-lg font-bold text-white/90">1</span>
                <span className="text-lg font-bold uppercase tracking-wide text-white truncate max-w-[140px]">
                  {rank1.name}
                </span>
              </div>
              <div className="text-right relative z-20">
                <span className="text-2xl font-black text-white tracking-tighter leading-none block">
                  {rank1[dataKey]}
                  {unit && <span className="text-[10px] font-bold text-white/70 ml-0.5">{unit}</span>}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-44 flex items-center justify-center text-neutral-600 text-xs font-bold uppercase">No Data</div>
        )}

        {/* ================= RANK 2 & 3 LIST SECTION ================= */}
        <div className="flex-1 bg-[#151515]">
          {rank2 && (
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5 hover:bg-white/[0.02] transition-colors">
              <div className="flex items-center gap-3 overflow-hidden">
                <span className="text-xs font-bold text-neutral-500 w-3 text-center">2</span>
                {type === 'player' && (
                  <img src={rank2.photo} className="w-7 h-7 object-cover bg-neutral-900 border border-white/10 rounded-full" alt="" />
                )}
                <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-200 truncate max-w-[130px]">{rank2.name}</span>
              </div>
              <div className="flex items-center gap-3">
                {(rank2.clubLogo || rank2.logo) && (
                  <img src={type === 'player' ? rank2.clubLogo : rank2.logo} className="w-6 h-6 object-contain opacity-80" alt="" />
                )}
                <span className="text-xs font-black text-neutral-300 w-8 text-right">{rank2[dataKey]}</span>
              </div>
            </div>
          )}

          {rank3 && (
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5 hover:bg-white/[0.02] transition-colors">
              <div className="flex items-center gap-3 overflow-hidden">
                <span className="text-xs font-bold text-neutral-500 w-3 text-center">3</span>
                {type === 'player' && (
                  <img src={rank3.photo} className="w-7 h-7 object-cover bg-neutral-900 border border-white/10 rounded-full" alt="" />
                )}
                <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-200 truncate max-w-[130px]">{rank3.name}</span>
              </div>
              <div className="flex items-center gap-3">
                {(rank3.clubLogo || rank3.logo) && (
                  <img src={type === 'player' ? rank3.clubLogo : rank3.logo} className="w-6 h-6 object-contain opacity-80" alt="" />
                )}
                <span className="text-xs font-black text-neutral-300 w-8 text-right">{rank3[dataKey]}</span>
              </div>
            </div>
          )}
        </div>

        {/* ================= SHOW FULL LIST BUTTON ================= */}
        <button 
          onClick={() => openFullList(title, [...data].sort((a, b) => b[dataKey] - a[dataKey]), type, dataKey, unit)}
          className="w-full py-3 bg-[#111111] hover:bg-red-600 text-neutral-500 hover:text-white text-[10px] font-black uppercase tracking-wider transition-all border-t border-white/5 text-center block"
        >
          Show full list
        </button>

      </div>
    );
  };

  // --- New Overview Card Components ---
  const TopPlayerCard = ({ title, data, dataKey, unit = "" }) => {
    const top = getTop(data, dataKey, 1)[0];
    if (!top) return <div className="bg-neutral-higher h-32 flex items-center justify-center text-neutral-500 border border-white/5">No Data</div>;

    const themeColor = top.clubColor || "#262626";

    return (
      <div className="bg-[#1a1a1a] border border-white/5 shadow-xl flex flex-col overflow-hidden">
        <div className="flex flex-col select-none">
          <div 
            className="h-32 p-4 relative overflow-hidden flex flex-col justify-between transition-all duration-300 group"
            style={{ backgroundColor: themeColor }}
          >
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-white via-transparent to-transparent pointer-events-none"></div>

            <div className="flex justify-between items-start relative z-20">
              <h2 className="text-lg font-black uppercase tracking-wider text-white drop-shadow-sm">{title}</h2>
            </div>

            <div className="flex justify-between items-start relative z-20">
              {top.clubLogo && (
                <img src={top.clubLogo} className="w-10 h-10 object-contain drop-shadow-md" alt="" />
              )}
            </div>

            <div className="absolute right-2 bottom-0 z-10 h-[90%] flex items-end">
              <img 
                src={top.photo} 
                className="h-full w-auto object-contain object-bottom transition-transform duration-300 group-hover:scale-105" 
                style={{ maskImage: 'linear-gradient(to top, transparent 0%, black 15%)', WebkitMaskImage: 'linear-gradient(to top, transparent 0%, black 15%)' }}
                alt="" 
              />
            </div>
          </div>

          <div 
            className="flex items-center justify-between px-4 py-3"
            style={{ backgroundColor: `${themeColor}cc`, backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.2), rgba(0,0,0,0))' }}
          >
            <div className="flex items-baseline gap-2 min-w-0 relative z-20">
              <span className="text-lg font-bold text-white/90">1</span>
              <div className="flex flex-col">
                <span className="text-lg font-bold uppercase tracking-wide text-white truncate max-w-[140px]">
                  {top.name}
                </span>
                <span className="text-[9px] font-bold text-white/60 uppercase">{top.clubName}</span>
              </div>
            </div>
            <div className="text-right relative z-20">
              <span className="text-3xl font-black text-white tracking-tighter leading-none block">
                {top[dataKey]}
                {unit && <span className="text-[10px] font-bold text-white/70 ml-0.5">{unit}</span>}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const TopClubCard = ({ title, data, dataKey, unit = "" }) => {
    const top = getTop(data, dataKey, 1)[0];
    if (!top) return <div className="bg-neutral-higher h-32 flex items-center justify-center text-neutral-500 border border-white/5">No Data</div>;

    const themeColor = top.clubColor || "#262626";

    return (
      <div className="bg-[#1a1a1a] border border-white/5 shadow-xl flex flex-col overflow-hidden">
        <div className="flex flex-col select-none">
          <div 
            className="h-32 p-4 relative overflow-hidden flex flex-col justify-between transition-all duration-300 group"
            style={{ backgroundColor: themeColor }}
          >
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-white via-transparent to-transparent pointer-events-none"></div>

            <div className="flex justify-between items-start relative z-20">
              <h2 className="text-lg font-black uppercase tracking-wider text-white drop-shadow-sm">{title}</h2>
            </div>

            <div className="absolute left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-[95px] bottom-0 z-10 h-[90%] flex items-end justify-center">
              <img 
                src={top.logo} 
                className="h-full w-auto object-contain object-bottom transition-transform duration-300 group-hover:scale-105 opacity-40 p-2" 
                alt="" 
              />
            </div>
          </div>

          <div 
            className="flex items-center justify-between px-4 py-3"
            style={{ backgroundColor: `${themeColor}cc`, backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.2), rgba(0,0,0,0))' }}
          >
            <div className="flex items-baseline gap-2 min-w-0 relative z-20">
              <span className="text-lg font-bold text-white/90">1</span>
              <span className="text-lg font-bold uppercase tracking-wide text-white truncate max-w-[140px]">
                {top.name}
              </span>
            </div>
            <div className="text-right relative z-20">
              <span className="text-3xl font-black text-white tracking-tighter leading-none block">
                {top[dataKey]}
                {unit && <span className="text-[10px] font-bold text-white/70 ml-0.5">{unit}</span>}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="min-h-screen bg-neutral-highest flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-highest font-sans text-white pb-20">
      {/* --- HEADER --- */}
      <div className="bg-neutral-higher border-b border-white/5 pt-12 pb-10 px-4 sticky top-0 z-40 shadow-2xl">
        <div className="container mx-auto max-w-6xl">
          <div className="flex flex-col md:flex-row justify-between items-end gap-6">
            <div>
              <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter mb-2">
                STATIS<span className="text-red-600">TICS</span>
              </h1>
              <p className="text-neutral-400 text-xs font-bold uppercase tracking-widest">Season Performance Center</p>
            </div>
            <div className="relative group w-full md:w-64">
              <select 
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 transition-all rounded-none"
              >
                {seasons.map(s => (
                  <option key={s.id} value={s.id} className="bg-neutral-higher">Season {s.year}</option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>
          </div>

          {/* --- TABS --- */}
          <div className="flex flex-wrap mt-10 border-b border-white/10">
            {['overview', 'players', 'clubs'].map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 sm:px-8 py-4 text-xs font-black uppercase tracking-[0.2em] transition-all relative ${activeTab === tab ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'}`}
              >
                {tab}
                {activeTab === tab && <div className="absolute bottom-0 left-0 w-full h-1 bg-red-600"></div>}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* --- CONTENT --- */}
      <div className="container mx-auto mt-8 max-w-7xl space-y-4">
        
        {/* TAB: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-16 animate-in fade-in slide-in-from-bottom-4 duration-500">
            
            {/* Player Stats Section */}
            <div className="space-y-6">
              <h2 className="text-center text-2xl font-black uppercase tracking-tighter text-white">Player Stats</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <TopPlayerCard title="Goals" data={stats.players} dataKey="goals" />
                <TopPlayerCard title="Assists" data={stats.players} dataKey="assists" />
                <TopPlayerCard title="Successful Passes" data={stats.players} dataKey="passAccAvg" unit="%" />
                <TopPlayerCard title="Tackle Won" data={stats.players} dataKey="tackles" />
              </div>
            </div>

            {/* Club Stats Section */}
            <div className="space-y-6">
              <h2 className="text-center text-2xl font-black uppercase tracking-tighter text-white">Club Stats</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <TopClubCard title="Goals" data={stats.clubs} dataKey="goals" />
                <TopClubCard title="Shots" data={stats.clubs} dataKey="shots" />
                <TopClubCard title="Penalties" data={stats.clubs} dataKey="penalties" />
                <TopClubCard title="Possession" data={stats.clubs} dataKey="possessionAvg" unit="%" />
              </div>
            </div>
          </div>
        )}

        {/* TAB: PLAYERS */}
        {activeTab === 'players' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <StatCard title="Goals" data={stats.players} dataKey="goals" type="player" />
            <StatCard title="Assists" data={stats.players} dataKey="assists" type="player" />
            <StatCard title="Shots" data={stats.players} dataKey="shots" type="player" />
            <StatCard title="Penalties" data={stats.players} dataKey="penalties" type="player" />
            <StatCard title="Successful Passes" data={stats.players} dataKey="passAccAvg" type="player" unit="%" />
            <StatCard title="Tackles Won" data={stats.players} dataKey="tackles" type="player" />
            <StatCard title="Fouls Committed" data={stats.players} dataKey="fouls" type="player" />
            <StatCard title="Yellow Cards" data={stats.players} dataKey="yellow" type="player" />
            <StatCard title="Red Cards" data={stats.players} dataKey="red" type="player" />
            <StatCard title="Distance (km)" data={stats.players} dataKey="distance" type="player" unit="km" />
            <StatCard title="Shots Saved" data={stats.players} dataKey="saves" type="player" />
          </div>
        )}

        {/* TAB: CLUBS */}
        {activeTab === 'clubs' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <StatCard title="Goals Scored" data={stats.clubs} dataKey="goals" type="club" />
            <StatCard title="Assists" data={stats.clubs} dataKey="assists" type="club" />
            <StatCard title="Shots" data={stats.clubs} dataKey="shots" type="club" />
            <StatCard title="Penalties" data={stats.clubs} dataKey="penalties" type="club" />
            <StatCard title="Pass Success %" data={stats.clubs} dataKey="passSuccessAvg" type="club" unit="%" />
            <StatCard title="Possession %" data={stats.clubs} dataKey="possessionAvg" type="club" unit="%" />
            <StatCard title="Tackles Won" data={stats.clubs} dataKey="tackles" type="club" />
            <StatCard title="Fouls Committed" data={stats.clubs} dataKey="fouls" type="club" />
            <StatCard title="Yellow Cards" data={stats.clubs} dataKey="yellow" type="club" />
            <StatCard title="Red Cards" data={stats.clubs} dataKey="red" type="club" />
            <StatCard title="Distance (km)" data={stats.clubs} dataKey="distance" type="club" unit="km" />
            <StatCard title="Shots Saved" data={stats.clubs} dataKey="saves" type="club" />
          </div>
        )}
        
      </div>

      {/* --- FULL LIST MODAL --- */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#181818] w-full max-w-2xl max-h-[80vh] flex flex-col border border-white/10 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center p-6 border-b border-white/10 bg-[#111111]">
              <h2 className="text-xl font-black uppercase tracking-tighter text-white">{modalTitle} <span className="text-red-600">Leaderboard</span></h2>
              <button onClick={() => setModalOpen(false)} className="text-neutral-500 hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <table className="w-full text-left border-collapse">
                <thead className="bg-white/5 text-[10px] font-black uppercase text-neutral-400 sticky top-0">
                  <tr>
                    <th className="p-3 w-16 text-center">Rank</th>
                    <th className="p-3">Name</th>
                    {modalType === 'player' && <th className="p-3 hidden sm:table-cell">Club</th>}
                    <th className="p-3 text-right">Stat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {modalData.map((item, idx) => ( 
                    <tr key={idx} className="hover:bg-white/5 transition-colors">
                      <td className="p-3 text-center font-black text-neutral-500">{idx + 1}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <img 
                            src={modalType === 'player' ? item.photo : item.logo} 
                            className={`w-8 h-8 object-cover bg-black border border-white/10 ${modalType === 'player' ? 'rounded-full' : ''}`} 
                            alt="" 
                          />
                          <span className="text-xs font-bold uppercase text-white">{item.name}</span>
                        </div>
                      </td>
                      {modalType === 'player' && (
                        <td className="p-3 hidden sm:table-cell">
                          {item.clubLogo ? (
                            <div className="flex items-center gap-2">
                              <img src={item.clubLogo} className="w-6 h-6 object-contain" alt="" />
                              <span className="text-[10px] text-neutral-400 uppercase font-bold">{item.clubName}</span>
                            </div>
                          ) : <span className="text-[10px] text-neutral-600">FA</span>}
                        </td>
                      )}
                      <td className="p-3 text-right font-black text-red-500">
                        {item.displayValue}
                        {modalUnit && <span className="text-[10px] font-bold text-neutral-400 ml-0.5">{modalUnit}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Statistics;