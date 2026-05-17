import { useState, useEffect, useMemo } from 'react';
import { db } from './firebase'; 
import { query, collection, getDocs, orderBy } from 'firebase/firestore';
import { Search, ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import defaultProfile from '../src/images/player-profile.png';

import countries from 'world-countries';

function Transfers() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedClub, setSelectedClub] = useState("All Clubs");
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  
  const [seasons, setSeasons] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [players, setPlayers] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);

  const countryOptions = useMemo(() => 
      countries.map(c => ({
        value: c.name.common,
        label: `${c.name.common}`,
        flag: c.flag,
        code: c.cca2.toLowerCase()
      })).sort((a, b) => a.value.localeCompare(b.value))
    , []);

  const getFlagCode = (countryName) => {
    if (!countryName) return null;
    const option = countryOptions.find(o => o.value.toLowerCase() === countryName.toLowerCase());
    return option ? option.code : null;
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [seasonSnap, clubSnap, playerSnap, memberSnap] = await Promise.all([
          getDocs(query(collection(db, "seasons"), orderBy("year", "desc"))),
          getDocs(collection(db, "clubs")),
          getDocs(collection(db, "players")),
          getDocs(collection(db, "memberships"))
        ]);

        const seasonList = seasonSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(seasonList);
        if (seasonList.length > 0) setSelectedSeasonId(seasonList[0].id);

        setClubs(clubSnap.docs.map(doc => ({ 
          id: doc.id, 
          ...doc.data(),
          name: doc.data().nameEn || doc.data().name
        })));
        setPlayers(playerSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        setMemberships(memberSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const clubsWithTransfers = useMemo(() => {
    if (!selectedSeasonId || seasons.length === 0) return [];
    
    const playerMap = Object.fromEntries(players.map(p => [
      p.uid || p.id, 
      { 
        ...p, 
        finalName: p.eagameID || p.psnID || p.displayName || "Unknown Player"
      }
    ]));
    
    const clubMap = Object.fromEntries(clubs.map(c => [c.id, c]));
    const currentSeasonIdx = seasons.findIndex(s => s.id === selectedSeasonId);
    const prevSeason = seasons[currentSeasonIdx + 1];

    return clubs.map(club => {
      // --- INCOMINGS Logic ---
      // ถ้า membership ไม่มี seasonId ให้ยอมรับเข้ามาก่อนเพื่อให้แสดงผลข้อมูลที่มีอยู่
      const currentActiveMembers = memberships.filter(m => 
        m.clubId === club.id && 
        (m.seasonId === selectedSeasonId || !m.seasonId) && 
        m.status === 'active'
      );

      // --- INCOMINGS Logic ---
      const incomings = currentActiveMembers.map(member => {
        const player = playerMap[member.userId];

        // ค้นหาการย้าย "ก่อนหน้า" ที่ใกล้ที่สุด (ไม่ว่าจะ Season ไหน)
        // โดยหา Record ที่ไม่ใช่คลับปัจจุบัน และ User เดียวกัน
        const previousRecord = memberships
          .filter(m => m.userId === member.userId && m.clubId !== club.id)
          .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))[0]; 

        let fromClubName = "Free Agent";
        if (previousRecord) {
          fromClubName = clubMap[previousRecord.clubId]?.nameEn || previousRecord.clubName || "Free Agent";
        }

        return {
          id: member.id || Math.random().toString(),
          name: player?.finalName || member.userName || "Unknown Player",
          photo: player?.profilePicture || member.userPhoto || null,
          nation: player?.nationality || "Thailand",
          fromTo: fromClubName,
          fromToId: previousRecord?.clubId // เก็บ ID ไว้ใช้หาโลโก้
        };
      });

      // --- OUTGOINGS Logic ---
      // ดึงคนที่มีสถานะ 'left' จากสโมสรนี้
      const midSeasonLeft = memberships.filter(m => 
        m.clubId === club.id && 
        (m.seasonId === selectedSeasonId || !m.seasonId) && 
        m.status === 'left'
      );

      const midSeasonOut = midSeasonLeft.map(member => {
        const player = playerMap[member.userId];
        
        // หาว่าหลังจากออกจากที่นี่ ไปโผล่ที่ไหนล่าสุด
        const nextMove = memberships
          .filter(m => m.userId === member.userId && m.clubId !== club.id && m.status === 'active')
          .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))[0];

        return {
          id: member.id,
          name: player?.finalName || member.userName || "Unknown Player",
          photo: player?.profilePicture || member.userPhoto || null,
          nation: player?.nationality || "Thailand",
          fromTo: nextMove ? (clubMap[nextMove.clubId]?.nameEn || nextMove.clubName) : "Free Agent",
          fromToId: nextMove?.clubId
        };
      });
      

      // กรองรายชื่อซ้ำ (ถ้ามี)
      const uniqueOutgoings = Array.from(new Map(midSeasonOut.map(item => [item.id, item])).values());

      return { ...club, data: { incomings, outgoings: uniqueOutgoings } };
    });
  }, [selectedSeasonId, clubs, players, memberships, seasons]);

  const filteredTransfers = useMemo(() => {
    return clubsWithTransfers.filter(club => {
      const matchesClub = selectedClub === "All Clubs" || club.name === selectedClub;
      
      if (searchTerm !== "") {
        const hasSearchingPlayer = [
          ...(club.data?.incomings || []), 
          ...(club.data?.outgoings || [])
        ].some(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()));
        return matchesClub && hasSearchingPlayer;
      }

      return matchesClub;
    });
  }, [clubsWithTransfers, selectedClub, searchTerm]);

  const getClubLogo = (clubNameOrId) => {
    if (!clubNameOrId || clubNameOrId === "Free Agent") return null;
    const club = clubs.find(c => 
      c.id === clubNameOrId || 
      c.nameEn === clubNameOrId || 
      c.name === clubNameOrId
    );
    return club?.logoUrl || club?.logo || null;
  };

  if (loading) return (
    <div className="min-h-screen bg-neutral-highest flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-highest font-sans text-white pb-20">
      {/* --- UI Content (Header, Selects, etc.) --- */}
      <div className="bg-neutral-higher border-b border-neutral-highest/50 pt-12 pb-10 px-4 sticky top-0 z-50 shadow-2xl">
        <div className="container mx-auto text-center max-w-4xl">
          <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter mb-4">
            TRANSFE<span className="text-red-600">RS</span>
          </h1>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-8">
            {/* Search Player */}
            <div className="relative group">
              <input 
                type="text" 
                placeholder="SEARCH PLAYER..."
                className="w-full bg-neutral-highest text-white px-10 py-3 font-bold uppercase tracking-wider text-[12px] outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-high group-hover:text-red-600 transition-colors" size={16} />
            </div>

            {/* Select Season */}
            <div className="relative group w-full">
              <select 
                value={selectedSeasonId}
                onChange={(e) => setSelectedSeasonId(e.target.value)}
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
              >
                {seasons.map(s => (
                  <option key={s.id} value={s.id} className="bg-neutral-higher">
                    Season {s.year}
                  </option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>

            {/* Select Club */}
            <div className="relative group w-full">
              <select 
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                value={selectedClub}
                onChange={(e) => setSelectedClub(e.target.value)}
              >
                <option value="All Clubs" className="bg-neutral-higher">All Clubs</option>
                {clubs.map(c => (
                  <option key={c.id} value={c.nameEn} className="bg-neutral-higher">
                    {c.nameEn}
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

      {/* --- List Section --- */}
      <div className="container mx-auto mt-8 max-w-7xl space-y-12">
        {filteredTransfers.length === 0 ? (
          <div className="text-center py-20 bg-neutral-higher border border-white/5">
             <p className="text-neutral-high font-black uppercase tracking-widest">No Transfers data for this season</p>
          </div>
        ) : (
          filteredTransfers.map((club) => (
            <div key={club.id} className="relative bg-neutral-higher shadow-2xl border border-white/5 overflow-hidden transition-transform hover:scale-[1.01]">
              <img src={club.logoUrl} alt="watermark" className="absolute -right-8 -bottom-8 w-48 h-48 opacity-[0.03] grayscale pointer-events-none" />
              <div className="flex items-center space-x-4 p-6 bg-neutral-highest/50 border-b border-white/5">
                <img src={club.logoUrl || "https://via.placeholder.com/60"} alt="logo" className="w-12 h-12 object-contain" />
                <h2 className="text-3xl font-black uppercase tracking-tighter">{club.name}</h2>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 lg:divide-x divide-white/5">
                {/* INCOMINGS */}
                <div className="p-8">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-high">
                      INCOMINGS <span className="text-emerald-500 ml-2">[{club.data.incomings.length}]</span>
                    </h3>
                    <div className="flex items-center text-emerald-500 font-black text-[10px] tracking-widest uppercase">
                      <ArrowRight size={14} className="mr-2" /> FROM
                    </div>
                  </div>
                  <div className="space-y-3 border-l-4 border-emerald-500 pl-5">
                    {club.data.incomings.map((p) => {
                      const flagCode = getFlagCode(p.nation);
                      const logoSrc = getClubLogo(p.fromTo);

                      return (
                        <div key={p.id} className="flex items-center bg-neutral-highest/40 p-4 border border-white/5 hover:bg-neutral-highest transition-all group">
                          {/* รูปนักเตะ */}
                          <img src={p.photo || defaultProfile} alt={p.name} className="w-12 h-12 rounded-none bg-neutral-higher mr-4 border border-white/10 p-0.5" />
                          
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-black uppercase text-white truncate group-hover:text-emerald-500 transition-colors">{p.name}</p>
                            
                            {/* แสดงธงชาติ + ชื่อประเทศ (เช่น TH-Thailand) */}
                            <div className="flex items-center mt-1 space-x-2">
                              {flagCode && (
                                <img 
                                  src={`https://flagcdn.com/w20/${flagCode}.png`} 
                                  alt="flag" 
                                  className="w-4 h-auto opacity-80" 
                                />
                              )}
                              <p className="text-[10px] font-bold text-neutral-high uppercase tracking-tighter">
                                {flagCode ? `${flagCode.toUpperCase()} - ${p.nation}` : p.nation}
                              </p>
                            </div>
                          </div>

                          {/* โลโก้สโมสรต้นทาง/ปลายทาง */}
                          {/* โลโก้สโมสรต้นทาง/ปลายทาง */}
<div className="flex flex-col items-center mx-6 min-w-[60px]">
  {!logoSrc ? (
    <div className="text-[9px] font-black text-neutral-high border border-white/10 px-2 py-1 rounded-sm uppercase">
      Free Agent
    </div>
  ) : (
    <>
      <img 
        src={logoSrc} 
        alt={p.fromTo} 
        className="w-10 h-10 object-contain grayscale group-hover:grayscale-0 transition-all opacity-50 group-hover:opacity-100" 
      />
      <span className="text-[8px] mt-1 text-neutral-high/50 font-bold uppercase text-center max-w-[80px] truncate">
        {p.fromTo}
      </span>
    </>
  )}
</div>
                          <div className="px-3 py-1.5 bg-emerald-600 text-[9px] font-black text-white uppercase">JOINED</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* OUTGOINGS */}
                <div className="p-8">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-high">
                      OUTGOINGS <span className="text-red-600 ml-2">[{club.data.outgoings.length}]</span>
                    </h3>
                    <div className="flex items-center text-red-600 font-black text-[10px] tracking-widest uppercase">
                      TO <ArrowRight size={14} className="ml-2" />
                    </div>
                  </div>
                  <div className="space-y-3 border-l-4 border-red-600 pl-5">
                    {club.data.outgoings.map((p) => {
                      const flagCode = getFlagCode(p.nation);
                      const logoSrc = getClubLogo(p.fromTo);

                      return (
                        <div key={p.id} className="flex items-center bg-neutral-highest/40 p-4 border border-white/5 hover:bg-neutral-highest transition-all group">
                          {/* รูปนักเตะ */}
                          <img src={p.photo || defaultProfile} alt={p.name} className="w-12 h-12 rounded-none bg-neutral-higher mr-4 border border-white/10 p-0.5" />
                          
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-black uppercase text-white truncate group-hover:text-red-600 transition-colors">{p.name}</p>
                            
                            {/* แสดงธงชาติ */}
                            <div className="flex items-center mt-1 space-x-2">
                              {flagCode && (
                                <img 
                                  src={`https://flagcdn.com/w20/${flagCode}.png`} 
                                  alt="flag" 
                                  className="w-4 h-auto opacity-80" 
                                />
                              )}
                              <p className="text-[10px] font-bold text-neutral-high uppercase tracking-tighter">
                                {flagCode ? `${flagCode.toUpperCase()} - ${p.nation}` : p.nation}
                              </p>
                            </div>
                          </div>

                          {/* โลโก้สโมสรปลายทาง */}
                          {/* โลโก้สโมสรต้นทาง/ปลายทาง */}
<div className="flex flex-col items-center mx-6 min-w-[60px]">
  {!logoSrc ? (
    <div className="text-[9px] font-black text-neutral-high border border-white/10 px-2 py-1 rounded-sm uppercase">
      Free Agent
    </div>
  ) : (
    <>
      <img 
        src={logoSrc} 
        alt={p.fromTo} 
        className="w-10 h-10 object-contain grayscale group-hover:grayscale-0 transition-all opacity-50 group-hover:opacity-100" 
      />
      <span className="text-[8px] mt-1 text-neutral-high/50 font-bold uppercase text-center max-w-[80px] truncate">
        {p.fromTo}
      </span>
    </>
  )}
</div>
                          <div className="px-3 py-1.5 bg-red-600 text-[9px] font-black text-white uppercase">LEFT</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default Transfers;