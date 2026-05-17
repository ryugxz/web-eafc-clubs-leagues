import { useState, useEffect } from 'react';
import { auth, db } from './firebase';
import { collection, query, where, getDocs, doc, getDoc, updateDoc, deleteDoc, orderBy, Timestamp } from 'firebase/firestore';
import { Check, X, Loader2, ShieldCheck, AlertTriangle, Trophy, Calendar, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { writeBatch } from 'firebase/firestore';

function AdminDashboard() {
  const navigate = useNavigate();
  const [pendingClubs, setPendingClubs] = useState([]);
  const [leagues, setLeagues] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [actionLoading, setActionLoading] = useState(null);
  const [selectedLeagues, setSelectedLeagues] = useState({});
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  const [seasonStartDate, setSeasonStartDate] = useState("");
  const [seasonEndDate, setSeasonEndDate] = useState("");
  const [breakWeeks, setBreakWeeks] = useState("");

  // States สำหรับ Bulk Reschedule
  const [rescheduleRound, setRescheduleRound] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");

  useEffect(() => {
    const checkAuthAndFetch = async () => {
      if (!auth.currentUser) {
        setLoading(true);
      }

      try {
        const userDoc = await getDoc(doc(db, "players", auth.currentUser?.uid || ""));
        if (userDoc.exists() && userDoc.data().role === 'system_admin') {
          setIsAdmin(true);
          await Promise.all([fetchPendingClubs(), fetchLeagues(), fetchSeasons()]);
        } else {
          setIsAdmin(false);
        }
      } catch (error) {
        console.error("Auth check failed:", error);
      } finally {
        setLoading(false);
      }
    };

    checkAuthAndFetch();
  }, [navigate]);

  const fetchSeasons = async () => {
    try {
      const q = query(collection(db, "seasons"), orderBy("year", "desc"));
      const snapshot = await getDocs(q);
      const seasonList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setSeasons(seasonList);
      if (seasonList.length > 0) {
        setSelectedSeasonId(seasonList[0].id); 
        // โหลด breakWeeks ของ Season ล่าสุด (ตั้งต้น)
        setBreakWeeks(seasonList[0].breakWeeks || "");
      }
    } catch (error) {
      console.error("Error fetching seasons:", error);
    }
  };

  useEffect(() => {
    const seasonDoc = seasons.find(s => s.id === selectedSeasonId);
    if (seasonDoc) {
      setBreakWeeks(seasonDoc.breakWeeks || "");
    }
  }, [selectedSeasonId, seasons]);

  const fetchLeagues = async () => {
    try {
      const querySnapshot = await getDocs(collection(db, "leagues"));
      const leagueList = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLeagues(leagueList);
    } catch (error) {
      console.error("Error fetching leagues:", error);
    }
  };

  const fetchPendingClubs = async () => {
    const q = query(collection(db, "clubs"), where("status", "==", "pending"));
    const querySnapshot = await getDocs(q);
    const clubs = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    setPendingClubs(clubs);
  };

  const handleLeagueChange = (clubId, leagueId) => {
    setSelectedLeagues(prev => ({ ...prev, [clubId]: leagueId }));
  };

  const handleUpdateStatus = async (clubId, newStatus) => {
    if (newStatus === 'active') {
      if (!selectedLeagues[clubId]) {
        alert("กรุณาเลือกลีคให้สโมสรก่อน Approve");
        return;
      }
      if (!selectedSeasonId) {
        alert("ไม่พบข้อมูล Season กรุณาสร้าง Season ก่อน Approve");
        return;
      }
    }

    if (!window.confirm(`Are you sure you want to ${newStatus} this club?`)) return;

    setActionLoading(clubId);
    try {
      const clubRef = doc(db, "clubs", clubId);

      if (newStatus === 'active') {
        await updateDoc(clubRef, {
          status: 'active',
          leagueId: selectedLeagues[clubId],
          seasonId: selectedSeasonId,
          approvedAt: new Date()
        });
        const clubData = pendingClubs.find(c => c.id === clubId);
        if (clubData?.ownerId) {
          const playerRef = doc(db, "players", clubData.ownerId);
          await updateDoc(playerRef, {
            role: 'club_owner',
            clubId: clubId
          });
        }
        alert("Club Approved!");
      } else {
        await deleteDoc(clubRef);
        alert("Club Rejected and Deleted!");
      }

      setPendingClubs(prev => prev.filter(club => club.id !== clubId));
    } catch (error) {
      console.error("Operation failed:", error);
      alert("Error processing request");
    } finally {
      setActionLoading(null);
    }
  };

  const handleGenerateMatches = async () => {
    if (!selectedSeasonId) return alert("Please select a season first");
    if (!seasonStartDate || !seasonEndDate) return alert("กรุณากำหนดวันที่เริ่มและจบฤดูกาลก่อนสร้างตารางแข่ง");

    const confirmGen = window.confirm("ระบบจะสร้างตารางการแข่งขันทั้ง 'เหย้าและเยือน' ตามเวลาจริง (อังคาร-พุธ) ยืนยันไหม?");
    if (!confirmGen) return;

    setLoading(true);
    try {
      const batch = writeBatch(db);
      // ตรวจสอบว่ามีแมตช์สำหรับ Season นี้แล้วหรือไม่
      const existingMatchesQuery = query(collection(db, "matches"), where("seasonId", "==", selectedSeasonId));
      const existingMatchesSnapshot = await getDocs(existingMatchesQuery);
      if (!existingMatchesSnapshot.empty && !window.confirm("มีตารางแข่งสำหรับฤดูกาลนี้อยู่แล้ว คุณต้องการสร้างใหม่และลบของเก่าทิ้งใช่หรือไม่?")) {
        setLoading(false); return;
      }

      const q = query(
        collection(db, "clubs"),
        where("status", "==", "active"),
        where("seasonId", "==", selectedSeasonId)
      );
      const snapshot = await getDocs(q);
      const activeClubs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

      if (activeClubs.length < 2) return alert("ต้องมีอย่างน้อย 2 สโมสร");

      let teams = [...activeClubs];

      if (!existingMatchesSnapshot.empty) {
        existingMatchesSnapshot.docs.forEach(doc => batch.delete(doc.ref));
      }

      // สร้างทีม "BYE" ถ้าจำนวนทีมเป็นเลขคี่
      if (teams.length % 2 !== 0) teams.push({ id: 'bye', nameEn: 'BYE', logoUrl: '' });

      const numTeams = teams.length;
      const roundsInLeg = numTeams - 1;
      const matchesPerRound = numTeams / 2;
      const totalRounds = roundsInLeg * 2;
      
      const skips = breakWeeks.split(',').map(s => parseInt(s.trim())).filter(s => !isNaN(s)).sort((a, b) => a - b);
      const totalWeeks = Math.ceil(totalRounds / 3) + skips.length;

      // ตรวจสอบระยะเวลาเบื้องต้น (1 สัปดาห์แข่ง 3 นัด)
      const start = new Date(seasonStartDate);
      const end = new Date(seasonEndDate);
      const diffDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
      
      if (diffDays < (totalWeeks - 1) * 7) {
        return alert(`ระยะเวลาที่เลือกสั้นเกินไป ฤดูกาลนี้ต้องการอย่างน้อย ${totalWeeks} สัปดาห์ในการแข่งให้ครบ ${totalRounds} นัด`);
      }

      // อัปเดต Season Document ด้วย breakWeeks ที่ใช้ในการสร้างตาราง
      const seasonRef = doc(db, "seasons", selectedSeasonId);
      batch.update(seasonRef, {
        breakWeeks: breakWeeks, // บันทึกค่า breakWeeks ที่ใช้
      });

      const matchesRef = collection(db, "matches");

      // 1. ตั้งต้นที่วันที่เลือก
      let baseDate = new Date(seasonStartDate);
      baseDate.setHours(0, 0, 0, 0);

      // 2. หาวันอังคารแรกที่เริ่มแข่ง (หากเริ่มวันจันทร์ จะหาอังคารถัดไป หากเริ่มวันอังคารจะใช้วันนั้นเลย)
      const currentDay = baseDate.getDay();
      const daysUntilTuesday = (2 - currentDay + 7) % 7;
      baseDate.setDate(baseDate.getDate() + daysUntilTuesday); 

      for (let leg = 0; leg < 2; leg++) {
        let currentTeams = [...teams];

        for (let r = 0; r < roundsInLeg; r++) {
          const actualRound = (leg * roundsInLeg) + r + 1;

          for (let i = 0; i < matchesPerRound; i++) {
            let home = currentTeams[i];
            let away = currentTeams[numTeams - 1 - i];

            if (home.id === 'bye' || away.id === 'bye') continue;

            if (leg === 1) [home, away] = [away, home];

            const matchDate = new Date(baseDate);
            const baseWeekOffset = Math.floor((actualRound - 1) / 3);
            let effectiveWeekOffset = baseWeekOffset;

            // ตรวจสอบเพื่อข้ามสัปดาห์ที่เป็นวันหยุด (Break Weeks)
            for (const skip of skips) {
              if (effectiveWeekOffset + 1 >= skip) {
                effectiveWeekOffset++;
              }
            }

            const roundInWeek = (actualRound - 1) % 3; // ลำดับนัดภายในสัปดาห์นั้น (0, 1, 2)

            matchDate.setDate(baseDate.getDate() + (effectiveWeekOffset * 7));

            if (roundInWeek === 0) {
              matchDate.setHours(22, 30, 0, 0);
            } else if (roundInWeek === 1) {
              matchDate.setHours(23, 0, 0, 0);
            } else {
              matchDate.setDate(matchDate.getDate() + 1); // เลื่อนไปวันพุธ
              matchDate.setHours(23, 0, 0, 0);
            }

            const matchDoc = {
              seasonId: selectedSeasonId,
              leagueId: activeClubs[0].leagueId,
              round: actualRound,
              homeTeamId: home.id,
              homeTeamName: home.nameEn,
              homeLogo: home.logoUrl,
              awayTeamId: away.id,
              awayTeamName: away.nameEn,
              awayLogo: away.logoUrl,
              matchDate: matchDate, // บันทึกเป็น Timestamp ลง Firestore
              seasonStartDate: new Date(seasonStartDate),
              seasonEndDate: new Date(seasonEndDate),
              status: 'scheduled',
              homeScore: 0,
              awayScore: 0,
              venue: home.stadium || "TBC Stadium",
            };

            const newMatchRef = doc(matchesRef);
            batch.set(newMatchRef, matchDoc);
          }
          currentTeams.splice(1, 0, currentTeams.pop());
        }
      }

      await batch.commit();
      alert("สร้างตารางแข่งสำเร็จ! ตรวจสอบเวลาแข่ง อังคาร (22:30, 23:00) และ พุธ (23:00)");
    } catch (error) {
      console.error("Gen Match Error:", error);
      alert("เกิดข้อผิดพลาด");
    } finally {
      setLoading(false);
    }
  };

  const handleBulkReschedule = async () => {
    if (!selectedSeasonId) return alert("Please select a season first.");
    if (!rescheduleRound) return alert("Please specify a Matchday (Round) to reschedule.");
    if (!rescheduleDate || !rescheduleTime) return alert("Please specify the new date and time.");

    const confirmReschedule = window.confirm(`คุณต้องการเลื่อนการแข่งขัน Matchday ${rescheduleRound} ของ Season ${seasons.find(s=>s.id === selectedSeasonId)?.year} ไปยังวันที่ ${rescheduleDate} เวลา ${rescheduleTime} ใช่หรือไม่?`);
    if (!confirmReschedule) return;

    setLoading(true);
    try {
      const newMatchDate = new Date(`${rescheduleDate}T${rescheduleTime}:00`);
      if (isNaN(newMatchDate.getTime())) {
        return alert("รูปแบบวันที่หรือเวลาไม่ถูกต้อง");
      }

      const q = query(
        collection(db, "matches"),
        where("seasonId", "==", selectedSeasonId),
        where("round", "==", parseInt(rescheduleRound))
      );
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        alert(`ไม่พบการแข่งขันสำหรับ Matchday ${rescheduleRound} ใน Season นี้`);
        return;
      }

      const batch = writeBatch(db);
      let matchesUpdatedCount = 0;

      snapshot.docs.forEach(docSnap => {
        const matchRef = doc(db, "matches", docSnap.id);
        // อัปเดตเฉพาะ matchDate และ status หากยังเป็น scheduled
        batch.update(matchRef, {
          matchDate: Timestamp.fromDate(newMatchDate),
          status: 'scheduled', // รีเซ็ตสถานะเป็น scheduled หากมีการเลื่อน
          // หากต้องการเก็บเวลาที่เลื่อน ให้เพิ่ม field เช่น rescheduledAt: new Date()
        });
        matchesUpdatedCount++;
      });

      await batch.commit();

      alert(`เลื่อนการแข่งขัน Matchday ${rescheduleRound} จำนวน ${matchesUpdatedCount} คู่สำเร็จแล้ว!`);
      // Clear reschedule inputs
      setRescheduleRound("");
      setRescheduleDate("");
      setRescheduleTime("");
    } catch (error) {
      console.error("Bulk Reschedule Error:", error);
      alert("เกิดข้อผิดพลาดในการเลื่อนการแข่งขัน: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-highest text-white">
        <Loader2 className="animate-spin text-red-600" size={48} />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-highest text-white p-4">
        <AlertTriangle className="text-red-600 mb-4" size={64} />
        <h1 className="text-2xl font-black uppercase tracking-tighter">Access Denied</h1>
        <p className="text-neutral-high mt-2">คุณไม่มีสิทธิ์เข้าถึงหน้านี้</p>
        <button onClick={() => navigate('/')} className="mt-6 text-red-600 font-bold uppercase underline">Back to Home</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-highest text-white p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 border-b border-white/5 pb-8">
          <div className="flex items-center space-x-4">
            <ShieldCheck className="text-red-600" size={40} />
            <div>
              <h1 className="text-3xl font-black uppercase tracking-tighter leading-none">
                System <span className="text-red-600">Admin</span>
              </h1>
              <p className="text-neutral-high text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Control Panel</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button 
              onClick={handleGenerateMatches}
              className="flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-5 py-2.5 rounded-none text-[10px] font-black uppercase tracking-widest transition-all"
            >
              <Check size={14} /> Auto Gen Matches
            </button>
            <button 
              onClick={() => navigate('/admin/seasons')}
              className="flex items-center gap-2 bg-neutral-higher hover:bg-white/10 border border-white/10 px-5 py-2.5 rounded-none text-[10px] font-black uppercase tracking-widest transition-all"
            >
              <Calendar size={14} className="text-red-600" /> Season Control
            </button>
            <button 
              onClick={() => navigate('/admin/leagues')}
              className="flex items-center gap-2 bg-neutral-higher hover:bg-white/10 border border-white/10 px-5 py-2.5 rounded-none text-[10px] font-black uppercase tracking-widest transition-all"
            >
              <Trophy size={14} className="text-red-600" /> Manage Leagues
            </button>
          </div>
        </header>

        {/* ส่วนกำหนดระยะเวลาฤดูกาล */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-neutral-higher/50 p-6 border border-white/5 mb-8 shadow-inner">
          <div>
            <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Season Start Date</label>
            <input 
              type="date" 
              value={seasonStartDate}
              onChange={(e) => setSeasonStartDate(e.target.value)}
              className="w-full bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600 [color-scheme:dark]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Season End Date</label>
            <input 
              type="date" 
              value={seasonEndDate}
              onChange={(e) => setSeasonEndDate(e.target.value)}
              className="w-full bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600 [color-scheme:dark]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Break Weeks (e.g. 4, 8)</label>
            <input 
              type="text" 
              placeholder="ระบุเลขสัปดาห์ที่จะเว้น (เช่น 4, 8)"
              value={breakWeeks}
              onChange={(e) => setBreakWeeks(e.target.value)}
              className="w-full bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600"
            />
          </div>
        </div>

        {/* ส่วน Bulk Reschedule Matches */}
        <div className="bg-neutral-higher/50 p-6 border border-white/5 mb-8 shadow-inner">
          <h2 className="text-sm font-black uppercase tracking-[0.2em] mb-4 flex items-center text-white">
            <Clock size={16} className="mr-2 text-yellow-500" /> Bulk Reschedule Matches
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Matchday (Round)</label>
              <input 
                type="number" 
                value={rescheduleRound}
                onChange={(e) => setRescheduleRound(e.target.value)}
                className="w-full bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600"
                placeholder="e.g. 1"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">New Date</label>
              <input 
                type="date" 
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="w-full bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600 [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-neutral-high uppercase mb-2 tracking-widest">Matchday (Round)</label>
              <div className="flex gap-2">
                      <input 
                        type="time" 
                        value={rescheduleTime}
                        onChange={(e) => setRescheduleTime(e.target.value)}
                        className="flex-1 bg-neutral-highest border border-white/10 px-4 py-3 text-xs font-bold text-white outline-none focus:border-red-600 [color-scheme:dark]"
                      />
                      <button 
                        onClick={handleBulkReschedule}
                        className="bg-yellow-600 hover:bg-yellow-700 px-4 py-3 text-[10px] font-black uppercase tracking-widest transition-all"
                      >
                        Update
                      </button>
                </div>
              </div>
            </div>
          </div>
        {pendingClubs.length === 0 ? (
          <div className="bg-neutral-higher p-20 text-center border border-white/5 rounded-none">
            <p className="text-neutral-high font-bold uppercase tracking-widest opacity-50">No pending requests at the moment.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            <h2 className="text-sm font-black uppercase italic text-neutral-high mb-2">Pending Approvals ({pendingClubs.length})</h2>
            {pendingClubs.map((club) => (
              <div key={club.id} className="bg-neutral-higher border border-white/5 p-6 rounded-none flex flex-col lg:flex-row items-center justify-between group hover:border-red-600/30 transition-all shadow-xl">
                <div className="flex items-center space-x-6 flex-1">
                  <div className="w-16 h-16 bg-neutral-highest rounded-none flex items-center justify-center border border-white/5 shadow-inner">
                    {club.logoUrl ? (
                      <img src={club.logoUrl} className="w-12 h-12 object-contain" alt="club logo" />
                    ) : (
                      <div className="text-[10px] text-neutral-high font-black">NO LOGO</div>
                    )}
                  </div>
                  <div>
                    <h3 className="text-xl font-black uppercase italic tracking-tighter">
                      {club.nameEn} <span className="text-neutral-high text-xs ml-2 not-italic font-bold">({club.shortName})</span>
                    </h3>
                    <p className="text-neutral-high text-[10px] font-bold uppercase mt-1 tracking-wider">
                      Stadium: <span className="text-white">{club.stadium}</span> | Nationality: <span className="text-white">{club.nationality}</span>
                    </p>
                    <p className="text-[9px] text-red-600 font-black uppercase mt-1">Requested by: {club.ownerName || 'Unknown'}</p>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row items-center space-y-3 md:space-y-0 md:space-x-4 mt-6 lg:mt-0 w-full lg:w-auto">
                  <div className="relative w-full md:w-64">
                    <select
                      value={selectedLeagues[club.id] || ""}
                      onChange={(e) => handleLeagueChange(club.id, e.target.value)}
                      className="w-full h-11 bg-neutral-highest border border-white/10 px-4 rounded-none text-[10px] font-black uppercase tracking-widest outline-none focus:border-red-600 appearance-none text-white cursor-pointer"
                    >
                      <option value="" className="bg-neutral-higher">-- SELECT LEAGUE --</option>
                      {leagues.map((league) => (
                        <option key={league.id} value={league.id} className="bg-neutral-higher">
                          {league.name}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-red-600">
                      <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
                    </div>
                  </div>

                  <div className="flex space-x-2 w-full md:w-auto">
                    <button 
                      disabled={actionLoading !== null}
                      onClick={() => handleUpdateStatus(club.id, 'rejected')}
                      className="p-3 bg-neutral-highest hover:bg-red-600 hover:text-white transition-all rounded-none text-neutral-high border border-white/5 disabled:opacity-50"
                      title="Reject and Delete"
                    >
                      <X size={20} />
                    </button>
                    <button 
                      disabled={actionLoading !== null}
                      onClick={() => handleUpdateStatus(club.id, 'active')}
                      className="flex-1 flex items-center justify-center space-x-2 bg-red-600 px-8 py-3 font-black uppercase text-xs hover:bg-green-600 transition-all disabled:opacity-50 whitespace-nowrap text-white"
                    >
                      {actionLoading === club.id ? (
                        <Loader2 className="animate-spin" size={16} />
                      ) : (
                        <>
                          <Check size={16} />
                          <span>Approve</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


export default AdminDashboard;