import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useLanguage } from '../context/LanguageContext';
import { getConfig } from '../services/api';
import { colors } from '../theme';

// تاب Follow Me: بث كاميرا الحقيبة بس — المستخدم بيشوف الحقيبة وهي بتلحقه.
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
});