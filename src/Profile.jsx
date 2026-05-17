import { useState, useEffect, useRef, useMemo } from 'react';
import { auth, db } from './firebase';
import { doc, getDoc, updateDoc, query, collection, where, getDocs, orderBy } from 'firebase/firestore';
import { useNavigate, useParams } from 'react-router-dom';
import { onAuthStateChanged, updateEmail, updatePassword } from 'firebase/auth';
import { Loader2 } from 'lucide-react';

// --- Import React Crop ---
import ReactCrop, { centerCrop, makeAspectCrop, convertToPixelCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';

// --- Import Libraries ---
import Select from 'react-select';
import countries from 'world-countries';
import { motion } from 'framer-motion';

import defaultProfile from '../src/images/player-profile.png';
import defaultPortrait from '../src/images/player-portrait-stats.png';
import defaultpitch from '../src/images/pitch.png';
import defaulttrophy from '../src/images/trophy.png';
import defaultball from '../src/images/ball.png';
import defaultshoe from '../src/images/shoe.png';

function Profile() {
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [playerData, setPlayerData] = useState(null);
  const [uploading, setUploading] = useState(false);
  const navigate = useNavigate();
  const [clubData, setClubData] = useState(null);
  const [seasons, setSeasons] = useState([]); 
  const [selectedSeasonId, setSelectedSeasonId] = useState("all-time");
  const [allPlayerMatches, setAllPlayerMatches] = useState([]);
  const [newPassword, setNewPassword] = useState("");

  // --- States สำหรับการ Crop ---
  const [imgSrc, setImgSrc] = useState('');
  const [crop, setCrop] = useState();
  const [completedCrop, setCompletedCrop] = useState();
  const imgRef = useRef(null);

  const { id } = useParams();
  const [isOwnProfile, setIsOwnProfile] = useState(true);

  // --- เตรียมข้อมูลประเทศสำหรับ Dropdown ---
  const countryOptions = useMemo(() => 
    countries.map(c => ({
      value: c.name.common,
      label: `${c.name.common}`,
      flag: c.flag,
      code: c.cca2.toLowerCase()
    })).sort((a, b) => a.value.localeCompare(b.value))
  , []);

  const positionCoordinates = {
      GK: { top: '90%', left: '50%' },
      LB: { top: '72%', left: '15%' }, LCB: { top: '78%', left: '35%' }, CB: { top: '80%', left: '50%' }, RCB: { top: '78%', left: '65%' }, RB: { top: '72%', left: '85%' },
      LWB: { top: '65%', left: '12%' }, RWB: { top: '65%', left: '88%' },
      LDM: { top: '60%', left: '35%' }, CDM: { top: '62%', left: '50%' }, RDM: { top: '60%', left: '65%' },
      LM: { top: '50%', left: '18%' }, LCM: { top: '50%', left: '35%' }, CM: { top: '50%', left: '50%' }, RCM: { top: '50%', left: '65%' }, RM: { top: '50%', left: '82%' },
      LAM: { top: '38%', left: '25%' }, CAM: { top: '38%', left: '50%' }, RAM: { top: '38%', left: '75%' },
      CF: { top: '30%', left: '50%' },
      LW: { top: '25%', left: '20%' }, ST: { top: '22%', left: '50%' }, RW: { top: '25%', left: '80%' },
      LST: { top: '22%', left: '40%' }, RST: { top: '22%', left: '60%' },
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        navigate("/");
        return;
      }

      try {
        setLoading(true);

        // ตรวจสอบว่าเป็นโปรไฟล์ใคร
        const isMine = !id || id === user.uid;
        setIsOwnProfile(isMine);

        // กำหนด ID ที่จะใช้ดึงข้อมูล
        const targetUserId = isMine ? user.uid : id;

        // ข้อมูล Season
        const seasonQuery = query(collection(db, "seasons"), orderBy("createdAt", "desc"));
        const seasonSnap = await getDocs(seasonQuery);
        const seasonList = seasonSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setSeasons(seasonList);

        // ดึงข้อมูลส่วนตัว
        const playerRef = doc(db, "players", targetUserId);
        const playerSnap = await getDoc(playerRef);
        if (playerSnap.exists()) {
          const targetData = playerSnap.data();
          setPlayerData(targetData);
          if (isMine) setOriginalData(targetData);
        } else {
          // console.error("Player not found");
          if (!isMine) navigate("/profile");
        }

        let targetClubId = null;

        // เช็คทั้งกัปตันและสมาชิก
        const clubQuery = query(
          collection(db, "clubs"),
          where("ownerId", "==", targetUserId),
        );
        const clubSnap = await getDocs(clubQuery);

        if (!clubSnap.empty) {
          targetClubId = clubSnap.docs[0].id;
        } else {
          // เช็คว่าเป็นสมาชิกไหม
          const memQuery = query(
            collection(db, "memberships"),
            where("userId", "==", targetUserId),
            where("status", "==", "active"),
          );
          const memSnap = await getDocs(memQuery);
          if (!memSnap.empty) targetClubId = memSnap.docs[0].data().clubId;
        }

        if (targetClubId) {
          const [teamSnap, clubDocSnap] = await Promise.all([
            getDocs(
              query(
                collection(db, "memberships"),
                where("clubId", "==", targetClubId),
                where("status", "==", "active"),
              ),
            ),
            getDoc(doc(db, "clubs", targetClubId)),
          ]);

          if (clubDocSnap.exists()) {
            const clubDataFromDB = { id: clubDocSnap.id, ...clubDocSnap.data() };
            console.log("Club Loaded:", clubDataFromDB);
            setClubData(clubDataFromDB);
          } else {
            setClubData(null);
          }

          const ownerId = clubDocSnap.data()?.ownerId;
          let allMemberIds = teamSnap.docs.map((d) => d.data().userId);
          if (ownerId && !allMemberIds.includes(ownerId))
            allMemberIds.push(ownerId);

          // กรอง "เจ้าของโปรไฟล์" ออกจากลิสต์เพื่อนร่วมทีม
          const squadIds = allMemberIds.filter((uid) => uid !== targetUserId);

          if (squadIds.length > 0) {
            const playersQuery = query(
              collection(db, "players"),
              where("__name__", "in", squadIds.slice(0, 10)),
            );

            const playersSnap = await getDocs(playersQuery);
            const teamWithDetails = playersSnap.docs.map((d) => ({
              uid: d.id,
              ...d.data(),
              displayName:
                d.data().psnID || d.data().eagameID || "Unknown Player",
              profilePicture: d.data().profilePicture || defaultPortrait,
            }));

            setTeammates(teamWithDetails);
          } else {
            setTeammates([]);
          }
        } else {
          setClubData(null);
          setTeammates([]);
        }
      } catch (error) {
        console.error("Error loading profile data:", error);
      } finally {
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [navigate, id]);

  // --- Fetch Player Matches for Stats Calculation ---
  useEffect(() => {
    const fetchMatches = async () => {
      if (!playerData?.uid) return;
      try {
        // ดึงแมตช์ทั้งหมดแล้ว Filter ใน Client-side (เพื่อให้ง่ายต่อการจัดการ Lineup object array)
        // ใน Production จริงควรพิจารณา Denormalize stats ลงใน Subcollection ของ Player ถ้าข้อมูลเยอะมาก
        const q = query(collection(db, "matches"), orderBy("matchDate", "desc"));
        const snap = await getDocs(q);
        const matchesList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        
        const myMatches = matchesList.filter(m => {
          if (m.status !== 'finished' && !m.updatedAt) return false;
          const inHome = m.homeLineup?.some(p => p.playerId === playerData.uid);
          const inAway = m.awayLineup?.some(p => p.playerId === playerData.uid);
          return inHome || inAway;
        });

        setAllPlayerMatches(myMatches);
      } catch (error) {
        console.error("Error fetching matches:", error);
      }
    };
    fetchMatches();
  }, [playerData?.uid]);

  // --- Calculate Current Stats based on Selection ---
  const currentStats = useMemo(() => {
    const targetMatches = selectedSeasonId === "all-time" 
      ? allPlayerMatches 
      : allPlayerMatches.filter(m => m.seasonId === selectedSeasonId);

    const stats = {
      matches: targetMatches.length,
      goals: 0, assists: 0, saves: 0, shots: 0, passes: 0, dribbles: 0, tackles: 0,
      fouls: 0, yellowCards: 0, redCards: 0, goalsConceded: 0,
      gkCleansheet: 0, defCleansheet: 0,
      shotAccuracySum: 0, passAccuracySum: 0, dribbleAccuracySum: 0, tackleAccuracySum: 0
    };

    targetMatches.forEach(m => {
      const isHome = m.homeLineup?.some(p => p.playerId === playerData?.uid);
      const lineup = isHome ? m.homeLineup : m.awayLineup;
      const p = lineup.find(p => p.playerId === playerData?.uid);
      
      if (p && p.stats) {
        stats.goals += parseInt(p.stats.goals || 0);
        stats.assists += parseInt(p.stats.assists || 0);
        stats.saves += parseInt(p.stats.saves || 0);
        stats.shots += parseInt(p.stats.shots || 0);
        stats.passes += parseInt(p.stats.passes || 0);
        stats.dribbles += parseInt(p.stats.dribbles || 0);
        stats.tackles += parseInt(p.stats.tackles || 0);
        stats.fouls += parseInt(p.stats.fouls || 0);
        stats.yellowCards += parseInt(p.stats.yellow || 0);
        stats.redCards += parseInt(p.stats.red || 0);
        stats.goalsConceded += parseInt(p.stats.goalsConceded || 0);
        stats.gkCleansheet += parseInt(p.stats.cleanSheet || 0); // CleanSheet เก็บเป็น 0/1 ใน MatchReport
        stats.defCleansheet += parseInt(p.stats.cleanSheet || 0);

        stats.shotAccuracySum += parseFloat(p.stats.shotAcc || 0);
        stats.passAccuracySum += parseFloat(p.stats.passAcc || 0);
        stats.dribbleAccuracySum += parseFloat(p.stats.dribbleSuccess || 0);
        stats.tackleAccuracySum += parseFloat(p.stats.tackleSuccess || 0);
      }
    });

    return {
      ...stats,
      shotAccuracy: stats.matches ? (stats.shotAccuracySum / stats.matches).toFixed(0) : 0,
      passAccuracy: stats.matches ? (stats.passAccuracySum / stats.matches).toFixed(0) : 0,
      dribbleAccuracy: stats.matches ? (stats.dribbleAccuracySum / stats.matches).toFixed(0) : 0,
      tackleAccuracy: stats.matches ? (stats.tackleAccuracySum / stats.matches).toFixed(0) : 0,
      saveSuccessRate: (stats.saves + stats.goalsConceded) > 0 
        ? ((stats.saves / (stats.saves + stats.goalsConceded)) * 100).toFixed(0) 
        : 0
    };
  }, [allPlayerMatches, selectedSeasonId, playerData?.uid]);

  // --- Calculate Club History ---
  const clubHistory = useMemo(() => {
    const historyMap = {};

    allPlayerMatches.forEach(m => {
      const isHome = m.homeLineup?.some(p => p.playerId === playerData?.uid);
      const clubId = isHome ? m.homeTeamId : m.awayTeamId;
      const clubName = isHome ? m.homeTeamName : m.awayTeamName;
      const key = `${m.seasonId}_${clubId}`;

      if (!historyMap[key]) {
        const seasonObj = seasons.find(s => s.id === m.seasonId);
        historyMap[key] = { season: seasonObj ? seasonObj.year : 'Unknown', club: clubName, played: 0, goals: 0, assists: 0, sortKey: seasonObj?.createdAt?.seconds || 0 };
      }

      const p = (isHome ? m.homeLineup : m.awayLineup).find(p => p.playerId === playerData?.uid);
      historyMap[key].played += 1;
      historyMap[key].goals += parseInt(p?.stats?.goals || 0);
      historyMap[key].assists += parseInt(p?.stats?.assists || 0);
    });

    return Object.values(historyMap).sort((a, b) => b.sortKey - a.sortKey);
  }, [allPlayerMatches, seasons, playerData?.uid]);

  // --- Calculate Heatmap Data ---
  const heatMapData = useMemo(() => {
    const targetMatches = selectedSeasonId === "all-time" 
      ? allPlayerMatches 
      : allPlayerMatches.filter(m => m.seasonId === selectedSeasonId);

    const points = [];
    // 1. คำนวณความหนาแน่น (Density) ของแต่ละตำแหน่งก่อน
    const densityMap = {};
    targetMatches.forEach(m => {
      const isHome = m.homeLineup?.some(p => p.playerId === playerData?.uid);
      const lineup = isHome ? m.homeLineup : m.awayLineup;
      const p = lineup?.find(p => p.playerId === playerData?.uid);
      if (p && p.position) {
        densityMap[p.position] = (densityMap[p.position] || 0) + 1;
      }
    });

    // 2. สร้างจุด Heatmap พร้อมแนบค่า density
    targetMatches.forEach(m => {
      const isHome = m.homeLineup?.some(p => p.playerId === playerData?.uid);
      const lineup = isHome ? m.homeLineup : m.awayLineup;
      const p = lineup?.find(p => p.playerId === playerData?.uid);
      
      if (p && p.position && positionCoordinates[p.position]) {
        points.push({
          pos: p.position,
          // สุ่ม Offset เล็กน้อยเพื่อให้จุดกระจายตัวสวยงาม ไม่ทับกันเป็นก้อนเดียว
          xOff: (Math.random() - 0.5) * 15,
          yOff: (Math.random() - 0.5) * 15,
          density: densityMap[p.position] || 1
        });
      }
    });
    return points;
  }, [allPlayerMatches, selectedSeasonId, playerData?.uid]);

  // --- ฟังก์ชันจัดการรูปภาพ (Crop/Upload) ---
  function onSelectFile(e) {
    if (e.target.files && e.target.files.length > 0) {
      setCrop(undefined);
      const reader = new FileReader();
      reader.addEventListener('load', () => setImgSrc(reader.result?.toString() || ''));
      reader.readAsDataURL(e.target.files[0]);
    }
  }

  function onImageLoad(e) {
    const { width, height } = e.currentTarget;
  }

  async function getCroppedImg() {
    const image = imgRef.current;
    const canvas = document.createElement('canvas');
    const cropPixel = convertToPixelCrop(completedCrop, image.width, image.height);
    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;
    canvas.width = cropPixel.width;
    canvas.height = cropPixel.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, cropPixel.x * scaleX, cropPixel.y * scaleY, cropPixel.width * scaleX, cropPixel.height * scaleY, 0, 0, cropPixel.width, cropPixel.height);
    return new Promise((resolve) => { canvas.toBlob((blob) => resolve(blob), 'image/png'); });
  }

  const handleCropAndUpload = async () => {
    if (!completedCrop) return;
    setUploading(true);
    try {
      const blob = await getCroppedImg();
      const cloudName = "dskqfmmgm"; 
      const uploadPreset = "eafc_profile_club_uploads"; 
      const formData = new FormData();
      formData.append("file", blob);
      formData.append("upload_preset", uploadPreset);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body: formData });
      const data = await response.json();
      const photoURL = data.secure_url;
      const user = auth.currentUser;
      await updateDoc(doc(db, "players", user.uid), { profilePicture: photoURL });
      setPlayerData({ ...playerData, profilePicture: photoURL });
      setImgSrc('');
      alert("อัปโหลดและตัดรูปสำเร็จ!");
    } catch (e) { alert("Upload failed: " + e.message); } finally { setUploading(false); }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setUploading(true);

    try {
      const user = auth.currentUser;
      if (!user) return;

      // Update Email if changed
      if (playerData.email && playerData.email !== user.email) {
        await updateEmail(user, playerData.email);
      }

      // Update Password if provided
      if (newPassword) {
        await updatePassword(user, newPassword);
      }

      const identityData = {
        displayName: playerData.displayName || "",
        psnID: playerData.psnID || "",
        eagameID: playerData.eagameID || "",
        position: playerData.position || "",
        nationality: playerData.nationality || "",
        shirtNumber: playerData.shirtNumber || "",
        dateOfBirth: playerData.dateOfBirth || "", 
        email: playerData.email || "", // Update in Firestore too
      };

      await updateDoc(doc(db, "players", user.uid), identityData);

      setOriginalData(playerData);
      setNewPassword(""); // Reset password field
      setIsEditing(false);
      alert("อัปเดตข้อมูลเรียบร้อย!");
    } catch (error) {
      if (error.code === 'auth/requires-recent-login') {
        alert("Please log out and log back in before changing your email or password.");
      } else {
        alert("Error: " + error.message);
      }
    } finally {
      setUploading(false);
    }
  };

  const toggleEditor = () => {
    if (isEditing) {
      // ถ้ากำลังปิด ให้คืนค่าข้อมูลเดิม (Discard changes)
      setPlayerData(originalData);
      setNewPassword("");
    }
    setIsEditing(!isEditing);
  };

  // ฟังก์ชันสำหรับจัดกลุ่มตำแหน่งและกำหนดสี
  const getPositionData = (pos) => {
    if (!pos) return { group: 'POSITION', color: 'bg-gray-400 text-white' };
    
    const position = pos.toUpperCase();
    
    if (position === 'GK') return { group: 'GOALKEEPER', color: 'bg-yellow-500 text-black' };
    if (['CB', 'LB', 'RB'].includes(position)) return { group: 'DEFENDER', color: 'bg-blue-600 text-white' };
    if (['CDM', 'CM', 'RM', 'LM', 'CAM'].includes(position)) return { group: 'MIDFIELDER', color: 'bg-green-600 text-white' };
    if (['RW', 'LW', 'ST'].includes(position)) return { group: 'ATTACKER', color: 'bg-red-600 text-white' };
    
    return { group: position, color: 'bg-gray-400 text-white' };
  };

  {/* --- ภายในฟังก์ชัน Profile() ก่อน return --- */}
  const isGK = playerData?.position === 'GK';

  // ฟังก์ชันช่วยคำนวณสถิติ (ตัวอย่าง)
  const getStat = (val) => val || 0;
  const getRate = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(0) : 0);
  const getPerGame = (val, matches) => (matches > 0 ? (val / matches).toFixed(1) : 0);

  // ฟังก์ชันลดขนาดตัวอักษรตามความยาวของชื่อ
  const getDynamicFontSize = (name) => {
    if (!name) return 'text-7xl md:text-8xl';
    const len = name.length;
    if (len > 20) return 'text-2xl md:text-4xl'; // ยาวมากๆ
    if (len > 15) return 'text-3xl md:text-5xl'; // ยาวมาก
    if (len > 12) return 'text-4xl md:text-6xl'; // ยาวปานกลาง
    if (len > 8)  return 'text-5xl md:text-7xl'; // เริ่มยาว
    return 'text-7xl md:text-8xl';               // สั้น (ปกติ)
  };

  const StatBox = ({ title, children, icon }) => (
    <div className="bg-neutral-higher p-4 shadow-sm">
      <div className="flex items-center mb-4">
        <span className="text-xl">{icon}</span>
        <h3 className="font-black uppercase text-sm text-neutral-high tracking-tighter">{title}</h3>
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );

  const StatRow = ({ label, value, color = "text-white" }) => (
    <div className="flex justify-between items-center border-b border-gray-50 pb-1">
      <span className="text-[11px] font-bold text-white uppercase">{label}</span>
      <span className={`text-sm font-black ${color}`}>{value || 0}</span>
    </div>
  );

  // --- Logic สำหรับการคลิกแล้วลาก (Teammates Scroll) ---
  const scrollRef = useRef(null);
  const [isDown, setIsDown] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  const handleMouseDown = (e) => {
    setIsDown(true);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeft(scrollRef.current.scrollLeft);
  };

  const handleMouseLeave = () => setIsDown(false);
  const handleMouseUp = () => setIsDown(false);

  const handleMouseMove = (e) => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 1; // ปรับความเร็วในการลากตรงนี้
    scrollRef.current.scrollLeft = scrollLeft - walk;
  };
  
  // State สำหรับเก็บข้อมูลเดิมไว้กันพลาด
  const [originalData, setOriginalData] = useState(null);

  const [teammates, setTeammates] = useState([]);

  if (loading) return (
    <div className="min-h-screen bg-neutral-highest flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (

    <motion.div 
      key={id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="max-w-7xl mx-auto px-4 py-10"
    >
      <div className="min-h-screen bg-neutral-highest font-sans text-gray-900 overflow-x-hidden">
      <div className="relative flex justify-center">
        <main className="container mx-auto lg:px-0 max-w-8xl">

          {/* --- CROP MODAL --- */}
          {imgSrc && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-higher/50 backdrop-blur-sm p-4">
              <div className="bg-white p-6 max-w-lg w-full shadow-2xl">
                <h3 className="text-xl font-bold mb-4 uppercase">Crop Profile Picture</h3>
                <div className="max-h-[60vh] overflow-auto mb-4 border-2 border-gray-100 bg-gray-50 flex justify-center">
                  <ReactCrop crop={crop} onChange={(c) => setCrop(c)} onComplete={(c) => setCompletedCrop(c)} aspect={1}>
                    <img ref={imgRef} src={imgSrc} onLoad={onImageLoad} alt="Crop" />
                  </ReactCrop>
                </div>
                <div className="flex space-x-2">
                  <button onClick={() => setImgSrc('')} className="px-4 py-2 font-bold transition bg-gray-200 text-black">Cancel</button>
                  <button onClick={handleCropAndUpload} disabled={uploading} className="flex-1 py-3 bg-neutral-higher text-white font-bold uppercase text-sm shadow-lg">
                    {uploading ? 'Processing...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* --- Header --- */}
          <div className="flex justify-between items-center mb-10">
            <div>
              <h2 className="text-4xl font-black uppercase tracking-tighter text-white">
                Player <span className="text-red-600">Profile</span>
              </h2>
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-1">EAFC Pro Clubs Hub Thailand</p>
            </div>
            {isOwnProfile && (
              <button 
                onClick={toggleEditor}
                className={`px-6 py-2 text-[14px] font-black uppercase transition all shadow-md 
                  ${isEditing ? 'bg-red-600 text-white hover:bg-white hover:text-black' : 'bg-red-600 text-white hover:bg-white hover:text-black'}`}
              >
                {isEditing ? 'Close' : 'Edit'}
              </button>
            )}
          </div>

          {/* ==========================================
              VIEW MODE
              ========================================== */}
          {!isEditing ? (
            <>
              {/* --- Profile Card --- */}
              <div className="relative overflow-hidden shadow-2xl group"
                style={{ 
                  backgroundColor: clubData?.primaryColor || '#003566',
                  borderBottomColor: clubData?.secondaryColor || '#ef4444'
                }}>

                <div className="absolute right-0 top-0 opacity-10 pointer-events-none translate-x-1/4 -translate-y-1/4">
                  {clubData?.logoUrl ? (
                    <img 
                      src={clubData.logoUrl} 
                      alt="Watermark" 
                      className="w-[600px] h-[600px] object-contain opacity-30 filter grayscale invert select-none rotate-12" 
                    />
                  ) : (
                    <div className="text-[180px] font-black italic select-none leading-none uppercase">
                      {clubData?.shortName || clubData?.abbreviation || 'CLUB'}
                    </div>
                  )}
                </div>

                <div className="relative flex flex-col md:flex-row items-center w-full">
                  {/* Logo Club */}
                  <div 
                    className="w-full md:w-[20%] self-stretch flex items-center justify-center p-6 border-r-2 border-white/10"
                    style={{ backgroundColor: clubData?.secondaryColor || '#ef4444' }}
                  >
                    <div className="w-36 h-36 rounded-full border-4 border-white shadow-xl flex items-center justify-center overflow-hidden">
                      {clubData?.logoUrl ? (
                        <img src={clubData.logoUrl} alt="Club Logo" className="w-full h-full object-contain p-2" />
                      ) : (
                        <div className="text-center text-white font-bold uppercase text-[10px] tracking-widest">No Club</div>
                      )}
                    </div>
                  </div>

                  {/* Profile Image */}
                  <div className="w-full md:w-[25%] flex justify-center">
                    <div className="w-56 h-56 overflow-hidden flex items-end justify-center">
                      <img 
                        src={playerData?.profilePicture || defaultPortrait} 
                        alt="Profile" 
                        className={`h-full w-48 object-cover ${playerData?.profilePicture ? 'scale-110' : 'opacity-70'}`} 
                      />
                    </div>
                  </div>

                  {/* Nationality & Name */}
                  <div className="flex-1 flex flex-col items-center md:items-start px-8 py-6 text-white uppercase">
                    {/* Flag */}
                    <div className="mb-2 flex items-center justify-center md:justify-start">
                      {playerData?.nationality ? (
                        <img 
                          src={`https://flagcdn.com/w80/${countryOptions.find(o => o.value === playerData.nationality)?.code}.png`}
                          alt="Flag"
                          className="h-6 w-auto shadow-lg"
                          onError={(e) => { e.target.style.display = 'none'; }} 
                        />
                      ) : (
                        <span className="text-xs font-black text-white/50">N/A</span>
                      )}
                    </div>
                    
                    {/* (PSN / EA ID) */}
                    <div className="flex flex-col text-center md:text-left w-full"> 
                      <h1 
                        className={`${getDynamicFontSize(playerData?.psnID || playerData?.eagameID)} font-black tracking-tighter leading-[0.85] mb-2 drop-shadow-lg uppercase whitespace-nowrap ml-[-0.05em] md:ml-[-0.08em]`}
                      >
                        {playerData?.psnID || playerData?.eagameID || 'PLAYER'}
                      </h1>
                      <p className="text-xs font-bold tracking-[0.3em] opacity-80">
                        {clubData?.nameEn || 'FREE AGENT'}
                      </p>
                    </div>
                  </div>

                  {/* Shirt Number */}
                  <div className="w-full md:w-[15%] flex flex-col items-center md:items-end justify-center px-10 py-6 text-white">
                    <div className="flex items-start">
                      <span className="text-3xl font-black mt-2 mr-1 tracking-tighter leading-none">№</span>
                      <span className="text-8xl md:text-6xl font-black italic tracking-tighter leading-none">
                        {playerData?.shirtNumber || '00'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Marquee Runner */}
                <div className="w-full bg-white py-2 overflow-hidden flex whitespace-nowrap border-t border-gray-200">
                  <div className="flex animate-marquee">
                    {[...Array(15)].map((_, i) => (
                      <span key={i} className="mx-4 text-black font-black uppercase text-sm tracking-[0.2em]">
                        {getPositionData(playerData?.position).group}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* --- Stats (70%) & Identity (30%) --- */}
              <div className="mt-8 grid grid-cols-1 lg:grid-cols-10 gap-8">
                
                {/* LEFT: STATS (70%) */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="flex justify-between items-end border-b-4 border-neutral-higher pb-2">
                    <h2 className="text-3xl font-black text-neutral-high uppercase tracking-tighter">Stats</h2>
                    <select 
                      value={selectedSeasonId}
                      onChange={(e) => setSelectedSeasonId(e.target.value)} 
                      className="bg-neutral-higher border border-white/10 px-4 py-2 font-black text-[10px] text-white outline-none uppercase tracking-widest cursor-pointer hover:border-red-600 transition-all"
                    >
                      <option value="all-time">All Time Stats</option>
                      {seasons.map(s => (
                        <option key={s.id} value={s.id}>Season {s.year}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { 
                        label: isGK ? 'Clean Sheets' : 'Goals', 
                        value: isGK ? currentStats.gkCleansheet : currentStats.goals, 
                        img: isGK ? defaultpitch : defaultball,
                      },
                      { 
                        label: isGK ? 'Saves' : 'Assists', 
                        value: isGK ? currentStats.saves : currentStats.assists, 
                        img: isGK ? defaultpitch : defaultshoe, 
                      },
                      { label: 'Matches', value: currentStats.matches, img: defaultpitch },
                      { label: 'Rating', value: playerData?.rating, img: defaulttrophy },
                    ].map((stat, i) => (
                      <div key={i} className="relative overflow-hidden bg-neutral-higher p-6 border border-white/5 group shadow-lg">
                        <p className="relative z-10 text-[10px] font-black text-neutral-high uppercase tracking-[0.2em]">{stat.label}</p>
                        <p className="relative z-10 text-5xl text-white font-black mt-2 italic">{stat.value || 0}</p>
                        <img 
                          src={stat.img} 
                          alt="" 
                          className="absolute -right-4 -bottom-4 w-24 h-24 opacity-10 group-hover:scale-110 group-hover:rotate-12 transition-transform duration-500 object-contain"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
                    {/* Attack */}
                    <StatBox title="Attack" icon="">
                      <StatRow label="Goals" value={currentStats.goals} />
                      <StatRow label="Goals/Game" value={getPerGame(currentStats.goals, currentStats.matches)} />
                      <StatRow label="Shots/Game" value={getPerGame(currentStats.shots, currentStats.matches)} />
                      <StatRow label="Shot Accuracy" value={`${currentStats.shotAccuracy}%`} />
                    </StatBox>

                    {/* Possession */}
                    <StatBox title="Possession" icon="">
                      <StatRow label="Assists" value={currentStats.assists} />
                      <StatRow label="Passes" value={currentStats.passes} />
                      <StatRow label="Passes/Game" value={getPerGame(currentStats.passes, currentStats.matches)} />
                      <StatRow label="Pass Accuracy" value={`${currentStats.passAccuracy}%`} />
                      <StatRow label="Dribbles" value={currentStats.dribbles} />
                      <StatRow label="Dribbles Success Rate" value={`${currentStats.dribbleAccuracy}%`} />
                    </StatBox>

                    {/* Defend */}
                    <StatBox title="Defend" icon="">
                      <StatRow label="Defender Cleansheet" value={currentStats.defCleansheet} />
                      <StatRow label="Total Tackles" value={currentStats.tackles} />
                      <StatRow label="Tackle Success" value={`${currentStats.tackleAccuracy}%`} />
                    </StatBox>

                    {/* Goalkeeping */}
                    <StatBox title="Goalkeeping" icon="">
                      <StatRow label="GK Cleansheet" value={currentStats.gkCleansheet} />
                      <StatRow label="Goals Conceded" value={currentStats.goalsConceded} />
                      <StatRow label="Saves" value={currentStats.saves} />
                      <StatRow label="Saves/Game" value={getPerGame(currentStats.saves, currentStats.matches)} />
                      <StatRow label="Save Success Rate" value={`${currentStats.saveSuccessRate}%`} />
                    </StatBox>

                    {/* Discipline */}
                    <StatBox title="Discipline" icon="">
                      <StatRow label="Fouls" value={currentStats.fouls} />
                      <StatRow label="Yellow Cards" value={currentStats.yellowCards} color="text-yellow-500" />
                      <StatRow label="Red Cards" value={currentStats.redCards} color="text-red-600" />
                    </StatBox>
                  </div>

                  <div className="">
                    <div className="flex items-center justify-between mb-10 border-b-2 border-gray-200 pb-2">
                      <h3 className="text-2xl text-white font-black uppercase tracking-tighter">
                        <span className="text-neutral-high">Teammates</span>
                      </h3>
                    </div>

                    <div 
                      ref={scrollRef}
                      onMouseDown={handleMouseDown}
                      onMouseLeave={handleMouseLeave}
                      onMouseUp={handleMouseUp}
                      onMouseMove={handleMouseMove}
                      className="flex overflow-x-auto gap-6 pb-12 no-scrollbar cursor-grab active:cursor-grabbing select-none px-4"
                      style={{ scrollBehavior: isDown ? 'auto' : 'smooth' }}
                    >
                      {teammates.length > 0 ? teammates.map((mate) => {
                        const { color } = getPositionData(mate.position);
                        const accentColorClass = color.split(' ')[0];
                        const countryCode = countryOptions.find(o => o.value === mate.nationality)?.code || "th";

                        return (
                          <div 
                            key={mate.uid} 
                            onClick={() => {if (!isDown) navigate(`/profile/${mate.uid}`);}}
                              className="group relative w-[140px] md:w-[160px] flex-shrink-0 transition-all duration-300 hover:-translate-y-2 z-10 cursor-pointer"
                            >
                            {/* SHIELD SHAPE CARD */}
                            <div 
                              className="relative aspect-[1/1.4] bg-[#0c0d0e] overflow-hidden shadow-2xl outline outline-1 outline-white/10"
                              style={{ 
                                clipPath: 'polygon(0% 0%, 100% 0%, 100% 88%, 50% 100%, 0% 88%)',
                                background: 'linear-gradient(135deg, #0f1113 0%, #1a1c1e 100%)'
                              }}
                            >
                              {/* Player Portrait */}
                              <img 
                                src={mate.profilePicture || defaultPortrait} 
                                alt={mate.displayName} 
                                className="w-full h-full object-cover object-top transition-all duration-700 scale-105 group-hover:scale-110 brightness-90 group-hover:brightness-110" 
                              />

                              {/* Overlay Gradient */}
                              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-80 z-10"></div>

                              {/* Jersey Number & Flag */}
                              <div className="absolute top-3 inset-x-3 flex justify-between items-start z-20">
                                <span className="text-2xl font-[1000] text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                                  {mate.shirtNumber || '--'}
                                </span>
                                <img 
                                  src={`https://flagcdn.com/w40/${countryCode}.png`} 
                                  className="w-6 shadow-md border border-black/40" 
                                  alt="flag" 
                                />
                              </div>

                              {/* Info Area (Position & Name) */}
                              <div className="absolute inset-x-0 bottom-[16%] text-center px-2 z-20">
                                <p className="text-[12px] md:text-[14px] font-black text-gray-400 uppercase tracking-[0.15em] mb-0.5">
                                  {mate.position || 'PLAYER'}
                                </p>
                                <p className="text-[12px] md:text-[14px] font-[1000] text-white uppercase truncate italic drop-shadow-lg">
                                  {mate.displayName || 'Unnamed'}
                                </p>
                              </div>
                              
                              {/* Position Color Marker */}
                              <div className={`absolute bottom-0 left-0 right-0 h-[8%] z-20 ${accentColorClass}`}>
                                <div className="absolute inset-0 bg-white/20 opacity-30"></div>
                              </div>

                              {/* Hover Shine Effect */}
                              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 z-30"></div>
                            </div>

                            {/* Floor Shadow Reflection */}
                            {/* <div className="w-14 h-1.5 bg-black/40 blur-md mx-auto mt-3 rounded-full shadow-2xl"></div> */}
                          </div>
                        );
                      }) : (
                        /* กรณีไม่พบเพื่อนร่วมทีม */
                        <div className="w-full text-center py-12">
                          <p className="text-neutral-high italic font-medium">No teammates found in this club.</p>
                        </div>
                      )}
                    </div>

                    {/* View Full Squad Button */}
                    {/* <div className="flex justify-center mt-2">
                      <button 
                        onClick={() => navigate(`/club/${playerData?.clubId}`)}
                        className="group relative px-10 py-3.5 bg-black text-white font-black uppercase text-[11px] tracking-[0.2em] overflow-hidden transition-all hover:bg-red-600 active:scale-95"
                      >
                        <span className="relative z-10">View Full Squad</span>
                      </button>
                    </div> */}
                  </div>
                </div>

                {/* RIGHT: IDENTITY SHEET (30%) */}
                <div className="lg:col-span-3">
                  <div className="flex flex-col mb-6">
                    <div className="flex justify-between items-center pb-2">
                      <p className="text-sm font-black text-neutral-high uppercase">Identity Sheet</p>
                    </div>
                    <div className="bg-neutral-higher shadow-md p-6 space-y-6">
                      <div>
                        <p className="text-sm font-black text-neutral-high uppercase mb-2">Nationality</p>
                        <div className="flex items-center space-x-3">
                          {playerData?.nationality ? (
                            <img 
                              src={`https://flagcdn.com/w40/${countryOptions.find(o => o.value === playerData?.nationality)?.code}.png`}
                              className="w-8 shadow-sm" 
                              alt="flag" 
                              onError={(e) => { e.target.style.display = 'none'; }}
                            />
                          ) : null}
                          <span className="font-black text-white uppercase">{playerData?.nationality || 'N/A'}</span>
                        </div>
                      </div>

                      <div>
                        <p className="text-sm font-black text-neutral-high uppercase mb-1">Date of Birth</p>
                        <p className="font-black text-white uppercase">
                          {playerData?.dateOfBirth 
                            ? new Date(playerData.dateOfBirth).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                            : 'N/A'}
                        </p>
                        {playerData?.dateOfBirth && (
                          <p className="text-xs font-bold text-red-600 uppercase">
                            ({new Date().getFullYear() - new Date(playerData.dateOfBirth).getFullYear()} Years Old)
                          </p>
                        )}
                      </div>
                          
                      <div>
                        <p className="text-sm font-black text-neutral-high uppercase mb-1">Main Position</p>
                        <span className={`inline-block ${getPositionData(playerData?.position).color} px-3 py-1 text-sm font-black uppercase`}>
                          {playerData?.position || 'N/A'}
                        </span>
                      </div>

                      <div className="pt-4 border-t-2 border-dashed border-gray-100 space-y-3">
                        <div className="flex justify-between items-center bg-blue-50 p-2">
                          <span className="text-[10px] font-black text-blue-600 uppercase">PSN</span>
                          <span className="text-xs font-bold">{playerData?.psnID || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center bg-orange-50 p-2">
                          <span className="text-[10px] font-black text-orange-600 uppercase">EA ID</span>
                          <span className="text-xs font-bold">{playerData?.eagameID || '-'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* --- CLUB HISTORY --- */}
                  <div className="flex flex-col mb-6">
                    <div className="flex justify-between items-center pb-2">
                      <p className="text-sm font-black text-neutral-high uppercase">Club History</p>
                    </div>
                    <div className="bg-neutral-higher shadow-md overflow-hidden">
                      <table className="w-full text-left border-collapse table-fixed">
                        <thead>
                          <tr className="bg-neutral-higher">
                            <th className="w-[30%] p-3 text-[10px] font-black uppercase text-white">Season</th>
                            <th className="w-[40%] p-3 text-[10px] font-black uppercase text-white">Clubs</th>
                            <th className="w-[10%] p-3 text-[10px] font-black uppercase text-white text-center">P.</th>
                            <th className="w-[10%] p-3 text-[10px] font-black uppercase text-white text-center">G.</th>
                            <th className="w-[10%] p-3 text-[10px] font-black uppercase text-white text-center">A.</th>
                          </tr>
                        </thead>
                      </table>

                      <div className="max-h-[188px] overflow-y-auto no-scrollbar">
                        <table className="w-full text-left border-collapse table-fixed">
                          <tbody className="divide-y divide-gray-100">
                              {clubHistory.map((row, idx) => (
                                <tr key={idx} className="hover:bg-neutral-highest transition-colors">
                                  <td className="w-[30%] p-3 text-xs font-black text-white truncate">{row.season}</td>
                                  <td className="w-[40%] p-3 text-xs font-bold text-white uppercase truncate" title={row.club}>{row.club}</td>
                                  <td className="w-[10%] p-3 text-xs font-black text-center text-white">{row.played}</td>
                                  <td className="w-[10%] p-3 text-xs font-black text-center text-red-600">{row.goals}</td>
                                  <td className="w-[10%] p-3 text-xs font-black text-center text-blue-600">{row.assists}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                      </div>
                     
                      {/* รวมสถิติของผู้เล่นทั้งหมด */}
                      <div className="bg-neutral-higher p-2 text-[12px] text-center font-bold text-white uppercase tracking-widest border-t border-gray-100">
                        Career Totals: {allPlayerMatches.reduce((sum, m) => sum + parseInt(((m.homeLineup?.find(p=>p.playerId===playerData?.uid) || m.awayLineup?.find(p=>p.playerId===playerData?.uid))?.stats?.goals) || 0), 0)} Goals / {allPlayerMatches.reduce((sum, m) => sum + parseInt(((m.homeLineup?.find(p=>p.playerId===playerData?.uid) || m.awayLineup?.find(p=>p.playerId===playerData?.uid))?.stats?.assists) || 0), 0)} Assists
                      </div>
                    </div>
                  </div>

                  {/* --- Position Heatmap (Hot Zone) --- */}
                  {heatMapData.length > 0 && (
                    <div className="flex flex-col">
                      <div className="flex justify-between items-center pb-2">
                        <h3 className="text-sm font-black text-neutral-high uppercase tracking-tighter">Position Heatmap</h3>
                        <span className="text-[10px] font-bold text-gray-500 uppercase">{selectedSeasonId === 'all-time' ? 'All Matches' : 'Season Stats'}</span>
                      </div>
                      <div className="bg-neutral-higher p-6 border border-white/5 mb-6 shadow-lg flex justify-center">
                      <div className="relative w-full max-w-[220px] aspect-[2/3] flex justify-center items-center overflow-hidden border border-white/10 shadow-inner rounded-sm">                     
                        {/* Pitch Lines (CSS) - แทนที่รูปภาพเดิม */}
                        <div className="absolute inset-4 border-2 border-white/20 opacity-40 pointer-events-none">
                          {/* Halfway Line */}
                          <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-white/20 -translate-y-1/2"></div>
                          
                          {/* Center Circle */}
                          <div className="absolute top-1/2 left-1/2 w-24 h-24 border-2 border-white/20 rounded-full -translate-x-1/2 -translate-y-1/2"></div>
                          <div className="absolute top-1/2 left-1/2 w-2 h-2 bg-white/30 rounded-full -translate-x-1/2 -translate-y-1/2"></div>

                          {/* Top Penalty Area */}
                          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/5 h-[16%] border-2 border-t-0 border-white/20"></div>
                          {/* Top Goal Area */}
                          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1/3 h-[6%] border-2 border-t-0 border-white/20"></div>
                          {/* Top Arc */}
                          <div className="absolute top-[16%] left-1/2 -translate-x-1/2 w-16 h-8 border-2 border-t-0 border-white/20 rounded-b-full"></div>

                          {/* Bottom Penalty Area */}
                          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/5 h-[16%] border-2 border-b-0 border-white/20"></div>
                          {/* Bottom Goal Area */}
                          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/3 h-[6%] border-2 border-b-0 border-white/20"></div>
                          {/* Bottom Arc */}
                          <div className="absolute bottom-[16%] left-1/2 -translate-x-1/2 w-16 h-8 border-2 border-b-0 border-white/20 rounded-t-full"></div>
                        </div>

                        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/40 pointer-events-none"></div>

                        {/* Heat Points - ปรับให้จุดใหญ่ขึ้นและฟุ้งขึ้น (blur) เพื่อความสมจริง */}
                        {heatMapData.map((p, i) => {
                          const coords = positionCoordinates[p.pos];
                          
                          // ปรับสีตามความหนาแน่น (Density) ให้ดูสว่างและร้อนแรงขึ้นตามจำนวนนัด
                          let colorClass = "bg-red-500/40"; // ปกติ (แดงสว่างกว่าเดิม)
                          if (p.density >= 5) colorClass = "bg-orange-500/40"; // ปานกลาง (ส้ม)
                          if (p.density >= 15) colorClass = "bg-yellow-400/40"; // มาก (เหลือง)

                          return (
                            <div 
                              key={i}
                              className="absolute group flex justify-center items-center w-12 h-12 hover:z-50"
                              style={{ 
                                top: `calc(${coords.top} + ${p.yOff}px)`, 
                                left: `calc(${coords.left} + ${p.xOff}px)`,
                                transform: 'translate(-50%, -50%)',
                              }}
                            >
                              <div className={`absolute inset-0 rounded-full blur-xl mix-blend-screen ${colorClass}`} />
                              
                              {/* Tooltip */}
                              <div className="absolute bottom-full mb-1 hidden group-hover:block whitespace-nowrap pointer-events-none z-50">
                                <div className="bg-black/90 backdrop-blur-md text-white text-[9px] font-bold px-2 py-1 rounded border border-white/10 shadow-xl">
                                  {p.pos} <span className="text-gray-500 mx-1">|</span> <span className="text-yellow-400">{p.density}</span> Matches
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    </div>                
                  )}
                </div>
              </div>             
            </>
          ) : (
            /* ==========================================
              EDIT MODE: หน้าฟอร์มแก้ไขข้อมูล
              ========================================== */
            <form onSubmit={handleUpdate} className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-neutral-highest animate-slide-up">
              <div className="space-y-6">
                {/* Profile Section */}
                <div className="flex items-center space-x-6 bg-neutral-higher p-6 border border-neutral-higher shadow-xl">
                  <div className="relative group">
                    <div className="w-24 h-24 bg-neutral-highest rounded-full flex items-center justify-center overflow-hidden border-4 border-neutral-high/30 shadow-md">
                      <img 
                        src={playerData?.profilePicture || defaultProfile} 
                        alt="Profile" 
                        className="w-full h-full object-cover" 
                      />
                    </div>
                    {isOwnProfile && (
                      <label className="absolute bottom-0 right-0 bg-red-600 text-white p-2 rounded-full cursor-pointer hover:bg-red-700 transition shadow-lg">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
                        </svg>
                        <input type="file" className="hidden" accept="image/*" onChange={onSelectFile} />
                      </label>
                    )}
                  </div>
                  <div className="flex-1 space-y-4">
                    <div>
                      <label className="text-xs font-black text-neutral-high uppercase tracking-tighter mb-1 block">Email</label>
                      <input 
                        type="email"
                        className="w-full bg-neutral-highest border border-white/10 px-3 py-2 text-white font-bold outline-none focus:border-red-600 transition"
                        value={playerData?.email || ''}
                        onChange={(e) => setPlayerData({...playerData, email: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-black text-neutral-high uppercase tracking-tighter mb-1 block">New Password</label>
                      <input 
                        type="password"
                        placeholder="Leave blank to keep current"
                        className="w-full bg-neutral-highest border border-white/10 px-3 py-2 text-white font-bold outline-none focus:border-red-600 transition"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {/* Identity Section */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-black text-neutral-high uppercase mb-1 tracking-widest">Display Name (On Shirt)</label>
                    <input 
                      className={`w-full p-4 border-2 font-bold text-white outline-none transition uppercase ${
                        !isOwnProfile || !isEditing 
                          ? 'bg-neutral-higher border-transparent text-neutral-high' 
                          : 'bg-neutral-highest border-neutral-higher focus:border-white'
                      }`} 
                      value={playerData?.displayName || ''} 
                      readOnly={!isOwnProfile || !isEditing} 
                      onChange={(e) => setPlayerData({...playerData, displayName: e.target.value})}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black text-neutral-high uppercase mb-1 tracking-widest">Date of Birth</label>
                      <input 
                        type="date"
                        className="w-full p-4 bg-neutral-highest border-2 border-neutral-higher font-bold text-white focus:border-white outline-none transition [color-scheme:dark]"
                        value={playerData?.dateOfBirth || ''}
                        onChange={(e) => setPlayerData({...playerData, dateOfBirth: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-black text-neutral-high uppercase mb-1 tracking-widest">Nationality</label>
                      <Select 
                        options={countryOptions}
                        placeholder="Select Country"
                        className="font-bold"
                        value={countryOptions.find(o => o.value === playerData?.nationality)}
                        onChange={(selected) => setPlayerData({...playerData, nationality: selected.value})}
                        styles={{
                          control: (base, state) => ({
                            ...base,
                            backgroundColor: '#161616',
                            borderColor: state.isFocused ? 'white' : '#262624',
                            borderWidth: '2px',
                            borderRadius: '0',
                            boxShadow: 'none',
                            minHeight: '60px', 
                            height: '60px',
                            '&:hover': { borderColor: state.isFocused ? 'white' : '#a7a6a1' }
                          }),
                          valueContainer: (base) => ({
                            ...base,
                            padding: '0 1rem',
                            height: '56px',
                            display: 'flex',
                            alignItems: 'center'
                          }),
                          singleValue: (base) => ({ 
                            ...base, 
                            color: 'white',
                            margin: '0' 
                          }),
                          input: (base) => ({ 
                            ...base, 
                            color: 'white',
                            margin: '0',
                            padding: '0'
                          }),
                          placeholder: (base) => ({
                            ...base,
                            color: '#4b5563',
                          }),
                          indicatorsContainer: (base) => ({
                            ...base,
                            height: '56px',
                          }),
                          menu: (base) => ({ ...base, backgroundColor: '#262624', borderRadius: '0', zIndex: 50 }),
                          option: (base, state) => ({
                            ...base,
                            backgroundColor: state.isFocused ? '#a7a6a1' : '#262624',
                            color: state.isFocused ? 'black' : 'white',
                            cursor: 'pointer'
                          }),
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Player Stats & ID Section */}
              <div className="space-y-6 bg-neutral-higher p-6 border border-neutral-higher">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black text-neutral-high uppercase mb-1 tracking-widest">Position</label>
                    <select 
                      className="w-full p-4 bg-neutral-highest border-2 border-neutral-higher text-white font-bold outline-none focus:border-white transition appearance-none"
                      value={playerData?.position || ''}
                      onChange={(e) => setPlayerData({...playerData, position: e.target.value})}
                    >
                      <option value="">Select</option>
                      {['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'LM', 'RM', 'CAM', 'LW', 'RW', 'ST'].map(pos => (
                        <option key={pos} value={pos} className="bg-neutral-higher">{pos}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-black text-neutral-high uppercase mb-1 tracking-widest">Shirt No. (1-99)</label>
                    <input 
                      type="number"
                      min="1"
                      max="99"
                      className="w-full p-4 bg-neutral-highest border-2 border-neutral-higher text-white font-bold outline-none focus:border-white transition"
                      value={playerData?.shirtNumber || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || (parseInt(val) >= 1 && parseInt(val) <= 99)) {
                          setPlayerData({...playerData, shirtNumber: val});
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-black text-blue-400 uppercase tracking-widest mb-1">PSN ID (PlayStation)</label>
                    <input 
                      className={`w-full p-4 border-2 font-bold outline-none transition-all ${
                        playerData?.eagameID 
                          ? 'border-neutral-higher bg-neutral-highest opacity-30 cursor-not-allowed text-gray-500' 
                          : 'border-blue-900/50 bg-neutral-highest text-blue-400 focus:border-blue-400'
                      }`}
                      value={playerData?.psnID || ''}
                      onChange={(e) => setPlayerData({...playerData, psnID: e.target.value})}
                      disabled={!!playerData?.eagameID}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-orange-400 uppercase tracking-widest mb-1">EA ID (Cross-play)</label>
                    <input 
                      className={`w-full p-4 border-2 font-bold outline-none transition-all ${
                        playerData?.psnID 
                          ? 'border-neutral-higher bg-neutral-highest opacity-30 cursor-not-allowed text-gray-500' 
                          : 'border-orange-900/50 bg-neutral-highest text-orange-400 focus:border-orange-400'
                      }`}
                      value={playerData?.eagameID || ''}
                      onChange={(e) => setPlayerData({...playerData, eagameID: e.target.value})}
                      disabled={!!playerData?.psnID}
                    />
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="md:col-span-2 pt-6 border-t border-neutral-higher flex justify-end">
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full md:w-auto bg-red-600 text-white rounded-none px-12 py-3 font-black uppercase tracking-[0.2em] hover:bg-white hover:text-black transition duration-300 disabled:bg-neutral-higher disabled:text-neutral-high shadow-2xl"
                >
                  {uploading ? 'Processing...' : 'Save Changes'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
    </motion.div>
  );
}

export default Profile;