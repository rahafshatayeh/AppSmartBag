import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { getFollowInfo, getFollowSnapshotSource, getFollowThumbSource, startFaceRegistration } from '../services/api';
import { colors } from '../theme';
import LiveCamera from '../components/LiveCamera';

// Matches REGISTER_STEPS in the Raspberry Pi service: front, back, right, left.
const poses = ['front', 'back', 'right', 'left'];
const avatarImages = {
  male: {
    front: require('../../assets/characters/male-front.png'),
    right: require('../../assets/characters/male-right.png'),
    back: require('../../assets/characters/male-back.png'),
    left: require('../../assets/characters/male-left.png'),
  },
  female: {
    front: require('../../assets/characters/female-front.png'),
    right: require('../../assets/characters/female-right.png'),
    back: require('../../assets/characters/female-back.png'),
    left: require('../../assets/characters/female-left.png'),
  },
};

function FaceAvatar({ pose, gender, compact }) {
  const direction = pose === 'front' ? 'scan-outline' : pose === 'back' ? 'person-outline' : pose === 'right' ? 'arrow-forward' : 'arrow-back';
  return <View style={compact ? a.stageCompact : a.stage}>
    <View style={compact ? a.glowCompact : a.glow} />
    <Image source={avatarImages[gender][pose]} resizeMode="contain" style={compact ? a.characterCompact : a.character} />
    <View style={[a.direction, compact && a.directionCompact]}><Ionicons name={direction} size={compact ? 14 : 17} color={colors.primary} /></View>
  </View>;
}

export default function FaceSetupScreen({ navigation }) {
  const { t, isRTL } = useLanguage();
  const { user } = useAuth();
  const isFocused = useIsFocused();
  const [bagInfo, setBagInfo] = useState(null);
  const [capturedImages, setCapturedImages] = useState({});
  const [cameraSource, setCameraSource] = useState(null);
  const [cameraFrameSource, setCameraFrameSource] = useState(null);
  const [streamStarted, setStreamStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const lastThumbVersion = useRef(null);
  const frameTimer = useRef(null);
  const frameVersion = useRef(0);
  const align = { textAlign: isRTL ? 'right' : 'left' };
  const total = Number(bagInfo?.reg_total) || poses.length;
  const captured = Math.max(0, Math.min(Number(bagInfo?.reg_done) || 0, total));
  const done = captured >= total && captured > 0;
  const step = done ? total - 1 : Math.min(captured, poses.length - 1);
  const pose = poses[step];

  const scheduleNextSnapshot = useCallback((delay = 100) => {
    clearTimeout(frameTimer.current);
    if (!isFocused || !streamStarted || !cameraSource) return;
    frameTimer.current = setTimeout(() => {
      frameVersion.current += 1;
      setCameraFrameSource({ ...cameraSource, uri: `${cameraSource.uri}?frame=${frameVersion.current}` });
    }, delay);
  }, [isFocused, streamStarted, cameraSource]);

  // البث صار من مكوّن LiveCamera (شغّال دايماً وأنتِ على الشاشة)
  useEffect(() => () => clearTimeout(frameTimer.current), []);

  useEffect(() => {
    if (!isFocused) return undefined;
    let cancelled = false;
    let timer;

    const poll = async () => {
      try {
        const info = await getFollowInfo();
        if (cancelled) return;
        setBagInfo(info);
        setStarting(false);
        setConnectionError(false);
        const thumbVersion = Number(info.thumb_ver) || 0;
        if (lastThumbVersion.current !== thumbVersion) {
          lastThumbVersion.current = thumbVersion;
          const indices = Array.isArray(info.thumbs) ? info.thumbs.map(Number).filter((index) => index >= 0 && index < poses.length) : [];
          if (!indices.length) setCapturedImages({});
          else Promise.all(indices.map(async (index) => [poses[index], await getFollowThumbSource(index, thumbVersion)]))
            .then((entries) => { if (!cancelled) setCapturedImages(Object.fromEntries(entries)); })
            .catch(() => {});
        }
        if (info.reg_active) {
          setStreamStarted(true);
          if (!cameraSource) {
            try { setCameraSource(await getFollowSnapshotSource()); setCameraLoading(true); }
            catch { setCameraError(true); }
          }
        }
        const shouldContinue = Boolean(info.reg_active) || (streamStarted && !done);
        if (shouldContinue && !cancelled) timer = setTimeout(poll, 850);
      } catch {
        if (cancelled) return;
        setConnectionError(true);
        if ((streamStarted || starting) && !cancelled) timer = setTimeout(poll, 1500);
      }
    };

    poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [isFocused, streamStarted, starting, cameraSource, done]);

  const beginRegistration = async () => {
    setBusy(true);
    setCameraError(false);
    setCameraLoading(true);
    setConnectionError(false);
    try {
      await startFaceRegistration(user?.gender);
      setBagInfo(null);
      setCapturedImages({});
      lastThumbVersion.current = null;
      setStarting(true);
      setStreamStarted(true);
      const source = await getFollowSnapshotSource();
      setCameraSource(source);
    } catch {
      setConnectionError(true);
    } finally {
      setBusy(false);
    }
  };

  const gender = user?.gender === 'female' ? 'female' : 'male';
  const registered = Boolean(bagInfo?.registered) || done;
  const chip = streamStarted && !done
    ? { text: t('fmRegistering', { done: captured, total }), bg: colors.softGold, fg: '#916318', icon: 'sync' }
    : registered
      ? { text: t('fmRegistered'), bg: colors.softGreen, fg: colors.success, icon: 'checkmark-circle' }
      : { text: t('fmNotRegistered'), bg: colors.bg, fg: colors.muted, icon: 'ellipse-outline' };
  const row = { flexDirection: isRTL ? 'row-reverse' : 'row' };

  const progressRow = <View style={[s.stepRow, row]}>{poses.map((item, index) => {
    const isDone = index < captured;
    const isCurrent = !done && index === step;
    const photo = capturedImages[item];
    return <View key={item} style={s.stepItem}><View style={[s.stepThumb, isCurrent && s.stepCurrent, isDone && s.stepDone]}>{photo ? <Image source={photo} resizeMode="cover" style={s.stepPhoto} /> : isDone ? <Ionicons name="checkmark" size={17} color={colors.success} /> : <Text style={[s.stepNumber, isCurrent && s.stepNumberCurrent]}>{index + 1}</Text>}</View><Text style={[s.stepLabel, isCurrent && s.stepLabelCurrent]}>{t(`pose_${item}`)}</Text></View>;
  })}</View>;

  return <ScrollView style={s.screen} contentContainerStyle={s.content}>
    {/* 1) العنوان الفرعي + حالة التسجيل */}
    <View style={[s.headRow, row]}>
      <Text style={[s.subtitle, align]}>{t('fmSubtitle')}</Text>
      <View style={[s.chip, row, { backgroundColor: chip.bg }]}><Ionicons name={chip.icon} size={14} color={chip.fg} /><Text style={[s.chipText, { color: chip.fg }]}>{chip.text}</Text></View>
    </View>

    {/* 2) الجزء اللي بيتغيّر حسب المرحلة: قبل البدء / أثناء التسجيل / خلص */}
    {!streamStarted ? <View>
      <View style={s.card}>
        <Text style={[s.cardTitle, align]}>{t('fmHowTitle')}</Text>
        {[t('fmHow1'), t('fmHow2'), t('fmHow3')].map((line, i) => <View key={i} style={[s.howRow, row]}>
          <View style={s.howNum}><Text style={s.howNumText}>{i + 1}</Text></View>
          <Text style={[s.howText, align]}>{line}</Text>
        </View>)}
      </View>
      <Pressable style={[s.primaryButton, busy && s.buttonDisabled]} onPress={beginRegistration} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="walk" size={18} color="#fff" />}
        <Text style={s.primaryButtonText}>{busy ? t('followStarting') : registered ? t('faceSetupRestart') : t('faceSetupStart')}</Text>
      </Pressable>
      {connectionError && <Text style={[s.connectionHint, align]}>{t('followStartError')}</Text>}
    </View> : done ? <View>
      <View style={[s.card, s.doneCard]}>
        <View style={s.doneIcon}><Ionicons name="checkmark" size={30} color="#fff" /></View>
        <Text style={s.doneTitle}>{t('faceSetupDone')}</Text>
        <Text style={s.doneHint}>{t('faceSetupDoneHint')}</Text>
        {progressRow}
      </View>
    </View> : <View>
      <Text style={[s.sectionLabel, align]}>{t('fmProgress')}</Text>
      {progressRow}
      <View style={[s.card, s.nowCard, row]}>
        <FaceAvatar compact pose={pose} gender={gender} />
        <View style={[s.nowCopy, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
          <View style={s.guideBadge}><Text style={s.guideBadgeText}>{t('poseStep', { current: Math.min(captured + 1, total) })}</Text></View>
          <Text style={[s.poseTitle, align]}>{t(`pose_${pose}`)}</Text>
          <Text style={[s.poseHint, align]}>{t(`poseHint_${pose}`)}</Text>
        </View>
      </View>
      <View style={[s.statusNote, row, bagInfo?.reg_warn && s.warningNote]}>
        <Ionicons name={bagInfo?.reg_warn ? 'alert-circle-outline' : 'information-circle-outline'} size={18} color={bagInfo?.reg_warn ? colors.danger : colors.accent} />
        <Text style={[s.statusNoteText, align, bagInfo?.reg_warn && s.warningText]}>{bagInfo?.reg_warn ? t('personNotDetected') : Number(bagInfo?.pause_left) > 0 ? t('followStarting') : t('poseWaitingForPi')}</Text>
      </View>
    </View>}

    {/* 3) بث الكاميرا — نفس المكوّن ونفس المكان دايماً (ما بيعيد التحميل لما تتغيّر المرحلة) */}
    <View style={[s.cameraHead, row]}>
      <View style={s.liveDot} /><Text style={[s.sectionLabel, { marginBottom: 0 }]}>{t('fmCameraTitle')}</Text>
    </View>
    <LiveCamera height={245} style={{ marginBottom: 18 }} />

    {/* 4) أخطاء وزر إعادة التسجيل تحت */}
    {streamStarted && connectionError ? <Text style={[s.connectionHint, align]}>{t('networkFailure')}</Text> : null}
    {streamStarted && done ? <Pressable style={s.secondaryButton} onPress={beginRegistration} disabled={busy}>
      {busy ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="refresh" size={18} color={colors.primary} />}
      <Text style={s.secondaryButtonText}>{busy ? t('followStarting') : t('faceSetupRestart')}</Text>
    </Pressable> : null}
  </ScrollView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, content: { padding: 18, paddingBottom: 36 },
  headRow: { alignItems: 'center', gap: 10, marginBottom: 16 },
  subtitle: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
  chip: { alignItems: 'center', gap: 5, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 10 }, chipText: { fontSize: 11, fontWeight: '800' },
  card: { padding: 16, backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '800', marginBottom: 10 },
  howRow: { alignItems: 'flex-start', gap: 10, marginTop: 8 }, howNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.softGreen, alignItems: 'center', justifyContent: 'center' }, howNumText: { color: colors.primary, fontWeight: '800', fontSize: 12 }, howText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 20 },
  sectionLabel: { color: colors.text, fontSize: 14, fontWeight: '800', marginBottom: 10 },
  stepRow: { justifyContent: 'space-between', marginBottom: 14 }, stepItem: { alignItems: 'center', flex: 1 }, stepThumb: { width: 52, height: 62, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.card }, stepPhoto: { width: '100%', height: '100%' }, stepCurrent: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.softGreen }, stepDone: { borderColor: colors.success }, stepNumber: { fontSize: 12, fontWeight: '700', color: colors.muted }, stepNumberCurrent: { color: colors.primary }, stepLabel: { fontSize: 10, color: colors.muted, marginTop: 5 }, stepLabelCurrent: { color: colors.primary, fontWeight: '800' },
  nowCard: { alignItems: 'center', gap: 14, borderColor: colors.primary, borderWidth: 1.5 }, nowCopy: { flex: 1 },
  guideBadge: { backgroundColor: colors.softGold, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 }, guideBadgeText: { color: '#916318', fontSize: 11, fontWeight: '800' },
  poseTitle: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 8 }, poseHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  statusNote: { alignItems: 'center', gap: 8, backgroundColor: colors.softGold, padding: 11, borderRadius: 13, marginBottom: 16 }, statusNoteText: { flex: 1, color: colors.text, fontWeight: '600', fontSize: 12, lineHeight: 18 }, warningNote: { backgroundColor: '#FFF0EF' }, warningText: { color: colors.danger },
  doneCard: { alignItems: 'center' }, doneIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }, doneTitle: { color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' }, doneHint: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4, marginBottom: 14 },
  cameraHead: { alignItems: 'center', gap: 7, marginBottom: 10 }, liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  primaryButton: { minHeight: 50, alignSelf: 'stretch', borderRadius: 14, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 18 }, primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 }, buttonDisabled: { opacity: 0.7 },
  secondaryButton: { minHeight: 48, alignSelf: 'stretch', borderRadius: 14, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, secondaryButtonText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
  connectionHint: { color: colors.danger, fontSize: 12, marginBottom: 12, lineHeight: 18 },
});

const a = StyleSheet.create({
  stage: { height: 238, marginTop: 13, borderRadius: 20, backgroundColor: '#F1F7F4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, glow: { position: 'absolute', top: 27, width: 180, height: 180, borderRadius: 90, backgroundColor: '#DFEFE8' },
  character: { width: 128, height: 224 }, direction: { position: 'absolute', bottom: 10, right: 11, width: 34, height: 34, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  stageCompact: { width: 104, height: 150, borderRadius: 18, backgroundColor: '#F1F7F4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, glowCompact: { position: 'absolute', top: 18, width: 96, height: 96, borderRadius: 48, backgroundColor: '#DFEFE8' },
  characterCompact: { width: 74, height: 138 }, directionCompact: { bottom: 6, right: 6, width: 26, height: 26, borderRadius: 13 },
});