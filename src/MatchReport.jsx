import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db, auth } from './firebase';
import { doc, getDoc, updateDoc, collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { Loader2, Save, Trophy, Activity, Users, ShieldCheck, Video, MapPin, Calendar, ArrowLeft, History } from 'lucide-react';
import defaultPlayerPhoto from './images/player-profile.png';
import Swal from 'sweetalert2';

function MatchReport() {
  const { matchId } = useParams();
  const navigate = useNavigate();

  const [match, setMatch] = useState(null);
  const [homeClub, setHomeClub] = useState(null);
  const [awayClub, setAwayClub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('lineup'); // 'lineup', 'stats', 'performance'
  const [h2hHistory, setH2hHistory] = useState([]);

  // User Permissions
  const [userRole, setUserRole] = useState('viewer'); // 'admin', 'home', 'away', 'viewer'

  // Match Data
  const [liveLink, setLiveLink] = useState("");
  const [scores, setScores] = useState({ home: 0, away: 0 });
  const [matchStats, setMatchStats] = useState({
    home: { 
      possession: 50, ballRecovery: 0, shots: 0, expectedGoals: 0, passes: 0, 
      tackles: 0, tacklesWon: 0, interceptions: 0, saves: 0, fouls: 0, 
      offsides: 0, corners: 0, freeKicks: 0, penaltiesKicks: 0, yellowCards: 0, redCards: 0 
    },
    away: { 
      possession: 50, ballRecovery: 0, shots: 0, expectedGoals: 0, passes: 0, 
      tackles: 0, tacklesWon: 0, interceptions: 0, saves: 0, fouls: 0, 
      offsides: 0, corners: 0, freeKicks: 0, penaltiesKicks: 0, yellowCards: 0, redCards: 0 
    }
  });
  const [reportDate, setReportDate] = useState("");
  const [reportTime, setReportTime] = useState("");

  // Squads & Lineups
  const [homeSquad, setHomeSquad] = useState([]);
  const [awaySquad, setAwaySquad] = useState([]);
  
  const [homeLineup, setHomeLineup] = useState([]);
  const [awayLineup, setAwayLineup] = useState([]);

  const [homeFormation, setHomeFormation] = useState("4-3-3");
  const [awayFormation, setAwayFormation] = useState("4-3-3");

  const FORMATIONS = [
    "3-1-4-2", "3-4-1-2", "3-4-2-1", "3-4-3", "3-5-2",
    "4-1-2-1-2", "4-1-2-1-2(2)", "4-1-3-2", "4-1-4-1",
    "4-2-1-3", "4-2-2-2", "4-2-3-1", "4-2-3-1(2)", "4-2-4",
    "4-3-1-2", "4-3-2-1", "4-3-3", "4-3-3(2)", "4-3-3(3)", "4-3-3(4)",
    "4-4-1-1(2)", "4-4-2", "4-4-2(2)", "4-5-1", "4-5-1(2)",
    "5-2-1-2", "5-2-3", "5-3-2", "5-4-1"
  ].sort();

  const fetchH2H = async (homeId, awayId) => {
    if (!homeId || !awayId) return;
    try {
      const q1 = query(collection(db, "matches"), where("homeTeamId", "==", homeId), where("awayTeamId", "==", awayId));
      const q2 = query(collection(db, "matches"), where("homeTeamId", "==", awayId), where("awayTeamId", "==", homeId));

      const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);
      
      const history = [
        ...snap1.docs.map(d => ({ id: d.id, ...d.data() })),
        ...snap2.docs.map(d => ({ id: d.id, ...d.data() }))
      ];

      const finishedHistory = history.filter(m => (m.status === 'finished' || m.updatedAt));

      finishedHistory.sort((a, b) => (b.matchDate?.seconds || 0) - (a.matchDate?.seconds || 0));
      setH2hHistory(finishedHistory);
    } catch (err) {
      console.error("Error fetching H2H:", err);
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        // 1. Fetch Match
        const matchRef = doc(db, "matches", matchId);
        const matchSnap = await getDoc(matchRef);
        
        if (!matchSnap.exists()) {
          await Swal.fire({
            icon: 'error',
            title: 'Match not found',
            background: '#262624',
            color: '#fff',
            confirmButtonColor: '#dc2626'
          });
          navigate('/matches');
          return;
        }

        const mData = matchSnap.data();
        setMatch(mData);
        setLiveLink(mData.liveLink || "");
        if (mData.homeScore !== undefined) setScores({ home: mData.homeScore, away: mData.awayScore });
        if (mData.matchStats) setMatchStats(mData.matchStats);
        if (mData.homeFormation) setHomeFormation(mData.homeFormation);
        if (mData.awayFormation) setAwayFormation(mData.awayFormation);

        if (mData.matchDate) {
          const d = new Date(mData.matchDate.seconds * 1000);
          setReportDate(d.toISOString().split('T')[0]);
          setReportTime(d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }));
        }

        // 2. Fetch Clubs (for Stadium & Colors)
        const fetchClubData = async (clubId) => {
            if (!clubId) return null;
            const snap = await getDoc(doc(db, "clubs", clubId));
            return snap.exists() ? snap.data() : null;
        };

        const [hClub, aClub] = await Promise.all([
            fetchClubData(mData.homeTeamId),
            fetchClubData(mData.awayTeamId)
        ]);
        setHomeClub(hClub);
        setAwayClub(aClub);

        // 3. Fetch Squads
        const fetchSquad = async (clubId) => {
            if (!clubId) return [];
            let squad = [];
            try {
                const clubDoc = await getDoc(doc(db, "clubs", clubId));
                if (clubDoc.exists()) {
                    const data = clubDoc.data();
                    if (data.members && Array.isArray(data.members)) {
                        const promises = data.members.map(uid => getDoc(doc(db, "players", uid)));
                        const playerDocs = await Promise.all(promises);
                        squad = playerDocs.filter(d => d.exists()).map(d => ({
                            id: d.id,
                            name: d.data().psnID || d.data().eagameID || d.data().displayName || "Unknown",
                            ...d.data()
                        }));
                    }
                }
            } catch (err) {
                console.error("Error fetching squad:", err);
            }

            if (squad.length === 0) {
                const q = query(collection(db, "players"), where("clubId", "==", clubId));
                const snap = await getDocs(q);
                squad = snap.docs.map(d => ({ 
                    id: d.id, 
                    name: d.data().psnID || d.data().eagameID || d.data().displayName || "Unknown", 
                    ...d.data() 
                }));
            }
            return squad;
        };

        const [hSquad, aSquad] = await Promise.all([
            fetchSquad(mData.homeTeamId),
            fetchSquad(mData.awayTeamId)
        ]);
        setHomeSquad(hSquad);
        setAwaySquad(aSquad);

        // 4. Init Lineups (if exists or empty)
        const createInitialLineup = (squad) => squad.map(player => ({
            playerId: player.id,
            name: player.name,
            number: player.shirtNumber || "00",
            photo: player.profilePicture || defaultPlayerPhoto,
            position: "SUB",
            status: "starter",
            stats: {
                rating: 6.0,
                goals: 0, assists: 0, shots: 0, shotAcc: 0,
                passes: 0, passAcc: 0, dribbles: 0, dribbleSuccess: 0,
                tackles: 0, tackleSuccess: 0, saves: 0, saveSuccess: 0,
                fouls: 0, yellow: 0, red: 0,
                goalsConceded: 0, cleanSheet: 0
            }
        }));

        if (mData.homeLineup && mData.homeLineup.length > 0) {
            setHomeLineup(mData.homeLineup);
        } else {
            setHomeLineup(createInitialLineup(hSquad));
        }

        if (mData.awayLineup && mData.awayLineup.length > 0) {
            setAwayLineup(mData.awayLineup);
        } else {
            setAwayLineup(createInitialLineup(aSquad));
        }

        // 5. Determine User Role
        const user = auth.currentUser;
        if (user) {
            const playerDoc = await getDoc(doc(db, "players", user.uid));
            if (playerDoc.exists()) {
                const pData = playerDoc.data();
                if (pData.role === 'system_admin' || pData.role === 'admin') {
                    setUserRole('admin');
                } else if (pData.clubId === mData.homeTeamId && (pData.clubRole === 'captain' || pData.clubRole === 'vice_captain' || pData.role === 'club_owner')) {
                    setUserRole('home');
                } else if (pData.clubId === mData.awayTeamId && (pData.clubRole === 'captain' || pData.clubRole === 'vice_captain' || pData.role === 'club_owner')) {
                    setUserRole('away');
                } else {
                    setUserRole('viewer');
                }
            }
        }

        // 6. Fetch Head-to-Head History
        if (mData.homeTeamId && mData.awayTeamId) {
            await fetchH2H(mData.homeTeamId, mData.awayTeamId);
        }

      } catch (error) {
        console.error("Error init:", error);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [matchId, navigate]);

  useEffect(() => {
    if (loading) return; // Don't run on initial load
    const validPositions = new Set(formationLayouts[homeFormation] || []);
    let lineupChanged = false;
    const updatedLineup = homeLineup.map(player => {
      if (player.position !== 'SUB' && !validPositions.has(player.position)) {
        lineupChanged = true;
        return { ...player, position: 'SUB' };
      }
      return player;
    });
    if (lineupChanged) setHomeLineup(updatedLineup);
  }, [homeFormation]);

  useEffect(() => {
    if (loading) return; // Don't run on initial load
    const validPositions = new Set(formationLayouts[awayFormation] || []);
    let lineupChanged = false;
    const updatedLineup = awayLineup.map(player => {
      if (player.position !== 'SUB' && !validPositions.has(player.position)) {
        lineupChanged = true;
        return { ...player, position: 'SUB' };
      }
      return player;
    });
    if (lineupChanged) setAwayLineup(updatedLineup);
  }, [awayFormation]);

  const handleSave = async () => {
    if (userRole === 'viewer') return;
    setSaving(true);
    try {
      const docRef = doc(db, "matches", matchId);
      const dataToUpdate = {
        updatedAt: new Date(),
        liveLink: liveLink,
      };

      // Based on your Firestore rule, captains can update scores and stats for both teams.
      if (userRole === 'admin' || userRole === 'home' || userRole === 'away') {
        Object.assign(dataToUpdate, {
          homeScore: scores.home,
          awayScore: scores.away,
          matchStats: matchStats,
        });
      }

      if (userRole === 'admin') {
        Object.assign(dataToUpdate, {
          homeLineup: homeLineup,
          awayLineup: awayLineup,
          homeFormation: homeFormation,
          awayFormation: awayFormation,
          status: 'finished',
        });

        if (reportDate && reportTime) {
          const [hours, minutes] = reportTime.split(':');
          const newMatchDate = new Date(reportDate);
          newMatchDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);
          dataToUpdate.matchDate = newMatchDate;
        }
      } else if (userRole === 'home') {
        Object.assign(dataToUpdate, {
          homeLineup: homeLineup,
          homeFormation: homeFormation,
        });
      } else if (userRole === 'away') {
        Object.assign(dataToUpdate, {
          awayLineup: awayLineup,
          awayFormation: awayFormation,
        });
      }

      await updateDoc(docRef, dataToUpdate);

      // รีเฟรชข้อมูล Match และ H2H ใน State หลังจากบันทึกสำเร็จ
      const updatedSnap = await getDoc(docRef);
      if (updatedSnap.exists()) {
        const updatedData = updatedSnap.data();
        setMatch(updatedData);
        await fetchH2H(updatedData.homeTeamId, updatedData.awayTeamId);
      }

      Swal.fire({
        icon: 'success',
        title: 'Report Saved',
        text: 'The match report has been updated successfully.',
        background: '#262624',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });
    } catch (e) {
      console.error(e);
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Could not save the match report.',
        background: '#262624',
        color: '#fff'
      });
    } finally {
      setSaving(false);
    }
  };

  const removeFromLineup = (playerId, side) => {
      if (side === 'home') setHomeLineup(homeLineup.filter(p => p.playerId !== playerId));
      else setAwayLineup(awayLineup.filter(p => p.playerId !== playerId));
  };

  const handleClearLineup = async (side) => {
    const result = await Swal.fire({
      title: 'Reset Lineup?',
      text: "All players on the pitch will be moved to the substitute list.",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#161616',
      confirmButtonText: 'Yes, reset it!',
      background: '#262624',
      color: '#fff'
    });

    if (!result.isConfirmed) return;

    if (side === 'home') {
      setHomeLineup(homeLineup.map(p => ({ ...p, position: 'SUB' })));
    } else if (side === 'away') {
      setAwayLineup(awayLineup.map(p => ({ ...p, position: 'SUB' })));
    }
  };

  const updatePlayerStat = (side, playerId, field, value) => {
      const setter = side === 'home' ? setHomeLineup : setAwayLineup;
      const currentList = side === 'home' ? homeLineup : awayLineup;

      const updated = currentList.map(p => {
          if (p.playerId !== playerId) return p;
          
          if (field === 'status') return { ...p, status: value };
          if (field === 'rating') {
              let rating = parseFloat(value) || 0;
              if (rating > 10) rating = 10.0;
              if (rating < 0) rating = 0.0;
              return { ...p, stats: { ...p.stats, rating } };
          }
          
          // Numeric stats
          return { ...p, stats: { ...p.stats, [field]: value } };
      });
      setter(updated);
  };

  const getRatingColor = (rating) => {
      const r = parseFloat(rating);
      if (isNaN(r)) return 'text-white';
      if (r <= 5.4) return 'text-red-500';
      if (r <= 6.4) return 'text-orange-500';
      if (r <= 7.0) return 'text-yellow-500';
      if (r <= 8.0) return 'text-green-700';
      return 'text-green-500';
  };

  const canEditHome = userRole === 'admin' || userRole === 'home';
  const canEditAway = userRole === 'admin' || userRole === 'away';
  const canEditScores = userRole === 'admin' || userRole === 'home' || userRole === 'away';

  const handlePlayerAssign = (playerIdToAssign, newPosition, side) => {
    const lineup = side === 'home' ? homeLineup : awayLineup;
    const setLineup = side === 'home' ? setHomeLineup : setAwayLineup;

    // If playerIdToAssign is empty, it means we are clearing the slot.
    if (!playerIdToAssign) {
        const updated = lineup.map(p => 
            p.position === newPosition ? { ...p, position: 'SUB' } : p
        );
        setLineup(updated);
        return;
    }

    const lineupWithNewAssignment = lineup.map(p => {
        // Un-assign any player currently in the target position
        if (p.position === newPosition) {
            return { ...p, position: 'SUB' };
        }
        return p;
    }).map(p => {
        // Assign the new player to the target position
        if (p.playerId === playerIdToAssign) {
            return { ...p, position: newPosition };
        }
        return p;
    });

    setLineup(lineupWithNewAssignment);
  };

  const handleDragStart = (e, playerId, side) => {
    e.dataTransfer.setData("playerId", playerId);
    e.dataTransfer.setData("side", side);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e, newPosition, side) => {
    e.preventDefault();
    const draggedPlayerId = e.dataTransfer.getData("playerId");
    const draggedSide = e.dataTransfer.getData("side");
    
    if (draggedSide !== side) return;
    if (side === 'home' && !canEditHome) return;
    if (side === 'away' && !canEditAway) return;

    handlePlayerAssign(draggedPlayerId, newPosition, side);
  };

  const formationLayouts = {
    '3-1-4-2': ['GK', 'LCB', 'CB', 'RCB', 'CDM', 'LM', 'LCM', 'RCM', 'RM', 'LST', 'RST'],
    '3-4-1-2': ['GK', 'LCB', 'CB', 'RCB', 'LM', 'LCM', 'RCM', 'RM', 'CAM', 'LST', 'RST'],
    '3-4-2-1': ['GK', 'LCB', 'CB', 'RCB', 'LM', 'LCM', 'RCM', 'RM', 'LAM', 'RAM', 'ST'],
    '3-4-3': ['GK', 'LCB', 'CB', 'RCB', 'LM', 'LCM', 'RCM', 'RM', 'LW', 'ST', 'RW'],
    '3-5-2': ['GK', 'LCB', 'CB', 'RCB', 'LM', 'LCM', 'CDM', 'RCM', 'RM', 'LST', 'RST'],
    '4-1-2-1-2': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LCM', 'RCM', 'CAM', 'LST', 'RST'],
    '4-1-2-1-2(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LM', 'RM', 'CAM', 'LST', 'RST'],
    '4-1-3-2': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LM', 'CM', 'RM', 'LST', 'RST'],
    '4-1-4-1': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LM', 'LCM', 'RCM', 'RM', 'ST'],
    '4-2-1-3': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LDM', 'RDM', 'CAM', 'LW', 'ST', 'RW'],
    '4-2-2-2': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LDM', 'RDM', 'LAM', 'RAM', 'LST', 'RST'],
    '4-2-3-1': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LDM', 'RDM', 'LAM', 'CAM', 'RAM', 'ST'],
    '4-2-3-1(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LDM', 'RDM', 'LM', 'CAM', 'RM', 'ST'],
    '4-2-4': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'RCM', 'LW', 'LST', 'RST', 'RW'],
    '4-3-1-2': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'CM', 'RCM', 'CAM', 'LST', 'RST'],
    '4-3-2-1': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'CM', 'RCM', 'LAM', 'RAM', 'ST'],
    '4-3-3': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'CM', 'RCM', 'LW', 'ST', 'RW'],
    '4-3-3(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LCM', 'RCM', 'LW', 'ST', 'RW'],
    '4-3-3(3)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'RCM', 'CAM', 'LW', 'ST', 'RW'],
    '4-3-3(4)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'CDM', 'LCM', 'RCM', 'LW', 'RW', 'CF'],
    '4-4-1-1(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LM', 'LCM', 'RCM', 'RM', 'CF', 'ST'],
    '4-4-2': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LM', 'LCM', 'RCM', 'RM', 'LST', 'RST'],
    '4-4-2(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LDM', 'RDM', 'LM', 'RM', 'LST', 'RST'],
    '4-5-1': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LM', 'CM', 'LAM', 'RAM', 'RM', 'ST'],
    '4-5-1(2)': ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LM', 'LCM', 'CM', 'RCM', 'RM', 'ST'],
    '5-2-1-2': ['GK', 'LWB', 'LCB', 'CB', 'RCB', 'RWB', 'LCM', 'RCM', 'CAM', 'LST', 'RST'],
    '5-2-3': ['GK', 'LWB', 'LCB', 'CB', 'RCB', 'RWB', 'LCM', 'RCM', 'LW', 'ST', 'RW'],
    '5-3-2': ['GK', 'LWB', 'LCB', 'CB', 'RCB', 'RWB', 'LCM', 'CM', 'RCM', 'LST', 'RST'],
    '5-4-1': ['GK', 'LWB', 'LCB', 'CB', 'RCB', 'RWB', 'LM', 'LCM', 'RCM', 'RM', 'ST'],
  };

  const positionCoordinates = {
      GK: { top: '90%', left: '50%' },
      LB: { top: '68%', left: '12%' }, LCB: { top: '76%', left: '31%' }, CB: { top: '76%', left: '50%' }, RCB: { top: '76%', left: '69%' }, RB: { top: '68%', left: '88%' },
      LWB: { top: '63%', left: '12%' }, RWB: { top: '63%', left: '88%' },
      LDM: { top: '58%', left: '35%' }, CDM: { top: '60%', left: '50%' }, RDM: { top: '58%', left: '65%' },
      LM: { top: '48%', left: '10%' }, LCM: { top: '48%', left: '30%' }, CM: { top: '48%', left: '50%' }, RCM: { top: '48%', left: '70%' }, RM: { top: '48%', left: '90%' },
      LAM: { top: '36%', left: '25%' }, CAM: { top: '36%', left: '50%' }, RAM: { top: '36%', left: '75%' },
      CF: { top: '28%', left: '50%' },
      LW: { top: '23%', left: '20%' }, ST: { top: '20%', left: '50%' }, RW: { top: '23%', left: '80%' },
      LST: { top: '20%', left: '40%' }, RST: { top: '20%', left: '60%' },
  };

  const PlayerOnPitch = ({ player, side }) => (
    <div 
        className="flex flex-col items-center group cursor-pointer"
        draggable={(side === 'home' && canEditHome) || (side === 'away' && canEditAway)}
        onDragStart={(e) => handleDragStart(e, player.playerId, side)}
    >
      <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-white/50 bg-black/50 flex items-center justify-center mb-1 shadow-lg">
        <img src={player.photo} alt={player.name} className="w-full h-full object-cover" />
      </div>
      <div className="bg-black/70 px-2 py-0.5 rounded-sm text-center">
        <p className="text-[8px] font-black text-white uppercase">{player.number} {player.name}</p>
        <p className="text-[7px] font-bold text-neutral-400"></p>
      </div>
    </div>
  );
  
  // --- Derived Scorers for Summary ---
  const getScorers = (lineup) => {
      return lineup.filter(p => p.stats.goals > 0).map(p => ({ name: p.name, goals: p.stats.goals, assists: p.stats.assists }));
  };
  const homeScorers = useMemo(() => getScorers(homeLineup), [homeLineup]);
  const awayScorers = useMemo(() => getScorers(awayLineup), [awayLineup]);

  // --- Derived H2H Stats ---
  const h2hStats = useMemo(() => {
      let homeWins = 0, awayWins = 0, draws = 0;
      h2hHistory.forEach(m => {
          const hScore = parseInt(m.homeScore || 0);
          const aScore = parseInt(m.awayScore || 0);
          
          // เช็คว่าทีม Home ปัจจุบัน (match.homeTeamId) ชนะหรือไม่
          const isHomeTeamA = m.homeTeamId === match?.homeTeamId;
          
          if (hScore === aScore) draws++;
          else if (isHomeTeamA ? hScore > aScore : aScore > hScore) homeWins++;
          else awayWins++;
      });
      return { homeWins, awayWins, draws };
  }, [h2hHistory, match]);


  if (loading) return (
    <div className="min-h-screen bg-[#161616] flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#161616] text-white font-sans pb-32">
        {/* HEADER */}
        <div className="bg-[#262624] border-b border-white/5 p-6 md:p-10 sticky top-0 z-40 shadow-xl">
            <div className="max-w-7xl mx-auto">
                <button 
                    onClick={() => navigate(-1)} 
                    className="flex items-center text-neutral-500 hover:text-white mb-6 text-[10px] font-black uppercase tracking-widest transition-colors gap-2"
                >
                    <ArrowLeft size={16} /> Back
                </button>
                <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                    <div className="flex items-center gap-4">
                    <div className="p-3 bg-red-600 rounded-none text-white">
                        <Trophy size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black uppercase tracking-tighter">Match Report</h1>
                        {userRole === 'admin' ? (
                          <div className="flex items-center gap-2 mt-2">
                            <input type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="bg-black/40 border border-white/10 px-2 py-1 text-[10px] font-bold uppercase [color-scheme:dark]" />
                            <input type="time" value={reportTime} onChange={(e) => setReportTime(e.target.value)} className="bg-black/40 border border-white/10 px-2 py-1 text-[10px] font-bold uppercase [color-scheme:dark]" />
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-neutral-400 text-xs font-bold uppercase mt-1">
                              <Calendar size={12} />
                              <span>{match.matchDate ? new Date(match.matchDate.seconds * 1000).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Date TBD'}</span>
                              <span className="mx-1">|</span>
                              <MapPin size={12} />
                              <span>{homeClub?.stadium || match.venue || "Stadium"}</span>
                          </div>
                        )}
                    </div>
                </div>

                <div 
                    onClick={() => userRole === 'viewer' && liveLink && window.open(liveLink.startsWith('http') ? liveLink : `https://${liveLink}`, '_blank')}
                    className={`w-full md:w-auto flex items-center gap-2 bg-black/30 p-2 border border-white/5 rounded-none transition-all ${liveLink && userRole === 'viewer' ? 'cursor-pointer hover:bg-red-600/10 hover:border-red-600/40' : ''}`}
                >
                    <Video size={16} className="text-red-600 ml-2" />
                    <input 
                        type="text" 
                        placeholder={userRole === 'viewer' ? (liveLink ? "Watch Match Stream" : "No Stream Available") : "Paste Streaming Link Here..."} 
                        value={liveLink}
                        onChange={(e) => setLiveLink(e.target.value)}
                        disabled={userRole === 'viewer'}
                        className={`bg-transparent border-none outline-none text-xs font-black w-full md:w-64 px-2 placeholder:text-neutral-600 transition-colors ${liveLink && userRole === 'viewer' ? 'text-red-500 cursor-pointer' : 'text-white disabled:opacity-50'}`}
                    />
                    {liveLink && userRole === 'viewer' && (
                        <span className="text-[9px] font-black text-red-600 mr-2 uppercase animate-pulse">Live</span>
                    )}
                </div>
                </div>
            </div>
        </div>

        <div className="max-w-[100%] mx-auto mt-8 flex flex-col lg:flex-row gap-8">
            {/* LEFT COLUMN: 30% - SUMMARY */}
            <div className="lg:w-[30%] w-full space-y-6">
                {/* Scoreboard Card */}
                <div className="bg-[#262624] border border-white/5 p-4 sm:p-5 flex flex-col items-center shadow-2xl w-full overflow-hidden">
                    <div className="grid grid-cols-7 items-center w-full mb-5 gap-1">
                        
                        {/* Home Team */}
                        <div className="col-span-2 flex flex-col items-center min-w-0">
                            <div className="w-12 h-12 sm:w-20 sm:h-20 bg-neutral-800/40 p-1.5 flex items-center justify-center mb-2 shadow-inner">
                                <img 
                                    src={match.homeLogo} 
                                    alt="Home" 
                                    className="w-full h-full object-contain" 
                                />
                            </div>
                            <span className="text-[10px] sm:text-xs font-black uppercase text-white tracking-wide text-center truncate w-full px-1">
                                {match.homeTeamName}
                            </span>
                        </div>
                        
                        {/* Score Inputs */}
                        <div className="col-span-3 flex flex-col items-center bg-neutral-900/60 py-4 px-2 border border-white/5 mx-1">
                            <div className="text-2xl sm:text-3xl font-black flex items-center gap-1 sm:gap-1.5 w-full justify-center">
                                <input 
                                    type="text"
                                    pattern="[0-9]*"
                                    value={scores.home}
                                    onChange={(e) => canEditScores && setScores({...scores, home: Math.max(0, parseInt(e.target.value) || 0)})}
                                    maxLength={2}
                                    disabled={!canEditScores}
                                    className="w-10 h-10 sm:w-12 sm:h-12 bg-neutral-highest border border-white/10 text-center text-lg sm:text-3xl font-black text-white outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition-all shadow-md disabled:opacity-50 hover:border-white/20"
                                />
                                
                                <span className="text-red-500 font-bold drop-shadow-[0_0_8px_rgba(239,68,68,0.6)]">:</span>
                                
                                <input 
                                    type="text"
                                    pattern="[0-9]*"
                                    value={scores.away}
                                    onChange={(e) => canEditScores && setScores({...scores, away: Math.max(0, parseInt(e.target.value) || 0)})}
                                    maxLength={2}
                                    disabled={!canEditScores}
                                    className="w-10 h-10 sm:w-12 sm:h-12 bg-neutral-highest border border-white/10 text-center text-lg sm:text-3xl font-black text-white outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition-all shadow-md disabled:opacity-50 hover:border-white/20"
                                />
                            </div>
                            <span className="text-[8px] font-black text-neutral-500 uppercase tracking-widest mt-1.5">Full Time</span>
                        </div>
                        
                        {/* Away Team */}
                        <div className="col-span-2 flex flex-col items-center min-w-0">
                            <div className="w-12 h-12 sm:w-20 sm:h-20 bg-neutral-800/40 p-1.5 flex items-center justify-center mb-2 shadow-inner">
                                <img 
                                    src={match.awayLogo} 
                                    alt="Away" 
                                    className="w-full h-full object-contain" 
                                />
                            </div>
                            <span className="text-[10px] sm:text-xs font-black uppercase text-white tracking-wide text-center truncate w-full px-1">
                                {match.awayTeamName}
                            </span>
                        </div>
                    </div>

                    {/* Scorers Summary */}
                    <div className="w-full border-t border-white/5 pt-4">
                        <h4 className="text-[10px] font-black uppercase text-neutral-500 mb-3 tracking-widest text-center">Match Events</h4>
                        <div className="flex justify-between gap-2 text-[11px]">
                            <div className="w-1/2 text-right space-y-1 min-w-0 truncate">
                                {homeScorers.length === 0 && <span className="text-neutral-600">-</span>}
                                {homeScorers.map((s, i) => (
                                    <div key={i} className="font-bold text-white truncate">
                                        {s.name} <span className="text-green-500">x{s.goals}</span>
                                        {s.assists > 0 && <span className="text-[9px] text-neutral-400 ml-1">(A:{s.assists})</span>}
                                    </div>
                                ))}
                            </div>
                            <div className="w-[1px] bg-white/10 self-stretch"></div>
                            <div className="w-1/2 text-left space-y-1 min-w-0 truncate">
                                {awayScorers.length === 0 && <span className="text-neutral-600">-</span>}
                                {awayScorers.map((s, i) => (
                                    <div key={i} className="font-bold text-white truncate">
                                        {s.name} <span className="text-green-500">x{s.goals}</span>
                                        {s.assists > 0 && <span className="text-[9px] text-neutral-400 ml-1">(A:{s.assists})</span>}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Info Box */}
                {userRole !== 'viewer' && (
                    <>
                        <div className="bg-[#262624] border border-white/5 p-4 text-[10px] text-neutral-400 leading-relaxed">
                            <p className="font-bold uppercase mb-2 text-white">Match Status: {match.status}</p>
                            <p>Edit permission is restricted to Team Captains and Admins. Only data for your own team can be modified.</p>
                        </div>

                        <button 
                            onClick={handleSave}
                            disabled={saving}
                            className="w-full bg-red-600 hover:bg-red-700 py-4 flex items-center justify-center gap-2 font-black uppercase tracking-[0.2em] transition-all disabled:opacity-50 shadow-xl text-xs"
                        >
                            {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                            Save Match Report
                        </button>
                    </>
                )}
            </div>

            {/* RIGHT COLUMN: 70% - DETAILS */}
            <div className="lg:w-[70%] bg-[#262624] border border-white/5 shadow-2xl min-h-[600px] flex flex-col">
                {/* Tabs */}
                <div className="flex border-b border-white/5">
                    {[
                        { id: 'lineup', label: 'Lineup', icon: Users },
                        { id: 'stats', label: 'Team Summary', icon: Activity },
                        { id: 'performance', label: 'Player Performance', icon: ShieldCheck },
                        { id: 'h2h', label: 'Head-to-Head', icon: History }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex-1 py-4 flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest transition-all ${activeTab === tab.id ? 'bg-white/5 text-red-600 border-b-2 border-red-600' : 'text-neutral-500 hover:text-white'}`}
                        >
                            <tab.icon size={14} /> {tab.label}
                        </button>
                    ))}
                </div>

                <div className="p-6 flex-1 overflow-x-auto">
                    {/* --- LINEUP TAB --- */}
                    {activeTab === 'lineup' && (<>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                            {/* Home Pitch */}
                            <div className={`relative aspect-[7/10] w-full bg-cover bg-center border ${canEditHome ? 'border-white/10' : 'border-transparent opacity-75'}`}>
                                <div className="absolute top-2 left-2 z-20">
                                    {canEditHome ? (
                                        <select 
                                            value={homeFormation}
                                            onChange={(e) => setHomeFormation(e.target.value)}
                                            className="bg-black/80 text-white border border-white/20 text-[10px] px-2 py-1 outline-none rounded-sm cursor-pointer font-bold uppercase"
                                        >
                                            {FORMATIONS.map(f => <option key={f} value={f}>{f}</option>)}
                                        </select>
                                    ) : <span className="bg-black/80 text-white text-[10px] px-2 py-1 border border-white/20 rounded-sm font-bold">Formation: <span className="text-white"></span>{homeFormation}</span>}
                                </div>
                                {(formationLayouts[homeFormation] || []).map(pos => {
                                    const player = homeLineup.find(p => p.position === pos);
                                    const coords = positionCoordinates[pos];
                                    return (
                                        <div 
                                            key={pos} 
                                            style={{ top: coords.top, left: coords.left, transform: 'translate(-50%, -50%)' }} 
                                            className="absolute"
                                            onDragOver={handleDragOver}
                                            onDrop={(e) => handleDrop(e, pos, 'home')}
                                        >
                                            {player ? <PlayerOnPitch player={player} side="home" /> : (
                                                canEditHome ? (
                                                    <select value="" onChange={(e) => handlePlayerAssign(e.target.value, pos, 'home')} className="bg-black/80 text-white text-[8px] font-bold rounded-sm border border-white/20 w-16 h-6 text-center appearance-none">
                                                        <option value="">{pos}</option>
                                                        {homeLineup.filter(p => p.position === 'SUB').map(sub => (
                                                            <option key={sub.playerId} value={sub.playerId}>{sub.name}</option>
                                                        ))}
                                                    </select>
                                                ) : <div className="bg-black/50 text-white/30 text-[8px] font-bold rounded-sm border border-white/10 w-12 h-5 flex items-center justify-center">{pos}</div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                             {/* Away Pitch */}
                             <div className={`relative aspect-[7/10] w-full bg-cover bg-center border ${canEditAway ? 'border-white/10' : 'border-transparent opacity-75'}`}>
                                <div className="absolute top-2 left-2 z-20">
                                    {canEditAway ? (
                                        <select 
                                            value={awayFormation}
                                            onChange={(e) => setAwayFormation(e.target.value)}
                                            className="bg-black/80 text-white border border-white/20 text-[10px] px-2 py-1 outline-none rounded-sm cursor-pointer font-bold uppercase"
                                        >
                                            {FORMATIONS.map(f => <option key={f} value={f}>{f}</option>)}
                                        </select>
                                    ) : <span className="bg-black/80 text-white text-[10px] px-2 py-1 border border-white/20 rounded-sm font-bold">Formation: {awayFormation}</span>}
                                </div>
                                {(formationLayouts[awayFormation] || []).map(pos => {
                                    const player = awayLineup.find(p => p.position === pos);
                                    const coords = positionCoordinates[pos];
                                    return (
                                        <div 
                                            key={pos} 
                                            style={{ top: coords.top, left: coords.left, transform: 'translate(-50%, -50%)' }} 
                                            className="absolute"
                                            onDragOver={handleDragOver}
                                            onDrop={(e) => handleDrop(e, pos, 'away')}
                                        >
                                            {player ? <PlayerOnPitch player={player} side="away" /> : (
                                                canEditAway ? (
                                                    <select value="" onChange={(e) => handlePlayerAssign(e.target.value, pos, 'away')} className="bg-black/80 text-white text-[8px] font-bold rounded-sm border border-white/20 w-16 h-6 text-center appearance-none">
                                                        <option value="">{pos}</option>
                                                        {awayLineup.filter(p => p.position === 'SUB').map(sub => (
                                                            <option key={sub.playerId} value={sub.playerId}>{sub.name}</option>
                                                        ))}
                                                    </select>
                                                ) : <div className="bg-black/50 text-white/30 text-[8px] font-bold rounded-sm border border-white/10 w-12 h-5 flex items-center justify-center">{pos}</div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            {/* Home Team Lineup */}
                            <div className={`p-4 border ${canEditHome ? 'border-white/10' : 'border-transparent opacity-75'}`}>
                                <div className="flex justify-between items-center mb-4">
                                    <h3 className="text-xs font-black uppercase text-red-600">Home Squad</h3>
                                </div>
                                <div className="space-y-2 mb-6">
                                    {homeLineup.length === 0 && <p className="text-[10px] text-neutral-500 italic">No players added to the match</p>}
                                    {homeLineup.filter(p => p.position === 'SUB').map((p) => (
                                        <div 
                                            key={p.playerId} 
                                            draggable={canEditHome}
                                            onDragStart={(e) => handleDragStart(e, p.playerId, 'home')}
                                            className="flex justify-between items-center bg-black/40 px-3 py-2 border-l-2 border-red-600 cursor-move"
                                        >
                                            <span className="text-[10px] font-bold uppercase">{p.number}. {p.name} (SUB)</span>
                                            {canEditHome && <button onClick={() => removeFromLineup(p.playerId, 'home')} className="text-neutral-500 hover:text-red-600"></button>}
                                        </div>
                                    ))}
                                </div>
                                {canEditHome && (
                                    <div className="mt-4">
                                        <div className="flex justify-between items-center mb-2">
                                            <h4 className="text-[9px] font-black uppercase text-neutral-500">Squad Management</h4>
                                            <button
                                                type="button"
                                                onClick={() => handleClearLineup('home')}
                                                className="text-red-600 hover:text-red-400 text-[9px] font-bold uppercase"
                                            >
                                                Clear Lineup
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Away Team Lineup */}
                            <div className={`p-4 border ${canEditAway ? 'border-white/10' : 'border-transparent opacity-75'}`}>
                                <div className="flex justify-between items-center mb-4">
                                    <h3 className="text-xs font-black uppercase text-blue-500">Away Squad</h3>
                                </div>
                                <div className="space-y-2 mb-6">
                                    {awayLineup.length === 0 && <p className="text-[10px] text-neutral-500 italic">No players added to the match</p>}
                                    {awayLineup.filter(p => p.position === 'SUB').map((p) => (
                                        <div 
                                            key={p.playerId} 
                                            draggable={canEditAway}
                                            onDragStart={(e) => handleDragStart(e, p.playerId, 'away')}
                                            className="flex justify-between items-center bg-black/40 px-3 py-2 border-l-2 border-blue-500 cursor-move"
                                        >
                                            <span className="text-[10px] font-bold uppercase">{p.number}. {p.name} (SUB)</span>
                                            {canEditAway && <button onClick={() => removeFromLineup(p.playerId, 'away')} className="text-neutral-500 hover:text-red-600"></button>}
                                        </div>
                                    ))}
                                </div>
                                {canEditAway && (
                                    <div className="mt-4">
                                        <div className="flex justify-between items-center mb-2">
                                            <h4 className="text-[9px] font-black uppercase text-neutral-500">Squad Management</h4>
                                            <button
                                                type="button"
                                                onClick={() => handleClearLineup('away')}
                                                className="text-red-600 hover:text-red-400 text-[9px] font-bold uppercase"
                                            >
                                                Clear Lineup
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </>)}

                    {/* --- STATS TAB --- */}
                    {activeTab === 'stats' && (
                        <div className="max-w-2xl mx-auto py-4">
                            <div className="flex justify-between items-center mb-8 px-4">
                                <div className="text-center w-24">
                                    <img src={match.homeLogo} className="w-10 h-10 object-contain mx-auto mb-2" alt="" />
                                    <p className="text-[10px] font-black uppercase text-red-600 truncate">{match.homeTeamName}</p>
                                </div>
                                <h3 className="text-xs font-black uppercase text-neutral-400 tracking-[0.3em]">Team Summary</h3>
                                <div className="text-center w-24">
                                    <img src={match.awayLogo} className="w-10 h-10 object-contain mx-auto mb-2" alt="" />
                                    <p className="text-[10px] font-black uppercase text-blue-500 truncate">{match.awayTeamName}</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                {[
                                    { k: 'possession', l: 'Possession %' },
                                    { k: 'ballRecovery', l: 'Recovery Time (s)' },
                                    { k: 'shots', l: 'Shots' },
                                    { k: 'expectedGoals', l: 'Expected Goals (xG)' },
                                    { k: 'passes', l: 'Passes' },
                                    { k: 'tackles', l: 'Tackles' },
                                    { k: 'tacklesWon', l: 'Tackles Won' },
                                    { k: 'interceptions', l: 'Interceptions' },
                                    { k: 'saves', l: 'Saves' },
                                    { k: 'fouls', l: 'Fouls' },
                                    { k: 'offsides', l: 'Offsides' },
                                    { k: 'corners', l: 'Corners' },
                                    { k: 'freeKicks', l: 'Free Kicks' },
                                    { k: 'penaltiesKicks', l: 'Penalties' },
                                    { k: 'yellowCards', l: 'Yellow Cards' },
                                    { k: 'redCards', l: 'Red Cards' }
                                ].map((stat) => (
                                    <div key={stat.k} className="flex items-center gap-4 group">
                                        <input 
                                            type="number" 
                                            step={stat.k === 'expectedGoals' ? "0.1" : "1"}
                                            disabled={!canEditScores}
                                            value={matchStats.home[stat.k] ?? 0}
                                            onChange={(e) => {
                                                if (!canEditScores) return;
                                                const rawVal = e.target.value;
                                                let val;

                                                if (stat.k === 'expectedGoals') {
                                                    val = parseFloat(rawVal) || 0;
                                                } else {
                                                    val = parseInt(rawVal) || 0;
                                                }

                                                if (stat.k === 'possession') {
                                                    const safeVal = Math.min(100, Math.max(0, val));
                                                    setMatchStats({
                                                        ...matchStats,
                                                        home: { ...matchStats.home, possession: safeVal },
                                                        away: { ...matchStats.away, possession: 100 - safeVal }
                                                    });
                                                } else {
                                                    setMatchStats({ ...matchStats, home: { ...matchStats.home, [stat.k]: val } });
                                                }
                                            }}
                                            className={`w-16 h-10 bg-black/40 text-center text-sm font-black border transition-all outline-none rounded-none ${canEditScores ? 'border-white/10 focus:border-red-600 text-white' : 'border-transparent text-neutral-500'}`}
                                        />
                                        <div className="flex-1 text-center">
                                            <div className="text-[10px] font-black uppercase text-neutral-500 group-hover:text-white transition-colors tracking-widest">
                                                {stat.l}
                                            </div>
                                            <div className="h-[1px] w-full bg-white/5 mt-1"></div>
                                        </div>
                                        <input 
                                            type="number" 
                                            step={stat.k === 'expectedGoals' ? "0.1" : "1"}
                                            disabled={!canEditScores}
                                            value={matchStats.away[stat.k] ?? 0}
                                            onChange={(e) => {
                                                if (!canEditScores) return;
                                                const rawVal = e.target.value;
                                                let val;

                                                if (stat.k === 'expectedGoals') {
                                                    val = parseFloat(rawVal) || 0;
                                                } else {
                                                    val = parseInt(rawVal) || 0;
                                                }

                                                if (stat.k === 'possession') {
                                                    const safeVal = Math.min(100, Math.max(0, val));
                                                    setMatchStats({
                                                        ...matchStats,
                                                        away: { ...matchStats.away, possession: safeVal },
                                                        home: { ...matchStats.home, possession: 100 - safeVal }
                                                    });
                                                } else {
                                                    setMatchStats({ ...matchStats, away: { ...matchStats.away, [stat.k]: val } });
                                                }
                                            }}
                                            className={`w-16 h-10 bg-black/40 text-center text-sm font-black border transition-all outline-none rounded-none ${canEditScores ? 'border-white/10 focus:border-blue-500 text-white' : 'border-transparent text-neutral-500'}`}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* --- PERFORMANCE TAB --- */}
                    {activeTab === 'performance' && (
                        <div className="space-y-12">
                            {/* HOME PLAYERS */}
                            {(userRole === 'admin' || userRole === 'home' || userRole === 'viewer') && (
                            <div>
                                <h3 className="text-xs font-black uppercase text-red-600 mb-4 sticky left-0">Home Player Stats</h3>
                                <div className="overflow-x-auto pb-4 border border-white/5">
                                    <table className="w-full text-left border-collapse whitespace-nowrap">
                                        <thead>
                                            <tr className="bg-black text-[9px] font-black uppercase text-neutral-400">
                                                <th className="p-3 sticky left-0 bg-[#0f0f0f] z-10 w-32 border-r border-white/10">Player</th>
                                                <th className="p-3 text-center min-w-[60px]">Rating</th>
                                                <th className="p-3 text-center min-w-[60px]">Goals</th>
                                                <th className="p-3 text-center min-w-[60px]">Assists</th>
                                                <th className="p-3 text-center min-w-[60px]">Shots</th>
                                                <th className="p-3 text-center min-w-[80px]">Shot Acc%</th>
                                                <th className="p-3 text-center min-w-[60px]">Passes</th>
                                                <th className="p-3 text-center min-w-[80px]">Pass Acc%</th>
                                                <th className="p-3 text-center min-w-[60px]">Dribbles</th>
                                                <th className="p-3 text-center min-w-[80px]">Drib Succ%</th>
                                                <th className="p-3 text-center min-w-[60px]">Tackles</th>
                                                <th className="p-3 text-center min-w-[80px]">Tac Succ%</th>
                                                <th className="p-3 text-center min-w-[60px] text-yellow-500">YC</th>
                                                <th className="p-3 text-center min-w-[60px] text-red-500">RC</th>
                                                <th className="p-3 text-center min-w-[60px]">Fouls</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">Saves</th>
                                                <th className="p-3 text-center min-w-[80px] bg-blue-900/20">Sv Succ%</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">G.Conc</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">CS</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {homeLineup.map((p) => (
                                                <tr key={p.playerId} className={`hover:bg-white/5 ${!canEditHome ? 'opacity-50 pointer-events-none' : ''}`}>
                                                    <td className="p-2 sticky left-0 bg-[#161616] border-r border-white/10 z-10">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-5 h-5 bg-neutral-800 flex items-center justify-center text-[9px] font-bold rounded-full">{p.number}</div>
                                                            <span className="text-[10px] font-bold truncate w-24">{p.name}</span>
                                                        </div>
                                                    </td>
                                                    <td className="p-2"><input type="number" max="10" step="0.1" value={p.stats.rating} onChange={(e) => updatePlayerStat('home', p.playerId, 'rating', e.target.value)} className={`w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none ${getRatingColor(p.stats.rating)}`} /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.goals} onChange={(e) => updatePlayerStat('home', p.playerId, 'goals', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.assists} onChange={(e) => updatePlayerStat('home', p.playerId, 'assists', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.shots} onChange={(e) => updatePlayerStat('home', p.playerId, 'shots', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.shotAcc} onChange={(e) => updatePlayerStat('home', p.playerId, 'shotAcc', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.passes} onChange={(e) => updatePlayerStat('home', p.playerId, 'passes', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.passAcc} onChange={(e) => updatePlayerStat('home', p.playerId, 'passAcc', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.dribbles} onChange={(e) => updatePlayerStat('home', p.playerId, 'dribbles', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.dribbleSuccess} onChange={(e) => updatePlayerStat('home', p.playerId, 'dribbleSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.tackles} onChange={(e) => updatePlayerStat('home', p.playerId, 'tackles', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.tackleSuccess} onChange={(e) => updatePlayerStat('home', p.playerId, 'tackleSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.yellow} onChange={(e) => updatePlayerStat('home', p.playerId, 'yellow', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-yellow-500 outline-none text-yellow-500" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.red} onChange={(e) => updatePlayerStat('home', p.playerId, 'red', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-500 outline-none text-red-500" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.fouls} onChange={(e) => updatePlayerStat('home', p.playerId, 'fouls', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    {/* GK Stats */}
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.saves} onChange={(e) => updatePlayerStat('home', p.playerId, 'saves', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.saveSuccess} onChange={(e) => updatePlayerStat('home', p.playerId, 'saveSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.goalsConceded} onChange={(e) => updatePlayerStat('home', p.playerId, 'goalsConceded', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.cleanSheet} onChange={(e) => updatePlayerStat('home', p.playerId, 'cleanSheet', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            )}

                            {/* AWAY PLAYERS */}
                            {(userRole === 'admin' || userRole === 'away' || userRole === 'viewer') && (
                            <div>
                                <h3 className="text-xs font-black uppercase text-blue-500 mb-4 sticky left-0">Away Player Stats</h3>
                                <div className="overflow-x-auto pb-4 border border-white/5">
                                    <table className="w-full text-left border-collapse whitespace-nowrap">
                                        <thead>
                                            <tr className="bg-black text-[9px] font-black uppercase text-neutral-400">
                                                <th className="p-3 sticky left-0 bg-[#0f0f0f] z-10 w-32 border-r border-white/10">Player</th>
                                                <th className="p-3 text-center min-w-[60px]">Rating</th>
                                                <th className="p-3 text-center min-w-[60px]">Goals</th>
                                                <th className="p-3 text-center min-w-[60px]">Assists</th>
                                                <th className="p-3 text-center min-w-[60px]">Shots</th>
                                                <th className="p-3 text-center min-w-[80px]">Shot Acc%</th>
                                                <th className="p-3 text-center min-w-[60px]">Passes</th>
                                                <th className="p-3 text-center min-w-[80px]">Pass Acc%</th>
                                                <th className="p-3 text-center min-w-[60px]">Dribbles</th>
                                                <th className="p-3 text-center min-w-[80px]">Drib Succ%</th>
                                                <th className="p-3 text-center min-w-[60px]">Tackles</th>
                                                <th className="p-3 text-center min-w-[80px]">Tac Succ%</th>
                                                <th className="p-3 text-center min-w-[60px] text-yellow-500">YC</th>
                                                <th className="p-3 text-center min-w-[60px] text-red-500">RC</th>
                                                <th className="p-3 text-center min-w-[60px]">Fouls</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">Saves</th>
                                                <th className="p-3 text-center min-w-[80px] bg-blue-900/20">Sv Succ%</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">G.Conc</th>
                                                <th className="p-3 text-center min-w-[60px] bg-blue-900/20">CS</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {awayLineup.map((p) => (
                                                <tr key={p.playerId} className={`hover:bg-white/5 ${!canEditAway ? 'opacity-50 pointer-events-none' : ''}`}>
                                                    <td className="p-2 sticky left-0 bg-[#161616] border-r border-white/10 z-10">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-5 h-5 bg-neutral-800 flex items-center justify-center text-[9px] font-bold rounded-full">{p.number}</div>
                                                            <span className="text-[10px] font-bold truncate w-24">{p.name}</span>
                                                        </div>
                                                    </td>
                                                    <td className="p-2"><input type="number" max="10" step="0.1" value={p.stats.rating} onChange={(e) => updatePlayerStat('away', p.playerId, 'rating', e.target.value)} className={`w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none ${getRatingColor(p.stats.rating)}`} /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.goals} onChange={(e) => updatePlayerStat('away', p.playerId, 'goals', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.assists} onChange={(e) => updatePlayerStat('away', p.playerId, 'assists', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.shots} onChange={(e) => updatePlayerStat('away', p.playerId, 'shots', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.shotAcc} onChange={(e) => updatePlayerStat('away', p.playerId, 'shotAcc', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.passes} onChange={(e) => updatePlayerStat('away', p.playerId, 'passes', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.passAcc} onChange={(e) => updatePlayerStat('away', p.playerId, 'passAcc', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.dribbles} onChange={(e) => updatePlayerStat('away', p.playerId, 'dribbles', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.dribbleSuccess} onChange={(e) => updatePlayerStat('away', p.playerId, 'dribbleSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.tackles} onChange={(e) => updatePlayerStat('away', p.playerId, 'tackles', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.tackleSuccess} onChange={(e) => updatePlayerStat('away', p.playerId, 'tackleSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.yellow} onChange={(e) => updatePlayerStat('away', p.playerId, 'yellow', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-yellow-500 outline-none text-yellow-500" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.red} onChange={(e) => updatePlayerStat('away', p.playerId, 'red', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-500 outline-none text-red-500" /></td>
                                                    <td className="p-2"><input type="number" value={p.stats.fouls} onChange={(e) => updatePlayerStat('away', p.playerId, 'fouls', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-red-600 outline-none" /></td>
                                                    {/* GK Stats */}
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.saves} onChange={(e) => updatePlayerStat('away', p.playerId, 'saves', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.saveSuccess} onChange={(e) => updatePlayerStat('away', p.playerId, 'saveSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.goalsConceded} onChange={(e) => updatePlayerStat('away', p.playerId, 'goalsConceded', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                    <td className="p-2 bg-blue-900/10"><input type="number" value={p.stats.cleanSheet} onChange={(e) => updatePlayerStat('away', p.playerId, 'cleanSheet', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold border-b border-transparent focus:border-blue-500 outline-none" /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            )}
                        </div>
                    )}

                    {/* --- HEAD TO HEAD TAB --- */}
                    {activeTab === 'h2h' && (
                        (() => {
                            const totalH2H = h2hHistory.length;
                            const homeWinPct = totalH2H > 0 ? (h2hStats.homeWins / totalH2H) * 100 : 0;
                            const drawPct = totalH2H > 0 ? (h2hStats.draws / totalH2H) * 100 : 0;
                            const awayWinPct = totalH2H > 0 ? (h2hStats.awayWins / totalH2H) * 100 : 0;

                            const homeColor = homeClub?.primaryColor || '#dc2626';
                            const awayColor = awayClub?.primaryColor || '#2563eb';

                        return (
                        <div className="space-y-8">
                            <h3 className="text-center text-xs font-black uppercase text-neutral-400 tracking-widest">Previous Meetings</h3>
                            
                            {/* Summary Bar */}
                            <div className="flex items-center justify-between px-8 py-4 bg-black/40 border border-white/5">
                                <div className="text-center">
                                    <div className="text-2xl font-black text-red-600">{h2hStats.homeWins}</div>
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">{match.homeTeamName} Wins</div>
                                </div>
                                <div className="text-center border-x border-white/10 px-8">
                                    <div className="text-xl font-black text-white">{h2hStats.draws}</div>
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">Draws</div>
                                </div>
                                <div className="text-center">
                                    <div className="text-2xl font-black text-blue-500">{h2hStats.awayWins}</div>
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">{match.awayTeamName} Wins</div>
                                </div>
                            </div>

                            {/* Progress Bar Graphic */}
                            <div className="px-2">
                                <div className="flex justify-between text-[10px] font-bold uppercase text-neutral-400 mb-2">
                                    <span style={{ color: homeWinPct > 0 ? homeColor : undefined }}>{Math.round(homeWinPct)}%</span>
                                    <span style={{ color: awayWinPct > 0 ? awayColor : undefined }}>{Math.round(awayWinPct)}%</span>
                                </div>
                                <div className="flex h-3 w-full bg-neutral-800 rounded-full overflow-hidden">
                                    <div 
                                        style={{ width: `${homeWinPct}%`, backgroundColor: homeColor, boxShadow: `0 0 10px ${homeColor}80` }} 
                                        className="h-full transition-all duration-1000" 
                                    />
                                    <div style={{ width: `${drawPct}%` }} className="bg-neutral-600 h-full transition-all duration-1000" />
                                    <div 
                                        style={{ width: `${awayWinPct}%`, backgroundColor: awayColor, boxShadow: `0 0 10px ${awayColor}80` }} 
                                        className="h-full transition-all duration-1000" 
                                    />
                                </div>
                            </div>

                            {/* Match List */}
                            <div className="space-y-2">
                                {h2hHistory.length === 0 ? (
                                    <div className="text-center py-8 text-neutral-500 text-xs font-bold uppercase">No previous matches recorded</div>
                                ) : (
                                    h2hHistory.map((h) => {
                                        const dateStr = h.matchDate ? new Date(h.matchDate.seconds * 1000).toLocaleDateString('en-GB') : '-';
                                        return (
                                            <div key={h.id} 
                                                onClick={() => navigate(`/match-report/${h.id}`)}
                                                className="flex items-center justify-between p-3 bg-white/5 hover:bg-white/10 transition-colors border-l-2 border-transparent hover:border-red-600 cursor-pointer"
                                            >
                                                <div className="text-[10px] font-bold text-neutral-500 w-16">{dateStr}</div>
                                                
                                                <div className="flex-1 flex items-center justify-center gap-4">
                                                    <div className="flex items-center gap-2 w-1/3 justify-end">
                                                        <span className={`text-[10px] font-bold uppercase truncate ${h.homeTeamId === match.homeTeamId ? 'text-red-600' : 'text-white'}`}>{h.homeTeamName}</span>
                                                        <img src={h.homeLogo} className="w-6 h-6 object-contain" alt="" />
                                                    </div>
                                                    
                                                    <div className="px-2 py-1 bg-black font-black text-xs min-w-[40px] text-center border border-white/10">
                                                        {h.homeScore} - {h.awayScore}
                                                    </div>

                                                    <div className="flex items-center gap-2 w-1/3 justify-start">
                                                        <img src={h.awayLogo} className="w-6 h-6 object-contain" alt="" />
                                                        <span className={`text-[10px] font-bold uppercase truncate ${h.awayTeamId === match.homeTeamId ? 'text-red-600' : 'text-white'}`}>{h.awayTeamName}</span>
                                                    </div>
                                                </div>

                                                <div className="text-[9px] font-bold text-neutral-600 w-12 text-right">FT</div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                        );
                        })()
                    )}
                </div>
            </div>
        </div>
    </div>
  );
}


export default MatchReport;