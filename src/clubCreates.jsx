import { useState, useEffect, useMemo} from 'react';
import { Camera, Shield, Palette, Info, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { db, auth } from './firebase';
import { collection, addDoc, serverTimestamp, query, where, getDocs, doc, updateDoc, getDoc} from 'firebase/firestore'; 
import { useNavigate } from 'react-router-dom';
import Select from 'react-select';
import countries from 'world-countries';


function ClubCreates() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [logoFile, setLogoFile] = useState(null);

  const [formData, setFormData] = useState({
    nameEn: '',
    shortName: '',
    stadium: '',
    nationality: 'Thailand',
    primaryColor: '#e11d48',
    secondaryColor: '#ffffff',
  });

  const [logoPreview, setLogoPreview] = useState(null);

  useEffect(() => {
  const checkUserClub = async () => {
    if (auth.currentUser) {
      const userDoc = await getDoc(doc(db, "players", auth.currentUser.uid));
      // ถ้ามี clubId อยู่แล้ว (ไม่ว่าจะสถานะไหน) ไม่ควรให้สร้างซ้ำ
      if (userDoc.exists() && userDoc.data().clubId) {
        alert("คุณมีสโมสรอยู่แล้ว ไม่สามารถสร้างเพิ่มได้");
        navigate('/clubs'); 
      }
    }
  };
  checkUserClub();
}, [navigate]);

   // --- เตรียมข้อมูลประเทศสำหรับ Dropdown ---
  const countryOptions = useMemo(() => 
    countries.map(c => ({
      value: c.name.common,
      label: `${c.name.common}`,
      flag: c.flag,
      code: c.cca2.toLowerCase()
    })).sort((a, b) => a.value.localeCompare(b.value))
  , []);

  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
      setLogoPreview(URL.createObjectURL(file));
      setLogoFile(file);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    let cleanValue = value;
    if (name === 'shortName') {
        cleanValue = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    } else if (name === 'nameEn' || name === 'stadium') {
        cleanValue = value.replace(/[^a-zA-Z0-9 ]/g, '');
    }

    setFormData(prev => ({
      ...prev,
      [name]: cleanValue
    }));
  };

  const checkDuplicate = async () => {
    const q = query(collection(db, "clubs"), where("nameEn", "==", formData.nameEn));
    const querySnapshot = await getDocs(q);
    return !querySnapshot.empty;
  };

  const nextStep = async () => {
    if (step === 1) {
      if (!formData.nameEn || !formData.shortName || !formData.stadium) {
        alert("กรุณากรอกข้อมูลให้ครบทุกช่อง");
        return;
      }
      if (formData.shortName.length !== 3) {
        alert("Short Name ต้องมี 3 ตัวอักษรเท่านั้น (A-Z)");
        return;
      }
      
      setIsLoading(true);
      const isDup = await checkDuplicate();
      setIsLoading(false);
      if (isDup) {
        alert("ชื่อสโมสรนี้ถูกใช้ไปแล้ว กรุณาใช้ชื่ออื่น");
        return;
      }
    }
    setStep(step + 1);
  };

  const handleSubmit = async () => {
    if (!auth.currentUser) return alert("Please Login!");
    setIsLoading(true);

    try {
      const playerDoc = await getDoc(doc(db, "players", auth.currentUser.uid));
      const playerData = playerDoc.data();
      console.log("My Player Data:", playerData);
      const displayName = playerData?.psnId || playerData?.eagameID || auth.currentUser.displayName || "Unknown Player";

      let logoUrl = "";

      // Upload ---
      if (logoFile) {
        const cloudName = "dskqfmmgm";
        const uploadPreset = "eafc_profile_club_uploads";
        const formData = new FormData();
        formData.append("file", logoFile);
        formData.append("upload_preset", uploadPreset);

        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body: formData });

        if (!response.ok) throw new Error("Upload failed");       
        const data = await response.json();
        logoUrl = data.secure_url; // ได้ URL
      }

      // บันทึกลง Firestore ---
      const clubDocRef = await addDoc(collection(db, "clubs"), {
        ...formData,
        logoUrl: logoUrl,
        ownerId: auth.currentUser.uid,
        ownerName: displayName,
        status: "pending",
        createdAt: serverTimestamp(),
        members: [auth.currentUser.uid],
      });

      // อัปเดตข้อมูลผู้เล่น ---
      const playerRef = doc(db, "players", auth.currentUser.uid);
      await updateDoc(playerRef, {
        clubId: clubDocRef.id,
        clubRole: "captain",
        lastClubJoined: serverTimestamp(),
      });

      alert("สร้างคำขอสำเร็จ! ระบบได้บันทึกคุณเป็นเจ้าของสโมสรแล้ว");
      navigate('/clubs');
    } catch (error) {
      console.error("Error creating club:", error);
      alert("เกิดข้อผิดพลาด: " + error.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f1113] text-white py-12 px-4 font-sans">
      <div className="max-w-3xl mx-auto">
        
        {/* Step Indicator */}
        <div className="flex items-center justify-between mb-12 relative">
          <div className="absolute top-1/2 left-0 w-full h-0.5 bg-white/10 -translate-y-1/2 -z-10"></div>
          {[1, 2, 3].map((s) => (
            <div key={s} className={`w-10 h-10 rounded-full flex items-center justify-center font-black transition-all ${step >= s ? 'bg-red-600' : 'bg-[#1a1c1e] text-gray-500'}`}>
              {step > s ? <CheckCircle2 size={20} /> : s}
            </div>
          ))}
        </div>

        <div className="bg-[#1a1c1e] border border-white/5 rounded-sm p-8">
          {step === 1 && (
            <div className="space-y-6">
              <h2 className="text-3xl font-black uppercase italic tracking-tighter">Club <span className="text-red-600">Identity</span></h2>
              
              {/* Logo Upload */}
              <label className="text-[11px] font-black uppercase text-gray-400">แนะนำให้ใช้ไฟล์รูปที่เป็น PNG</label>
              <div className="flex flex-col items-center justify-center border-2 border-dashed border-white/10 py-10 rounded-sm bg-black/20 relative group">
                <input type="file" accept="image/*" onChange={handleLogoChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                {logoPreview ? (
                  <img src={logoPreview} className="w-32 h-32 object-contain" alt="Preview" />
                ) : (
                  <div className="text-center">
                    <Camera className="mx-auto text-gray-500 group-hover:text-red-600 mb-2" size={40} />
                    <p className="text-[10px] font-bold uppercase text-gray-500">Upload Club Logo</p>
                  </div>
                )}
              </div>
              
              {/* Input Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase text-gray-400">Club Name (EN Only)</label>
                  <input 
                    required 
                    type="text" 
                    name="nameEn" 
                    value={formData.nameEn} 
                    onChange={handleChange} 
                    placeholder="TEAM NAME"
                    className="w-full h-[48px] bg-black/40 border border-white/10 px-4 rounded-sm focus:border-red-600 outline-none uppercase font-bold text-sm placeholder:text-white" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase text-gray-400">Short Name (3 Letters)</label>
                  <input 
                    required 
                    type="text" 
                    name="shortName" 
                    maxLength={3} 
                    value={formData.shortName} 
                    onChange={handleChange} 
                    placeholder="TNM" 
                    className="w-full h-[48px] bg-black/40 border border-white/10 px-4 rounded-sm focus:border-red-600 outline-none text-center font-black text-sm placeholder:text-white" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase text-gray-400">Stadium</label>
                  <input 
                    required 
                    type="text" 
                    name="stadium" 
                    value={formData.stadium} 
                    onChange={handleChange} 
                    placeholder="STADIUM NAME" 
                    className="w-full h-[48px] bg-black/40 border border-white/10 px-4 rounded-sm focus:border-red-600 outline-none font-bold text-sm uppercase placeholder:text-white" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase text-gray-400">Nationality</label>
                  <Select 
                    options={countryOptions}
                    placeholder="SEARCH AND SELECT COUNTRY..."
                    value={countryOptions.find(o => o.value === formData.nationality)} 
                    onChange={(selected) => setFormData(prev => ({ ...prev, nationality: selected.value }))}
                    styles={{
                      control: (base, state) => ({
                        ...base,
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        borderColor: state.isFocused ? '#dc2626' : 'rgba(255, 255, 255, 0.1)',
                        borderWidth: '1px',
                        borderRadius: '4px',
                        minHeight: '48px',
                        height: '48px',
                        boxShadow: 'none',
                        '&:hover': { borderColor: state.isFocused ? '#dc2626' : 'rgba(255, 255, 255, 0.2)' }
                      }),
                      valueContainer: (base) => ({ ...base, padding: '0 16px' }),
                      placeholder: (base) => ({ ...base, color: '#4b5563', fontSize: '14px', fontWeight: 'bold' }),
                      singleValue: (base) => ({ ...base, color: 'white', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '14px' }),
                      input: (base) => ({ ...base, color: 'white', margin: 0, padding: 0 }),
                      indicatorsContainer: (base) => ({ ...base, height: '48px' }),
                      menu: (base) => ({
                        ...base,
                        backgroundColor: '#1a1c1e',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '0',
                        zIndex: 50
                      }),
                      option: (base, state) => ({
                        ...base,
                        backgroundColor: state.isFocused ? '#dc2626' : 'transparent',
                        color: 'white',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        textTransform: 'uppercase',
                        padding: '10px 16px',
                      }),
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center space-x-3 mb-8">
                <Palette className="text-red-600" size={32} />
                <h2 className="text-3xl font-black uppercase italic tracking-tighter">Colors & <span className="text-red-600">Style</span></h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="space-y-6">
                  <div className="space-y-4">
                    <label className="text-[11px] font-black uppercase tracking-widest text-gray-400 block">Primary Club Color</label>
                    <div className="flex items-center space-x-4">
                      <input 
                        type="color" 
                        value={formData.primaryColor}
                        onChange={(e) => setFormData({...formData, primaryColor: e.target.value})}
                        className="w-16 h-16 bg-transparent border-none cursor-pointer"
                      />
                      <span className="font-mono font-bold text-xl uppercase">{formData.primaryColor}</span>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <label className="text-[11px] font-black uppercase tracking-widest text-gray-400 block">Secondary Color</label>
                    <div className="flex items-center space-x-4">
                      <input 
                        type="color" 
                        value={formData.secondaryColor}
                        onChange={(e) => setFormData({...formData, secondaryColor: e.target.value})}
                        className="w-16 h-16 bg-transparent border-none cursor-pointer"
                      />
                      <span className="font-mono font-bold text-xl uppercase">{formData.secondaryColor}</span>
                    </div>
                  </div>
                </div>

                {/* Live Preview Card */}
                <div className="bg-black/40 p-6 rounded-sm border border-white/5 flex flex-col items-center justify-center">
                   <p className="text-[10px] font-black uppercase text-gray-600 mb-4 tracking-widest">Live Design Preview</p>
                   <div 
                    className="w-32 h-40 border-b-8 shadow-2xl relative flex items-center justify-center"
                    style={{ 
                      backgroundColor: formData.primaryColor,
                      borderColor: formData.secondaryColor,
                      clipPath: 'polygon(0% 0%, 100% 0%, 100% 88%, 50% 100%, 0% 88%)'
                    }}
                   >
                     {logoPreview ? (
                       <img src={logoPreview} className="w-16 h-16 object-contain" alt="logo" />
                     ) : (
                       <Shield size={48} className="text-white/20" />
                     )}
                   </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500 text-center">
              <div className="flex flex-col items-center mb-8">
                <Info className="text-red-600 mb-4" size={48} />
                <h2 className="text-3xl font-black uppercase italic tracking-tighter">Final <span className="text-red-600">Review</span></h2>
                <p className="text-gray-400 text-sm mt-2 font-medium">Please review your club information before submission.</p>
              </div>
              
              <div className="bg-black/40 p-6 rounded-sm text-left space-y-4 border border-white/5">
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-xs font-bold text-gray-500 uppercase">Club Name</span>
                  <span className="font-black italic uppercase">{formData.nameEn || 'NOT SET'}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-xs font-bold text-gray-500 uppercase">Status</span>
                  <span className="text-yellow-500 font-black uppercase italic">Pending Approval</span>
                </div>
                <p className="text-[10px] text-gray-500 mt-4 leading-relaxed">
                  * By submitting, you agree that this club will be under "Unranked" status until approved by the league administrator.
                </p>
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="mt-12 flex justify-between">
            {step > 1 && <button onClick={() => setStep(step - 1)} className="px-8 py-3 uppercase text-xs font-black">Back</button>}
            
            <button 
              disabled={isLoading}
              onClick={step === 3 ? handleSubmit : nextStep}
              className="flex items-center space-x-3 bg-red-600 px-10 py-4 font-black uppercase text-xs hover:bg-white hover:text-white transition-all disabled:opacity-50"
            >
              {isLoading ? <Loader2 className="animate-spin" size={16} /> : (
                <>
                  <span>{step === 3 ? 'Confirm & Create' : 'Next Step'}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>

        <p className="mt-8 text-center text-gray-600 text-[10px] font-bold uppercase tracking-widest">
          League Management System v0.1 // Admin Approval Concept
        </p>
      </div>
    </div>
  );
}

export default ClubCreates;