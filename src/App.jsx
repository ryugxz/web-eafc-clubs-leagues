import { useState, useEffect, useRef, useMemo } from 'react';
import { auth, db } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { collection, query, doc, getDoc, getDocs, orderBy, limit, where, getCountFromServer } from 'firebase/firestore';

// --- Import Components ---
import Register from './Register';
import Profile from './Profile';
import Login from './Login';
import Navbar from './components/Navbar'; 
import Matches from './Matches';
import MatchReport from './MatchReport';
import Standings from './Standings';
import Clubs from './Clubs';
import Players from './Players';
import Statistics from './Statistics';
import Transfers from './Transfers';
import ClubDetails from './clubDetails';
import ClubCreates from './clubCreates';
import AdminDashboard from './AdminDashboard';
import LeagueManagement from './LeagueManagement';
import SeasonManagement from './SeasonManagement';
import CaptainDashboard from './CaptainDashboard';
import defaultPortrait from './images/player-portrait-stats.png';
import favclubs from './images/fav-clubs.png';

// --- Team Names from League Table ---
const LEAGUE_TEAMS = Array.from({ length: 16 }, (_, i) => `TEAM ${i + 1}`);

// --- Helper: Shuffle array ---
const shuffleArray = (arr) => {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

// --- Helper: Logic CalculateMatch Days (Tuesday-Wednesday) with real team names ---
const getNextMatches = () => {
  const now = new Date();
  const currentDay = now.getDay(); // 0=Sun, 2=Tue, 3=Wed

  const getDayDate = (targetDay) => {
    const d = new Date(now);
    const diff = (targetDay - currentDay + 7) % 7;
    d.setDate(now.getDate() + diff);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
  };

  const tuesdayDate = getDayDate(2);
  const wednesdayDate = getDayDate(3);

  // Shuffle teams and pick for matches (only Tuesday & Wednesday)
  const shuffledTeams = shuffleArray(LEAGUE_TEAMS);

  return [
    { date: tuesdayDate, time: '22:30', teamA: shuffledTeams[0], teamB: shuffledTeams[1], type: 'Matchday 16' },
    { date: tuesdayDate, time: '22:30', teamA: shuffledTeams[2], teamB: shuffledTeams[3], type: 'Matchday 16' },
    { date: tuesdayDate, time: '23:00', teamA: shuffledTeams[4], teamB: shuffledTeams[5], type: 'Matchday 16'},
    { date: tuesdayDate, time: '23:00', teamA: shuffledTeams[6], teamB: shuffledTeams[7], type: 'Matchday 16'},
    { date: wednesdayDate, time: '23:00', teamA: shuffledTeams[8], teamB: shuffledTeams[9], type: 'Matchday 16'},
    { date: wednesdayDate, time: '23:00', teamA: shuffledTeams[10], teamB: shuffledTeams[11], type: 'Matchday 16'}
  ];
};

// --- Helper: Recent Results with real team names ---
const getRecentResults = () => {
  const shuffledTeams = shuffleArray(LEAGUE_TEAMS);
  
  return [
    { date: '03/03', teamA: shuffledTeams[0], scoreA: 2, scoreB: 1, teamB: shuffledTeams[1], type: 'Matchday 15' },
    { date: '03/03', teamA: shuffledTeams[2], scoreA: 4, scoreB: 1, teamB: shuffledTeams[3], type: 'Matchday 15' },
    { date: '03/03', teamA: shuffledTeams[4], scoreA: 0, scoreB: 3, teamB: shuffledTeams[5], type: 'Matchday 15' },
    { date: '03/03', teamA: shuffledTeams[6], scoreA: 1, scoreB: 1, teamB: shuffledTeams[7], type: 'Matchday 15' },
    { date: '04/03', teamA: shuffledTeams[8], scoreA: 3, scoreB: 2, teamB: shuffledTeams[9], type: 'Matchday 15' },
    { date: '04/03', teamA: shuffledTeams[10], scoreA: 2, scoreB: 2, teamB: shuffledTeams[11], type: 'Matchday 15'}
  ];
};

const CountUpNumber = ({ endValue, duration = 1200 }) => {
  const [currentValue, setCurrentValue] = useState(0);
  const ref = useRef(0);

  useEffect(() => {
    if (endValue === 0) {
      setCurrentValue(0);
      return;
    }

    const start = ref.current;
    const incrementTime = 10; // ms per increment
    const totalIncrements = duration / incrementTime;
    const incrementAmount = (endValue - start) / totalIncrements;

    let startTime = null;

    const animate = (timestamp) => {
      if (!startTime) startTime = timestamp;
      const progress = timestamp - startTime;
      const newCurrentValue = Math.min(endValue, start + incrementAmount * (progress / incrementTime));

      setCurrentValue(Math.floor(newCurrentValue));
      ref.current = newCurrentValue;

      if (progress < duration) requestAnimationFrame(animate);
      else setCurrentValue(endValue);
    };
    requestAnimationFrame(animate);
  }, [endValue, duration]);

  return <>{currentValue}</>;
};

// --- Sub-Component: Home ---
function Home() {
  const navigate = useNavigate();
  const [standings, setStandings] = useState([]);
  const [scheduledMatches, setScheduledMatches] = useState([]); // สำหรับ Match Schedule
  const [recentResults, setRecentResults] = useState([]);
  const [loadingTable, setLoadingTable] = useState(true);
  const [loadingMatches, setLoadingMatches] = useState(true)
  const [clubs, setClubs] = useState([]);

  const clubsMap = useMemo(() => {
    return clubs.reduce((acc, club) => {
      acc[club.id] = club;
      return acc;
    }, {});
  }, [clubs]);

  const [topStats, setTopStats] = useState({
    goals: [], assists: [], shots: [], passes: [], tackles: [], cleansheets: []
  });
  const [globalStats, setGlobalStats] = useState({ players: 0, teams: 0 });
  const [currentSeason, setCurrentSeason] = useState(null);
  const [currentLeague, setCurrentLeague] = useState(null);

  const formatMatchDate = (timestamp) => {
    if (!timestamp) return "";
    const date = new Date(timestamp.seconds * 1000);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
  };

  const formatMatchTime = (timestamp) => {
    if (!timestamp) return "--:--";
    const date = new Date(timestamp.seconds * 1000);
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  useEffect(() => {
    // --- ดึงข้อมูล League Table ---
    const fetchHomeData = async () => {
      try {
        setLoadingTable(true);
        setLoadingMatches(true);

        const playersCountSnap = await getCountFromServer(collection(db, "players"));
        const teamsCountSnap = await getCountFromServer(query(collection(db, "clubs"), where("status", "==", "active")));
        
        setGlobalStats({
          players: playersCountSnap.data().count,
          teams: teamsCountSnap.data().count
        });

        // Fetch Active Season & League
        const seasonQ = query(collection(db, "seasons"), orderBy("createdAt", "desc"), limit(1));
        const seasonSnap = await getDocs(seasonQ);
        let activeSeasonId = null;

        if (!seasonSnap.empty) {
          const sDoc = seasonSnap.docs[0];
          const sData = sDoc.data();
          activeSeasonId = sDoc.id;
          setCurrentSeason(sData);

          const leagueQ = query(collection(db, "leagues"), where("seasonId", "==", sDoc.id));
          const leagueSnap = await getDocs(leagueQ);
          if (!leagueSnap.empty) {
            const leagues = leagueSnap.docs.map(d => d.data());
            const mainLeague = leagues.find(l => l.level === 1) || leagues[0];
            setCurrentLeague(mainLeague);
          }
        }

        // ดึงข้อมูล Clubs (ชื่อ/โลโก้ ล่าสุด)
        const allClubsSnap = await getDocs(collection(db, "clubs"));
        const allClubsList = allClubsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setClubs(allClubsList);

        // Fetch all players to sync latest names in stats
        const allPlayersSnap = await getDocs(collection(db, "players"));
        const playersMap = {};
        allPlayersSnap.docs.forEach(doc => {
            const d = doc.data();
            playersMap[doc.id] = d.psnID || d.eagameID || d.displayName || "Unknown";
        });

        // สร้าง Map สำหรับตารางคะแนน (กรองตาม Season ถ้ามี)
        const standingsClubsMap = {};
        allClubsList.forEach(c => {
          if (!activeSeasonId || c.seasonId === activeSeasonId) {
            standingsClubsMap[c.id] = {
                id: c.id,
                nameEn: c.nameEn || c.name || "Unknown Team",
                logo: c.logoUrl || c.logo,
                played: 0, won: 0, drawn: 0, lost: 0,
                gf: 0, ga: 0, gd: 0, points: 0
            };
          }
        });

        // ดึงข้อมูล Matches ทั้งหมด
        const q = query(collection(db, "matches"), orderBy("matchDate", "desc"));
        const snapshot = await getDocs(q);
        const allMatches = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        // คำนวณตารางคะแนนจาก Matches
        allMatches.forEach(match => {
             // กรองเฉพาะ Match ใน Season ปัจจุบัน (ถ้ามี) และต้องมีผลการแข่งขันแล้ว
             if (activeSeasonId && match.seasonId !== activeSeasonId) return;
             if (!match.updatedAt && match.status !== 'finished') return; 

             const hScore = parseInt(match.homeScore);
             const aScore = parseInt(match.awayScore);
             
             // ข้ามถ้าคะแนนไม่สมบูรณ์
             if (isNaN(hScore) || isNaN(aScore)) return;

             // อัปเดตทีมเหย้า
             if (standingsClubsMap[match.homeTeamId]) {
                 const h = standingsClubsMap[match.homeTeamId];
                 h.played++;
                 h.gf += hScore;
                 h.ga += aScore;
                 h.gd = h.gf - h.ga;
                 if (hScore > aScore) { h.won++; h.points += 3; }
                 else if (hScore === aScore) { h.drawn++; h.points += 1; }
                 else { h.lost++; }
             }

             // อัปเดตทีมเยือน
             if (standingsClubsMap[match.awayTeamId]) {
                 const a = standingsClubsMap[match.awayTeamId];
                 a.played++;
                 a.gf += aScore;
                 a.ga += hScore;
                 a.gd = a.gf - a.ga;
                 if (aScore > hScore) { a.won++; a.points += 3; }
                 else if (aScore === hScore) { a.drawn++; a.points += 1; }
                 else { a.lost++; }
             }
        });

        // แปลง Map เป็น Array และเรียงลำดับ
        const standingsData = Object.values(standingsClubsMap).sort((a, b) => {
            if (b.points !== a.points) return b.points - a.points;
            if (b.gd !== a.gd) return b.gd - a.gd;
            return b.gf - a.gf;
        });
        setStandings(standingsData);

        // แยกและจัดการ Results (แมตช์ที่แข่งจบและมีผลแล้ว)
        const results = allMatches.filter(m => {
          // กรองเฉพาะซีซั่นปัจจุบัน
          if (activeSeasonId && m.seasonId !== activeSeasonId) return false;
          
          // แมตช์ที่จบแล้ว เช็ก status เป็น finished 
          // ถ้าระบบยังคาเป็น scheduled แต่มีการบันทึกคะแนน/อัปเดตไปแล้ว (เช่น มี updatedAt)
          return m.status === 'finished' || m.status === 'completed' || m.updatedAt;
        });

        const formattedResults = results.slice(0, 10).map(m => ({
          ...m,
          displayDate: formatMatchDate(m.matchDate)
        }));
        setRecentResults(formattedResults);
        
        // แยกแยะและจัดการ Match Schedule (แมตช์ที่ยังไม่แข่งขัน)
        const resultIds = new Set(results.map(r => r.id));

        const schedule = allMatches.filter(m => {
          // กรองเฉพาะซีซั่นปัจจุบัน 
          if (activeSeasonId && m.seasonId !== activeSeasonId) return false;

          // ต้องไม่อยู่ในลิสต์ที่แข่งเสร็จไปแล้วข้างบน
          if (resultIds.has(m.id)) return false;

          // แมตช์ที่ยังไม่แข่ง: สถานะต้องเป็น scheduled หรือ pending
          // และตรวจสอบเพื่อความชัวร์ว่ายังไม่มีฟิลด์ updatedAt ผูกอยู่
          return (m.status === 'scheduled' || m.status === 'pending') && !m.updatedAt;
        });

        // เรียงลำดับจากแมตช์ที่กำลังจะแข่งเร็วที่สุด (เรียงตาม round หรือ matchDate จากน้อยไปมาก)
        const sortedSchedule = schedule
          .sort((a, b) => {
            if (a.round !== b.round) return a.round - b.round; // เรียงตามนัดที่ (Round) ก่อน
            return (a.matchDate?.seconds || 0) - (b.matchDate?.seconds || 0);
          })
          .slice(0, 10);

        const formattedMatches = sortedSchedule.map(m => ({
          ...m,
          displayDate: formatMatchDate(m.matchDate),
          displayTime: formatMatchTime(m.matchDate)
        }));
        setScheduledMatches(formattedMatches);

        // --- คำนวณ Leaders Stats ---
        const playerStats = {};
        allMatches.forEach(match => {
            // Filter stats to current season only if activeSeasonId is found
            if ((match.status === 'finished' || match.updatedAt) && (!activeSeasonId || match.seasonId === activeSeasonId)) {
                const processLineup = (lineup, teamId) => {
                    if (!lineup) return;
                    lineup.forEach(p => {
                        if (!playerStats[p.playerId]) {
                            playerStats[p.playerId] = {
                                id: p.playerId,
                                name: playersMap[p.playerId] || p.name,
                                teamId: teamId,
                                photo: p.photo,
                                goals: 0, assists: 0, shots: 0, passes: 0, tackles: 0, cleansheets: 0
                            };
                        }
                        const s = playerStats[p.playerId];
                        const stats = p.stats || {};
                        s.goals += parseInt(stats.goals || 0);
                        s.assists += parseInt(stats.assists || 0);
                        s.shots += parseInt(stats.shots || 0);
                        s.passes += parseInt(stats.passes || 0);
                        s.tackles += parseInt(stats.tackles || 0);
                        s.cleansheets += parseInt(stats.cleanSheet || 0);
                    });
                };
                processLineup(match.homeLineup, match.homeTeamId);
                processLineup(match.awayLineup, match.awayTeamId);
            }
        });

        const allPlayers = Object.values(playerStats);
        const getTop5 = (key) => [...allPlayers].sort((a, b) => b[key] - a[key]).slice(0, 5);

        setTopStats({
            goals: getTop5('goals'),
            assists: getTop5('assists'),
            shots: getTop5('shots'),
            passes: getTop5('passes'),
            tackles: getTop5('tackles'),
            cleansheets: getTop5('cleansheets'),
        });

        /* 
        // --- OLD LOGIC REMOVED ---
        const resultsQuery = query(...)
        const resultsSnapshot = await getDocs(resultsQuery);
        const formattedResults = ...
        setRecentResults(formattedResults);
        */
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoadingTable(false);
        setLoadingMatches(false);
      }
    };

    fetchHomeData();
  }, []);

  const matches = getNextMatches();
  const results = getRecentResults();
  const statsCategories = [
    { label: 'Goals', key: 'goals' },
    { label: 'Assists', key: 'assists' },
    { label: 'Shots', key: 'shots' },
    { label: 'Passes', key: 'passes' },
    { label: 'Tackles', key: 'tackles' },
    { label: 'Clean Sheets', key: 'cleansheets' },
  ];

  const logos = ['LOGO 1', 'LOGO 2', 'LOGO 3', 'LOGO 4', 'LOGO 1', 'LOGO 2', 'LOGO 3', 'LOGO 4']; // Loop for continuous display

  return (
    <div className="min-h-screen font-sans text-white overflow-x-hidden">
      <> {/* Changed from div to fragment */}
        {/* --- LEFT SPONSOR SIDEBAR --- */}
        {/* <aside className="hidden xl:flex flex-col w-32 fixed left-4 top-40 overflow-hidden h-screen pointer-events-none z-20">
          <div className="flex flex-col space-y-2 animate-scrollUp">
            {logos.map((logo, i) => (
              <div
                key={i}
                className="h-64 bg-neutral-higher border border-white/5 flex items-center justify-center rotate-90 origin-center whitespace-nowrap text-[10px] font-black uppercase text-neutral-high tracking-[0.3em]"
              >
                {logo}
              </div>
            ))}
          </div>
        </aside> */}

        {/* --- VIDEO BACKGROUND LAYER --- */}
        <div className="fixed inset-0 w-full h-full overflow-hidden z-0">
          <video
            autoPlay
            loop
            muted
            playsInline
            className="w-full h-full object-cover opacity-40 animate-fade-in"
            preload="auto"
          >
            {/* <source src="/videos/hero-bg.webm" type="video/webm" /> */}
            <source src="/videos/0519.mp4" type="video/mp4" />
            Your browser does not support the video tag.
          </video>
          
          {/* แผ่นกรองสี (Overlay) */}
          <div className="absolute inset-0 bg-gradient-to-b from-neutral-highest/20 via-neutral-highest/60 to-neutral-highest z-10"></div>
        </div>

        <main className="container mx-auto pt-20 pb-8 px-4 lg:px-0 max-w-7xl relative z-10">
        <div className="text-center my-12 md:my-16">
          <img src={favclubs} alt="EAFC THAILAND CLUB" className="w-24 md:w-32 mx-auto mb-6 drop-shadow-2xl animate-fade-in" />
          <h1 className="text-4xl md:text-6xl font-black tracking-wider uppercase drop-shadow-lg">
            EAFC THAILAND CLUB
          </h1>
          <p className="text-neutral-400 mt-4 text-sm md:text-base uppercase tracking-wide truncate">
            Match management elevates every match in Proclub mode on PS5, Xbox and PC.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <button 
              onClick={() => navigate('/register')}
              className="bg-white text-black font-bold px-6 py-2.5 rounded border border-white hover:bg-transparent hover:text-white transition duration-300 text-sm uppercase"
            >
              Register
            </button>
            <button 
              onClick={() => navigate('/transfers')}
              className="bg-transparent text-white font-bold px-6 py-2.5 rounded border border-white hover:bg-white hover:text-black transition duration-300 text-sm uppercase"
            >
              Transfers
            </button>
            <button 
              onClick={() => navigate('/clubs')}
              className="bg-transparent text-white font-bold px-6 py-2.5 rounded border border-white hover:bg-white hover:text-black transition duration-300 text-sm uppercase"
            >
              League/Team
            </button>
          </div>

          <div className="mt-12 flex flex-col items-center justify-center gap-6 md:gap-10">
            <div className="flex flex-col sm:flex-row gap-8 sm:gap-16 text-center">
              <div>
                <h2 className="text-4xl md:text-5xl font-black text-red-600 tracking-tight drop-shadow">
                  {loadingTable ? "..." : <CountUpNumber endValue={globalStats.players} />} <span className="text-lg font-bold text-white ml-1">PLAYERS</span>
                </h2>
              </div>

              <div className="hidden sm:block w-[1px] bg-neutral-700 h-12 my-auto"></div>

              <div>
                <h2 className="text-4xl md:text-5xl font-black text-red-600 tracking-tight drop-shadow">
                  {loadingTable ? "..." : <CountUpNumber endValue={globalStats.teams} />} <span className="text-lg font-bold text-white ml-1">TEAMS</span>
                </h2>
              </div>
            </div>
          </div>
        </div>
          <div className="space-y-16">
            {/* SECTION: Matches & Table */}
            <div className="flex flex-col lg:flex-row gap-8">
              {/* Left Column: Matches Results */}
              <div className="lg:w-[70%] space-y-4">
                <div className="flex justify-between items-end border-b-2 border-white pb-2">
                  <h3 className="text-2xl font-black uppercase">Results</h3>
                  <Link 
                    to="/matches" 
                    className="text-xs font-bold text-red-600 uppercase hover:underline cursor-pointer"
                  >
                    View all results
                  </Link>
                </div>
                
                <div className="grid gap-3 max-h-[400px] overflow-y-auto pr-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                  {loadingMatches ? (
                    <div className="text-center py-10 text-xs text-neutral-high uppercase animate-pulse">Loading...</div>
                  ) : recentResults.length > 0 ? (
                    recentResults.map((r) => (
                      <div
                        key={r.id}
                        onClick={() => navigate(`/match-report/${r.id}`)}
                        className="bg-neutral-higher p-4 rounded-none shadow-xl border-l-8 border-green-500 flex items-center justify-between transition hover:translate-x-1 border border-green/20 cursor-pointer"
                      >
                        <div className="text-center w-20 border-r border-white/10 pr-4">
                          <p className="text-sm font-bold text-green-500 uppercase">FT</p>
                          <p className="text-sm font-black text-white">{r.displayDate}</p>
                        </div>

                        <div className="flex-1 flex items-center justify-center space-x-2 md:space-x-6 px-4">
                          {/* (Home) */}
                          <div className="flex items-center space-x-3 flex-1 justify-end">
                            <span className="font-black uppercase text-[12px] text-right hidden sm:block text-white">
                              {clubsMap[r.homeTeamId]?.nameEn || r.homeTeamName}
                            </span>
                            <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center p-1">
                              <img src={clubsMap[r.homeTeamId]?.logoUrl || r.homeLogo} alt="" className="w-full h-full object-contain" />
                            </div>
                          </div>

                          {/* Score */}
                          <div className="flex items-center space-x-1 bg-white text-black px-3 py-1 rounded-sm font-black text-sm min-w-[60px] justify-center">
                            <span>{r.homeScore}</span>
                            <span className="text-red-600">-</span>
                            <span>{r.awayScore}</span>
                          </div>

                          {/* (Away) */}
                          <div className="flex items-center space-x-3 flex-1 justify-start">
                            <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center p-1">
                              <img src={clubsMap[r.awayTeamId]?.logoUrl || r.awayLogo} alt="" className="w-full h-full object-contain" />
                            </div>
                            <span className="font-black uppercase text-[12px] text-left hidden sm:block text-white">
                              {clubsMap[r.awayTeamId]?.nameEn || r.awayTeamName}
                            </span>
                          </div>
                        </div>

                        <div className="text-[9px] font-bold text-neutral-high uppercase w-16 text-right">
                          Matchday {r.round}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-10 border border-dashed border-white/10">
                      <p className="text-[10px] font-black uppercase text-neutral-high">No Results Found</p>
                    </div>
                  )}
                </div>

                {/* Match Schedule */}
                <div className="flex justify-between items-end border-b-2 border-white pb-2 mt-8">
                  <h3 className="text-2xl font-black uppercase">Match Schedule</h3>
                  <Link 
                    to="/matches" 
                    className="text-xs font-bold text-red-600 uppercase hover:underline cursor-pointer"
                  >
                    View all matches
                  </Link>
                </div>
            
                <div className="grid gap-3 max-h-[400px] overflow-y-auto pr-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                  {loadingMatches ? (
                    <div className="text-center py-10 text-xs text-neutral-high uppercase animate-pulse">Loading...</div>
                  ) : scheduledMatches.length > 0 ? (
                    scheduledMatches.map((m) => (
                      <div
                        key={m.id}
                        onClick={() => navigate(`/match-report/${m.id}`)}
                        className="bg-neutral-higher p-4 rounded-none shadow-xl border-l-8 border-red-600 flex items-center justify-between transition hover:translate-x-1 border border-red cursor-pointer"
                      >
                        <div className="text-center w-20 border-r border-white/10 pr-4">
                          <p className="text-sm font-black text-red-600 uppercase">{m.displayDate}</p>
                          <p className="text-sm font-black text-white">{m.displayTime}</p>
                        </div>
                        
                        <div className="flex-1 flex items-center justify-center space-x-2 md:space-x-6 px-4">
                          {/* Home */}
                          <div className="flex items-center space-x-3 flex-1 justify-end">
                            <span className="font-black uppercase text-[12px] text-white hidden sm:block">
                              {clubsMap[m.homeTeamId]?.nameEn || m.homeTeamName}
                            </span>
                            <div className="w-12 h-12 flex items-center justify-center p-1">
                              <img src={clubsMap[m.homeTeamId]?.logoUrl || m.homeLogo} alt="" className="w-full h-full object-contain" />
                            </div>
                          </div>

                          <div className="text-[10px] font-black text-neutral-high px-2">VS</div>

                          {/* Away */}
                          <div className="flex items-center space-x-3 flex-1 justify-start">
                            <div className="w-12 h-12 flex items-center justify-center p-1">
                              <img src={clubsMap[m.awayTeamId]?.logoUrl || m.awayLogo} alt="" className="w-full h-full object-contain" />
                            </div>
                            <span className="font-black uppercase text-[12px] text-white hidden sm:block">
                              {clubsMap[m.awayTeamId]?.nameEn || m.awayTeamName}
                            </span>
                          </div>
                        </div>

                        <div className="text-[9px] font-bold text-neutral-high uppercase w-16 text-right">
                          Matchday {m.round}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-10 border border-dashed border-white/10">
                      <p className="text-[10px] font-black uppercase text-neutral-high">No Upcoming Matches</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: LEAGUE TABLE */}
              <div className="lg:w-[30%] space-y-4">
              <div className="border-b-2 border-white pb-2">
                <h3 className="text-2xl font-black uppercase">League Table</h3>
              </div>
              
              <div className="bg-neutral-higher shadow-2xl overflow-hidden border border-white/5">
                {loadingTable ? (
                  <div className="p-10 text-center animate-pulse text-xs font-bold uppercase text-neutral-high">
                    Updating Table...
                  </div>
                ) : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-white/5 text-neutral-high font-bold uppercase border-b border-white/10">
                      <tr>
                        <th className="px-3 py-2">Pos</th>
                        <th className="px-2 py-2">Club</th>
                        <th className="px-2 py-2 text-center">Pld</th>
                        <th className="px-2 py-2 text-white text-center">Pts</th>
                        <th className="px-2 py-2 text-center">W-D-L</th>
                      </tr>
                    </thead>
                    <tbody className="font-bold uppercase text-white">
                      {standings.map((club, i) => {
                        const pos = i + 1;
                        return (
                          <tr 
                            key={club.id} 
                            onClick={() => navigate(`/clubs/${club.id}`)}
                            className={`border-b border-white/5 hover:bg-white/5 transition cursor-pointer ${pos === 2 ? "border-b-2 border-b-[#102de6]" : ""} ${pos === 3 ? "border-b-2 border-b-[#ff6900]" : ""}`}
                          >
                            <td className="px-3 py-3">
                              <span className={`w-5 h-5 flex items-center justify-center text-[9px] text-white ${pos <= 2 ? "bg-[#102de6]" : pos <= 3 ? "bg-[#ff6900]" : "bg-neutral-high/20"}`}>
                                {pos}
                              </span>
                            </td>
                            <td className="px-2 py-3 flex items-center space-x-2">
                              {club.logo ? (
                                <img src={club.logo} alt={club.nameEn} className="w-5 h-5 object-contain" />
                              ) : (
                                <div className="w-4 h-4 bg-neutral-highest border border-white/10 rounded-full"></div>
                              )}
                              <span className="truncate text-[12px] w-24 font-black">
                                {club.nameEn || club.name || `TEAM ${pos}`}
                              </span>
                            </td>
                            <td className="px-2 py-3 text-[12px] text-neutral-high text-center">
                              {club.played || 0}
                            </td>
                            <td className="px-2 py-3 text-[12px] font-black text-white-600 text-center">
                              {club.points || 0}
                            </td>
                            <td className="px-2 py-3 text-[12px] text-neutral-high text-center">
                              {`${club.won || 0}-${club.drawn || 0}-${club.lost || 0}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                
                <div className="p-3 bg-white/5 flex space-x-4 text-[10px] font-bold uppercase">
                  <div className="flex items-center text-neutral-high"><div className="w-2 h-2 bg-[#102de6] mr-1 rounded-full"></div> AACL</div>
                  <div className="flex items-center text-neutral-high"><div className="w-2 h-2 bg-[#ff6900] mr-1 rounded-full"></div> AAEL</div>
                </div>
              </div>
            </div>
            </div>

            {/* SECTION 2: STATS LEADERS */}
            <section className="space-y-8">
              <div className="border-b-4 border-white pb-2 flex justify-between items-end">
                <h3 className="text-2xl font-black uppercase tracking-tighter">Leaders Stats</h3>
                <span className="text-xs font-bold text-neutral-high uppercase">
                  {currentLeague ? `${currentLeague.name} ` : ''}{currentSeason ? `Season ${currentSeason.year}` : 'Loading...'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {statsCategories.map((cat) => {
                  const players = topStats[cat.key] || [];
                  const topPlayer = players[0];
                  const others = players.slice(1, 5);

                  if (!topPlayer) return null;

                  return (
                    <div key={cat.label} className="flex flex-col">
                      <h4 className="bg-white text-black text-center py-1 text-xl font-black uppercase tracking-widest mb-2">
                        {cat.label}
                      </h4>

                      {/* RANK #1 PLAYER CARD */}
                      <div className="relative bg-neutral-higher rounded-none p-5 text-white shadow-2xl overflow-hidden border-b-4 border-red-600 mb-4 group cursor-pointer border border-white/5">
                        {/* <div className="absolute top-[-10%] right-[-10%] text-8xl font-black text-white opacity-5 group-hover:opacity-10 transition-opacity">#1</div> */}
                        <div className="relative z-10 flex space-x-4">
                          <div className="w-24 h-32 bg-neutral-highest border-2 border-red-600 rounded-none flex-shrink-0 flex flex-col items-center justify-center relative overflow-hidden">
                            <img src={topPlayer.photo || defaultPortrait} className="w-full h-full object-cover" alt={topPlayer.name} />
                          </div>
                          <div className="flex flex-col justify-between py-1 min-w-0">
                              <div className="text-5xl font-black text-white">{topPlayer[cat.key]} <span className="text-[10px] text-neutral-high uppercase tracking-widest">{cat.label}</span></div>
                            <div>
                              <h4 className="text-[24px] font-black leading-none mt-1 truncate">{topPlayer.name}</h4>
                            </div>
                            <div className="flex items-center space-x-2">
                              {(clubsMap[topPlayer.teamId]?.logoUrl || topPlayer.teamLogo) && (
                                <img src={clubsMap[topPlayer.teamId]?.logoUrl || topPlayer.teamLogo} className="w-7 h-7 object-contain" alt="team" />
                              )}
                              <div className="text-[12px] font-bold text-neutral-high uppercase truncate">
                                {clubsMap[topPlayer.teamId]?.nameEn || topPlayer.teamName || "Unknown Team"}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* RANK 2-5 LIST */}
                      <div className="bg-neutral-higher p-4 shadow-xl space-y-2 border border-white/5">
                        {others.map((p, index) => (
                          <div key={p.id} className="flex justify-between items-center text-[11px] border-b border-white/5 pb-2 hover:bg-white/5 px-1 transition">
                            <div className="flex items-center space-x-3 font-bold min-w-0">
                              <span className="text-red-600 w-3">#{index + 2}</span>
                              <span className="text-white uppercase truncate">{p.name}</span>
                            </div>
                            <span className="font-black text-white text-sm pl-2">{p[cat.key]}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </main>

        {/* --- RIGHT SPONSOR SIDEBAR --- */}
        {/* <aside className="hidden xl:flex flex-col w-32 fixed right-4 top-40 overflow-hidden h-screen pointer-events-none z-20">
          <div className="flex flex-col space-y-2 animate-scrollUp">
            {logos.map((logo, i) => (
              <div
                key={i}
                className="h-64 bg-neutral-higher border border-white/5 flex items-center justify-center -rotate-90 origin-center whitespace-nowrap text-[10px] font-black uppercase text-neutral-high tracking-[0.3em]"
              >
                {logo}
              </div>
            ))}
          </div>
        </aside> */}
      </> {/* Changed from div to fragment */}
    </div>
);
}

// --- Main App Component ---
function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);
      if (firebaseUser) {
        // ดึงข้อมูลเสริมจาก Firestore
        const docRef = doc(db, "players", firebaseUser.uid);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          const userData = docSnap.data();
          // รวมข้อมูล Auth และ Firestore เข้าด้วยกัน
          // console.log("User Data from Firestore:", userData);
          setUser({ ...firebaseUser, ...userData });
        } else {
          setUser(firebaseUser);
        }
      } else {
        setUser(null);
      }
      setLoading(false); // สำคัญมาก: ต้องปิด loading เพื่อให้หน้าเว็บแสดงผล
    });

    return () => unsubscribe();
  }, []);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center font-black uppercase text-2xl animate-pulse text-red-600">
      EAFC CLUB THAILAND...
    </div>
  );

  return (
    <Router>
      <div className="min-h-screen bg-neutral-highest font-sans text-gray-900 overflow-x-hidden">
        <Navbar user={user} />
        {/* <Navbar user={user} view={view} setView={setView} /> */}
        <main className="container mx-auto py-8 px-4 lg:px-0 max-w-7xl">
          <Routes>
            <Route path="/" element={user && (!user.psnID && !user.eagameID) ? <Navigate to="/profile" replace /> : <Home results={getRecentResults()} matches={getNextMatches()} />} />
            <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
            <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
            <Route path='/matches' element={<Matches />} />
            <Route path="/match-report/:matchId" element={<MatchReport />} />
            <Route path="/clubs" element={<Clubs />} />
            <Route path="/club-creates" element={<ClubCreates />} />
            <Route path="/clubs/:id" element={<ClubDetails />} />
            <Route path="/clubs/:id/manage" element={<CaptainDashboard />} />
            <Route path="/standings" element={<Standings />} />
            <Route path="/players" element={<Players />} />
            <Route path="/statistics" element={<Statistics />} />        
            <Route path="/transfers" element={<Transfers />} />
            <Route path="/profile" element={user ? <Profile /> : <Navigate to="/" />} />
            <Route path="/profile/:id" element={<Profile />} />
            <Route path="/admin/approve" element={user?.role === 'system_admin' ? (<AdminDashboard />) : (<Navigate to="/" replace />)} />
            <Route path="/admin/leagues" element={<LeagueManagement />} />
            <Route path="/admin/seasons" element={<SeasonManagement />} />
          </Routes>
        </main>

        {/* --- PARTNERS SECTION --- */}
        <div className="py-10 border-t border-gray-200 text-center relative z-10">
          <h4 className="text-[10px] font-black text-neutral-200 uppercase tracking-[0.4em] mb-6">
            OFFICIAL PARTNERS OF THE EAFC CLUB Thailand
          </h4>
          <div className="flex flex-wrap justify-center gap-6 sm:gap-12 opacity-40 grayscale hover:opacity-100 hover:grayscale-0 transition-all duration-500">
            <div className="w-24 h-12 bg-neutral-800 rounded border border-neutral-700 flex items-center justify-center font-bold text-neutral-200 text-xs tracking-wider shadow-inner">
              LOGO 1
            </div>
            <div className="w-24 h-12 bg-neutral-800 rounded border border-neutral-700 flex items-center justify-center font-bold text-neutral-200 text-xs tracking-wider shadow-inner">
              LOGO 2
            </div>
            <div className="w-24 h-12 bg-neutral-800 rounded border border-neutral-700 flex items-center justify-center font-bold text-neutral-200 text-xs tracking-wider shadow-inner">
              LOGO 3
            </div>
            <div className="w-24 h-12 bg-neutral-800 rounded border border-neutral-700 flex items-center justify-center font-bold text-neutral-200 text-xs tracking-wider shadow-inner">
              LOGO 4
            </div>
          </div>
        </div>

        <footer className="py-10 text-center text-neutral-200 text-[10px] font-bold uppercase tracking-[0.2em] border-t relative z-10">
          © 2026 EAFC CLUB THAILAND - Pro Clubs Community
        </footer>
      </div>
    </Router>
  );
}

export default App;