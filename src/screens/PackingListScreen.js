import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, Alert, ActivityIndicator, Vibration } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Input from '../components/Input';
import PrimaryButton from '../components/PrimaryButton';
import { getPackingItems, savePackingItems } from '../services/packingStore';
import { packStart, packStatus, packStop } from '../services/api';   // التعبئة الذكية بالكاميرا
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme';

const suggestedItems = [
  { en: 'glasses', ar: '\u0646\u0638\u0627\u0631\u0627\u062a' },
  { en: 'sunglasses', ar: '\u0646\u0638\u0627\u0631\u0627\u062a \u0634\u0645\u0633\u064a\u0629' },
  { en: 'reading glasses', ar: '\u0646\u0638\u0627\u0631\u0627\u062a \u0642\u0631\u0627\u0621\u0629' },
  { en: 'glass bottle', ar: '\u0632\u062c\u0627\u062c\u0629 \u0632\u062c\u0627\u062c\u064a\u0629' },
  { en: 'charger', ar: '\u0634\u0627\u062d\u0646' },
  { en: 'phone', ar: '\u0647\u0627\u062a\u0641' },
  { en: 'wallet', ar: '\u0645\u062d\u0641\u0638\u0629' },
  { en: 'keys', ar: '\u0645\u0641\u0627\u062a\u064a\u062d' },
  { en: 'passport', ar: '\u062c\u0648\u0627\u0632 \u0633\u0641\u0631' },
  { en: 'water bottle', ar: '\u0632\u062c\u0627\u062c\u0629 \u0645\u0627\u0621' },
  { en: 'headphones', ar: '\u0633\u0645\u0627\u0639\u0627\u062a' },
  { en: 'umbrella', ar: '\u0645\u0638\u0644\u0629' },
  { en: 'laptop', ar: '\u062d\u0627\u0633\u0648\u0628 \u0645\u062d\u0645\u0648\u0644' },
  { en: 'medication', ar: '\u0623\u062f\u0648\u064a\u0629' },
  { en: 'book', ar: '\u0643\u062a\u0627\u0628' },
];

export default function PackingListScreen() {
  const { t, isRTL, language } = useLanguage();
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState('');
  const load = useCallback(async () => setItems(await getPackingItems(user?.email)), [user?.email]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // ===== التعبئة الذكية: الكاميرا بتعلّم ✓ على الغرض اللي بتشوفه بينحط بالشنطة =====
  const L = isRTL ? {
    start: 'ابدأ التعبئة بالكاميرا', startHint: 'حطّ الأغراض قدّام كاميرا الحقيبة وحدة وحدة، وهي بتعلّم عليها ✓ لحالها',
    stop: 'خلصت التعبئة', packing: 'الكاميرا عم تتعرّف على أغراضك…', loading: 'الكاميرا عم تجهز… استنى شوي',
    seen: 'شايفة هلأ: ', waiting: 'بستنى الكاميرا…', manual: 'الكاميرا ما بتعرفه — علّمه بإيدك',
    byCam: '✓ شافته الكاميرا', left: '(ناقص {n})', forgot: 'نسيته! ⚠️', added: 'انحط بالشنطة ✅', noConn: 'ما في اتصال بالحقيبة. تأكد إنها شغّالة.',
    emptyList: 'ضيف أغراض لليستة أول', doneTitle: 'خلصت التعبئة', allDone: 'ممتاز! كل الأغراض بالشنطة 🎉', missing: 'نسيت {n} غرض (باللون الأحمر)',
  } : {
    start: 'Start packing with camera', startHint: 'Show your items to the bag camera one by one — it ticks them ✓ by itself',
    stop: 'Finish packing', packing: 'The camera is recognising your items…', loading: 'The camera is getting ready… please wait',
    seen: 'Seeing now: ', waiting: 'Waiting for the camera…', manual: "The camera can't recognise this — tick it yourself",
    byCam: '✓ Seen by the camera', left: '({n} missing)', forgot: 'Forgotten! ⚠️', added: 'Packed ✅', noConn: 'No connection to the bag. Make sure it is on.',
    emptyList: 'Add items to the list first', doneTitle: 'Packing finished', allDone: 'Great! Everything is in the bag 🎉', missing: 'You forgot {n} item(s) (in red)',
  };
  const [packing, setPacking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(null);          // آخر حالة من الحقيبة
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const applyStatus = useCallback(async (st) => {
    setInfo(st);
    const byId = {};
    (st.items || []).forEach((x) => { byId[x.id] = x; });
    const cur = itemsRef.current;
    let changed = false, newly = 0;
    const next = cur.map((it) => {
      const x = byId[it.id];
      if (!x) return it;
      const n = { ...it, manual: !x.detectable };
      if (x.count > (it.count || 0)) { n.count = x.count; n.cam = true; n.forgot = false; newly += 1; }
      if ((n.count || 0) >= (n.qty || 1)) n.done = true;
      if (n.done !== it.done || n.manual !== it.manual || n.count !== it.count) changed = true;
      return n;
    });
    if (changed) { itemsRef.current = next; setItems(next); await savePackingItems(next, user?.email); }
    if (newly) Vibration.vibrate(150);
    return next;
  }, [user?.email]);

  useEffect(() => {                                 // وإحنا بنعبّي: بنسأل الحقيبة كل ثانية
    if (!packing) return undefined;
    let alive = true;
    const id = setInterval(async () => {
      try { const st = await packStatus(); if (alive) { if (!st.on) setPacking(false); await applyStatus(st); } } catch {}
    }, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [packing, applyStatus]);

  useFocusEffect(useCallback(() => {               // رجعنا للصفحة والتعبئة لسا شغّالة؟
    packStatus().then((st) => { if (st?.on) { setPacking(true); setInfo(st); } }).catch(() => {});
  }, []));

  const startPacking = async () => {
    if (!items.length) return Alert.alert(t('alert'), L.emptyList);
    setBusy(true);
    try {
      const fresh = items.map((it) => ({ ...it, forgot: false }));
      itemsRef.current = fresh; setItems(fresh); await savePackingItems(fresh, user?.email);
      const st = await packStart(fresh.filter((it) => !it.done).map((it) => ({ id: it.id, title: it.title, qty: it.qty || 1, count: it.count || 0 })));
      setPacking(true); await applyStatus(st);
    } catch { Alert.alert(t('alert'), L.noConn); }
    finally { setBusy(false); }
  };

  const stopPacking = async () => {
    setBusy(true);
    try { const st = await packStop(); await applyStatus(st); } catch {}
    setPacking(false);
    const next = itemsRef.current.map((it) => ({ ...it, forgot: !it.done }));   // اللي ما انحط كله = أحمر
    setItems(next); await savePackingItems(next, user?.email);
    const miss = next.filter((it) => it.forgot).length;
    setBusy(false);
    if (miss) Vibration.vibrate([0, 300, 150, 300]);
    Alert.alert(L.doneTitle, miss ? L.missing.replace('{n}', miss) : L.allDone);
  };

  const add = async (suggestion = draft) => {
    const value = suggestion.trim();
    if (!value) return Alert.alert(t('alert'), t('itemRequired'));
    const next = [{ id: `${Date.now()}`, title: value, done: false, qty: 1, count: 0 }, ...items];
    setItems(next); setDraft(''); await savePackingItems(next, user?.email);
  };
  const query = draft.trim().toLocaleLowerCase();
  const suggestions = query.length < 2 ? [] : suggestedItems
    .map((item) => item[language])
    .filter((item) => item.toLocaleLowerCase().includes(query))
    .filter((item) => !items.some((existing) => existing.title.toLocaleLowerCase() === item.toLocaleLowerCase()))
    .slice(0, 5);
  const toggle = async (id) => {
    const next = items.map((item) => item.id === id ? { ...item, done: !item.done, count: item.done ? 0 : (item.qty || 1), forgot: false, cam: false } : item);
    setItems(next); await savePackingItems(next, user?.email);
  };
  const setQty = async (id, d) => {              // كم قطعة من هالغرض (مثلاً 5 بلايز)
    const next = items.map((item) => {
      if (item.id !== id) return item;
      const qty = Math.max(1, Math.min(99, (item.qty || 1) + d));
      const had = item.done && !item.count ? (item.qty || 1) : (item.count || 0);   // غرض قديم معلّم ✓
      const count = Math.min(had, qty);
      return { ...item, qty, count, done: count > 0 && count >= qty };
    });
    setItems(next); await savePackingItems(next, user?.email);
  };
  const remove = async (id) => {
    const next = items.filter((item) => item.id !== id);
    setItems(next); await savePackingItems(next, user?.email);
  };

  return <View style={s.screen}>
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[s.list, items.length === 0 && s.emptyList]}
      ListHeaderComponent={<View style={s.header}><Text style={[s.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t('packingTitle')}</Text><Text style={[s.hint, { textAlign: isRTL ? 'right' : 'left' }]}>{t('packingHint')}</Text><View style={[s.addRow, isRTL ? null : s.addRowLtr]}><Input placeholder={t('itemPlaceholder')} value={draft} onChangeText={setDraft} onSubmitEditing={add} returnKeyType="done" style={[s.input, { textAlign: isRTL ? 'right' : 'left' }]} /><PrimaryButton title={t('addItem')} onPress={() => add()} style={s.addButton} /></View>{suggestions.length > 0 && <View style={s.suggestionWrap}><Text style={[s.suggestionLabel, { textAlign: isRTL ? 'right' : 'left' }]}>{t('suggestions')}</Text><View style={[s.suggestionList, !isRTL && s.addRowLtr]}>{suggestions.map((item) => <Pressable key={item} onPress={() => add(item)} style={s.suggestion}><Ionicons name="add-circle-outline" size={16} color={colors.primary} /><Text style={s.suggestionText}>{item}</Text></Pressable>)}</View></View>}{items.length > 0 && <Text style={[s.counter, { textAlign: isRTL ? 'right' : 'left' }]}>{t('remaining', { count: items.filter((item) => !item.done).length })}</Text>}
        {items.length > 0 && <View style={[s.packCard, packing && s.packCardOn]}>
          {!packing ? <>
            <Text style={[s.packHint, { textAlign: isRTL ? 'right' : 'left' }]}>{L.startHint}</Text>
            <Pressable disabled={busy} onPress={startPacking} style={({ pressed }) => [s.packBtn, !isRTL && s.addRowLtr, pressed && { opacity: 0.85 }]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="scan" size={19} color="#fff" />}
              <Text style={s.packBtnText}>{L.start}</Text>
            </Pressable>
          </> : <>
            <View style={[s.packTop, !isRTL && s.addRowLtr]}>
              <View style={s.liveDot} />
              <Text style={[s.packTitle, { textAlign: isRTL ? 'right' : 'left' }]}>{info?.items_state === 'ready' ? L.packing : L.loading}</Text>
            </View>
            {!!info?.now?.seen && <Text style={[s.packSeen, { textAlign: isRTL ? 'right' : 'left' }]}>{L.seen}{info.now.ar || info.now.name} ({info.now.pct}%)</Text>}
            {!!info?.last_found && Date.now() / 1000 - info.last_found.t < 4 && <Text style={[s.packAdded, { textAlign: isRTL ? 'right' : 'left' }]}>{info.last_found.title} — {L.added}</Text>}
            <Pressable disabled={busy} onPress={stopPacking} style={({ pressed }) => [s.packBtn, s.stopBtn, !isRTL && s.addRowLtr, pressed && { opacity: 0.85 }]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="checkmark-done" size={19} color="#fff" />}
              <Text style={s.packBtnText}>{L.stop}</Text>
            </Pressable>
          </>}
        </View>}</View>}
      ListEmptyComponent={<View style={s.empty}><View style={s.emptyIcon}><Ionicons name="bag-handle-outline" size={29} color={colors.primary} /></View><Text style={s.emptyTitle}>{t('emptyPacking')}</Text><Text style={s.emptyHint}>{t('emptyPackingHint')}</Text></View>}
      renderItem={({ item }) => <View style={[s.item, isRTL ? null : s.itemLtr, item.forgot && !item.done && s.itemForgot]}>
        <Pressable onPress={() => toggle(item.id)} style={[s.check, item.done && s.checked]} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}><Ionicons name={item.done ? 'checkmark' : 'ellipse-outline'} size={20} color={item.done ? '#fff' : colors.muted} /></Pressable>
        <View style={s.itemBody}>
          <Text style={[s.itemTitle, item.done && s.done, item.forgot && !item.done && s.forgotText, { textAlign: isRTL ? 'right' : 'left' }]}>{item.title}</Text>
          {item.forgot && !item.done ? <Text style={[s.sub, s.forgotText, { textAlign: isRTL ? 'right' : 'left' }]}>{L.forgot}{(item.qty || 1) > 1 ? ` ${L.left.replace('{n}', (item.qty || 1) - (item.count || 0))}` : ''}</Text>
            : item.done && item.cam ? <Text style={[s.sub, { color: colors.success, textAlign: isRTL ? 'right' : 'left' }]}>{L.byCam}</Text>
            : packing && !item.done ? <Text style={[s.sub, { textAlign: isRTL ? 'right' : 'left' }]}>{item.manual ? L.manual : L.waiting}</Text> : null}
        </View>
        {(item.qty || 1) > 1 || packing || item.forgot
          ? <View style={[s.countPill, item.done && s.countDone, item.forgot && !item.done && s.countForgot]}>
              <Text style={[s.countText, item.done && { color: '#fff' }, item.forgot && !item.done && { color: colors.danger }]}>{item.count || 0}/{item.qty || 1}</Text>
            </View> : null}
        {!packing && <View style={[s.stepper, !isRTL && s.itemLtr]}>
          <Pressable onPress={() => setQty(item.id, 1)} hitSlop={6} style={s.stepBtn}><Ionicons name="add" size={16} color={colors.primary} /></Pressable>
          <Text style={s.stepNum}>{item.qty || 1}</Text>
          <Pressable onPress={() => setQty(item.id, -1)} hitSlop={6} style={s.stepBtn}><Ionicons name="remove" size={16} color={colors.primary} /></Pressable>
        </View>}
        <Pressable onPress={() => remove(item.id)} hitSlop={8} style={s.delete}><Ionicons name="trash-outline" size={18} color={colors.danger} /></Pressable>
      </View>}
    />
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 18, paddingBottom: 28 },
  emptyList: { flexGrow: 1 },
  header: { marginBottom: 16 },
  title: { color: colors.text, fontSize: 23, fontWeight: '900' },
  hint: { color: colors.muted, marginTop: 5, marginBottom: 17, lineHeight: 20 },
  addRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9 },
  addRowLtr: { flexDirection: 'row' },
  input: { flex: 1, minWidth: 0, marginBottom: 0 },
  addButton: { marginTop: 0, paddingHorizontal: 14 },
  suggestionWrap: { marginTop: 7, marginBottom: 6 },
  suggestionLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', marginBottom: 7 },
  suggestionList: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.softGreen, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 11 },
  suggestionText: { color: colors.primaryDark, fontSize: 12, fontWeight: '700' },
  counter: { color: colors.primary, fontSize: 12, fontWeight: '700', marginTop: 5 },
  item: { flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: colors.card, borderRadius: 17, padding: 13, marginBottom: 9, borderWidth: 1, borderColor: colors.border },
  itemLtr: { flexDirection: 'row' },
  check: { width: 29, height: 29, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemBody: { flex: 1, marginHorizontal: 12 },
  itemTitle: { color: colors.text, fontSize: 15 },
  countPill: { minWidth: 46, alignItems: 'center', borderRadius: 12, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, marginHorizontal: 4 },
  countDone: { backgroundColor: colors.success, borderColor: colors.success },
  countForgot: { borderColor: colors.danger, backgroundColor: '#fff' },
  countText: { color: colors.text, fontSize: 13, fontWeight: '900' },
  stepper: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, marginHorizontal: 4 },
  stepBtn: { width: 26, height: 26, borderRadius: 9, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' },
  stepNum: { minWidth: 18, textAlign: 'center', color: colors.text, fontWeight: '800', fontSize: 14 },
  sub: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 3 },
  itemForgot: { borderColor: colors.danger, backgroundColor: colors.softRed },
  forgotText: { color: colors.danger, fontWeight: '800' },
  packCard: { marginTop: 14, backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.border },
  packCardOn: { borderColor: colors.primary, backgroundColor: colors.softGreen },
  packHint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginBottom: 10 },
  packBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 12 },
  stopBtn: { marginTop: 12, backgroundColor: colors.primaryDark },
  packBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  packTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.danger },
  packTitle: { flex: 1, color: colors.primaryDark, fontSize: 14, fontWeight: '800' },
  packSeen: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 8 },
  packAdded: { color: colors.success, fontSize: 14, fontWeight: '800', marginTop: 6 },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  delete: { padding: 5 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 25, paddingBottom: 45 },
  emptyIcon: { width: 68, height: 68, borderRadius: 23, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { color: colors.text, fontWeight: '800', fontSize: 17, marginBottom: 6 },
  emptyHint: { color: colors.muted, textAlign: 'center', lineHeight: 20 },
});