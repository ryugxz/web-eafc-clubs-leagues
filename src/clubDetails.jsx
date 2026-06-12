import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { auth, db } from './firebase';
import { doc, getDoc, setDoc, collection, query, where, getDocs, orderBy, updateDoc, arrayRemove, runTransaction } from 'firebase/firestore';
import { Twitter, Facebook, Instagram, Youtube, MapPin, Hash as TikTok, Loader2, Settings, UserPlus, LogOut } from 'lucide-react';
import defaultPortrait from './images/player-portrait-stats.png';
import Swal from 'sweetalert2';

import countries from 'world-countries';

function ClubDetails() {
  const { id } = useParams(); // ใช้ ID นี้ในการดึงข้อมูลสโมสรจาก API หรือฐานข้อมูล
  const [club, setClub] = useState(null);
  const navigate = useNavigate(); // เรียกใช้งาน navigate
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [requestStatus, setRequestStatus] = useState(null);
  const [members, setMembers] = useState([]);
  const [standings, setStandings] = useState([]);
  const [clubResults, setClubResults] = useState([]);
  const [clubFixtures, setClubFixtures] = useState([]);
  const [topPerformers, setTopPerformers] = useState({ topScorer: null, topAssist: null, mostCleanSheets: null });
  const [clubStats, setClubStats] = useState({ goals: 0, conceded: 0, cleanSheets: 0, passes: 0, tackles: 0, yellow: 0, red: 0, fouls: 0, saves: 0 });
  
  useEffect(() => {
    const checkExistingRequest = async () => {
      if (auth.currentUser && id) {
        const requestRef = doc(db, "memberships", `${id}_${auth.currentUser.uid}`);
        const snap = await getDoc(requestRef);
        if (snap.exists()) {
          setRequestStatus(snap.data().status);
        }
      }
    };
    checkExistingRequest();
  }, [id, auth.currentUser]);

  useEffect(() => {
    const fetchClubData = async () => {
      setLoading(true);
      try {
        const docRef = doc(db, "clubs", id);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();
          setClub({
            id: docSnap.id, // เก็บ ID ไว้ด้วย
            ...data,
            name: data.nameEn || "Unknown Club",
            stadium: data.stadium || "No Stadium Info",
            logo: data.logoUrl || "https://via.placeholder.com/150",
            colors: {
              primary: data.primaryColor || "#dc2626",
              secondary: data.secondaryColor || "#ffffff",
            }
          });

          const currentUser = auth.currentUser;
          if (currentUser && data.ownerId === currentUser.uid) {
            setIsOwner(true);
          }

        }
      } catch (error) {
        console.error("Error fetching club:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchClubData();
  }, [id]);

  const handleJoinRequest = async () => {
    if (!auth.currentUser) {
      Swal.fire({
        text: "Please login first!",
        icon: 'info',
        background: '#262624',
        color: '#fff'
      });
      return;
    }

    if (isOwner) {
      Swal.fire({
        text: "You are the owner of this club!",
        icon: 'info',
        background: '#262624',
        color: '#fff'
      });
      return;
    }

    const confirm = await Swal.fire({
      title: 'Join Club?',
      text: "Do you want to send a join request to this club?",
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: club.colors.primary,
      cancelButtonColor: '#161616',
      confirmButtonText: 'Send Request',
      background: '#262624',
      color: '#fff'
    });

    if (!confirm.isConfirmed) return;

    try {
      const playerDoc = await getDoc(doc(db, "players", auth.currentUser.uid));
      const playerData = playerDoc.exists() ? playerDoc.data() : {};

      const requestRef = doc(db, "memberships", `${id}_${auth.currentUser.uid}`);
      
      await setDoc(requestRef, {
        clubId: id,
        clubName: club.name,
        userId: auth.currentUser.uid,
        // ดึง PSN ID หรือ EA ID (ถ้าไม่มีค่อยใช้ Anonymous)
        userName: playerData.psnID || playerData.eagameID || "Anonymous Player",
        // ใช้ field profilePicture
        userPhoto: playerData.profilePicture || "", 
        status: 'pending',
        requestedAt: new Date()
      });

      setRequestStatus('pending');
      Swal.fire({
        icon: 'success',
        title: 'Sent!',
        text: 'Request sent successfully!',
        background: '#262624',
        color: '#fff',
        confirmButtonColor: club.colors.primary
      });
    } catch (error) {
      console.error("Error sending request:", error);
      Swal.fire({ icon: 'error', title: 'Oops...', text: 'Failed to send request.', background: '#262624', color: '#fff' });
    }
  };

  const handleLeaveClub = async () => {
    if (!auth.currentUser) return;
    if (isOwner) {
      Swal.fire({
        icon: 'error',
        title: 'Denied',
        text: "กัปตันทีมไม่สามารถลาออกได้โดยตรง กรุณาโอนสิทธิ์เจ้าของทีมก่อน",
        background: '#262624',
        color: '#fff'
      });
      return;
    }
    
    const confirm = await Swal.fire({
      title: 'Leave Club?',
      text: "คุณต้องการลาออกจากสโมสรใช่หรือไม่? ข้อมูลสถิติจะยังคงอยู่แต่สถานะสมาชิกจะสิ้นสุดลง",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#161616',
      background: '#262624',
      color: '#fff'
    });

    if (!confirm.isConfirmed) return;

    setLoading(true);
    try {
      const userId = auth.currentUser.uid;
      const membershipDocId = `${id}_${userId}`; // สร้าง ID ให้ตรงกับตอนสร้าง

      await runTransaction(db, async (transaction) => {
        const clubRef = doc(db, "clubs", id);
        const playerRef = doc(db, "players", userId);
        const membershipRef = doc(db, "memberships", membershipDocId);

        // ลบออกจากสโมสร
        transaction.update(clubRef, {
          members: arrayRemove(userId),
          viceCaptains: arrayRemove(userId)
        });

        // ล้างข้อมูลที่ตัวนักเตะ
        transaction.update(playerRef, {
          clubId: null,
          clubRole: 'member'
        });

        // อัปเดตสถานะการเป็นสมาชิก (จุดที่ติด Rules)
        transaction.update(membershipRef, { 
          status: 'left', 
          leftAt: new Date() 
        });
      });

      await Swal.fire({ icon: 'success', title: 'Left Club', text: 'ออกจากสโมสรเรียบร้อยแล้ว', background: '#262624', color: '#fff' });
      window.location.reload();
    } catch (e) {
      console.error(e);
      Swal.fire({ icon: 'error', title: 'Error', text: 'เกิดข้อผิดพลาดในการลาออก', background: '#262624', color: '#fff' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fetchClubAndMembers = async () => {
      setLoading(true);
      try {
        const docRef = doc(db, "clubs", id);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();
          setClub({
            id: docSnap.id,
            ...data,
            name: data.nameEn || "Unknown Club",
            stadium: data.stadium || "No Stadium Info",
            logo: data.logoUrl || "https://via.placeholder.com/150",
            colors: {
              primary: data.primaryColor || "#dc2626",
              secondary: data.secondaryColor || "#ffffff",
            }
          });

          if (auth.currentUser && data.ownerId === auth.currentUser.uid) {
            setIsOwner(true);
          }

          if (data.members && data.members.length > 0) {
            const memberPromises = data.members.map(async (uid) => {
              const pDoc = await getDoc(doc(db, "players", uid));
              if (pDoc.exists()) {
                const pData = pDoc.data();
                return {
                  uid,
                  name: pData.psnID || pData.eagameID || "Unknown",
                  photo: pData.profilePicture || defaultPortrait,
                  position: pData.position || "Unknown",
                  number: pData.shirtNumber || "-", 
                  nationality: pData.nationality || "Thailand",
                };
              }
              return null;
            });
            const memberData = await Promise.all(memberPromises);
            setMembers(memberData.filter(m => m !== null));
          }
        }
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchClubAndMembers();
  }, [id]);

  // --- Fetch Season Data (Standings, Matches, Stats) ---
  useEffect(() => {
    if (!club || !club.seasonId) return;

    const fetchSeasonData = async () => {
      try {
        // 1. Fetch Clubs in Season (For Standings)
        const clubsQ = query(collection(db, "clubs"), where("seasonId", "==", club.seasonId));
        const clubsSnap = await getDocs(clubsQ);
        const clubsMap = {};
        clubsSnap.docs.forEach(d => {
          const data = d.data();
          clubsMap[d.id] = {
            id: d.id,
            name: data.nameEn,
            logo: data.logoUrl,
            pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0,
            form: [],
            results: []
          };
        });

        // 2. Fetch Matches in Season
        const matchesQ = query(collection(db, "matches"), where("seasonId", "==", club.seasonId), orderBy("matchDate", "asc"));
        const matchesSnap = await getDocs(matchesQ);
        const allMatches = matchesSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        // Fetch all players for this club to get latest identity info
        const playersSnap = await getDocs(query(collection(db, "players"), where("clubId", "==", id)));
        const clubPlayersMap = {};
        playersSnap.docs.forEach(d => {
          const data = d.data();
          clubPlayersMap[d.id] = { name: data.psnID || data.eagameID || "Unknown", photo: data.profilePicture };
        });

        const myResults = [];
        const myFixtures = [];
        const playerStats = {}; 
        const totalStats = { goals: 0, conceded: 0, cleanSheets: 0, passes: 0, tackles: 0, yellow: 0, red: 0, fouls: 0, saves: 0 };

        allMatches.forEach(match => {
          const isFinished = match.status === 'finished' || match.updatedAt;
          const hId = match.homeTeamId;
          const aId = match.awayTeamId;
          const homeTeam = clubsMap[hId];
          const awayTeam = clubsMap[aId];

          // Calculate Standings
          if (homeTeam && awayTeam && isFinished) {
             const hScore = parseInt(match.homeScore) || 0;
             const aScore = parseInt(match.awayScore) || 0;

             homeTeam.pl++; awayTeam.pl++;
             homeTeam.gf += hScore; awayTeam.gf += aScore;
             homeTeam.ga += aScore; awayTeam.ga += hScore;
             homeTeam.gd = homeTeam.gf - homeTeam.ga;
             awayTeam.gd = awayTeam.gf - awayTeam.ga;

             if (hScore > aScore) {
               homeTeam.w++; homeTeam.pts += 3; homeTeam.results.push('W');
               awayTeam.l++; awayTeam.results.push('L');
             } else if (hScore < aScore) {
               awayTeam.w++; awayTeam.pts += 3; awayTeam.results.push('W');
               homeTeam.l++; homeTeam.results.push('L');
             } else {
               homeTeam.d++; homeTeam.pts += 1; homeTeam.results.push('D');
               awayTeam.d++; awayTeam.pts += 1; awayTeam.results.push('D');
             }
          }

          // Club Specific Data
          const isMyMatch = hId === club.id || aId === club.id;
          if (isMyMatch) {
            const matchDate = match.matchDate ? new Date(match.matchDate.seconds * 1000) : new Date();
            const matchData = {
              ...match,
              date: matchDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
              time: matchDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
              teamA: match.homeTeamName,
              teamB: match.awayTeamName,
              scoreA: match.homeScore,
              scoreB: match.awayScore,
              type: match.round ? `Matchday ${match.round}` : "League"
            };

            if (isFinished) {
              myResults.push(matchData);

              // Aggregate Team Stats
              const isHome = hId === club.id;
              const teamStats = isHome ? match.matchStats?.home : match.matchStats?.away;
              const hScore = parseInt(match.homeScore) || 0;
              const aScore = parseInt(match.awayScore) || 0;

              totalStats.goals += isHome ? hScore : aScore;
              totalStats.conceded += isHome ? aScore : hScore;
              if ((isHome && aScore === 0) || (!isHome && hScore === 0)) totalStats.cleanSheets++;
              
              if (teamStats) {
                totalStats.passes += (parseInt(teamStats.passes) || 0);
                totalStats.tackles += (parseInt(teamStats.tackles) || 0);
                totalStats.yellow += (parseInt(teamStats.yellowCards) || 0);
                totalStats.red += (parseInt(teamStats.redCards) || 0);
                totalStats.fouls += (parseInt(teamStats.fouls) || 0);
                totalStats.saves += (parseInt(teamStats.saves) || 0);
              }

              // Player Stats for Top Performance
              const lineup = isHome ? match.homeLineup : match.awayLineup;
              if (lineup) {
                lineup.forEach(p => {
                  if (!playerStats[p.playerId]) {
                    playerStats[p.playerId] = { 
                      id: p.playerId, 
                      name: clubPlayersMap[p.playerId]?.name || p.name, 
                      photo: clubPlayersMap[p.playerId]?.photo || p.photo || defaultPortrait, 
                      goals: 0, assists: 0, cleanSheets: 0 
                    };
                  }
                  playerStats[p.playerId].goals += parseInt(p.stats.goals) || 0;
                  playerStats[p.playerId].assists += parseInt(p.stats.assists) || 0;
                  playerStats[p.playerId].cleanSheets += parseInt(p.stats.cleanSheet) || 0;
                });
              }
            } else {
              myFixtures.push(matchData);
            }
          }
        });

        const standingsArray = Object.values(clubsMap).map(c => ({ ...c, team: c.name, form: c.results.slice(-5) }))
                                .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
        standingsArray.forEach((c, i) => c.pos = i + 1);

        setStandings(standingsArray);
        setClubResults(myResults.reverse());
        setClubFixtures(myFixtures);
        setClubStats(totalStats);

        const pArr = Object.values(playerStats);
        setTopPerformers({
          topScorer: [...pArr].sort((a, b) => b.goals - a.goals)[0],
          topAssist: [...pArr].sort((a, b) => b.assists - a.assists)[0],
          mostCleanSheets: [...pArr].sort((a, b) => b.cleanSheets - a.cleanSheets)[0]
        });

      } catch (e) { console.error(e); }
    };
    fetchSeasonData();
  }, [club]);

  // --- เตรียมข้อมูลประเทศ ---
  const countryOptions = useMemo(() => 
    countries.map(c => ({
      value: c.name.common,
      label: `${c.name.common}`,
      flag: c.flag,
      code: c.cca2.toLowerCase()
    })).sort((a, b) => a.value.localeCompare(b.value))
  , []);

  // ฟังก์ชันสำหรับเรนเดอร์รายชื่อนักเตะในแต่ละตำแหน่ง
  const renderSquadSectionOnPitch = (title, posTag, accentColor) => {
  const filteredPlayers = members.filter(m => {
    if (posTag === "GK") return m.position === "GK";
    if (posTag === "DF") return ["DF", "CB", "LB", "RB", "LWB", "RWB"].includes(m.position);
    if (posTag === "MF") return ["MF", "CM", "CDM", "CAM", "LM", "RM"].includes(m.position);
    if (posTag === "FW") return ["FW", "ST", "LW", "RW", "CF"].includes(m.position);
    return false;
  });

  if (filteredPlayers.length === 0) return null;

  return (
    <div className="mb-10">
      <div className="flex justify-center mb-6">
        <div className="bg-black/80 backdrop-blur-sm px-4 py-1 border-b-2 border-white/20 shadow-lg">
          <h3 className="text-white font-[1000] uppercase tracking-[0.2em] text-sm">
            {title} <span className="text-gray-400 ml-1">({filteredPlayers.length})</span>
          </h3>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-x-4 gap-y-10 md:gap-x-6">
        {filteredPlayers.map((player) => {
          const isCaptain = player.uid === club.ownerId;
          const isViceCaptain = club.viceCaptains?.includes(player.uid);
          const countryCode = countryOptions.find(o => o.value === player.nationality)?.code || "th";

            return (
              <div 
                key={player.uid} 
                onClick={() => navigate(`/profile/${player.uid}`)}
                className="group relative w-24 md:w-28 transition-all duration-300 hover:scale-110 z-10 hover:z-20 cursor-pointer"
              >
                
                {/* Captain Aura */}
                {isCaptain && (
                  <div className="absolute -inset-2 pointer-events-none"></div>
                )}

                {/* Captain Badge */}
                {isCaptain && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-50">
                    <div className="bg-gradient-to-b from-yellow-300 to-yellow-600 text-white font-[1000] text-[12px] w-7 h-7 flex items-center justify-center rounded-full border-2 border-black shadow-[0_4px_10px_rgba(0,0,0,0.5)]">
                      C
                    </div>
                  </div>
                )}

                {/* Vice Captain Badge */}
                {!isCaptain && isViceCaptain && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-50">
                    <div className="bg-gradient-to-b from-gray-300 to-gray-500 text-white font-[1000] text-[10px] w-6 h-6 flex items-center justify-center rounded-full border-2 border-black shadow-lg">
                      VC
                    </div>
                  </div>
                )}

                {/* Card Body */}
                <div 
                  className={`relative aspect-[1/1.4] overflow-hidden shadow-2xl transition-all duration-500 bg-[#0c0d0e]`}
                  style={{ 
                    clipPath: 'polygon(0% 0%, 100% 0%, 100% 88%, 50% 100%, 0% 88%)',
                  }}
                >
                  {/* Pattern Overlay */}
                  {/* {isCaptain && (
                    <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-20 pointer-events-none"></div>
                  )} */}

                  {/* Player Portrait */}
                  <img 
                    src={player.photo} 
                    className={`w-full h-full object-cover object-top transition-all duration-700 group-hover:scale-110 ${isCaptain ? 'brightness-110' : 'brightness-90 group-hover:brightness-105'}`}
                    alt={player.name} 
                  />

                  {/* Stats Overlay */}
                  <div className="absolute top-2.5 inset-x-2.5 flex justify-between items-center z-10">
                    <div className={`text-xl font-[1000] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${isCaptain ? 'text-yellow-400' : 'text-white'}`}>
                      {player.number}
                    </div>
                    <img 
                      src={`https://flagcdn.com/w80/${countryCode}.png`}
                      className="w-6 border border-black/20 shadow-sm" 
                      alt="flag" 
                    />
                  </div>

                  {/* Info & Glow Gradient */}
                  <div className={`absolute bottom-0 w-full pt-12 pb-6 bg-gradient-to-t ${isCaptain ? 'from-yellow-900/40 via-black/90' : 'from-black/95 via-black/60'} to-transparent z-10`}>
                    <div className="text-center">
                      <p className={`text-[10px] md:text-[11px] font-black uppercase tracking-tighter mb-0.5 ${isCaptain ? 'text-yellow-400' : 'text-gray-400'}`}>
                        {player.position}
                      </p>
                      <p className="text-[11px] md:text-[13px] font-[1000] text-white uppercase truncate px-2 drop-shadow-md">
                        {player.name}
                      </p>
                    </div>
                  </div>

                  {/* Position Marker */}
                  <div className={`absolute bottom-0 left-0 right-0 h-[5%] z-20 
                    ${isCaptain ? 'bg-yellow-400/90' : accentColor}
                  `}
                    style={{ clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 50% 100%, 0% 100%)' }}
                  >
                    {/* แสงเงาในตัว Marker */}
                    <div className="absolute inset-0 bg-white/10 opacity-50"></div>
                  </div>

                  {/* Hover Shine */}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 z-30"></div>
                </div>

                {/* Floor Reflection */}
                {/* <div className="w-12 h-1.5 bg-black/40 blur-md mx-auto mt-2 rounded-full shadow-2xl"></div> */}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const getZoneColor = (pos) => {
    if (pos <= 2) return { borderColor: '#102de6' }; 
    if (pos === 3) return { borderColor: '#ff6900' }; 
    if (pos >= 14) return { borderColor: '#dc2626' }; 
    return { borderColor: 'transparent' };
  };

  const myClubIndex = standings.findIndex(s => s.id === club.id);
  const filteredStandings = standings.filter((_, index) => {
    if (myClubIndex === -1) return true;
    return index >= myClubIndex - 2 && index <= myClubIndex + 3;
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-red-600" size={48} />
      </div>
    );
  }

  return (
  <div className="min-h-screen bg-neutral-highest font-sans pb-20 text-white">
    {/* HEADER SECTION */}
    <div className="relative w-full h-64 md:h-80 bg-neutral-higher overflow-hidden flex items-center justify-center border-b border-neutral-highest/50">
      <div className="absolute inset-0 flex items-center justify-center select-none pointer-events-none">
        <span
          className="text-[12rem] md:text-[15rem] font-black uppercase leading-none opacity-10 tracking-tighter"
          style={{ color: club.colors.primary }}
        >
          {club.shortName || club.name.substring(0, 3)}
        </span>
      </div>

      <div
        className="absolute left-0 top-0 w-2 h-full opacity-80"
        style={{ backgroundColor: club.colors.primary }}
      ></div>

      {auth.currentUser && (
        <div className="absolute top-4 right-4 md:top-8 md:right-8 z-30 flex flex-col items-end gap-2">
          {isOwner ? (
            <button
              onClick={() => navigate(`/clubs/${id}/manage`)}
              className="flex items-center gap-2 bg-red-600 hover:bg-white hover:text-black px-5 py-2.5 rounded-none text-white text-[11px] font-black uppercase tracking-[0.2em] transition-all shadow-2xl border border-white/10"
            >
              <Settings size={14} /> Manage Club
            </button>
          ) : (
             <>
                {requestStatus === 'pending' ? (
                  <div className="flex items-center gap-2 bg-neutral-highest/80 backdrop-blur-md px-5 py-2.5 rounded-none border border-white/10">
                    <Loader2 className="animate-spin text-neutral-high" size={14} />
                    <span className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-high">
                      Pending...
                    </span>
                  </div>
                ) : requestStatus === 'active' ? (
                  <div className="flex items-center gap-2 bg-emerald-600 px-5 py-2.5 rounded-none text-white border border-white/10 shadow-lg">
                    <span className="text-[11px] font-black uppercase tracking-[0.2em]">
                      Official Member
                    </span>
                    <button 
                      onClick={handleLeaveClub}
                      className="ml-2 hover:text-red-200 transition-colors" title="Leave Club"
                    >
                      <LogOut size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleJoinRequest}
                    className="flex items-center gap-2 bg-white hover:bg-red-600 hover:text-white text-black px-5 py-2.5 rounded-none text-[11px] font-black uppercase tracking-[0.2em] transition-all shadow-2xl border border-white/10"
                  >
                    <UserPlus size={14} /> Join Club
                  </button>)}
              </>
          )}
        </div>
      )}

      <div className="absolute top-4 left-4 md:left-8 z-20 text-white">
        <h1
          className="text-2xl md:text-4xl font-black uppercase tracking-tighter drop-shadow-lg border-b-4 pb-1 inline-block"
          style={{ borderColor: club.colors.primary }}
        >
          {club.name}
        </h1>
        <div className="flex items-center space-x-2 text-neutral-high mt-3">
          <MapPin size={16} className="text-neutral-high" />
          <p className="text-xs md:text-sm font-bold uppercase tracking-[0.2em]">
            {club.stadium}
          </p>
        </div>
      </div>

      <div className="relative z-10 w-48 h-48 md:w-72 md:h-72 flex items-center justify-center">
        <img
          src={club.logo}
          alt="Club Logo"
          className="relative z-10 w-full h-full object-contain p-4 drop-shadow-[0_20px_20px_rgba(0,0,0,0.5)]"
        />
      </div>
    </div>

    <div className="container mx-auto max-w-6xl px-4 mt-12 space-y-20">
      
      {/* TOP PERFORMANCE */}
      <section>
        <div className="text-center mb-8">
          <h2 className="text-3xl md:text-4xl font-black uppercase tracking-tighter text-white">
            <span className="text-white-600">Top Performance</span>
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { label: "Top Scorer", name: topPerformers.topScorer?.name || "N/A", value: `${topPerformers.topScorer?.goals || 0} Goals`, img: topPerformers.topScorer?.photo || defaultPortrait, id: topPerformers.topScorer?.id },
          { label: "Top Assist", name: topPerformers.topAssist?.name || "N/A", value: `${topPerformers.topAssist?.assists || 0} Assists`, img: topPerformers.topAssist?.photo || defaultPortrait, id: topPerformers.topAssist?.id },
          { label: "Most Clean Sheets", name: topPerformers.mostCleanSheets?.name || "N/A", value: `${topPerformers.mostCleanSheets?.cleanSheets || 0} Matches`, img: topPerformers.mostCleanSheets?.photo || defaultPortrait, id: topPerformers.mostCleanSheets?.id },
        ].map((per, i) => (
          <div 
            key={i} 
            onClick={() => per.id && navigate(`/profile/${per.id}`)}
            className={`bg-neutral-higher p-4 flex items-center gap-4 border border-white/5 hover:border-red-600/50 transition-all ${per.id ? 'cursor-pointer' : ''}`}
          >
              <div className="w-16 h-16 bg-neutral-highest overflow-hidden border border-white/10">
                <img src={per.img} alt={per.name} className="w-full h-full object-cover transition-all" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-red-600 uppercase tracking-widest">{per.label}</p>
                <p className="text-lg font-black uppercase">{per.name}</p>
                <p className="text-sm font-bold text-neutral-high">{per.value}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* TABLE STANDINGS */}
      <div className="text-center mb-8">
        <h2 className="text-3xl md:text-4xl font-black uppercase tracking-tighter text-white">
          {club.name} <span className="text-red-600">Table</span>
        </h2>
      </div>

      <div className="bg-neutral-higher p-6 shadow-2xl border-t-4 rounded-none" style={{ borderColor: club.colors.primary }}>
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-sm text-left whitespace-nowrap min-w-[800px]">
            <thead className="text-[11px] text-neutral-high uppercase bg-neutral-highest/50 border-b border-neutral-highest">
              <tr>
                <th className="px-4 py-4 text-center">Pos</th>
                <th className="px-4 py-4">Team</th>
                <th className="px-4 py-4 text-center">Pl</th>
                <th className="px-4 py-4 text-center font-black text-white">Pts</th>
                <th className="px-4 py-4 text-center text-emerald-500">W</th>
                <th className="px-4 py-4 text-center text-neutral-high">D</th>
                <th className="px-4 py-4 text-center text-red-500">L</th>
                <th className="px-4 py-4 text-center">GD</th>
                <th className="px-4 py-4 text-center">Form</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-highest">
              {filteredStandings.map((row) => (
                <tr
                  key={row.pos}
                  className={`transition-colors ${row.id !== club.id ? "hover:bg-neutral-highest/30" : ""}`}
                  style={row.id === club.id ? { backgroundColor: `${club.colors.primary}33` } : {}}
                >
                  <td 
                    className="px-4 py-4 text-center font-black border-l-4" 
                    style={getZoneColor(row.pos)}
                  >
                    {row.pos}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3">
                      <img src={row.logo || club.logo} alt="logo" className="w-6 h-6 object-contain" />
                      <span className={`font-black uppercase text-white ${row.id === club.id}`}>
                        {row.team}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-center text-neutral-high">{row.pl}</td>
                  <td className="px-4 py-4 text-center font-black text-white">{row.pts}</td>
                  <td className="px-4 py-4 text-center">{row.w}</td>
                  <td className="px-4 py-4 text-center">{row.d}</td>
                  <td className="px-4 py-4 text-center">{row.l}</td>
                  <td className="px-4 py-4 text-center font-bold">{row.gd}</td>
                  <td className="px-4 py-4">
                    <div className="flex justify-center space-x-1">
                        {row.form.map((f, i) => (
                          <span key={i} className={`w-5 h-5 flex items-center justify-center text-[10px] text-white font-black ${f === "W" ? "bg-emerald-600" : f === "D" ? "bg-neutral-high" : "bg-red-600"}`}>
                            {f}
                          </span>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MATCHES SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* Results Column */}
          <div className="space-y-6">
              <div className="flex justify-between items-end border-b-4 border-emerald-600 pb-2">
                  <h3 className="text-3xl font-black uppercase">Results</h3>
              </div>
              <div className="space-y-3">
                  {clubResults.slice(0, 4).map((r, i) => (
                      <div key={i} className="bg-neutral-higher p-5 border-l-8 border-emerald-600 flex items-center hover:bg-neutral-highest transition-all group">
                          <div className="text-center w-20 border-r border-neutral-highest pr-4 flex-shrink-0">
                              <p className="text-[10px] font-black text-neutral-high uppercase">FT</p>
                              <p className="text-xs font-black">{r.date}</p>
                          </div>
                          <div className="flex-1 grid grid-cols-3 items-center px-4">
                              <span className="text-[11px] font-black uppercase text-right truncate">{r.teamA}</span>
                              <div className="flex justify-center">
                                <div className="bg-neutral-highest px-3 py-1 text-sm font-black border border-white/5 w-16 text-center">
                                    {r.scoreA} <span className="text-red-600">-</span> {r.scoreB}
                                </div>
                              </div>
                              <span className="text-[11px] font-black uppercase text-left truncate">{r.teamB}</span>
                          </div>
                          <div className="text-[9px] font-bold text-neutral-high uppercase w-16 text-right">
                              {r.type}
                          </div>
                      </div>
                  ))}
              </div>
          </div>

          {/* Fixtures */}
          <div className="space-y-6">
              <div className="flex justify-between items-end border-b-4 border-red-600 pb-2">
                  <h3 className="text-3xl font-black uppercase">Fixtures</h3>
              </div>
              <div className="space-y-3">
                  {clubFixtures.slice(0, 4).map((m, i) => (
                      <div key={i} className="bg-neutral-higher p-5 border-l-8 border-red-600 flex items-center hover:bg-neutral-highest transition-all group">
                          <div className="text-center w-20 border-r border-neutral-highest pr-4 flex-shrink-0">
                              <p className="text-[10px] font-black text-red-600 uppercase">NEXT</p>
                              <p className="text-xs font-black">{m.date}</p>
                          </div>
                          <div className="flex-1 grid grid-cols-3 items-center px-4">
                              <span className="text-[11px] font-black uppercase text-right truncate">{m.teamA}</span>
                              <div className="flex justify-center">
                                <div className="text-xs font-black text-neutral-high bg-neutral-highest px-3 py-1.5 border border-white/5 uppercase w-16 text-center">
                                    {m.time}
                                </div>
                              </div>
                              <span className="text-[11px] font-black uppercase text-left truncate">{m.teamB}</span>
                          </div>
                          <div className="text-[9px] font-bold text-neutral-high uppercase w-16 text-right">
                              {m.type}
                          </div>
                      </div>
                  ))}
              </div>
          </div>
      </div>

      {/* SQUAD SECTION ON PITCH */}
      <div className="py-10 md:py-20 border-t border-neutral-higher">
        <div className="text-center mb-8">
          <h2 className="text-3xl md:text-4xl font-black uppercase tracking-tighter text-white">
            {club.name} <span className="text-red-600">Squad</span>
          </h2>
        </div>

        {/* Pitch Container */}
        <div className="relative w-full p-4 md:p-12 overflow-hidden">
          
          <div className="absolute inset-0 pointer-events-none opacity-20">
            {/* <div className="absolute inset-2 md:inset-4 border-2 border-white"></div> */}
            <div className="absolute top-1/2 left-2 right-2 md:left-4 md:right-4 h-[2px] bg-white -translate-y-1/2"></div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 md:w-48 md:h-48 border-2 border-white rounded-full"></div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 bg-white rounded-full"></div>

            {/* เขตโทษบน */}
            <div className="absolute top-2 md:top-4 left-1/2 -translate-x-1/2 w-[70%] md:w-80 h-24 md:h-32 border-2 border-t-0 border-white">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[50%] md:w-40 h-8 md:h-12 border-2 border-t-0 border-white"></div>
            </div>
            {/* หัวกะโหลกบน */}
            <div className="absolute top-[98px] md:top-[143px] left-1/2 -translate-x-1/2 w-24 md:w-32 h-10 md:h-14 border-2 border-t-0 border-white rounded-b-full"></div>

            {/* เขตโทษล่าง */}
            <div className="absolute bottom-2 md:bottom-4 left-1/2 -translate-x-1/2 w-[70%] md:w-80 h-24 md:h-32 border-2 border-b-0 border-white">
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[50%] md:w-40 h-8 md:h-12 border-2 border-b-0 border-white"></div>
            </div>
            {/* หัวกะโหลกล่าง */}
            <div className="absolute bottom-[98px] md:bottom-[143px] left-1/2 -translate-x-1/2 w-24 md:w-32 h-10 md:h-14 border-2 border-b-0 border-white rounded-t-full"></div>
          </div>

          {/* Players Content - ปรับ Gap ให้แคบลงใน Mobile */}
          <div className="relative z-10 space-y-10 md:space-y-16">
            {renderSquadSectionOnPitch("Goalkeepers", "GK", "bg-yellow-600")}
            {renderSquadSectionOnPitch("Defenders", "DF", "bg-blue-600")}
            {renderSquadSectionOnPitch("Midfielders", "MF", "bg-emerald-600")}
            {renderSquadSectionOnPitch("Forwards", "FW", "bg-red-600")}
          </div>
        </div>
      </div>

      {/* STATS SECTION */}
      <div className="pt-10">
        <h2 className="text-3xl font-black uppercase text-center mb-10">
          Season <span className="text-red-600">Deep Stats</span>
        </h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { l: "Goals", v: clubStats.goals, color: "text-white" },
            { l: "Conceded", v: clubStats.conceded, color: "text-red-500" },
            { l: "Passes", v: clubStats.passes, color: "text-white" },
            { l: "Clean Sheets", v: clubStats.cleanSheets, color: "text-emerald-500" },
          ].map((s, i) => (
            <div key={i} className="bg-neutral-higher border-b-4 border-red-600 p-8 text-center transition-transform hover:-translate-y-2 shadow-lg">
              <p className={`text-5xl font-black mb-2 ${s.color}`}>{s.v}</p>
              <p className="text-[11px] font-black uppercase tracking-widest text-neutral-high">{s.l}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-x-8 gap-y-4 bg-neutral-higher/30 p-8 border border-neutral-higher shadow-inner">
          {[
            { label: "Ball Recovery", val: "N/A" },
            { label: "Expected Goals (xG)", val: "N/A" },
            { label: "Successful Tackles", val: clubStats.tackles },
            { label: "Interceptions", val: "N/A" },
            { label: "Saves Made", val: clubStats.saves },
            { label: "Fouls Committed", val: clubStats.fouls },
            { label: "Yellow Cards", val: clubStats.yellow },
            { label: "Red Cards", val: clubStats.red },
            { label: "Offsides", val: "N/A" },
            { label: "Corners", val: "N/A" },
            { label: "Free Kicks", val: "N/A" },
            { label: "Penalties", val: "N/A" }
          ].map((stat, i) => (
            <div key={i} className="flex justify-between items-center border-b border-neutral-higher/50 py-3">
              <span className="text-[10px] font-black text-neutral-high uppercase tracking-tighter">
                {stat.label}
              </span>
              <span className="text-sm font-black text-white">{stat.val}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);
}

export default ClubDetails;