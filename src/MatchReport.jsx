import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db, auth } from './firebase';
import { doc, getDoc, updateDoc, collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { Loader2, Save, Trophy, Activity, Users, ShieldCheck, Video, MapPin, Calendar, ArrowLeft, History, Swords, Target, Hand, Scan, AlertCircle } from 'lucide-react';
import Tesseract from 'tesseract.js';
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

  // OCR States
  const ocrInputRef = useRef(null);
  const teamOcrInputRef = useRef(null); // For team stats OCR
  const [ocrStatus, setOcrStatus] = useState("");
  const [lowConfidenceFields, setLowConfidenceFields] = useState({}); // { playerId_field: true }
  const [teamLowConfidenceFields, setTeamLowConfidenceFields] = useState({}); // { teamSide_field: true } for team stats

  // Match Data
  const [liveLink, setLiveLink] = useState("");
  const [scores, setScores] = useState({ home: 0, away: 0 });
  const [matchStats, setMatchStats] = useState({
    home: { 
      possession: 50, ballRecoveryTime: 0, shots: 0, expectedGoals: 0, passes: 0, 
      tackles: 0, tacklesWon: 0, interceptions: 0, saves: 0, foulsCommitted: 0, 
      offsides: 0, corners: 0, freeKicks: 0, penaltyKicks: 0, yellowCards: 0, redCards: 0 
    },
    away: { 
      possession: 50, ballRecoveryTime: 0, shots: 0, expectedGoals: 0, passes: 0, 
      tackles: 0, tacklesWon: 0, interceptions: 0, saves: 0, foulsCommitted: 0, 
      offsides: 0, corners: 0, freeKicks: 0, penaltyKicks: 0, yellowCards: 0, redCards: 0 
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

        const createInitialLineup = (squad) => squad.map(player => ({
            playerId: player.id,
            name: player.name,
            number: player.shirtNumber || "00",
            photo: player.profilePicture || defaultPlayerPhoto,
            position: "SUB",
            status: "starter",
            stats: {
                rating: 6.0, minutesPlayed: 90,
                goals: 0, assists: 0, shots: 0, shotAcc: 0, offside: 0,
                passes: 0, passAcc: 0, dribbles: 0, dribbleSuccess: 0,
                tackles: 0, tackleSuccess: 0, saves: 0, saveSuccess: 0,
                fouls: 0, yellow: 0, red: 0,
                goalsConceded: 0, cleanSheet: 0
            },
            // Extended stats for OCR
            extendedStats: {
              possessionWon: 0, possessionLost: 0,
              distanceCovered: 0, distanceSprinted: 0, savesAgainst: 0, shotsOnTarget: 0,
              punchSaves: 0, rushSaves: 0, penaltySaves: 0, penaltyGoalsConceded: 0,
              shootoutSaves: 0, shootoutGoalsConceded: 0, punchClearance: 0, crossClaim: 0
            }
        }));

        const ensureStatsStructures = (lineup, squad) => {
            const squadMap = new Map(squad.map(s => [s.id, s.name]));
            return lineup.map(p => ({
                ...p,
                name: squadMap.get(p.playerId) || p.name, // อัปเดตชื่อผู้เล่นให้เป็นปัจจุบันตามข้อมูล Squad ล่าสุด
                stats: {
                    rating: 6.0, goals: 0, assists: 0, shots: 0, shotAcc: 0, offside: 0,
                    passes: 0, passAcc: 0, dribbles: 0, dribbleSuccess: 0,
                    tackles: 0, tackleSuccess: 0, saves: 0, saveSuccess: 0,
                    fouls: 0, yellow: 0, red: 0,
                    goalsConceded: 0, cleanSheet: 0, minutesPlayed: 90,
                    ...(p.stats || {})
                },
                extendedStats: {
                    possessionWon: 0, possessionLost: 0,
                    distanceCovered: 0, distanceSprinted: 0, savesAgainst: 0, shotsOnTarget: 0,
                    punchSaves: 0, rushSaves: 0, penaltySaves: 0, penaltyGoalsConceded: 0,
                    shootoutSaves: 0, shootoutGoalsConceded: 0, punchClearance: 0, crossClaim: 0,
                    ...(p.extendedStats || {})
                }
            }));
        };

        if (mData.homeLineup && mData.homeLineup.length > 0) {
            setHomeLineup(ensureStatsStructures(mData.homeLineup, hSquad));
        } else {
            setHomeLineup(createInitialLineup(hSquad));
        }

        if (mData.awayLineup && mData.awayLineup.length > 0) {
            setAwayLineup(ensureStatsStructures(mData.awayLineup, aSquad));
        } else {
            setAwayLineup(createInitialLineup(aSquad));
        }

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

  // --- OCR Pre-processing Helper ---
  // ฟังก์ชันเตรียมรูปภาพ: แปลงเป็นขาวดำ, กลับสี (Invert), และเพิ่มความเข้ม (Contrast)
  const preprocessImage = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          canvas.width = img.width;
          canvas.height = img.height;
          
          ctx.drawImage(img, 0, 0);
          
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imageData.data;
          
          for (let i = 0; i < data.length; i += 4) {
            // Grayscale
            const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
            
            // Tesseract
            let val = 255 - avg;
            
            // Boost Contrast
            val = (val - 128) * 1.5 + 128;
            
            data[i] = data[i+1] = data[i+2] = Math.max(0, Math.min(255, val));
          }
          
          ctx.putImageData(imageData, 0, 0);
          canvas.toBlob((blob) => resolve(blob), 'image/png');
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  // --- OCR Logic ---
  const handleOCR = async (event, playerId, side) => {
    const file = event.target.files[0];
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      Swal.fire({ icon: 'error', title: 'Invalid File', text: 'Please upload JPG, PNG or WEBP.', background: '#262624', color: '#fff' });
      return;
    }

    setOcrStatus("Uploading...");
    
    try {
      setOcrStatus("Preparing Image...");
      const processedBlob = await preprocessImage(file);

      setOcrStatus("Analyzing Image...");
      const result = await Tesseract.recognize(processedBlob, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            if (m.progress < 0.5) setOcrStatus("Analyzing Image...");
            else setOcrStatus("Extracting Statistics...");
          }
        }
      });

      const { data: { text, lines } } = result;
      
      // Fallback: If lines is undefined, split text into simulated lines
      const ocrLines = lines || (text ? text.split('\n').map(l => ({ text: l, confidence: 100 })) : []);
      
      setOcrStatus("Completed");

      // Mapping Rules & Patterns
      const patterns = {
        // ปรับปรุง Regex ให้รองรับตัวอักษรที่มักอ่านผิด (s, l, i, |)
        rating: { key: 'rating', regex: /(?:total\s+)?rating\s*[:\s.-]*\s*([o0-9sl|i]+(?:\.[o0-9sl|i]+)?)/i, type: 'float', min: 0, max: 10 },
        goals: { key: 'goals', regex: /goals\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        assists: { key: 'assists', regex: /assists\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        shots: { key: 'shots\.*', regex: /shots\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        shotAcc: { key: 'shotAcc', regex: /shot\s*accuracy\s*(?:\(%\))?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 100 },
        passes: { key: 'passes', regex: /passes\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        passAcc: { key: 'passAcc', regex: /pass\s*accuracy\s*(?:\(%\))?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 100 },
        dribbles: { key: 'dribbles', regex: /dribbles\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        dribbleSuccess: { key: 'dribbleSuccess', regex: /dribble\s*success\s*rate\s*(?:\(%\))?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 100 },
        tackles: { key: 'tackles', regex: /tackles\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        tackleSuccess: { key: 'tackleSuccess', regex: /tackle\s*success\s*rate\s*(?:\(%\))?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 100 },
        offside: { key: 'offside', regex: /offsides\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        fouls: { key: 'fouls', regex: /fouls\s*committed\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        yellow: { key: 'yellow', regex: /yellow\s*card\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        red: { key: 'red', regex: /red\s*card\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        possessionWon: { key: 'possessionWon', regex: /possession\s*won\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        possessionLost: { key: 'possessionLost', regex: /possession\s*lost\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        minutesPlayed: { key: 'minutesPlayed', regex: /minutes\s*played\s*(?:vs\s+team\s+average)?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 130 },
        distanceCovered: { key: 'distanceCovered', regex: /distance\s*covered\s*(?:vs\s+team\s+average)?\s*(?:\(km\))?\s*[:\s.-]*\s*([o0-9sl|i]+(?:\.[o0-9sl|i]+)?)/i, type: 'float', min: 0, target: 'extended' },
        distanceSprinted: { key: 'distanceSprinted', regex: /distance\s*sprinted\s*(?:vs\s+team\s+average)?\s*(?:\(km\))?\s*[:\s.-]*\s*([o0-9sl|i]+(?:\.[o0-9sl|i]+)?)/i, type: 'float', min: 0, target: 'extended' },
        savesAgainst: { key: 'savesAgainst', regex: /saves\s*against\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        shotsOnTarget: { key: 'shotsOnTarget', regex: /shots\s*on\s*target\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        saves: { key: 'saves', regex: /saves\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        goalsConceded: { key: 'goalsConceded', regex: /goals\s*conceded\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0 },
        saveSuccess: { key: 'saveSuccess', regex: /save\s*success\s*rate\s*(?:\(%\))?\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, max: 100 },
        punchSaves: { key: 'punchSaves', regex: /punch\s*saves\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        rushSaves: { key: 'rushSaves', regex: /rush\s*saves\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        penaltySaves: { key: 'penaltySaves', regex: /penalty\s*saves\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        penaltyGoalsConceded: { key: 'penaltyGoalsConceded', regex: /penalty\s*goals\s*conceded\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        shootoutSaves: { key: 'shootoutSaves', regex: /shootout\s*saves\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        shootoutGoalsConceded: { key: 'shootoutGoalsConceded', regex: /shootout\s*goals\s*conceded\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        punchClearance: { key: 'punchClearance', regex: /punch\s*clearance\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
        crossClaim: { key: 'crossClaim', regex: /cross\s*claim\s*[:\s.-]*\s*([o0-9sl|i]+)/i, type: 'int', min: 0, target: 'extended' },
      };

      const extractedData = {};
      const confMap = {};
      let detectedCount = 0;

      ocrLines.forEach(line => {
        Object.keys(patterns).forEach(statKey => {
          const { regex, type, min, max, target } = patterns[statKey];
          const match = line.text.match(regex);
          if (match && match[1]) {
            // OCR cleaning: ซ่อมแซมตัวอักษรที่มักสับสนกับตัวเลข
            let rawValue = match[1].toLowerCase()
              .replace(/o/g, '0') // o/O -> 0
              .replace(/s/g, '5') // s/S -> 5
              .replace(/[il|]/g, '1') // i, l, | -> 1
              .replace(/z/g, '2') // z/Z -> 2
              .replace(/b/g, '8') // b/B -> 8
              .replace(/g/g, '9') // g/G -> 9
              .replace(/\s/g, '') // ลบช่องว่างออก
              .replace(/[^0-9.]/g, ''); // ล้างตัวอักษรอื่นๆ ออกให้เหลือแค่ตัวเลขและจุด

            let val = type === 'float' ? parseFloat(rawValue) : parseInt(rawValue);

            if (!isNaN(val)) {
              // Validation
              if (min !== undefined && val < min) return;
              if (max !== undefined && val > max) return;

              const confidence = line.confidence;
              const key = statKey;
              
              // Auto-fill logic
              extractedData[key] = { value: val, target: target || 'stats' };
              if (confidence < 80) {
                confMap[`${playerId}_${key}`] = true;
              }
              detectedCount++;
            }
          }
        });
      });

      if (detectedCount === 0) {
        throw new Error("No recognizable statistics found. Please ensure the screenshot is clear and contains player stats like 'Goals', 'Assists', 'Rating', etc. Also, check the console for raw OCR text to help debug patterns.");
      }

      // Apply to State
      const setter = side === 'home' ? setHomeLineup : setAwayLineup;
      setter(prev => prev.map(p => {
        if (p.playerId !== playerId) return p;
        const newStats = { ...p.stats };
        const newExtended = { ...p.extendedStats };
        
        Object.keys(extractedData).forEach(k => {
          const { value, target } = extractedData[k];
          if (target === 'extended') newExtended[k] = value;
          else newStats[k] = value;
        });

        return { ...p, stats: newStats, extendedStats: newExtended };
      }));

      setLowConfidenceFields(prev => ({ ...prev, ...confMap }));
      
      await Swal.fire({
        icon: 'success',
        title: 'OCR Completed',
        text: 'Please review detected statistics before saving.',
        background: '#262624',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });

    } catch (error) {
      console.error("OCR Error:", error);
      Swal.fire({
        icon: 'warning',
        title: 'Detection Issue',
        text: error.message || 'Please upload a clearer screenshot or enter values manually.',
        background: '#262624',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });
    } finally {
      setOcrStatus("");
      event.target.value = null; // Reset file input
    }
  };

  // --- Helper: Crop Image Half for Local OCR ---
  const cropImageHalf = (imageFile, side) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const tableLeft = img.width * 0.32;
          const tableWidth = img.width * 0.36;
          const tableTop = img.height * 0.18;
          const tableHeight = img.height * 0.68;

          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          const halfTableWidth = tableWidth / 2;
          canvas.width = halfTableWidth;
          canvas.height = tableHeight;

          const sourceX = side === 'home' ? tableLeft : tableLeft + halfTableWidth;
          ctx.drawImage(img, sourceX, tableTop, halfTableWidth, tableHeight, 0, 0, halfTableWidth, tableHeight);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(imageFile);
    });
  };

  // --- OCR Logic ---
  const handleScanWithTesseract = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setOcrStatus("Processing Image...");
    try {
      const homeImageBase64 = await cropImageHalf(file, 'home');
      const awayImageBase64 = await cropImageHalf(file, 'away');

      setOcrStatus("Analyzing Home Stats...");
      const homeResult = await Tesseract.recognize(homeImageBase64, 'eng');
      
      setOcrStatus("Analyzing Away Stats...");
      const awayResult = await Tesseract.recognize(awayImageBase64, 'eng');

      setOcrStatus("Completed");

      const parseStats = (text) => {
        const numbers = text.match(/\d+(\.\d+)?/g) || [];
        
        const statKeys = [
          'possession', 'ballRecoveryTime', 'shots', 'expectedGoals', 'passes', 
          'tackles', 'tacklesWon', 'interceptions', 'saves', 'foulsCommitted', 
          'offsides', 'corners', 'freeKicks', 'penaltyKicks', 'yellowCards', 'redCards'
        ];
        
        const extracted = {};
        statKeys.forEach((key, index) => {
          const val = numbers[index];
          if (key === 'expectedGoals') {
            let xG = parseFloat(val) || 0;
            if (xG > 99) xG = xG / 100;
            else if (xG > 10) xG = xG / 10;
            extracted[key] = parseFloat(xG.toFixed(1));
          } else {
            extracted[key] = parseInt(val) || 0;
          }
        });
        return extracted;
      };

      const homeExtracted = parseStats(homeResult.data.text);
      const awayExtracted = parseStats(awayResult.data.text);

      console.log("OCR Focused Scan - Home Team:", homeExtracted);
      console.log("OCR Focused Scan - Away Team:", awayExtracted);

      setMatchStats({
        home: { ...matchStats.home, ...homeExtracted },
        away: { ...matchStats.away, ...awayExtracted }
      });

      // Reset low confidence highlighting for team stats
      setTeamLowConfidenceFields({});

      await Swal.fire({
        icon: 'success',
        title: 'Auto Scan Completed',
        text: 'Review the stats for both teams before saving.',
        background: '#262624',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });
    } catch (error) {
      console.error("OCR Error:", error);
      Swal.fire({
        icon: 'error',
        title: 'Scan Failed',
        text: 'Failed to extract team statistics locally. Ensure the screenshot is clear.',
        background: '#262624',
        color: '#fff'
      });
    } finally {
      setOcrStatus("");
      event.target.value = null; // Reset file input
    }
  };
  const OCRProgressBar = () => {
    if (!ocrStatus) return null;
    return (
      <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-6">
        <div className="bg-[#262624] p-10 border border-white/5 shadow-2xl text-center max-w-sm w-full animate-in zoom-in-95 duration-300">
          <div className="relative w-20 h-20 mx-auto mb-6">
            <div className="absolute inset-0 border-4 border-red-600/20 rounded-full"></div>
            <div className="absolute inset-0 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
            <div className="absolute inset-0 flex items-center justify-center">
              <Scan className="text-red-600" size={32} />
            </div>
          </div>
          <h3 className="text-xl font-black uppercase tracking-tighter mb-2">{ocrStatus}</h3>
          <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">
            {ocrStatus === "Analyzing Image..." ? "Processing pixels into text..." : 
             ocrStatus === "Extracting Statistics..." ? "Mapping fields and validation..." : 
             "Preparing workspace..."}
          </p>
        </div>
      </div>
    );
  };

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
              let rating = parseFloat(value) || 0.0;
              // Ensure rating is between 0 and 10
              rating = Math.min(10.0, Math.max(0.0, rating));
              return { ...p, stats: { ...p.stats, rating } };
          }
          
          // Identify if field belongs to extendedStats
          const extendedKeys = ['possessionWon', 'possessionLost', 'distanceCovered', 'distanceSprinted', 'savesAgainst', 'shotsOnTarget', 'punchSaves', 'rushSaves', 'penaltySaves', 'penaltyGoalsConceded', 'shootoutSaves', 'shootoutGoalsConceded', 'punchClearance', 'crossClaim'];
          const isExtended = extendedKeys.includes(field);
          const targetObj = isExtended ? 'extendedStats' : 'stats';

          // Numeric stats
          const val = field.includes('distance') || field === 'expectedGoals' ? (parseFloat(value) || 0) : (parseInt(value) || 0);
          const numericValue = Math.max(0, val);
          
          return { ...p, [targetObj]: { ...(p[targetObj] || {}), [field]: numericValue } };
      });
      setter(updated);
  };

  const getRatingColor = (rating) => {
      const r = parseFloat(rating);
      if (isNaN(r) || r < 0) return 'text-white';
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
    '3-5-2': ['GK', 'LCB', 'CB', 'RCB', 'LM', 'LDM', 'RDM', 'CAM', 'RM', 'LST', 'RST'],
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

  // PLAYER PERFORMANCE TAB
  const CompactDynamicTable = useMemo(() => function CompactDynamicTable({ lineup, canEdit, teamType, updatePlayerStat, getRatingColor }) {
    // สถานะสำหรับเลือกกลุ่มสถิติที่ต้องการเปิดกรอก (all, attack, pass, defend, gk)
    const [viewMode, setViewMode] = useState('all'); // Default to 'all'

    // รายการคอลัมน์ทั้งหมดเพื่อเอาไว้ใช้คำนวณตำแหน่งตอนกดปุ่มลูกศร (Excel Navigation)
    const allStats = [
        'rating', 'goals', 'assists', 'shots', 'shotAcc',
        'passes', 'passAcc', 'dribbles', 'dribbleSuccess',
        'tackles', 'tackleSuccess', 'offside', 'fouls', 'yellow', 'red',
        'possessionWon', 'possessionLost', 'minutesPlayed', 'distanceCovered', 'distanceSprinted',
        'savesAgainst', 'shotsOnTarget', 'saves', 'goalsConceded', 'saveSuccess',
        'punchSaves', 'rushSaves', 'penaltySaves', 'penaltyGoalsConceded', 'shootoutSaves', 'shootoutGoalsConceded', 'punchClearance', 'crossClaim', 'cleanSheet'
    ];

    // กรองคอลัมน์ที่จะแสดงตามโหมดที่เลือก
    const visibleStats = allStats.filter(stat => {
        if (viewMode === 'all') return true;
        if (viewMode === 'attack') return ['rating', 'goals', 'assists', 'shots', 'shotAcc', 'offside'].includes(stat);
        if (viewMode === 'pass') return ['rating', 'passes', 'passAcc', 'dribbles', 'dribbleSuccess'].includes(stat);
        if (viewMode === 'defend') return ['rating', 'tackles', 'tackleSuccess', 'yellow', 'red', 'fouls', 'possessionWon', 'possessionLost'].includes(stat);
        if (viewMode === 'gk') return [
            'rating', 'goals', 'assists', 'shots', 'shotAcc', 
            'passes', 'passAcc', 'dribbles', 'dribbleSuccess', 
            'tackles', 'tackleSuccess', 'offside', 'fouls', 'yellow', 'red', 
            'possessionWon', 'possessionLost', 'minutesPlayed', 'distanceCovered', 'distanceSprinted',
            'savesAgainst', 'shotsOnTarget', 'saves', 'goalsConceded', 'saveSuccess',
            'punchSaves', 'rushSaves', 'penaltySaves', 'penaltyGoalsConceded', 
            'shootoutSaves', 'shootoutGoalsConceded', 'punchClearance', 'crossClaim', 'cleanSheet'
        ].includes(stat);
        return true;
    });

    // เช็กว่ากลุ่มหัวข้อหลักควรเปิดไหม
    const showGroup = (group) => {
        if (viewMode === 'all') return true;
        if (group === 'attack' && viewMode === 'attack') return true;
        if (group === 'pass' && viewMode === 'pass') return true;
        if (group === 'defend' && viewMode === 'defend') return true;
        if (group === 'gk' && viewMode === 'gk') return true;
        return false;
    };

    // ปุ่มเลือกสลับโหมดสไตล์มินิมอลขอบเหลี่ยม
    const filterBtn = (mode, label, IconComp) => (
        <button
            type="button"
            onClick={() => setViewMode(mode)}
            className={`flex items-center gap-1.5 px-3 py-1 text-[10px] font-black uppercase tracking-wider border transition ${viewMode === mode ? 'bg-white text-black border-white' : 'text-neutral-400 border-white/10 hover:border-white/30'}`}
        >
            {IconComp && <IconComp size={12} />}
            <span>{label}</span>
        </button>
    );

    const handleKeyDown = (e, rowIndex, statKey) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const nextRow = rowIndex + 1;
        const nextInput = document.querySelector(
          `input[data-t="${teamType}"][data-i="${nextRow}"][data-s="${statKey}"]`
        );
        if (nextInput) nextInput.focus();
    };

    return (
        <div className="space-y-3">
            {/* Toolbar สำหรับสลับกลุ่มข้อมูล */}
            <div className="flex flex-wrap gap-1.5">
                {filterBtn('all', 'Show All')}
                {filterBtn('attack', 'Attacking', Swords)}
                {filterBtn('pass', 'Passing', Target)}
                {filterBtn('defend', 'Defending', ShieldCheck)}
                {filterBtn('gk', 'Goalkeeping', Hand)}
            </div>

            {/* ส่วนตัวตาราง */}
            <div className="overflow-x-auto border border-white/5 bg-[#0d0d0d]">
                <table className="w-full text-left border-collapse whitespace-nowrap">
                    <thead>
                        <tr className="bg-black text-[9px] font-black uppercase text-neutral-400 border-b border-white/10">
                            <th rowSpan="2" className="p-3 sticky left-0 bg-[#0a0a0a] z-20 w-32 border-r border-white/10">Player</th>
                            <th rowSpan="2" className="p-3 text-center w-10 border-r border-white/10">Scan</th>
                            <th rowSpan="2" className="p-3 text-center min-w-[55px] border-r border-white/10">Rating</th>
                            {showGroup('attack') && <th colSpan={viewMode === 'all' ? 4 : 4} className="p-2 text-center border-r border-white/5 bg-red-950/10 text-red-400">Attacking</th>}
                            {showGroup('pass') && <th colSpan={viewMode === 'all' ? 2 : 2} className="p-2 text-center border-r border-white/5 bg-emerald-950/20 text-emerald-400">Passing</th>}
                            {showGroup('pass') && <th colSpan={viewMode === 'all' ? 2 : 2} className="p-2 text-center border-r border-white/5 bg-emerald-950/20 text-emerald-400">Dribbling</th>}
                            {showGroup('defend') && <th colSpan={viewMode === 'all' ? 2 : 2} className="p-2 text-center border-r border-white/5  bg-blue-950/20 text-blue-400">Defending</th>}
                            {showGroup('defend') && <th colSpan={viewMode === 'all' ? 4 : 4} className="p-2 text-center border-r border-white/10 bg-blue-950/20 text-blue-400">Discipline</th>}
                            {showGroup('defend') && <th colSpan={viewMode === 'all' ? 3 : 3} className="p-2 text-center border-r border-white/10 bg-indigo-950/20 text-indigo-400">Team Play</th>}
                            {showGroup('defend') && <th colSpan={viewMode === 'all' ? 2 : 2} className="p-2 text-center border-r border-white/10 bg-purple-950/20 text-purple-400">Distance</th>}
                            {showGroup('gk') && <th colSpan={viewMode === 'all' ? 14 : 14} className="p-2 text-center  bg-amber-950/20 text-amber-400">Goalkeeping</th>}
                        </tr>
                        <tr className="bg-[#050505] text-[9px] font-black uppercase text-neutral-500 border-b border-white/5">
                            {showGroup('attack') && <>
                                <th className="p-2 text-center min-w-[45px]">G.</th>
                                <th className="p-2 text-center min-w-[45px]">A.</th>
                                <th className="p-2 text-center min-w-[45px]">S.</th>
                                <th className="p-2 text-center min-w-[65px] border-r border-white/5">S.Acc%</th>
                            </>}
                            {showGroup('pass') && <>
                                <th className="p-2 text-center min-w-[45px]">P.</th>
                                <th className="p-2 text-center min-w-[65px] border-r border-white/5">P.Acc%</th>
                                <th className="p-2 text-center min-w-[45px]">D.</th>
                                <th className="p-2 text-center min-w-[65px] border-r border-white/5">D.Succ%</th>
                            </>}
                            {showGroup('defend') && <>
                                <th className="p-2 text-center min-w-[45px]">T.</th>
                                <th className="p-2 text-center min-w-[65px] border-r border-white/5">T.Succ%</th>
                                <th className="p-2 text-center min-w-[45px]">Off.</th>
                                <th className="p-2 text-center min-w-[45px]">Fls.</th>
                                <th className="p-2 text-center min-w-[45px] text-yellow-600">Yel</th>
                                <th className="p-2 text-center min-w-[45px] text-red-600">Red</th>
                            </>}
                            {showGroup('defend') && <>
                                <th className="p-2 text-center min-w-[45px]">P.Won</th>
                                <th className="p-2 text-center min-w-[45px]">P.Lost</th>
                                <th className="p-2 text-center min-w-[55px] border-r border-white/10">Min.</th>
                            </>}
                            {showGroup('defend') && <>
                                <th className="p-2 text-center min-w-[55px]">Dist.</th>
                                <th className="p-2 text-center min-w-[55px] border-r border-white/10">Sprnt.</th>
                            </>}
                            {showGroup('gk') && <>
                                <th className="p-2 text-center min-w-[45px]">S.Ag</th>
                                <th className="p-2 text-center min-w-[45px]">S.OnT</th>
                                <th className="p-2 text-center min-w-[45px]">Svs</th>
                                <th className="p-2 text-center min-w-[45px]">Conc.</th>
                                <th className="p-2 text-center min-w-[65px]">S.Acc%</th>
                                <th className="p-2 text-center min-w-[45px]">P.Svs</th>
                                <th className="p-2 text-center min-w-[45px]">R.Svs</th>
                                <th className="p-2 text-center min-w-[45px]">Pen.S</th>
                                <th className="p-2 text-center min-w-[45px]">Pen.C</th>
                                <th className="p-2 text-center min-w-[45px]">Sho.S</th>
                                <th className="p-2 text-center min-w-[45px]">Sho.C</th>
                                <th className="p-2 text-center min-w-[45px]">P.Clr</th>
                                <th className="p-2 text-center min-w-[45px]">Cr.Cl</th>
                                <th className="p-2 text-center min-w-[45px]">CS</th>
                            </>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {lineup.map((p, idx) => (
                            <tr key={p.playerId} className={`hover:bg-white/5 focus-within:bg-red-950/10 transition-colors ${!canEdit ? 'opacity-40 pointer-events-none' : ''}`}>
                                {/* ชื่อนักเตะตรึงอยู่กับที่ */}
                                <td className="p-2 sticky left-0 bg-[#0f0f0f] border-r border-white/10 z-10 text-[11px] font-bold">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-neutral-500 font-mono text-[10px] w-4 text-right">{p.number}</span>
                                        <span className="text-white truncate w-24">{p.name}</span>
                                    </div>
                                </td>

                                {/* ปุ่ม OCR */}
                                <td className="p-1 text-center border-r border-white/5">
                                    <label className="cursor-pointer hover:text-red-600 transition-colors p-2 block justify-items-center">
                                        <Scan size={14} />
                                        <input 
                                            type="file" 
                                            className="hidden" 
                                            accept="image/*" 
                                            onChange={(e) => handleOCR(e, p.playerId, teamType)} 
                                        />
                                    </label>
                                </td>

                                {/* เรตติ้ง */}
                                <td className="p-1 border-r border-white/5">
                                    <div className="relative group/input">
                                        <input type="number" max="10" step="0.1" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="rating" value={p.stats.rating} onKeyDown={(e) => handleKeyDown(e, idx, 'rating')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'rating', e.target.value)} className={`w-full bg-transparent text-center text-xs font-black p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none transition rounded-sm ${getRatingColor(p.stats.rating)} ${lowConfidenceFields[`${p.playerId}_rating`] ? 'bg-yellow-500/20 ring-1 ring-yellow-500/50' : ''}`} />
                                        {lowConfidenceFields[`${p.playerId}_rating`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}
                                    </div>
                                </td>

                                {/* ยิง/บุก */}
                                {showGroup('attack') && <>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="goals" value={p.stats.goals} onKeyDown={(e) => handleKeyDown(e, idx, 'goals')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'goals', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_goals`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_goals`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="assists" value={p.stats.assists} onKeyDown={(e) => handleKeyDown(e, idx, 'assists')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'assists', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_assists`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_assists`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="shots" value={p.stats.shots} onKeyDown={(e) => handleKeyDown(e, idx, 'shots')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'shots', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_shots`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_shots`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1 border-r border-white/5"><div className="relative group/input"><input type="number" min="0" max="100" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="shotAcc" value={p.stats.shotAcc} onKeyDown={(e) => handleKeyDown(e, idx, 'shotAcc')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'shotAcc', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_shotAcc`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_shotAcc`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                </>}

                                {/* ส่งบอล */}
                                {showGroup('pass') && <>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="passes" value={p.stats.passes} onKeyDown={(e) => handleKeyDown(e, idx, 'passes')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'passes', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_passes`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_passes`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1 border-r border-white/5"><div className="relative group/input"><input type="number" min="0" max="100" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="passAcc" value={p.stats.passAcc} onKeyDown={(e) => handleKeyDown(e, idx, 'passAcc')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'passAcc', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_passAcc`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_passAcc`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="dribbles" value={p.stats.dribbles} onKeyDown={(e) => handleKeyDown(e, idx, 'dribbles')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'dribbles', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_dribbles`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_dribbles`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1 border-r border-white/5"><div className="relative group/input"><input type="number" min="0" max="100" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="dribbleSuccess" value={p.stats.dribbleSuccess} onKeyDown={(e) => handleKeyDown(e, idx, 'dribbleSuccess')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'dribbleSuccess', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_dribbleSuccess`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_dribbleSuccess`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                </>}

                                {/* เกมรับ & ฟาวล์ */}
                                {showGroup('defend') && <>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="tackles" value={p.stats.tackles} onKeyDown={(e) => handleKeyDown(e, idx, 'tackles')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'tackles', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_tackles`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_tackles`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1 border-r border-white/5"><div className="relative group/input"><input type="number" min="0" max="100" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="tackleSuccess" value={p.stats.tackleSuccess} onKeyDown={(e) => handleKeyDown(e, idx, 'tackleSuccess')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'tackleSuccess', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_tackleSuccess`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_tackleSuccess`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="offside" value={p.stats.offside} onKeyDown={(e) => handleKeyDown(e, idx, 'offside')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'offside', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_offside`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_offside`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="fouls" value={p.stats.fouls} onKeyDown={(e) => handleKeyDown(e, idx, 'fouls')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'fouls', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-red-600 outline-none rounded-sm" /></td>
                                    <td className="p-1"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="yellow" value={p.stats.yellow} onKeyDown={(e) => handleKeyDown(e, idx, 'yellow')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'yellow', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold p-1 text-yellow-500 focus:bg-neutral-900 focus:ring-1 focus:ring-yellow-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 border-r border-white/10"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="red" value={p.stats.red} onKeyDown={(e) => handleKeyDown(e, idx, 'red')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'red', e.target.value)} className="w-full bg-transparent text-center text-xs font-bold p-1 text-red-500 focus:bg-neutral-900 focus:ring-1 focus:ring-red-500 outline-none rounded-sm" /></td>
                                </>}

                                {/* Team Play & Physical */}
                                {showGroup('defend') && <>
                                    <td className="p-1"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="possessionWon" value={p.extendedStats?.possessionWon ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'possessionWon')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'possessionWon', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-indigo-500 outline-none rounded-sm" /></td>
                                    <td className="p-1"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="possessionLost" value={p.extendedStats?.possessionLost ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'possessionLost')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'possessionLost', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-indigo-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 border-r border-white/10"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="minutesPlayed" value={p.stats.minutesPlayed} onKeyDown={(e) => handleKeyDown(e, idx, 'minutesPlayed')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'minutesPlayed', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-indigo-500 outline-none rounded-sm" /></td>
                                    <td className="p-1"><input type="number" step="0.1" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="distanceCovered" value={p.extendedStats?.distanceCovered ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'distanceCovered')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'distanceCovered', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-purple-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 border-r border-white/10"><input type="number" step="0.1" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="distanceSprinted" value={p.extendedStats?.distanceSprinted ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'distanceSprinted')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'distanceSprinted', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-purple-500 outline-none rounded-sm" /></td>
                                </>}

                                {/* โกล */}
                                {showGroup('gk') && <>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="savesAgainst" value={p.extendedStats?.savesAgainst ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'savesAgainst')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'savesAgainst', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="shotsOnTarget" value={p.extendedStats?.shotsOnTarget ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'shotsOnTarget')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'shotsOnTarget', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="saves" value={p.stats.saves} onKeyDown={(e) => handleKeyDown(e, idx, 'saves')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'saves', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-blue-950/5"><div className="relative group/input"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="goalsConceded" value={p.stats.goalsConceded} onKeyDown={(e) => handleKeyDown(e, idx, 'goalsConceded')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'goalsConceded', e.target.value)} className={`w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-blue-500 outline-none rounded-sm ${lowConfidenceFields[`${p.playerId}_goalsConceded`] ? 'bg-yellow-500/20' : ''}`} />{lowConfidenceFields[`${p.playerId}_goalsConceded`] && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/input:block bg-yellow-600 text-[8px] px-1 text-black font-black whitespace-nowrap z-50">Please verify</div>}</div></td>
                                    <td className="p-1 bg-blue-950/5"><input type="number" min="0" max="100" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="saveSuccess" value={p.stats.saveSuccess} onKeyDown={(e) => handleKeyDown(e, idx, 'saveSuccess')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'saveSuccess', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-blue-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="punchSaves" value={p.extendedStats?.punchSaves ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'punchSaves')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'punchSaves', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="rushSaves" value={p.extendedStats?.rushSaves ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'rushSaves')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'rushSaves', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="penaltySaves" value={p.extendedStats?.penaltySaves ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'penaltySaves')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'penaltySaves', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="penaltyGoalsConceded" value={p.extendedStats?.penaltyGoalsConceded ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'penaltyGoalsConceded')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'penaltyGoalsConceded', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="shootoutSaves" value={p.extendedStats?.shootoutSaves ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'shootoutSaves')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'shootoutSaves', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="shootoutGoalsConceded" value={p.extendedStats?.shootoutGoalsConceded ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'shootoutGoalsConceded')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'shootoutGoalsConceded', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="punchClearance" value={p.extendedStats?.punchClearance ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'punchClearance')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'punchClearance', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-amber-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="crossClaim" value={p.extendedStats?.crossClaim ?? 0} onKeyDown={(e) => handleKeyDown(e, idx, 'crossClaim')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'crossClaim', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-amber-500 outline-none rounded-sm" /></td>
                                    <td className="p-1 bg-blue-950/5"><input type="number" min="0" disabled={!canEdit} data-t={teamType} data-i={idx} data-s="cleanSheet" value={p.stats.cleanSheet} onKeyDown={(e) => handleKeyDown(e, idx, 'cleanSheet')} onChange={(e) => updatePlayerStat(teamType, p.playerId, 'cleanSheet', e.target.value)} className="w-full bg-transparent text-center text-xs text-white font-medium p-1 focus:bg-neutral-900 focus:ring-1 focus:ring-blue-500 outline-none rounded-sm" /></td>
                                </>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {/* Tip */}
            <p className="text-[9px] text-neutral-500 uppercase tracking-tighter flex items-center gap-1"><AlertCircle size={10} /> Tip: Use Enter key to navigate down cells. Click Scan to auto-fill from screenshot.</p>
        </div>
    );
}, []);   

  if (loading) return (
    <div className="min-h-screen bg-[#161616] flex items-center justify-center">
      <Loader2 className="animate-spin text-red-600" size={48} />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#161616] text-white font-sans pb-32">
        {/* OCR OVERLAY */}
        <OCRProgressBar />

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
                                    src={homeClub?.logoUrl || match.homeLogo} 
                                    alt="Home" 
                                    className="w-full h-full object-contain" 
                                />
                            </div>
                            <span 
                                title={homeClub?.nameEn || match.homeTeamName}
                                className="text-[10px] sm:text-xs font-black uppercase text-white tracking-wide text-center w-full px-1 line-clamp-2 overflow-hidden leading-tight"
                            >
                                {homeClub?.nameEn || match.homeTeamName}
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
                                    min="0"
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
                                    min="0"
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
                                    src={awayClub?.logoUrl || match.awayLogo} 
                                    alt="Away" 
                                    className="w-full h-full object-contain" 
                                />
                            </div>
                            <span 
                                title={awayClub?.nameEn || match.awayTeamName}
                                className="text-[10px] sm:text-xs font-black uppercase text-white tracking-wide text-center w-full px-1 line-clamp-2 overflow-hidden leading-tight"
                            >
                                {awayClub?.nameEn || match.awayTeamName}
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

                <div className="p-6 flex-1">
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
                        <div className="w-full max-w-4xl mx-auto py-4">
                            <div className="flex justify-between items-center mb-8 px-4">
                                <div className="text-center w-24">
                                    <img src={homeClub?.logoUrl || match.homeLogo} className="w-10 h-10 object-contain mx-auto mb-2" alt="" />
                                    <p title={homeClub?.nameEn || match.homeTeamName} className="text-[10px] font-black uppercase text-red-600 line-clamp-2 overflow-hidden leading-tight">{homeClub?.nameEn || match.homeTeamName}</p>
                                </div>
                                <div className="flex flex-col items-center gap-2">
                                    <h3 className="text-xs font-black uppercase text-neutral-400 tracking-[0.3em]">Team Summary</h3>
                                    {canEditScores && (
                                        <label className="cursor-pointer flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-[9px] font-black uppercase text-white transition-all shadow-lg border border-white/5">
                                            <input type="file" className="hidden" accept="image/*" onChange={handleScanWithTesseract} />
                                            <Scan size={12} /> Auto Scan Match Report
                                        </label>
                                    )}
                                </div>
                                <div className="text-center w-24">
                                    <img src={awayClub?.logoUrl || match.awayLogo} className="w-10 h-10 object-contain mx-auto mb-2" alt="" />
                                    <p title={awayClub?.nameEn || match.awayTeamName} className="text-[10px] font-black uppercase text-blue-500 line-clamp-2 overflow-hidden leading-tight">{awayClub?.nameEn || match.awayTeamName}</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                {[
                                    { k: 'possession', l: 'Possession %' },
                                    { k: 'ballRecoveryTime', l: 'Recovery Time (s)' },
                                    { k: 'shots', l: 'Shots' },
                                    { k: 'expectedGoals', l: 'Expected Goals (xG)' },
                                    { k: 'passes', l: 'Passes' },
                                    { k: 'tackles', l: 'Tackles' },
                                    { k: 'tacklesWon', l: 'Tackles Won' },
                                    { k: 'interceptions', l: 'Interceptions' },
                                    { k: 'saves', l: 'Saves' },
                                    { k: 'foulsCommitted', l: 'Fouls' },
                                    { k: 'offsides', l: 'Offsides' },
                                    { k: 'corners', l: 'Corners' },
                                    { k: 'freeKicks', l: 'Free Kicks' },
                                    { k: 'penaltyKicks', l: 'Penalties' },
                                    { k: 'yellowCards', l: 'Yellow Cards' },
                                    { k: 'redCards', l: 'Red Cards' }
                                ].map((stat) => (
                                    <div key={stat.k} className="flex items-center gap-4 group">
                                        <input 
                                            type="number" 
                                            step={stat.k === 'expectedGoals' ? "0.1" : "1"}
                                            disabled={!canEditScores}
                                            min="0"
                                            value={matchStats.home[stat.k] ?? 0}
                                            onChange={(e) => {
                                                if (!canEditScores) return;
                                                const rawVal = e.target.value;
                                                let val;

                                                if (stat.k === 'expectedGoals') {
                                                    val = parseFloat(rawVal) || 0;
                                                } else {
                                                    val = Math.max(0, parseInt(rawVal) || 0);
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
                                            className={`w-16 h-10 bg-black/40 text-center text-sm font-black border transition-all outline-none rounded-none ${canEditScores ? 'border-white/10 focus:border-red-600 text-white' : 'border-transparent text-neutral-500'} ${teamLowConfidenceFields[`home_${stat.k}`] ? 'bg-yellow-500/20 ring-1 ring-yellow-500/50' : ''}`}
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
                                            min="0"
                                            value={matchStats.away[stat.k] ?? 0}
                                            onChange={(e) => {
                                                if (!canEditScores) return;
                                                const rawVal = e.target.value;
                                                let val;

                                                if (stat.k === 'expectedGoals') {
                                                    val = parseFloat(rawVal) || 0;
                                                } else {
                                                    val = Math.max(0, parseInt(rawVal) || 0);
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
                                            className={`w-16 h-10 bg-black/40 text-center text-sm font-black border transition-all outline-none rounded-none ${canEditScores ? 'border-white/10 focus:border-blue-500 text-white' : 'border-transparent text-neutral-500'} ${teamLowConfidenceFields[`away_${stat.k}`] ? 'bg-yellow-500/20 ring-1 ring-yellow-500/50' : ''}`}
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
                                    <h3 className="text-xs font-black uppercase text-red-600 mb-4 tracking-wider flex items-center gap-2">
                                        <span className="w-2 h-2 bg-red-600 inline-block"></span>
                                        Home Player Stats
                                    </h3>
                                    <CompactDynamicTable 
                                        lineup={homeLineup} 
                                        canEdit={canEditHome} 
                                        teamType="home" 
                                        updatePlayerStat={updatePlayerStat} 
                                        getRatingColor={getRatingColor} 
                                        handleOCR={handleOCR}
                                        lowConfidenceFields={lowConfidenceFields}
                                    />
                                </div>
                            )}

                            {/* AWAY PLAYERS */}
                            {(userRole === 'admin' || userRole === 'away' || userRole === 'viewer') && (
                                <div>
                                    <h3 className="text-xs font-black uppercase text-blue-500 mb-4 tracking-wider flex items-center gap-2">
                                        <span className="w-2 h-2 bg-blue-500 inline-block"></span>
                                        Away Player Stats
                                    </h3>
                                    <CompactDynamicTable 
                                        lineup={awayLineup} 
                                        canEdit={canEditAway} 
                                        teamType="away" 
                                        updatePlayerStat={updatePlayerStat} 
                                        getRatingColor={getRatingColor} 
                                        handleOCR={handleOCR}
                                        lowConfidenceFields={lowConfidenceFields}
                                    />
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
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">{homeClub?.nameEn || match.homeTeamName} Wins</div>
                                </div>
                                <div className="text-center border-x border-white/10 px-8">
                                    <div className="text-xl font-black text-white">{h2hStats.draws}</div>
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">Draws</div>
                                </div>
                                <div className="text-center">
                                    <div className="text-2xl font-black text-blue-500">{h2hStats.awayWins}</div>
                                    <div className="text-[9px] font-bold uppercase text-neutral-500">{awayClub?.nameEn || match.awayTeamName} Wins</div>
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
                                                        <span title={h.homeTeamName} className={`text-[10px] font-bold uppercase line-clamp-2 overflow-hidden leading-tight text-right ${h.homeTeamId === match.homeTeamId ? 'text-red-600' : 'text-white'}`}>{h.homeTeamName}</span>
                                                        <img src={h.homeLogo} className="w-6 h-6 object-contain" alt="" />
                                                    </div>
                                                    
                                                    <div className="px-2 py-1 bg-black font-black text-xs min-w-[40px] text-center border border-white/10">
                                                        {h.homeScore} - {h.awayScore}
                                                    </div>

                                                    <div className="flex items-center gap-2 w-1/3 justify-start">
                                                        <img src={h.awayLogo} className="w-6 h-6 object-contain" alt="" />
                                                        <span title={h.awayTeamName} className={`text-[10px] font-bold uppercase line-clamp-2 overflow-hidden leading-tight text-left ${h.awayTeamId === match.homeTeamId ? 'text-red-600' : 'text-white'}`}>{h.awayTeamName}</span>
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