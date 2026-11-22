import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import LiveCamera from '../components/LiveCamera';
import { useLanguage } from '../context/LanguageContext';
import { getFollowInfo, setDrive } from '../services/api';
import { colors } from '../theme';

const STR = {
  ar: {
    title: 'Follow Me', subtitle: 'خلّي الحقيبة تمشي وراك',
    offline: 'ما في اتصال بالحقيبة', loading: 'جاري تحميل الذكاء الاصطناعي…', registering: 'جاري تسجيل التعرّف عليك',
    tracking: 'عم تتبعك', ready: 'جاهزة للتتبع', notRegistered: 'لازم تسجّل أول',
    noConnection: 'ما في اتصال بالحقيبة. تأكد إنك على نفس شبكة الحقيبة.',
    distance: 'المسافة', m: 'م', motion: 'الحركة', moving: 'تتحرك', stopped: 'واقفة', off: 'موقوفة', recognition: 'التعرّف', registered: 'مسجّل ✅', notReg: 'مش مسجّل',
    start: 'تشغيل التتبع', stop: 'إيقاف التتبع', motorOffline: 'المحركات مش موصولة بالحقيبة', needRegister: 'سجّل أول عشان الحقيبة تتعرّف عليك.',
    setup: 'إعداد التعرّف (تسجيل)', resetup: 'إعادة التسجيل', setupHint: 'التقط 4 صور موجّهة عشان الحقيبة تعرفك', error: 'خطأ',
  },
  en: {
    title: 'Follow Me', subtitle: 'Let your bag follow you',
    offline: 'Not connected to the bag', loading: 'Loading AI models…', registering: 'Registering you',
    tracking: 'Following you', ready: 'Ready to follow', notRegistered: 'Registration needed first',
    noConnection: 'No connection to the bag. Make sure you are on the same network as the bag.',
    distance: 'Distance', m: 'm', motion: 'Motion', moving: 'Moving', stopped: 'Stopped', off: 'Off', recognition: 'Recognition', registered: 'Registered ✅', notReg: 'Not registered',
    start: 'Start following', stop: 'Stop following', motorOffline: 'Motors are not connected to the bag', needRegister: 'Register first so the bag can recognize you.',
    setup: 'Recognition setup', resetup: 'Register again', setupHint: 'Take 4 guided photos so the bag can recognize you', error: 'Error',
  },
};

export default function FollowMeScreen({ navigation }) {
  const { language, isRTL } = useLanguage();
  const L = STR[language] || STR.ar;
  const [info, setInfo] = useState(null);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const polling = useRef(false);

  const load = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try { setInfo(await getFollowInfo()); setOnline(true); } catch { setOnline(false); }
    finally { polling.current = false; }
  }, []);

  useFocusEffect(useCallback(() => {          // تحديث كل ثانية ونص وإنت على هالشاشة
    load();
    const id = setInterval(load, 1500);
    return () => clearInterval(id);
  }, [load]));

  const motor = info?.motor;
  const enabled = !!motor?.enabled;
  const motorOk = !!motor?.connected;
  const registered = !!info?.registered;
  const tracking = info?.kind === 'tracking' && info?.dist_m != null;

  const toggle = async () => {
    setBusy(true);
    try { await setDrive(!enabled); polling.current = false; await load(); }
    catch (e) { Alert.alert(L.error, e.message === 'timeout' || e.message === 'networkFailure' ? L.noConnection : String(e.message)); }
    finally { setBusy(false); }
  };

  const hero = !online ? { icon: 'cloud-offline', c: colors.muted, bg: colors.bg, text: L.offline }
    : !info?.ready ? { icon: 'hourglass', c: colors.accent, bg: colors.softGold, text: L.loading }
    : info?.reg_active ? { icon: 'camera', c: colors.accent, bg: colors.softGold, text: `${L.registering} (${Math.min((Number(info.reg_done) || 0) + 1, Number(info.reg_total) || 4)}/${Number(info.reg_total) || 4})` }
    : tracking ? { icon: 'walk', c: colors.success, bg: colors.softGreen, text: L.tracking }
    : !registered ? { icon: 'person-add', c: colors.accent, bg: colors.softGold, text: L.notRegistered }
    : { icon: 'checkmark-circle', c: colors.success, bg: colors.softGreen, text: L.ready };

  const motionText = !motorOk ? '—' : !enabled ? L.off : (motor.l || motor.r) ? L.moving : L.stopped;
  const align = { textAlign: isRTL ? 'right' : 'left' };
  const row = [s.row, !isRTL && s.rowLtr];

  return <ScrollView style={s.screen} contentContainerStyle={s.content}>
    <Pressable onPress={() => navigation.goBack()} style={[s.back, { alignSelf: isRTL ? 'flex-start' : 'flex-end' }]} accessibilityRole="button">
      <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={22} color={colors.text} />
    </Pressable>
    <Text style={[s.title, align]}>{L.title}</Text>
    <Text style={[s.subtitle, align]}>{L.subtitle}</Text>

    <LiveCamera height={220} style={{ marginBottom: 16 }} />

    <View style={[s.card, row]}>
      <View style={[s.heroIcon, { backgroundColor: hero.bg }]}><Ionicons name={hero.icon} size={28} color={hero.c} /></View>
      <View style={[s.heroCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
        <Text style={[s.heroText, align]}>{hero.text}</Text>
        {online && info?.ready && !info?.reg_active && !tracking && registered && language === 'ar' && !!info?.status && <Text style={[s.heroSub, align]} numberOfLines={2}>{String(info.status)}</Text>}
      </View>
    </View>

    <View style={[s.metricsRow, !isRTL && s.rowLtr]}>
      <View style={s.metric}><Text style={s.metricLabel}>{L.distance}</Text><Text style={s.metricValue}>{tracking ? `${Number(info.dist_m).toFixed(2)} ${L.m}` : '—'}</Text></View>
      <View style={s.metric}><Text style={s.metricLabel}>{L.motion}</Text><Text style={s.metricValue}>{motionText}</Text></View>
      <View style={s.metric}><Text style={s.metricLabel}>{L.recognition}</Text><Text style={[s.metricValue, { fontSize: 13 }]}>{online ? (registered ? L.registered : L.notReg) : '—'}</Text></View>
    </View>

    <Pressable onPress={toggle} disabled={busy || !online || !motorOk} style={[s.mainButton, { backgroundColor: enabled ? colors.danger : colors.primary }, (busy || !online || !motorOk) && s.disabled]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={enabled ? 'stop-circle' : 'play-circle'} size={22} color="#fff" />}
      <Text style={s.mainButtonText}>{enabled ? L.stop : L.start}</Text>
    </Pressable>
    {online && !motorOk && <Text style={[s.note, align, { color: colors.danger }]}>{L.motorOffline}</Text>}
    {online && motorOk && !registered && !enabled && <Text style={[s.note, align]}>{L.needRegister}</Text>}
    {!online && <Text style={[s.note, align, { color: colors.danger }]}>{L.noConnection}</Text>}

    <Pressable style={[s.card, s.setupCard, row]} onPress={() => navigation.navigate('FaceSetup')}>
      <View style={[s.heroIcon, { backgroundColor: colors.softGreen }]}><Ionicons name="scan" size={24} color={colors.primary} /></View>
      <View style={[s.heroCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
        <Text style={[s.setupTitle, align]}>{registered ? L.resetup : L.setup}</Text>
        <Text style={[s.heroSub, align]}>{L.setupHint}</Text>
      </View>
      <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} />
    </Pressable>
  </ScrollView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, content: { padding: 20, paddingBottom: 36 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderRadius: 15, marginBottom: 16 },
  title: { color: colors.text, fontSize: 25, fontWeight: '800', marginBottom: 4 }, subtitle: { color: colors.muted, fontSize: 14, marginBottom: 14 },
  row: { flexDirection: 'row-reverse', alignItems: 'center' }, rowLtr: { flexDirection: 'row' },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  heroIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, heroCopy: { flex: 1, marginHorizontal: 12 },
  heroText: { color: colors.text, fontSize: 17, fontWeight: '800' }, heroSub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  metricsRow: { flexDirection: 'row-reverse', gap: 10, marginBottom: 14 },
  metric: { flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  metricLabel: { color: colors.muted, fontSize: 11, marginBottom: 6 }, metricValue: { color: colors.text, fontSize: 16, fontWeight: '800' },
  mainButton: { minHeight: 54, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 10 },
  mainButtonText: { color: '#fff', fontSize: 16, fontWeight: '800' }, disabled: { opacity: 0.5 },
  note: { color: colors.muted, fontSize: 12, marginBottom: 12, lineHeight: 18 },
  setupCard: { marginTop: 8, marginBottom: 0 }, setupTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
});