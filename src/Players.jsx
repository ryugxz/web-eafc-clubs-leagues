import { useState, useMemo, useEffect } from 'react';
import { ChevronDown, ChevronUp, Search, Loader2 } from 'lucide-react';
import defaultProfile from '../src/images/player-profile.png'; 
import countries from 'world-countries';
import { useNavigate } from 'react-router-dom';

// --- Import Firebase Config ---
import { db } from './firebase';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';

const ROLES_LIST = ["Goalkeepers", "Defenders", "Midfielders", "Forwards"];

function Players() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedClub, setSelectedClub] = useState("All Clubs");
  const [selectedRole, setSelectedRole] = useState("All Positions");
  const [selectedSeason, setSelectedSeason] = useState("All Seasons");
  const [openClub, setOpenClub] = useState(null);
  
  // Data State
  const [clubsData, setClubsData] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [loading, setLoading] = useState(true);

  // --- ดึงข้อมูลจาก Firebase ---
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);

        // ดึงข้อมูล Seasons
        const seasonsSnapshot = await getDocs(query(collection(db, "seasons"), orderBy("createdAt", "desc")));
        const seasonsList = seasonsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(seasonsList);
        if (seasonsList.length > 0) setSelectedSeason(seasonsList[0].year);

        // ดึง Clubs ทั้งหมด
        const clubsSnapshot = await getDocs(collection(db, "clubs"));
        const playersSnapshot = await getDocs(collection(db, "players"));

        const allPlayers = playersSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));

        const formattedClubs = clubsSnapshot.docs.map(doc => {
        const clubData = doc.data(); 

        const clubMembers = allPlayers.filter(p => 
          clubData.members?.includes(p.uid)
        ).map(p => {
          // เพิ่มการ Debug เล็กน้อย (เปิดดูใน Console ได้ถ้ายังไม่ขึ้น)
          // console.log(`Player: ${p.eagameID}, Role: ${p.role}, OwnerID: ${clubData.ownerId}`);

          return {
            uid: p.uid,
            number: p.shirtNumber || "N/A",
            eaid: p.eagameID || p.psnID || "Unknown",
            pos: p.position || null,
            role: mapPositionToRole(p.position),
            nation: p.nationality || null,
            photo: p.profilePicture,
            // เช็คว่าเป็นกัปตัน: ถ้า p.role เป็น Captain หรือ uid ตรงกับเจ้าของสโมสร
            isCaptain: p.role === "Captain" || p.uid === clubData.ownerId,
            isViceCaptain: clubData.viceCaptains?.includes(p.uid)
          };
        });

        return {
          id: doc.id,
          name: clubData.nameEn,
          logo: clubData.logoUrl,
          seasonYear: seasonsList.find(s => s.id === clubData.seasonId)?.year || "Unknown",
          players: clubMembers,
        };
      });

        setClubsData(formattedClubs);
      } catch (error) {
        console.error("Error fetching Firestore data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const mapPositionToRole = (pos) => {
    if (!pos || pos === "N/A") return null;
    if (["GK"].includes(pos)) return "Goalkeepers";
    if (["CB", "RB", "LB", "LWB", "RWB"].includes(pos)) return "Defenders";
    if (["CDM", "CM", "CAM", "LM", "RM"].includes(pos)) return "Midfielders";
    if (["ST", "LW", "RW", "CF"].includes(pos)) return "Forwards";
    return null;
  };
  
  const getFlagCode = (countryName) => {
    if (!countryName || countryName === "N/A") return null;
    const found = countries.find(c => 
      c.name.common.toLowerCase() === countryName.toLowerCase() || 
      c.cca2.toLowerCase() === countryName.toLowerCase()
    );
    return found ? found.cca2.toLowerCase() : "un";
  };

  const getRoleStyle = (roleName) => {
  switch (roleName) {
    case "Goalkeepers": return { color: "text-yellow-500", border: "border-yellow-500", hover: "hover:border-yellow-500", label: "GOALKEEPER" };
    case "Defenders": return { color: "text-blue-600", border: "border-blue-600", hover: "hover:border-blue-600", label: "DEFENDER" };
    case "Midfielders": return { color: "text-green-600", border: "border-green-600", hover: "hover:border-green-600", label: "MIDFIELDER" };
    case "Forwards": return { color: "text-red-600", border: "border-red-600", hover: "hover:border-red-600", label: "ATTACKER" };
    default: return { color: "text-white", border: "border-white", hover: "hover:border-white", label: "UNASSIGNED" };
  }
};

  const PlayerCard = ({ p, style, getFlagCode }) => (
    <div 
      onClick={() => navigate(`/profile/${p.uid}`)}
      className={`group flex items-center bg-neutral-higher p-3 border border-white/5 ${style.hover} cursor-pointer transition-all`}
    >
      <span className={`text-sm font-black text-neutral-high group-hover:${style.color} w-8 text-center`}>
        {p.number}
      </span>
      <div className="w-10 h-10 bg-neutral-highest mr-4 p-0.5 border border-white/10">
        <img src={p.photo || defaultProfile} alt={p.eaid} className="w-full h-full object-cover" />
      </div>
      <div className="flex flex-1 items-center justify-between min-w-0">
        <div className="min-w-0">
          <p className="text-[12px] font-black uppercase truncate text-white leading-none mb-1">
            {p.eaid} 
            {p.isCaptain && <span className="text-red-600 ml-1">C</span>}
            {p.isViceCaptain && <span className="text-yellow-500 ml-1">VC</span>}
          </p>
          <span className="text-[10px] font-black text-neutral-high uppercase leading-none">
            {p.pos || "N/A"}
          </span>
        </div>
        <div className="flex-shrink-0 ml-2 opacity-80 group-hover:opacity-100 transition-opacity">
          {getFlagCode(p.nation) ? (
            <img 
              src={`https://flagcdn.com/w40/${getFlagCode(p.nation)}.png`} 
              alt={p.nation}
              className="w-6 h-auto shadow-sm border border-white/10"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
          ) : (
            <span className="text-[10px] font-bold text-neutral-high">N/A</span>
          )}
        </div>
      </div>
    </div>
  );

  const filteredClubs = clubsData.map(club => {
    if (selectedClub !== "All Clubs" && club.name !== selectedClub) return null;

    const filteredPlayers = club.players.filter(player => {
      const matchesSearch = player.eaid.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesRole = selectedRole === "All Positions" || player.role === selectedRole;
      return matchesSearch && matchesRole;
    });

    if (filteredPlayers.length === 0 && searchTerm !== "") return null;
    return { ...club, players: filteredPlayers };
  }).filter(Boolean);

  const toggleClub = (id) => {
    setOpenClub(openClub === id ? null : id);
  };

  if (loading) return (
    <div className="min-h-screen bg-neutral-highest flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-highest font-sans text-white pb-20">
      {/* --- Filter Section --- */}
      <div className="bg-neutral-higher border-b border-neutral-highest/50 pt-12 pb-10 px-4 sticky top-0 z-50 shadow-2xl">
        <div className="container mx-auto text-center max-w-5xl">
          <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter mb-8">
            ALL PLAY<span className="text-red-600">ERS</span>
          </h1>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {/* Search Input */}
            <div className="relative">
              <input
                type="text"
                placeholder="SEARCH ID..."
                className="w-full bg-neutral-highest text-white px-10 py-3 font-bold uppercase tracking-wider text-[12px] border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 outline-none transition-all rounded-none"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-high" size={16} />
            </div>

            {/* Filter Season */}
            <div className="relative group w-full">
              <select 
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
              >
                <option value="All Seasons" className="bg-neutral-higher">All Seasons</option>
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

            {/* Filter Club */}
            <div className="relative group w-full">
              <select
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                value={selectedClub}
                onChange={(e) => setSelectedClub(e.target.value)}
              >
                <option value="All Clubs" className="bg-neutral-higher">All Clubs</option>
                {clubsData.map((c) => (
                  <option key={c.id} value={c.name} className="bg-neutral-higher">{c.name}</option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>

            {/* Filter Role */}
            <div className="relative group w-full">
              <select
                className="w-full bg-neutral-highest text-white px-5 py-3 font-bold uppercase tracking-wider text-[12px] appearance-none cursor-pointer outline-none border-2 border-neutral-highest hover:border-red-600 focus:border-red-600 transition-all rounded-none"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
              >
                <option value="All Positions" className="bg-neutral-higher">All Positions</option>
                {ROLES_LIST.map((r) => (
                  <option key={r} value={r} className="bg-neutral-higher">{r}</option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-high group-hover:text-red-600 transition-colors">
                <ChevronDown size={16} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* --- Players List --- */}
      <div className="container mx-auto mt-8 max-w-7xl space-y-4">
        {filteredClubs.map((club) => (
          <div key={club.id} className="bg-neutral-higher border border-white/5 shadow-xl">
            <button
              onClick={() => toggleClub(club.id)}
              className="w-full flex items-center justify-between p-4 hover:bg-white/5 transition-all group"
            >
              <div className="flex items-center space-x-6">
                <img src={club.logo} alt="logo" className="w-12 h-12 object-contain" />
                <div className="text-left">
                  <span className="text-2xl font-black uppercase tracking-tighter italic">{club.name}</span>
                  <span className="ml-4 text-xs font-black text-red-600 px-2 py-0.5 tracking-tighter uppercase">
                    {club.players.length} Players
                  </span>
                </div>
              </div>
              <div className={`${openClub === club.id ? "text-red-600" : "text-neutral-high"}`}>
                {openClub === club.id ? <ChevronUp size={24} /> : <ChevronDown size={24} />}
              </div>
            </button>

            {openClub === club.id && (
              <div className="p-8 bg-neutral-highest border-t border-white/5">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                  
                  {/* กลุ่มที่มีตำแหน่งปกติ */}
                  {ROLES_LIST.map((role) => {
                    const playersInRole = club.players.filter((p) => p.role === role);
                    if (playersInRole.length === 0) return null; 
                    const style = getRoleStyle(role);

                    return (
                      <div key={role} className="flex flex-col">
                        <h4 className={`text-[11px] font-black ${style.color} uppercase tracking-[0.2em] border-l-4 ${style.border} pl-3 mb-6`}>
                          {style.label}
                        </h4>
                        <div className="space-y-2">
                          {playersInRole.map((p, idx) => (
                            <PlayerCard key={idx} p={p} style={style} getFlagCode={getFlagCode} />
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {/* กลุ่มที่ไม่มีตำแหน่ง (Unassigned) */}
                  {(() => {
                    const unassignedPlayers = club.players.filter((p) => !p.role);
                    if (unassignedPlayers.length === 0) return null;
                    const style = getRoleStyle("Unknown");

                    return (
                      <div className="flex flex-col">
                        <h4 className={`text-[11px] font-black ${style.color} uppercase tracking-[0.2em] border-l-4 ${style.border} pl-3 mb-6`}>
                          {style.label}
                        </h4>
                        <div className="space-y-2">
                          {unassignedPlayers.map((p, idx) => (
                            <PlayerCard
                              key={idx}
                              p={p}
                              style={style}
                              getFlagCode={getFlagCode}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default Players;