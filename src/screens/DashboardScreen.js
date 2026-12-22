import { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Pressable } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getStatus, getZipper } from '../services/api';
import { getLogs } from '../services/logStore';
import { getPackingItems } from '../services/packingStore';   // حالة التعبئة
import { colors } from '../theme';

const Metric = ({ icon, label, value, tint, isRTL, danger, note, progress }) => <View style={[s.metric, danger && s.metricDanger, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
  <View style={[s.metricIcon, { backgroundColor: danger ? colors.softRed : tint }]}><Ionicons name={danger ? 'warning' : icon} size={20} color={danger ? colors.danger : colors.primary} /></View>
  <Text style={[s.metricValue, danger && { color: colors.danger }]}>{value}</Text><Text style={[s.metricLabel, { textAlign: isRTL ? 'right' : 'left' }]}>{label}</Text>
  {progress != null && <View style={s.metricBarBg}><View style={[s.metricBarFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: danger ? colors.danger : progress > 0.85 ? colors.accent : colors.success }]} /></View>}
  {!!note && <Text style={[s.metricNote, { textAlign: isRTL ? 'right' : 'left', color: danger ? colors.danger : colors.muted, fontWeight: danger ? '800' : '600' }]}>{note}</Text>}
</View>;

export default function DashboardScreen({ navigation }) {
  const { user } = useAuth();
  const { t, isRTL } = useLanguage();
  const [status, setStatus] = useState(null);
  const [zip, setZip] = useState(null);
  const [online, setOnline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [recent, setRecent] = useState(null);
  const [pack, setPack] = useState([]);            // ليستة الأغراض (عشان نعرض شو ناقص)
  const polling = useRef(false);
  // بث الكاميرا: بينقلك على تبويب Follow Me (فيه الكاميرا والتاغات والتتبّع)
  const openLive = () => navigation.navigate('FollowMe');
  const loadZipper = useCallback(async () => { try { setZip(await getZipper()); } catch { setZip(null); } }, []);
  const load = useCallback(async () => {
    loadZipper();
    try { setStatus(await getStatus()); setOnline(true); } catch { setOnline(false); }
    try { setRecent((await getLogs())[0] || null); } catch { setRecent(null); }
    try { setPack(await getPackingItems(user?.email)); } catch { setPack([]); }
  }, [loadZipper, user?.email]);
  // تحديث الحالة (والوزن) تلقائياً كل 3 ثواني وإنت على الشاشة الرئيسية
  const refreshStatus = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    loadZipper();
    try { setStatus(await getStatus()); setOnline(true); } catch { setOnline(false); }
    finally { polling.current = false; }
  }, [loadZipper]);
  useFocusEffect(useCallback(() => {
    load();
    const id = setInterval(refreshStatus, 2000);
    return () => clearInterval(id);
  }, [load, refreshStatus]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  // حالة الشنطة من حساسات الفتح (السحّابات)
  const zs = zip?.online && Array.isArray(zip.zippers) ? zip.zippers : null;
  const known = !!zs && zs.every((v) => typeof v === 'boolean');
  const locked = known ? !zs.some(Boolean) : undefined;
  const openList = known ? zs.map((v, i) => (v ? i + 1 : 0)).filter(Boolean) : [];
  const connected = online || !!zip?.online;
  const show = (value, suffix = '') => value === null || value === undefined ? '—' : `${value}${suffix}`;
  const align = { textAlign: isRTL ? 'right' : 'left' };
  const wi = status?.weight_info;
  const rawKg = status?.weight ?? wi?.kg;
  const kg = Number.isFinite(rawKg) ? rawKg : null;
  const limit = Number.isFinite(wi?.limit) && wi.limit > 0 ? wi.limit : null;
  const over = wi?.over === true || (kg != null && limit != null && kg > limit);
  const diff = over && kg != null && limit != null ? Math.max(0, kg - limit) : 0;
  const weightProgress = kg != null && limit != null ? Math.min(1, kg / limit) : null;
  const weightNote = over ? `+${diff.toFixed(2)} ${isRTL ? '\u0643\u063a\u0645' : 'kg'}` : (limit != null ? t('weightLimitIs', { limit }) : '');

  return <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
    <View style={[s.greetingRow, !isRTL && s.rowLtr]}>
      <View style={s.avatar}><Ionicons name="person" size={20} color={colors.primary} /></View>
      <View style={[s.greeting, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}><Text style={s.eyebrow}>{t('bagControl')}</Text><Text style={s.hello}>{t('greeting', { name: user?.name || '' })}</Text></View>
    </View>
    <View style={s.followCard}>
      <View style={s.followGlow} />
      <View style={[s.followTop, !isRTL && s.rowLtr]}>
        <View style={s.followRing}><View style={s.followIcon}><Ionicons name="footsteps" size={22} color="#fff" /></View></View>
        <View style={[s.followCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
          <Text style={[s.followTitle, align]}>Follow Me</Text>
          <Text style={[s.followHint, align]}>{isRTL ? 'الحقيبة بتلحقك تلقائياً عن طريق ملصق AprilTag على ظهرك' : 'The bag follows you automatically using the AprilTag on your back'}</Text>
        </View>
      </View>
      <View style={[s.followChips, !isRTL && s.rowLtr]}>
        <View style={s.followChip}><Ionicons name="scan-outline" size={13} color={colors.primary} /><Text style={s.followChipText}>{isRTL ? 'تتبّع بالكاميرا' : 'Camera tracking'}</Text></View>
        <View style={s.followChip}><Ionicons name="hand-left-outline" size={13} color={colors.primary} /><Text style={s.followChipText}>{isRTL ? 'بتوقف على 60 سم' : 'Stops at 60 cm'}</Text></View>
      </View>
      <Pressable style={({ pressed }) => [s.camButton, !isRTL && s.rowLtr, pressed && { opacity: 0.85 }]} onPress={openLive}>
        <Ionicons name="videocam" size={18} color="#fff" />
        <Text style={s.camButtonText}>{isRTL ? 'شاهد الحقيبة مباشرة' : 'Watch the bag live'}</Text>
      </Pressable>
    </View>
    <View style={[s.statusCard, known && (locked ? s.lockedCard : s.unlockedCard)]}>
      <View style={[s.statusTop, !isRTL && s.rowLtr]}>
        <View style={[s.statusIcon, { backgroundColor: known && locked ? colors.softGreen : known ? colors.softRed : colors.softGold }]}><Ionicons name={!known ? 'help-circle' : locked ? 'lock-closed' : 'lock-open'} size={30} color={!known ? colors.accent : locked ? colors.success : colors.danger} /></View>
        <View style={[s.statusCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}><Text style={s.statusLabel}>{t('bagStatus')}</Text><Text style={s.statusText}>{!known ? t('waiting') : locked ? t('locked') : t('unlocked')}</Text></View>
        <View style={[s.connectionPill, connected ? s.onlinePill : s.offlinePill, !isRTL && s.rowLtr]}><View style={[s.dot, { backgroundColor: connected ? colors.success : colors.muted }]} /><Text style={[s.connectionText, { color: connected ? colors.success : colors.muted }]}>{connected ? t('online') : t('offline')}</Text></View>
      </View>
      {known && <View style={[s.zipRow, !isRTL && s.rowLtr]}>{zs.map((v, i) => <View key={i} style={[s.zipChip, v ? s.zipOpen : s.zipClosed]}>
        <Ionicons name={v ? 'lock-open' : 'lock-closed'} size={14} color={v ? colors.danger : colors.success} />
        <Text style={[s.zipText, { color: v ? colors.danger : colors.success }]}>{isRTL ? `سحّاب ${i + 1}` : `Zipper ${i + 1}`}</Text>
      </View>)}</View>}
      <View style={s.divider} /><Text style={[s.statusHint, align]}>{known ? (locked ? t('contentsSafe') : (isRTL ? `مفتوح: سحّاب ${openList.join('، ')}` : `Open: zipper ${openList.join(', ')}`)) : (isRTL ? 'بانتظار حساسات الفتح (ESP32)' : 'Waiting for the zipper sensors (ESP32)')}</Text>
    </View>
    {over && <Pressable style={[s.overBanner, !isRTL && s.rowLtr]} onPress={() => navigation.navigate('Weight')}>
      <Ionicons name="warning" size={26} color="#fff" />
      <View style={[s.overCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
        <Text style={[s.overTitle, align]}>{t('overBanner')}</Text>
        <Text style={[s.overBody, align]}>{t('overBy', { diff: diff.toFixed(2), limit })}</Text>
      </View>
      <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color="#fff" />
    </Pressable>}
    {pack.length > 0 && (() => {                    // ===== حالة التعبئة =====
      const missing = pack.filter((it) => !it.done);
      const forgot = pack.filter((it) => it.forgot && !it.done);
      const allIn = missing.length === 0;
      const left = (it) => Math.max(1, (it.qty || 1) - (it.count || 0));
      const tone = allIn ? 'ok' : forgot.length ? 'bad' : 'wait';
      return <Pressable onPress={() => { try { navigation.navigate('Packing'); } catch {} }} style={[s.packCard, tone === 'ok' && s.packOk, tone === 'bad' && s.packBad]}>
        <View style={[s.packTop, !isRTL && s.rowLtr]}>
          <View style={[s.packIcon, { backgroundColor: tone === 'ok' ? colors.success : tone === 'bad' ? colors.danger : colors.primary }]}>
            <Ionicons name={tone === 'ok' ? 'checkmark-done' : tone === 'bad' ? 'alert' : 'bag-handle'} size={22} color="#fff" />
          </View>
          <View style={[s.packCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
            <Text style={[s.packLabel, align]}>{isRTL ? 'حالة التعبئة' : 'Packing status'}</Text>
            <Text style={[s.packTitle, align, tone === 'ok' && { color: colors.success }, tone === 'bad' && { color: colors.danger }]}>
              {allIn ? (isRTL ? 'كل أغراضك بالشنطة ✅' : 'Everything is packed ✅')
                : forgot.length ? (isRTL ? `ناقص ${forgot.length} ${forgot.length === 1 ? 'غرض' : 'أغراض'} ⚠️` : `${forgot.length} item(s) missing ⚠️`)
                  : (isRTL ? `${pack.length - missing.length} من ${pack.length} جاهزة` : `${pack.length - missing.length} of ${pack.length} packed`)}
            </Text>
          </View>
          <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} />
        </View>
        {!allIn && <View style={[s.packChips, !isRTL && s.rowLtr]}>
          {(forgot.length ? forgot : missing).slice(0, 8).map((it) => <View key={it.id} style={[s.packChip, it.forgot && s.packChipBad]}>
            <Text style={[s.packChipText, it.forgot && { color: colors.danger }]}>{it.title}{(it.qty || 1) > 1 ? ` ×${left(it)}` : ''}</Text>
          </View>)}
          {(forgot.length ? forgot : missing).length > 8 && <Text style={s.packMore}>+{(forgot.length ? forgot : missing).length - 8}</Text>}
        </View>}
      </Pressable>;
    })()}
    <Text style={[s.sectionTitle, align]}>{t('bagInfo')}</Text>
    <View style={[s.metricsRow, !isRTL && s.rowLtr]}>
      <Metric icon="battery-half" label={t('battery')} value={show(status?.battery, '%')} tint={colors.softGreen} isRTL={isRTL} />
      <Metric icon="barbell" label={t('weight')} value={show(kg, isRTL ? ' \u0643\u063a' : ' kg')} tint={colors.softGold} isRTL={isRTL} danger={over} note={weightNote} progress={weightProgress} />
    </View>
    <Pressable style={[s.recentCard, !isRTL && s.rowLtr]} onPress={() => navigation.navigate('Log')}>
      <View style={s.recentIcon}><Ionicons name="time-outline" size={20} color={colors.primary} /></View>
      <View style={[s.recentCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}><Text style={[s.recentLabel, align]}>{t('latest')}</Text><Text style={[s.recentText, align]} numberOfLines={1}>{recent?.action || t('noActivity')}</Text></View>
      <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} />
    </Pressable>
    <Text style={s.hint}>{t('refreshData')}</Text>
  </ScrollView>;
}

const s = StyleSheet.create({
  packCard: { backgroundColor: colors.card, borderRadius: 22, padding: 15, borderWidth: 1, borderColor: colors.border, marginBottom: 18 },
  packOk: { borderColor: '#BFE3D6', backgroundColor: colors.softGreen },
  packBad: { borderColor: colors.danger, backgroundColor: colors.softRed },
  packTop: { flexDirection: 'row-reverse', alignItems: 'center' },
  packIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  packCopy: { flex: 1, marginHorizontal: 12 },
  packLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  packTitle: { color: colors.text, fontSize: 16, fontWeight: '900', marginTop: 2 },
  packChips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  packChip: { backgroundColor: '#fff', borderRadius: 14, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border },
  packChipBad: { borderColor: colors.danger },
  packChipText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  packMore: { color: colors.muted, fontSize: 12, fontWeight: '800', alignSelf: 'center' },
  screen: { flex: 1, backgroundColor: colors.bg }, content: { padding: 20, paddingBottom: 32 },
  greetingRow: { flexDirection: 'row-reverse', alignItems: 'center', marginBottom: 22 }, rowLtr: { flexDirection: 'row' },
  followCard: { backgroundColor: colors.card, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: '#CFE8DF', marginBottom: 18, overflow: 'hidden' },
  followGlow: { position: 'absolute', top: -60, left: -40, width: 170, height: 170, borderRadius: 85, backgroundColor: colors.softGreen, opacity: 0.8 },
  followTop: { flexDirection: 'row-reverse', alignItems: 'center' },
  followRing: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' },
  followIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  followCopy: { flex: 1, marginHorizontal: 12 }, followTitle: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: 0.3 }, followHint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  followChips: { flexDirection: 'row-reverse', gap: 8, marginTop: 14 },
  followChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.bg, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.border },
  followChipText: { color: colors.primaryDark, fontSize: 11, fontWeight: '800' },
  camButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 13, marginTop: 14 },
  camButtonText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  camModal: { flex: 1, backgroundColor: colors.bg, paddingTop: 44 },
  camTop: { flexDirection: 'row-reverse', paddingHorizontal: 18, marginBottom: 2 },
  camClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' },
  greeting: { flex: 1, marginHorizontal: 12 }, eyebrow: { color: colors.muted, fontSize: 12, marginBottom: 2 }, hello: { color: colors.text, fontSize: 23, fontWeight: '800' },
  statusCard: { backgroundColor: colors.card, borderRadius: 24, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: colors.border }, lockedCard: { borderColor: '#CFE8DF' }, unlockedCard: { borderColor: '#F2D7D7' },
  statusTop: { flexDirection: 'row-reverse', alignItems: 'center' }, statusIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  statusCopy: { flex: 1, marginHorizontal: 12 }, statusLabel: { color: colors.muted, fontSize: 13, marginBottom: 4 }, statusText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  connectionPill: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 20, paddingVertical: 6, paddingHorizontal: 9, gap: 5 }, onlinePill: { backgroundColor: colors.softGreen }, offlinePill: { backgroundColor: colors.bg }, dot: { width: 7, height: 7, borderRadius: 4 }, connectionText: { fontSize: 11, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 16 }, statusHint: { color: colors.muted, fontSize: 13 }, sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 12 },
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 24 }, actionButton: { flex: 1, marginTop: 0, minHeight: 50 }, metricsRow: { flexDirection: 'row', gap: 12, marginBottom: 18 },
  metric: { flex: 1, backgroundColor: colors.card, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.border }, metricIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }, metricValue: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 3 }, metricLabel: { color: colors.muted, fontSize: 12 },
  recentCard: { flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.border }, recentIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' }, recentCopy: { flex: 1, marginHorizontal: 10 }, recentLabel: { color: colors.muted, fontSize: 11, marginBottom: 3 }, recentText: { color: colors.text, fontSize: 13, fontWeight: '700' }, hint: { color: colors.muted, textAlign: 'center', fontSize: 12, marginTop: 18 },
  metricDanger: { borderColor: colors.danger, borderWidth: 2, backgroundColor: colors.softRed },
  metricBarBg: { alignSelf: 'stretch', height: 6, borderRadius: 4, backgroundColor: colors.bg, marginTop: 10, overflow: 'hidden' }, metricBarFill: { height: 6, borderRadius: 4 }, metricNote: { fontSize: 11, marginTop: 6 },
  zipRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 14 }, zipChip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 12, paddingVertical: 7, borderWidth: 1 }, zipOpen: { backgroundColor: colors.softRed, borderColor: colors.danger }, zipClosed: { backgroundColor: colors.softGreen, borderColor: '#CFE8DF' }, zipText: { fontSize: 12, fontWeight: '800' },
  overBanner: { flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: colors.danger, borderRadius: 18, padding: 14, marginBottom: 16 }, overCopy: { flex: 1, marginHorizontal: 10 }, overTitle: { color: '#fff', fontSize: 16, fontWeight: '800' }, overBody: { color: '#fff', fontSize: 12, marginTop: 3 },
});