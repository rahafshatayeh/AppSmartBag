import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getZipper } from '../services/api';
import { addLog } from '../services/logStore';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { colors } from '../theme';

// بيراقب السحّابات كل ثانيتين (بأي شاشة بالتطبيق).
// لما أي سحّاب ينفتح -> إشعار أنيق بيحكي أي سحّاب بالزبط + اهتزاز + بينكتب بالسجل.
// ولما سحّاب يتسكّر -> بينكتب بالسجل.
export default function ZipperWatcher() {
  const { user } = useAuth();
  const { isRTL } = useLanguage();
  const last = useRef(null);               // آخر حالة للسحّابات (null = لسا ما عرفنا)
  const rtl = useRef(isRTL);
  rtl.current = isRTL;
  const [alertTime, setAlertTime] = useState(null);
  const [which, setWhich] = useState([]);
  const scale = useRef(new Animated.Value(0.85)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const z = await getZipper();
        if (!alive || !z?.online || !Array.isArray(z.zippers) || z.zippers.some((v) => typeof v !== 'boolean')) return;
        const prev = last.current;
        last.current = z.zippers;
        if (!prev) return;                                 // أول قراءة: بس بنحفظها
        const ar = rtl.current;
        const opened = z.zippers.map((v, i) => (v && !prev[i] ? i + 1 : 0)).filter(Boolean);
        const closed = z.zippers.map((v, i) => (!v && prev[i] ? i + 1 : 0)).filter(Boolean);
        opened.forEach((n) => addLog(ar ? `🔓 انفتح سحّاب ${n}` : `🔓 Zipper ${n} opened`, user?.name));
        closed.forEach((n) => addLog(ar ? `🔒 تسكّر سحّاب ${n}` : `🔒 Zipper ${n} closed`, user?.name));
        if (opened.length) {
          Vibration.vibrate([0, 400, 200, 400]);
          setWhich(opened);
          setAlertTime(new Date());
        }
      } catch {
        // الرازبيري مش شغّال أو الشبكة: بنجرّب كمان شوي
      } finally {
        busy = false;
      }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(id); };
  }, [user]);

  useEffect(() => {
    if (!alertTime) return;
    scale.setValue(0.85);
    fade.setValue(0);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 6, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [alertTime, scale, fade]);

  if (!alertTime) return null;
  const ar = isRTL;
  const names = which.join(ar ? ' و ' : ' & ');
  const time = alertTime.toLocaleTimeString(ar ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' });

  return <Modal transparent animationType="fade" visible onRequestClose={() => setAlertTime(null)}>
    <View style={s.backdrop}>
      <Animated.View style={[s.card, { opacity: fade, transform: [{ scale }] }]}>
        <View style={s.ring}>
          <View style={s.iconCircle}><Ionicons name="lock-open" size={34} color="#fff" /></View>
        </View>
        <Text style={s.title}>{ar ? 'الحقيبة انفتحت!' : 'Your bag was opened!'}</Text>
        <View style={s.zipBadge}><Text style={s.zipBadgeText}>{ar ? `سحّاب ${names}` : `Zipper ${names}`}</Text></View>
        <Text style={s.body}>{ar ? 'تم فتح حقيبتك الآن. إذا ما كنت إنت، تفقّدها فوراً.' : "Your bag was just opened. If this wasn't you, check it right away."}</Text>
        <View style={[s.timePill, !ar && { flexDirection: 'row' }]}>
          <Ionicons name="time-outline" size={14} color={colors.muted} />
          <Text style={s.timeText}>{time}</Text>
        </View>
        <Pressable style={({ pressed }) => [s.button, pressed && { opacity: 0.85 }]} onPress={() => setAlertTime(null)}>
          <Text style={s.buttonText}>{ar ? 'تمام' : 'OK'}</Text>
        </Pressable>
      </Animated.View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(23,43,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { width: '100%', maxWidth: 360, backgroundColor: colors.card, borderRadius: 28, paddingTop: 30, paddingBottom: 22, paddingHorizontal: 22, alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
  ring: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.softRed, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  iconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  zipBadge: { backgroundColor: colors.softRed, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 16, marginBottom: 12 },
  zipBadgeText: { color: colors.danger, fontSize: 15, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 14 },
  timePill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: colors.bg, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12, marginBottom: 20 },
  timeText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  button: { alignSelf: 'stretch', backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});