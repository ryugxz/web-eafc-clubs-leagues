import { useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
// ... import อื่นๆ ที่จำเป็น

function PlayerProfile() {
  const { id } = useParams(); // รับค่า :id จาก URL
  const [player, setPlayer] = useState(null);

  useEffect(() => {
    const fetchPlayerData = async () => {
      const docRef = doc(db, "players", id);
      const snap = await getDoc(docRef);
      if (snap.exists()) setPlayer(snap.data());
    };
    fetchPlayerData();
  }, [id]);

  if (!player) return <div>Loading...</div>;

  return (
    <div>
      {/* ออกแบบหน้า Profile ของเพื่อนตรงนี้ (คล้ile ายๆ หน้า Profเราแต่ไม่ต้องมีปุ่ม Edit) */}
      <h1>{player.psnID}</h1>
      <img src={player.profilePicture} alt="profile" />
    </div>
  );
}