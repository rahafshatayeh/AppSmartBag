import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useLanguage } from '../context/LanguageContext';
import { getConfig } from '../services/api';
import { colors } from '../theme';

// تاب Follow Me: بث كاميرا الحقيبة + تاغاتي (المستخدم بيصوّر تاغاته وبيختار أي واحد الحقيبة تلحقه) + تشغيل التتبّع.
// البث: فيديو MJPEG متواصل من الرازبيري (/video) جوّا WebView = نفس سرعة Chrome.
// ملاحظة: الزوايا المدوّرة معمولة جوّا الصفحة (CSS) مش بـ overflow:hidden، لأنه على أندرويد بيبطّئ الـ WebView كتير.

const hostOf = (ip) => String(ip || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');

const pageFor = (url) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html{margin:0;height:100%;background:${colors.bg}}body{margin:0;height:100%;background:#17211E;overflow:hidden;border-radius:26px}img{width:100%;height:100%;object-fit:cover;display:block}</style></head>
<body><img id="v"><script>
var v=document.getElementById('v'),url=${JSON.stringify(url)},said='';
function send(m){if(m!==said){said=m;window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(m);}}
function start(){v.src=url+'?t='+Date.now();}
v.onload=function(){send('live');};
v.onerror=function(){send('error');setTimeout(start,1500);};
setInterval(function(){if(v.naturalWidth>0)send('live');},400);
start();
</script></body></html>`;

// ===== كلام مع الرازبيري (التاغات + التتبّع) =====
async function bagBase() {
  const c = await getConfig();
  return { base: `http://${hostOf(c.ip)}:5000`, token: c.token };
}
async function bagGet(path) {
  const { base, token } = await bagBase();
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(base + path, { headers: { 'X-Token': token }, signal: ctl.signal });
    return await r.json();
  } finally { clearTimeout(tm); }
}
async function bagCheckTag(uri) {             // خطوة 1: الرازبيري بيتأكد من الصورة (ما بيحفظ إشي)
  const { base, token } = await bagBase();
  const form = new FormData();
  form.append('image', { uri, name: 'tag.jpg', type: 'image/jpeg' });
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 30000);
  let r;
  try {
    r = await fetch(`${base}/tag_check`, { method: 'POST', headers: { 'X-Token': token, Accept: 'application/json' }, body: form, signal: ctl.signal });
  } catch (e) {
    throw new Error(e?.name === 'AbortError' ? 'timeout' : 'network');
  } finally { clearTimeout(tm); }
  if (r.status === 404) throw new Error('old');          // main.py على الرازبيري قديم (ما فيه /tag_check)
  try { return await r.json(); } catch { throw new Error(`http${r.status}`); }
}

// زوايا مربع الإرشاد (أوضح من الخط المتقطّع، وبيطلع صح على كل الموبايلات)
function GuideCorners({ size, left, top }) {
  const L = Math.round(size * 0.18), W = 4, c = '#fff';
  const base = { position: 'absolute', width: L, height: L, borderColor: c };
  return <View pointerEvents="none" style={{ position: 'absolute', left, top, width: size, height: size }}>
    <View style={[base, { left: 0, top: 0, borderLeftWidth: W, borderTopWidth: W, borderTopLeftRadius: 14 }]} />
    <View style={[base, { right: 0, top: 0, borderRightWidth: W, borderTopWidth: W, borderTopRightRadius: 14 }]} />
    <View style={[base, { left: 0, bottom: 0, borderLeftWidth: W, borderBottomWidth: W, borderBottomLeftRadius: 14 }]} />
    <View style={[base, { right: 0, bottom: 0, borderRightWidth: W, borderBottomWidth: W, borderBottomRightRadius: 14 }]} />
  </View>;
}

// ===== شاشة إضافة تاج: صوّر -> الرازبيري بيتأكد -> إذا زابطة بس: اسم + حجم + حفظ =====
function AddTagModal({ visible, onClose, onAdded, isRTL }) {
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef(null);
  const [box, setBox] = useState(null);           // مقاس إطار الكاميرا (عشان المربع يطلع بالنص)
  const [shot, setShot] = useState(null);
  const [step, setStep] = useState('camera');     // camera | checking | ok | bad
  const [found, setFound] = useState(null);       // {id, preview, exists}
  const [base, setBase] = useState('');
  const [name, setName] = useState('');
  const [size, setSize] = useState('14');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const align = { textAlign: isRTL ? 'right' : 'left' };
  const T = isRTL ? {
    title: 'ضيف تاج جديد', tip: 'خلّي التاج يعبّي المربع، مستقيم، وبضو منيح', snap: 'صوّر', again: 'صوّر من جديد',
    name: 'اسم التاج (مثلاً: تاج ظهري)', size: 'طول المربع الأسود (سم)', save: 'احفظ التاج', perm: 'التطبيق بدّه إذن الكاميرا عشان تصوّر التاج',
    allow: 'اسمح للكاميرا', checking: 'الحقيبة عم تتأكد إنه الصورة واضحة…', noConn: 'ما في اتصال بالحقيبة',
    okTitle: 'الصورة زابطة ✅', foundId: 'لقيت تاج رقم', exists: 'التاج هاد مضاف عندك — بتقدر تغيّر اسمه وحجمه', badTitle: 'الصورة مش زابطة',
  } : {
    title: 'Add a new tag', tip: 'Fill the square with the tag, straight on, in good light', snap: 'Take photo', again: 'Retake',
    name: 'Tag name (e.g. My back tag)', size: 'Black square side (cm)', save: 'Save tag', perm: 'The app needs camera permission to photograph the tag',
    allow: 'Allow camera', checking: 'The bag is checking the photo is clear…', noConn: 'No connection to the bag',
    okTitle: 'Photo accepted ✅', foundId: 'Found tag ID', exists: 'This tag is already added — you can rename it', badTitle: 'Photo not accepted',
  };

  useEffect(() => {
    if (visible) { setShot(null); setStep('camera'); setFound(null); setErr(''); setBusy(false); setName(''); setSize('14'); bagBase().then((b) => setBase(b.base)); }
  }, [visible]);

  const snap = async () => {
    let uri = null;
    try { uri = (await cam.current?.takePictureAsync({ quality: 0.5 }))?.uri; } catch {}   // 0.5 = صورة أخف (بتوصل أسرع للرازبيري) وبتضل واضحة
    if (!uri) { setErr(isRTL ? 'ما زبط التصوير — جرّب كمان مرة' : 'Could not take the photo — try again'); return; }
    setShot(uri); setStep('checking'); setErr('');
    try {
      const r = await bagCheckTag(uri);
      if (r?.ok) {
        setFound(r); setStep('ok');
        if (r.exists) { setName(r.name || ''); setSize(String(r.size_cm || 14)); }
      } else { setErr(r?.error || 'Error'); setStep('bad'); }
    } catch (e) {
      const k = String(e?.message || '');
      setErr(k === 'old' ? (isRTL ? 'ملف main.py على الرازبيري قديم — حطّي الجديد وشغّليه من جديد' : 'main.py on the Pi is old — update it and restart')
        : k === 'timeout' ? (isRTL ? 'الصورة أخدت وقت طويل لتوصل — قرّبي من الراوتر وجربي كمان مرة' : 'Upload took too long — try again')
          : k.startsWith('http') ? (isRTL ? `خطأ من الحقيبة (${k}) — ابعتي صورة الترمنال` : `Bag error (${k})`)
            : T.noConn);
      setStep('bad');
    }
  };
  const retake = () => { setShot(null); setFound(null); setErr(''); setStep('camera'); };
  const save = async () => {
    const cm = parseFloat(String(size).replace(',', '.'));
    if (!cm || cm < 3 || cm > 60) { setErr(isRTL ? 'اكتب طول التاج بالسنتيمتر (بين 3 و 60)' : 'Enter the tag size in cm (3–60)'); return; }
    setBusy(true); setErr('');
    try {
      const r = await bagGet(`/tag_save?id=${found.id}&size_cm=${cm}&name=${encodeURIComponent(name.trim())}`);
      if (r?.ok) { onAdded(r); onClose(); } else setErr(r?.error || 'Error');
    } catch { setErr(T.noConn); }
    finally { setBusy(false); }
  };

  const gs = box ? Math.round(box.w * 0.7) : 0;
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={m.screen}>
      <View style={[m.head, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <Text style={[m.title, align]}>{T.title}</Text>
        <Pressable onPress={onClose} hitSlop={10} style={m.close}><Ionicons name="close" size={22} color={colors.text} /></Pressable>
      </View>
      {!perm?.granted ? <View style={m.permBox}>
        <Ionicons name="camera-outline" size={40} color={colors.primary} />
        <Text style={m.permText}>{T.perm}</Text>
        <Pressable onPress={requestPerm} style={m.btn}><Text style={m.btnText}>{T.allow}</Text></Pressable>
      </View> : <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">

        {step === 'ok' ? <>
          {/* الصورة انقبلت: بنعرض شكل التاج الرسمي، مش صورة الموبايل */}
          <View style={m.okBox}>
            {base && found ? <Image source={{ uri: `${base}${found.preview}?v=${found.id}` }} style={m.official} resizeMode="contain" /> : null}
            <Text style={m.okTitle}>{T.okTitle}</Text>
            <Text style={m.okSub}>{T.foundId} {found?.id} • AprilTag 36h11</Text>
            {found?.exists && <Text style={[m.okSub, { color: colors.accent }]}>{T.exists}</Text>}
          </View>
          <Text style={[m.label, align]}>{T.name}</Text>
          <TextInput value={name} onChangeText={setName} style={[m.input, align]} placeholder={isRTL ? 'تاج ظهري' : 'My tag'} placeholderTextColor={colors.muted} maxLength={30} />
          <Text style={[m.label, align]}>{T.size}</Text>
          <TextInput value={size} onChangeText={setSize} style={[m.input, align]} keyboardType="decimal-pad" maxLength={5} />
          {!!err && <View style={[m.err, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}><Ionicons name="alert-circle" size={18} color={colors.danger} /><Text style={[m.errText, align]}>{err}</Text></View>}
          {busy ? <View style={m.busy}><ActivityIndicator color={colors.primary} /></View> : <>
            <Pressable onPress={save} style={m.btn}><Ionicons name="checkmark-circle" size={20} color="#fff" /><Text style={m.btnText}>{T.save}</Text></Pressable>
            <Pressable onPress={retake} style={[m.btn, m.btnGhost]}><Ionicons name="refresh" size={18} color={colors.primary} /><Text style={[m.btnText, { color: colors.primary }]}>{T.again}</Text></Pressable>
          </>}
        </> : <>
          <View style={m.camWrap} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {shot ? <Image source={{ uri: shot }} style={[m.cam, step === 'bad' && { opacity: 0.45 }]} resizeMode="cover" />
              : box ? <CameraView key={`${Math.round(box.w)}x${Math.round(box.h)}`} ref={cam} style={{ width: box.w, height: box.h }} facing="back" ratio="4:3" autofocus="on" /> : null}
            {step === 'camera' && box && <GuideCorners size={gs} left={Math.round((box.w - gs) / 2)} top={Math.round((box.h - gs) / 2)} />}
            {step === 'checking' && <View style={m.checking}><ActivityIndicator color="#fff" size="large" /><Text style={m.checkingText}>{T.checking}</Text></View>}
          </View>
          {step === 'bad' ? <>
            {/* الصورة مش زابطة: ما في حفظ، بس "صوّر من جديد" */}
            <View style={[m.err, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <Ionicons name="close-circle" size={22} color={colors.danger} />
              <View style={{ flex: 1 }}><Text style={[m.errTitle, align]}>{T.badTitle}</Text><Text style={[m.errText, align]}>{err}</Text></View>
            </View>
            <Pressable onPress={retake} style={m.btn}><Ionicons name="camera" size={20} color="#fff" /><Text style={m.btnText}>{T.again}</Text></Pressable>
          </> : <>
            <Text style={[m.tip, align]}>{T.tip}</Text>
            {step === 'camera' && <Pressable onPress={snap} style={m.btn}><Ionicons name="camera" size={20} color="#fff" /><Text style={m.btnText}>{T.snap}</Text></Pressable>}
            {step === 'camera' && !!err && <Text style={[m.errText, { textAlign: 'center', marginTop: 10 }]}>{err}</Text>}
          </>}
        </>}
      </ScrollView>}
    </View>
  </Modal>;
}

export default function FaceSetupScreen() {
  const { isRTL } = useLanguage();
  const isFocused = useIsFocused();
  const [url, setUrl] = useState(null);
  const [origin, setOrigin] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | live | error
  const align = { textAlign: isRTL ? 'right' : 'left' };
  const row = { flexDirection: isRTL ? 'row-reverse' : 'row' };

  useEffect(() => {
    let alive = true;
    getConfig().then((c) => { if (alive) { setOrigin(`http://${hostOf(c.ip)}:5000/`); setUrl(`http://${hostOf(c.ip)}:5000/video`); } });
    return () => { alive = false; };
  }, []);

  useEffect(() => { if (!isFocused) setStatus('connecting'); }, [isFocused]);
  const html = useMemo(() => (url ? pageFor(url) : null), [url]);

  const live = status === 'live';

  // ===== تاغاتي + التتبّع =====
  const [tags, setTags] = useState([]);
  const [active, setActive] = useState(null);
  const [follow, setFollow] = useState(false);
  const [base, setBase] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(null);        // {seen, d}
  const [online, setOnline] = useState(true);
  const applyTags = (r) => { if (r?.tags) { setTags(r.tags); setActive(r.active); setFollow(!!r.follow); } };
  const loadTags = useCallback(async () => {
    try { const r = await bagGet('/tags'); applyTags(r); setOnline(true); } catch { setOnline(false); }
  }, []);
  useEffect(() => { bagBase().then((b) => setBase(b.base)); }, []);
  useFocusEffect(useCallback(() => {
    loadTags();
    let alive = true;
    const id = setInterval(async () => {
      try {
        const d = await bagGet('/tag');
        if (!alive) return;
        setSeen({ seen: d.seen, d: d.d });
        setFollow(!!d.modes?.follow);
        setOnline(true);
      } catch { if (alive) setOnline(false); }
    }, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [loadTags]));

  const activeTag = tags.find((x) => x.id === active) || null;
  const choose = async (id) => { try { applyTags(await bagGet(`/tag_select?id=${id}`)); } catch { Alert.alert('', isRTL ? 'ما في اتصال بالحقيبة' : 'No connection to the bag'); } };
  const remove = (tg) => Alert.alert(isRTL ? 'حذف التاج' : 'Delete tag', isRTL ? `بدك تحذف "${tg.name}"؟` : `Delete "${tg.name}"?`, [
    { text: isRTL ? 'لا' : 'No', style: 'cancel' },
    { text: isRTL ? 'احذف' : 'Delete', style: 'destructive', onPress: async () => { try { applyTags(await bagGet(`/tag_delete?id=${tg.id}`)); } catch {} } },
  ]);
  const toggleFollow = async () => {
    if (!follow && !activeTag) { Alert.alert('', isRTL ? 'اختار التاج اللي بدك الحقيبة تلحقه أول' : 'Choose the tag to follow first'); return; }
    setBusy(true);
    try {
      const r = await bagGet(`/mode?name=follow&on=${follow ? 0 : 1}`);
      if (r?.ok === false && r.error) Alert.alert('', r.error);
      setFollow(!!r?.follow);
    } catch { Alert.alert('', isRTL ? 'ما في اتصال بالحقيبة' : 'No connection to the bag'); }
    finally { setBusy(false); }
  };

  return <ScrollView style={s.screen} contentContainerStyle={s.content}>
    <View style={[s.header, row]}>
      <View style={[s.titleWrap, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
        <Text style={[s.title, align]}>{isRTL ? 'كاميرا الحقيبة' : 'Bag camera'}</Text>
        <Text style={[s.subtitle, align]}>{isRTL ? 'شوف الحقيبة وهي بتلحقك مباشرة' : 'Watch your bag follow you live'}</Text>
      </View>
      <View style={[s.livePill, row, { backgroundColor: live ? colors.softRed : colors.softGold }]}>
        <View style={[s.liveDot, { backgroundColor: live ? colors.danger : colors.accent }]} />
        <Text style={[s.liveText, { color: live ? colors.danger : '#916318' }]}>{live ? 'LIVE' : (isRTL ? 'اتصال…' : 'Connecting…')}</Text>
      </View>
    </View>

    {/* ===== التتبّع ===== */}
    <View style={[s.followCard, follow && s.followOn]}>
      <View style={[row, { alignItems: 'center', gap: 12 }]}>
        <View style={s.activeThumbWrap}>
          {activeTag && base ? <Image source={{ uri: base + activeTag.img }} style={s.activeThumb} resizeMode="contain" /> : <Ionicons name="qr-code-outline" size={30} color={colors.muted} />}
        </View>
        <View style={{ flex: 1, alignItems: isRTL ? 'flex-end' : 'flex-start' }}>
          <Text style={[s.fLabel, align]}>{isRTL ? 'الحقيبة بتلحق' : 'The bag follows'}</Text>
          <Text style={[s.fName, align]}>{activeTag ? activeTag.name : (isRTL ? 'ما اخترت تاج' : 'No tag chosen')}</Text>
          <Text style={[s.fSeen, align, { color: seen?.seen ? colors.success : colors.muted }]}>
            {!online ? (isRTL ? 'ما في اتصال بالحقيبة' : 'Bag offline')
              : seen?.seen ? (isRTL ? `شايفة تاجك • ${Number(seen.d).toFixed(2)} م` : `Tag in view • ${Number(seen.d).toFixed(2)} m`)
                : (isRTL ? 'مش شايفة التاج هلأ' : 'Tag not in view')}
          </Text>
        </View>
      </View>
      <Pressable disabled={busy} onPress={toggleFollow} style={({ pressed }) => [s.fBtn, follow && s.fBtnStop, pressed && { opacity: 0.85 }, row]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={follow ? 'stop-circle' : 'walk'} size={20} color="#fff" />}
        <Text style={s.fBtnText}>{follow ? (isRTL ? 'وقّف التتبّع' : 'Stop following') : (isRTL ? 'شغّل التتبّع' : 'Start following')}</Text>
      </Pressable>
    </View>

    {/* ===== تاغاتي ===== */}
    <View style={[row, s.secHead]}>
      <Text style={[s.secTitle, align]}>{isRTL ? `تاغاتي (${tags.length})` : `My tags (${tags.length})`}</Text>
      <Pressable onPress={() => setAdding(true)} style={[s.addBtn, row]}>
        <Ionicons name="add" size={18} color="#fff" /><Text style={s.addText}>{isRTL ? 'ضيف تاج' : 'Add tag'}</Text>
      </Pressable>
    </View>
    {tags.length === 0 ? <View style={s.empty}>
      <Ionicons name="qr-code-outline" size={34} color={colors.muted} />
      <Text style={s.emptyText}>{isRTL ? 'لسا ما ضفت ولا تاج. صوّر الـ AprilTag اللي رح تلبسه على ظهرك.' : 'No tags yet. Photograph the AprilTag you will wear on your back.'}</Text>
    </View> : <View style={[s.grid, row]}>
      {tags.map((tg) => <Pressable key={tg.id} onPress={() => choose(tg.id)} onLongPress={() => remove(tg)} style={[s.tagCard, tg.id === active && s.tagOn]}>
        {base ? <Image source={{ uri: base + tg.img }} style={s.tagImg} resizeMode="contain" /> : null}
        <Text style={s.tagName} numberOfLines={1}>{tg.name}</Text>
        <Text style={s.tagMeta}>ID {tg.id} • {tg.size_cm} {isRTL ? 'سم' : 'cm'}</Text>
        {tg.id === active ? <View style={s.badge}><Ionicons name="checkmark" size={12} color="#fff" /><Text style={s.badgeText}>{isRTL ? 'المختار' : 'Selected'}</Text></View>
          : <Text style={s.pick}>{isRTL ? 'اختاره' : 'Choose'}</Text>}
        <Pressable onPress={() => remove(tg)} hitSlop={8} style={s.del}><Ionicons name="trash-outline" size={15} color={colors.danger} /></Pressable>
      </Pressable>)}
    </View>}

    {/* ===== بث الكاميرا (تحت) ===== */}
    <Text style={[s.secTitle, align, { marginTop: 22, marginBottom: 10 }]}>{isRTL ? 'بث الكاميرا' : 'Live camera'}</Text>
    <View style={s.frame}>
      {html && isFocused && <WebView
        source={{ html, baseUrl: origin }}
        originWhitelist={['*']}
        mixedContentMode="always"
        javaScriptEnabled
        androidLayerType="hardware"
        cacheEnabled={false}
        overScrollMode="never"
        scrollEnabled={false}
        bounces={false}
        style={s.web}
        containerStyle={s.web}
        onMessage={(e) => setStatus(e.nativeEvent.data === 'live' ? 'live' : 'error')}
      />}
      {!live && <View pointerEvents="none" style={s.overlay}>
        {status === 'connecting'
          ? <ActivityIndicator color="#fff" size="large" />
          : <Ionicons name="videocam-off-outline" size={34} color="#fff" />}
        <Text style={s.overlayText}>{status === 'connecting'
          ? (isRTL ? 'جاري الاتصال بكاميرا الحقيبة…' : 'Connecting to the bag camera…')
          : (isRTL ? 'الكاميرا مش واصلة — بحاول من جديد…' : 'Camera not reachable — retrying…')}</Text>
      </View>}
    </View>

    <View style={[s.tip, row]}>
      <View style={s.tipIcon}><Ionicons name="scan-outline" size={16} color={colors.primary} /></View>
      <Text style={[s.tipText, align]}>{isRTL ? 'المربع الأخضر هو ملصق AprilTag اللي على ظهرك، والرقم فوقه هو المسافة بينك وبين الحقيبة.' : 'The green box is the AprilTag on your back, and the number above it is your distance from the bag.'}</Text>
    </View>

    <AddTagModal visible={adding} onClose={() => setAdding(false)} isRTL={isRTL}
      onAdded={(r) => { applyTags(r); Alert.alert('✅', `${r.note || ''}\n${r.added?.name || ''} (ID ${r.added?.id})`); }} />
  </ScrollView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, content: { padding: 18, paddingBottom: 36 },
  header: { alignItems: 'center', gap: 12, marginBottom: 16 },
  titleWrap: { flex: 1 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 3 },
  livePill: { alignItems: 'center', gap: 6, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  frame: { width: '100%', aspectRatio: 4 / 3 },
  web: { flex: 1, backgroundColor: 'transparent' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, borderRadius: 26, backgroundColor: '#17211E' },
  overlayText: { color: '#fff', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  tip: { alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: 16, padding: 12, marginTop: 16, borderWidth: 1, borderColor: colors.border },
  tipIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' },
  tipText: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 18 },
  followCard: { backgroundColor: colors.card, borderRadius: 22, padding: 16, marginTop: 2, borderWidth: 1, borderColor: colors.border },
  followOn: { borderColor: colors.primary, backgroundColor: colors.softGreen },
  activeThumbWrap: { width: 64, height: 64, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  activeThumb: { width: 64, height: 64 },
  fLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  fName: { color: colors.text, fontSize: 17, fontWeight: '900', marginTop: 2 },
  fSeen: { fontSize: 12, fontWeight: '800', marginTop: 4 },
  fBtn: { marginTop: 14, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 14 },
  fBtnStop: { backgroundColor: colors.danger },
  fBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  secHead: { alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  secTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  addBtn: { alignItems: 'center', gap: 4, backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12 },
  addText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  empty: { alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 18, padding: 22, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  emptyText: { color: colors.muted, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  grid: { flexWrap: 'wrap', gap: 10 },
  tagCard: { width: '48%', backgroundColor: colors.card, borderRadius: 18, padding: 10, borderWidth: 2, borderColor: colors.border, alignItems: 'center' },
  tagOn: { borderColor: colors.primary, backgroundColor: colors.softGreen },
  tagImg: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: '#fff' },
  tagName: { color: colors.text, fontSize: 14, fontWeight: '900', marginTop: 8 },
  tagMeta: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 4, paddingHorizontal: 9, marginTop: 8 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  pick: { color: colors.primary, fontSize: 12, fontWeight: '800', marginTop: 10 },
  del: { position: 'absolute', top: 8, left: 8, width: 28, height: 28, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});

const m = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: 44 },
  head: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { color: colors.text, fontSize: 20, fontWeight: '900' },
  close: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  camWrap: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#000' },   // بدون زوايا مدوّرة: على أندرويد بتخرّب صورة الكاميرا
  cam: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  checking: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: 'rgba(0,0,0,0.45)' },
  checkingText: { color: '#fff', fontSize: 14, fontWeight: '800', textAlign: 'center', paddingHorizontal: 20 },
  okBox: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 22, padding: 18, borderWidth: 2, borderColor: colors.success },
  official: { width: 190, height: 190, backgroundColor: '#fff' },
  okTitle: { color: colors.success, fontSize: 18, fontWeight: '900', marginTop: 12 },
  okSub: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  errTitle: { color: colors.danger, fontSize: 15, fontWeight: '900', marginBottom: 2 },
  tip: { color: colors.muted, fontSize: 13, marginVertical: 12, lineHeight: 19 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 14, marginTop: 10 },
  btnGhost: { backgroundColor: colors.softGreen },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  label: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: colors.text },
  err: { alignItems: 'center', gap: 8, backgroundColor: colors.softRed, borderRadius: 14, padding: 12, marginTop: 12 },
  errText: { flex: 1, color: colors.danger, fontSize: 13, fontWeight: '800', lineHeight: 19 },
  busy: { alignItems: 'center', gap: 8, padding: 16 },
  busyText: { color: colors.muted, fontWeight: '700' },
  permBox: { alignItems: 'center', gap: 14, padding: 30 },
  permText: { color: colors.text, fontSize: 15, textAlign: 'center', lineHeight: 22 },
});