import { useState, useEffect } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
// --- Import Firebase Config ---
import { db } from './firebase';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';

function Standings() {
  const navigate = useNavigate();
  const [seasons, setSeasons] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState("");
  const [standings, setStandings] = useState([]);
  const [loading, setLoading] = useState(true);

  // 1. ดึงข้อมูล Seasons ทั้งหมด
  useEffect(() => {
    const fetchSeasons = async () => {
      try {
        const q = query(collection(db, "seasons"), orderBy("createdAt", "desc"));
        const snapshot = await getDocs(q);
        const seasonsList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(seasonsList);
        if (seasonsList.length > 0) {
          setSelectedSeason(seasonsList[0].year);
        }
      } catch (error) {
        console.error("Error fetching seasons:", error);
      }
    };
    fetchSeasons();
  }, []);

  // 2. ดึงข้อมูล Clubs ตาม Season ที่เลือกมาทำตารางคะแนน
  useEffect(() => {
    const fetchStandings = async () => {
      if (!selectedSeason) return;
      try {
        setLoading(true);
        // หา seasonId จากชื่อปีที่เลือก
        const currentSeason = seasons.find(s => s.year === selectedSeason);
        if (!currentSeason) {
            setLoading(false);
            return;
        }
        
        // 1. ดึงข้อมูล Clubs ใน Season นี้
        const clubsQ = query(collection(db, "clubs"), where("seasonId", "==", currentSeason.id));
        const clubsSnapshot = await getDocs(clubsQ);
        
        const clubsMap = {};
        clubsSnapshot.docs.forEach(doc => {
            const data = doc.data();
            clubsMap[doc.id] = {
                id: doc.id,
                team: data.nameEn,
                logo: data.logoUrl,
                pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0,
                results: [],
                next: null
            };
        });

        // 2. ดึงข้อมูล Matches ใน Season นี้ (เรียงตามวันที่)
        const matchesQ = query(
            collection(db, "matches"),
            where("seasonId", "==", currentSeason.id),
            orderBy("matchDate", "asc")
        );
        const matchesSnapshot = await getDocs(matchesQ);
        const matches = matchesSnapshot.docs.map(d => d.data());

        // 3. คำนวณสถิติ
        matches.forEach(match => {
            const isFinished = match.status === 'finished' || match.updatedAt;
            const home = clubsMap[match.homeTeamId];
            const away = clubsMap[match.awayTeamId];

            if (home && away) {
                if (isFinished) {
                    const hScore = parseInt(match.homeScore) || 0;
                    const aScore = parseInt(match.awayScore) || 0;

                    // Update Home Stats
                    home.pl++;
                    home.gf += hScore;
                    home.ga += aScore;
                    home.gd += (hScore - aScore);
                    if (hScore > aScore) { home.w++; home.pts += 3; home.results.push('W'); }
                    else if (hScore === aScore) { home.d++; home.pts += 1; home.results.push('D'); }
                    else { home.l++; home.results.push('L'); }

                    // Update Away Stats
                    away.pl++;
                    away.gf += aScore;
                    away.ga += hScore;
                    away.gd += (aScore - hScore);
                    if (aScore > hScore) { away.w++; away.pts += 3; away.results.push('W'); }
                    else if (aScore === hScore) { away.d++; away.pts += 1; away.results.push('D'); }
                    else { away.l++; away.results.push('L'); }

                } else {
                    // ยังไม่แข่ง -> หา Next Match (คู่แข่ง)
                    // เนื่องจาก matches เรียงตามวันที่ asc อยู่แล้ว คู่แรกที่เจอและยังไม่แข่ง คือนัดถัดไป
                    if (!home.next) home.next = away.logo;
                    if (!away.next) away.next = home.logo;
                }
            }
        });

        // 4. แปลงข้อมูลและเติม Form ให้ครบ 5 นัด (ถ้าต้องการ)
        const formattedStandings = Object.values(clubsMap).map(club => {
            // เอาแค่ 5 นัดล่าสุด
            const recentForm = club.results.slice(-5);
            return {
                ...club,
                form: recentForm, 
                next: club.next || ""
            };
        });

        // Sort ตามคะแนน (Points) และผลต่างประตู (GD)
        formattedStandings.sort((a, b) => b.pts - a.pts || b.gd - a.gd);
        
        // อัปเดตอันดับ (Position) หลังการ Sort
        const finalData = formattedStandings.map((item, idx) => ({ ...item, pos: idx + 1 }));
        
        setStandings(finalData);
      } catch (error) {
        console.error("Error fetching standings:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchStandings();
  }, [selectedSeason, seasons]);

  const getZoneColor = (pos) => {
    if (pos <= 2) return { borderColor: '#102de6' }; // AACL
    if (pos === 3) return { borderColor: '#ff6900' }; // AAEL
    if (pos >= 14) return { borderColor: '#dc2626' }; // Relegation
    return { borderColor: 'transparent' };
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
          <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter mb-3">
            STANDIN<span className="text-red-600">GS</span>
          </h1>
          
          <div className="flex justify-center mt-8">
            <div className="relative group w-full sm:w-64">
              <select 
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 transition-all rounded-none"
              >
                {seasons.map(s => (
                  <option key={s.id} value={s.year} className="bg-neutral-higher">
                    Season {s.year}
                  </option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Table Section */}
      <div className="container mx-auto mt-4 md:mt-8 max-w-7xl">
        <div className="bg-neutral-higher shadow-2xl overflow-x-auto rounded-none border border-white/5 no-scrollbar">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-neutral-highest border-b border-white/10">
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high w-16 text-center">Pos</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high">Team</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">Pl</th>
                <th className="p-5 text-[12px] font-black uppercase text-white text-center bg-red-600/10">Pts</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">W</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">D</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">L</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">GF</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">GA</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">GD</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center">Form</th>
                <th className="p-5 text-[12px] font-black uppercase text-neutral-high text-center w-16">Next</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {standings.map((row) => (
                <tr 
                  key={row.pos} 
                  onClick={() => navigate(`/clubs/${row.id}`)}
                  className="hover:bg-neutral-highest/50 transition-colors border-b border-white/5 cursor-pointer" 
                  style={{ borderLeft: `4px solid ${getZoneColor(row.pos).borderColor}` }}
                >           
                  <td className="p-5 text-sm font-black text-center">{row.pos}</td>
                  <td className="p-5">
                    <div className="flex items-center space-x-4">
                      <img src={row.logo} alt="" className="w-8 h-8 object-contain" />
                      <span className="text-sm font-black uppercase tracking-tighter">{row.team}</span>
                    </div>
                  </td>
                  <td className="p-5 text-sm font-bold text-center text-neutral-high">{row.pl}</td>
                  <td className="p-5 text-sm font-black text-center bg-red-600/10 text-white">{row.pts}</td>
                  <td className="p-5 text-sm font-bold text-center text-emerald-500">{row.w}</td>
                  <td className="p-5 text-sm font-bold text-center text-neutral-high">{row.d}</td>
                  <td className="p-5 text-sm font-bold text-center text-red-500">{row.l}</td>
                  <td className="p-5 text-sm font-bold text-center text-neutral-high">{row.gf}</td>
                  <td className="p-5 text-sm font-bold text-center text-neutral-high">{row.ga}</td>
                  <td className="p-5 text-sm font-black text-center">{row.gd > 0 ? `+${row.gd}` : row.gd}</td>
                  <td className="p-5 text-center">
                    <div className="flex justify-center space-x-1">
                      {row.form.map((res, idx) => (
                        <span key={idx} className={`w-5 h-5 flex items-center justify-center text-[9px] font-black text-white
                          ${res === 'W' ? 'bg-emerald-600' : res === 'D' ? 'bg-neutral-high' : res === 'L' ? 'bg-red-600' : 'bg-neutral-800'}`}>
                          {res}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="p-5 text-center">
                    {row.next && <img src={row.next} alt="Next" className="w-8 h-8 object-contain mx-auto" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Legend Section (คงเดิม) */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-12 pb-20">
          <div className="space-y-4">
            <h4 className="text-[11px] font-black uppercase tracking-[0.2em] text-white mb-6">Qualification / Relegation</h4>
            <div className="flex items-center space-x-4 text-[10px] font-black uppercase tracking-widest text-neutral-high">
              <span className="w-3 h-3 bg-[#102de6]"></span>
              <span>AACL - Asian Alliance Champion League</span>
            </div>
            <div className="flex items-center space-x-4 text-[10px] font-black uppercase tracking-widest text-neutral-high">
              <span className="w-3 h-3 bg-[#ff6900]"></span>
              <span>AAEL - Asian Alliance Ecstatic League</span>
            </div>
            <div className="flex items-center space-x-4 text-[10px] font-black uppercase tracking-widest text-neutral-high">
              <span className="w-3 h-3 bg-red-600"></span>
              <span>Relegated to the Championship</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 bg-neutral-higher p-8 border border-white/5 shadow-2xl h-fit">
             <div className="space-y-3">
               <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">PL</span> Played</p>
               <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">Pts</span> Points</p>
               <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">W-D-L</span> Won-Draw-Lost</p>
             </div>
             <div className="space-y-3">
               <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">GF / GA</span> Goals For / Against</p>
               {/* <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">GA</span> Goals Against</p> */}
               <p className="text-[10px] font-black uppercase tracking-tighter"><span className="text-neutral-high mr-2">GD</span> Goals Difference</p>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Standings;