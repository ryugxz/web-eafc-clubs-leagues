import { useState, useEffect } from 'react';
import { db, auth } from './firebase';
import { doc, getDoc, updateDoc, arrayRemove, collection, query, where, getDocs, arrayUnion, deleteDoc, runTransaction } from 'firebase/firestore'; 
import { Users, UserMinus, Shield, ChevronLeft, Check, X, Clock, Star, StarOff } from 'lucide-react'; 
import { useParams, useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';

import defaultProfile from '../src/images/player-profile.png';

function CaptainDashboard({ clubId }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [members, setMembers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [club, setClub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isViceCaptain, setIsViceCaptain] = useState(false);
  const [isOwner, setIsOwner] = useState(false);

  // 0. ดึงข้อมูลสโมสร
  useEffect(() => {
    const fetchClub = async () => {
      const snap = await getDoc(doc(db, "clubs", id));
      if (snap.exists()) {
        const data = snap.data();
        setClub({ id: snap.id, ...data });
        const currentUser = auth.currentUser;
        if (currentUser) {
          setIsOwner(data.ownerId === currentUser.uid);
          setIsViceCaptain(data.viceCaptains?.includes(currentUser.uid));
        }
      }
    };
    if (id) fetchClub();
  }, [id]);

  // 1. ดึงข้อมูลคำขอเข้าทีม
  useEffect(() => {
    const fetchRequests = async () => {
      try {
        const q = query(
          collection(db, "memberships"),
          where("clubId", "==", id),
          where("status", "==", "pending")
        );
        const querySnapshot = await getDocs(q);
        
        const reqPromises = querySnapshot.docs.map(async (docSnap) => {
          const data = docSnap.data();
          const playerDoc = await getDoc(doc(db, "players", data.userId));
          const playerData = playerDoc.exists() ? playerDoc.data() : {};

          return {
            id: docSnap.id,
            ...data,
            userName: playerData.psnID || playerData.eagameID || data.userName || "Unknown Player",
            userPhoto: playerData.profilePicture || data.userPhoto || null // ใส่ null ไว้ถ้าไม่มีรูป
          };
        });

        const reqData = await Promise.all(reqPromises);
        setRequests(reqData);
      } catch (e) {
        console.error("Error fetching requests:", e);
      }
    };

    if (id) fetchRequests();
  }, [id]);

  // 2. ดึงข้อมูลสมาชิกปัจจุบัน (Squad Members)
  useEffect(() => {
    const fetchMembers = async () => {
      try {
        setLoading(true);
        const q = query(
          collection(db, "memberships"),
          where("clubId", "==", id),
          where("status", "==", "active")
        );
        const querySnapshot = await getDocs(q);

        const memberPromises = querySnapshot.docs.map(async (docSnap) => {
          const mData = docSnap.data();
          const playerDoc = await getDoc(doc(db, "players", mData.userId));
          const pData = playerDoc.exists() ? playerDoc.data() : {};

          return {
            uid: mData.userId,
            membershipId: docSnap.id,
            name: pData.psnID || pData.eagameID || pData.displayName || "Unknown Player",
            photo: pData.profilePicture || null, // ใส่ null ไว้ถ้าไม่มีรูป
            position: pData.position || "N/A"
          };
        });

        const memberData = await Promise.all(memberPromises);
        setMembers(memberData);
      } catch (e) {
        console.error("Error fetching members:", e);
      } finally {
        setLoading(false);
      }
    };

    if (id) fetchMembers();
  }, [id]);

  const handleAccept = async (request) => {
    try {
      // ใช้ Transaction เพื่อความปลอดภัยในการอัปเดตทั้ง 2 Collection
      await runTransaction(db, async (transaction) => {
        const clubRef = doc(db, "clubs", id);
        const playerRef = doc(db, "players", request.userId);
        const requestRef = doc(db, "memberships", request.id);

        transaction.update(clubRef, {
          members: arrayUnion(request.userId)
        });
        
        transaction.update(playerRef, {
          clubId: id,
          clubRole: 'member'
        });

        transaction.update(requestRef, { 
          status: 'active',
          joinedAt: new Date()
        });
      });

      setRequests(prev => prev.filter(r => r.id !== request.id));
      // อัปเดตสมาชิกในเครื่องทันทีไม่ต้องโหลดหน้าใหม่
      const playerSnap = await getDoc(doc(db, "players", request.userId));
      if (playerSnap.exists()) {
        setMembers(prev => [...prev, { uid: request.userId, name: request.userName, photo: request.userPhoto, position: playerSnap.data().position || "N/A" }]);
      }
      Swal.fire({
        icon: 'success',
        title: 'Accepted',
        text: 'Accepted player to the squad!',
        background: '#0f1113',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });
    } catch (e) { console.error(e); }
  };

  const handleToggleViceCaptain = async (member) => {
    if (!isOwner) {
      Swal.fire({ icon: 'error', text: "เฉพาะกัปตันทีมเท่านั้นที่สามารถแต่งตั้งรองกัปตันได้", background: '#0f1113', color: '#fff' });
      return;
    }

    const clubRef = doc(db, "clubs", id);
    const playerRef = doc(db, "players", member.uid);
    let wasVC = false; // ย้ายออกมาไว้นอก Transaction เพื่อใช้อัปเดต State

    try {
      await runTransaction(db, async (transaction) => {
        const clubSnap = await transaction.get(clubRef);
        const playerSnap = await transaction.get(playerRef);
        if (!clubSnap.exists()) throw new Error("สโมสรไม่พบข้อมูล");
        if (!playerSnap.exists()) throw new Error("ไม่พบข้อมูลนักเตะ");
        
        const clubData = clubSnap.data();
        const playerDocData = playerSnap.data();
        const currentVCs = clubData.viceCaptains || [];
        wasVC = currentVCs.includes(member.uid);

        // ตรวจสอบว่าไม่ได้แต่งตั้งกัปตัน (ตัวเอง) เป็นรองกัปตัน
        if (member.uid === clubData.ownerId) throw new Error("กัปตันทีมไม่จำเป็นต้องเป็นรองกัปตัน");

        // เปลี่ยนมาตรวจสอบจากรายชื่อสมาชิกใน Club Doc แทน (ซึ่งเป็น Source of Truth ที่แม่นยำกว่าในจุดนี้)
        const isMemberInClubDoc = clubData.members?.includes(member.uid);
        if (!isMemberInClubDoc && playerDocData.clubId !== id) {
          throw new Error(`ไม่สามารถจัดการสิทธิ์ได้เนื่องจากข้อมูลนักเตะไม่ตรงกับสโมสร (Player Club: ${playerDocData.clubId || 'None'})`);
        }

        if (wasVC) {
          transaction.update(clubRef, { viceCaptains: arrayRemove(member.uid) });
          transaction.update(playerRef, { clubRole: "member" });
        } else {
          if (currentVCs.length >= 2) {
            throw new Error("สามารถมีรองกัปตันได้สูงสุด 2 คนเท่านั้น");
          }
          transaction.update(clubRef, { viceCaptains: arrayUnion(member.uid) });
          // อัปเดตทั้ง Role และยืนยัน clubId ไปพร้อมกันเพื่อซ่อมแซมข้อมูลที่อาจจะหลุด
          transaction.update(playerRef, { 
            clubRole: "vice_captain",
            clubId: id 
          });
        }
      });

      // Update Local State
      setClub(prev => ({
        ...prev,
        viceCaptains: wasVC 
          ? (prev.viceCaptains || []).filter(uid => uid !== member.uid) 
          : [...(prev.viceCaptains || []), member.uid]
      }));
      Swal.fire({
        icon: 'success',
        text: "บันทึกการเปลี่ยนแปลงสำเร็จ",
        background: '#0f1113',
        color: '#fff',
        confirmButtonColor: '#dc2626'
      });
    } catch (e) { 
      console.error("Toggle VC Error:", e);
      Swal.fire({ icon: 'error', text: e.message || "เกิดข้อผิดพลาดในการอัปเดตสิทธิ์", background: '#0f1113', color: '#fff' });
    }
  };

  const handleReject = async (requestId) => {
    try {
      await deleteDoc(doc(db, "memberships", requestId));
      setRequests(prev => prev.filter(r => r.id !== requestId));
      Swal.fire({ icon: 'info', text: "Rejected player request", background: '#0f1113', color: '#fff' });
    } catch (e) { console.error(e); }
  };

  const handleKickMember = async (playerUserId) => {
    const confirm = await Swal.fire({
      title: 'Are you sure?',
      text: "เตะนักเตะคนนี้ออกจากทีมใช่หรือไม่?",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#161616',
      confirmButtonText: 'Yes, kick them!',
      background: '#0f1113',
      color: '#fff'
    });

    if (!confirm.isConfirmed) return;
    
    try {
      await runTransaction(db, async (transaction) => {
        const clubRef = doc(db, "clubs", id);
        const playerRef = doc(db, "players", playerUserId);

        transaction.update(clubRef, {
          members: arrayRemove(playerUserId),
          viceCaptains: arrayRemove(playerUserId)
        });

        transaction.update(playerRef, {
          clubId: null,
          clubRole: 'member'
        });

        const q = query(collection(db, "memberships"), where("clubId", "==", id), where("userId", "==", playerUserId), where("status", "==", "active"));
        const querySnapshot = await getDocs(q);
        querySnapshot.docs.forEach(docSnap => {
          transaction.update(doc(db, "memberships", docSnap.id), { 
            status: 'left',
            leftAt: new Date()
          });
        });
      });

      setMembers(prev => prev.filter(m => m.uid !== playerUserId));
      Swal.fire({ icon: 'success', text: "Kicked member successfully!", background: '#0f1113', color: '#fff' });
    } catch (e) { 
      console.error(e); 
    }
  };

  const goBack = () => navigate(`/clubs/${id}`);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center font-black uppercase text-2xl animate-pulse text-red-600">
      EAFC CLUB THAILAND...
    </div>
  );

  return (
    <div className="p-6 bg-[#0f1113] min-h-screen text-white">
      <button 
        onClick={goBack} 
        className="flex items-center text-gray-500 hover:text-white mb-6 text-xs font-bold uppercase tracking-widest transition-colors gap-1"
      >
          <ChevronLeft size={16} /> Back to Club
      </button>

      <h2 className="text-2xl font-black uppercase mb-6 flex items-center gap-3">
        <Shield className="text-red-600" /> Captain Control Panel
      </h2>

      {/* --- Pending Requests Section --- */}
      <div className="mb-10">
        <h3 className="text-sm font-bold text-yellow-500 uppercase tracking-[0.3em] mb-4 flex items-center gap-2">
          <Clock size={16} /> Pending Requests ({requests.length})
        </h3>
        
        {requests.length === 0 ? (
          <p className="text-xs text-gray-600">No pending requests</p>
        ) : (
          <div className="grid gap-3">
            {requests.map(req => (
              <div key={req.id} className="flex items-center justify-between bg-yellow-500/5 p-4 border border-yellow-500/20 rounded-sm">
                <div className="flex items-center gap-4">
                  {/* ใช้ defaultProfile ถ้า req.userPhoto ไม่มีค่า */}
                  <img 
                    src={req.userPhoto || defaultProfile} 
                    className="w-10 h-10 rounded-full border border-white/10 object-cover" 
                    alt="" 
                  />
                  <div>
                    <p className="font-bold text-yellow-500">{req.userName}</p>
                    <p className="text-[10px] text-gray-500">Requested: {req.requestedAt?.toDate().toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleAccept(req)} className="p-2 bg-green-600 hover:bg-green-700 text-white rounded-sm transition-colors">
                    <Check size={18} />
                  </button>
                  <button onClick={() => handleReject(req.id)} className="p-2 bg-red-600/20 hover:bg-red-600 text-red-600 hover:text-white rounded-sm transition-colors">
                    <X size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <hr className="border-white/5 mb-10" />
      
      {/* --- Squad Members Section --- */}
      <div className="grid gap-4">
        <h3 className="text-sm font-bold text-gray-500 uppercase tracking-[0.3em] flex items-center gap-2">
          <Users size={16} /> Squad Members ({members.length})
        </h3>

        {members.length === 0 ? (
          <p className="text-xs text-gray-600 italic">No active members in squad</p>
        ) : (
          members.map(member => (
            <div key={member.uid} className={`flex items-center justify-between bg-white/5 p-4 border border-white/5 hover:bg-white/[0.08] transition-all ${club.viceCaptains?.includes(member.uid) ? 'border-l-4 border-l-yellow-500' : ''}`}>
              <div className="flex items-center gap-4">
                <img 
                  src={member.photo || defaultProfile} 
                  className="w-10 h-10 rounded-none border border-white/10 object-cover bg-neutral-800" 
                  alt={member.name} 
                />
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm uppercase">{member.name}</p>
                    {club.viceCaptains?.includes(member.uid) && <span className="text-[9px] bg-yellow-600 text-black px-1 font-black">VC</span>}
                  </div>
                  <p className="text-[10px] text-gray-500 uppercase font-medium">{member.position}</p>
                </div>
              </div>

              <div className="flex gap-2">
                {isOwner && (
                  <button 
                    onClick={() => handleToggleViceCaptain(member)}
                    className={`p-2 rounded-sm transition-all ${club.viceCaptains?.includes(member.uid) ? 'text-yellow-500 bg-yellow-500/10' : 'text-gray-500 hover:text-yellow-500'}`}
                    title={club.viceCaptains?.includes(member.uid) ? "Demote from Vice Captain" : "Promote to Vice Captain"}
                  >
                    {club.viceCaptains?.includes(member.uid) ? <StarOff size={18} /> : <Star size={18} />}
                  </button>
                )}
                <button 
                  onClick={() => handleKickMember(member.uid)}
                  className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-600/10 rounded-sm transition-all"
                  title={isOwner || isViceCaptain ? "Kick Member" : "No Permission"}
                >
                  <UserMinus size={18} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default CaptainDashboard;