import React, { useEffect, useState, useMemo } from 'react';
import {
  View, Text, TextInput, FlatList, Image, Pressable, Modal,
  ActivityIndicator, StatusBar, StyleSheet, Alert, ScrollView, SafeAreaView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useVideoPlayer, VideoView } from 'expo-video';

const C = { bg: '#0e0d08', card: '#1a1810', gold: '#f2c200', text: '#f4f1e6', mute: '#8d8873' };

/* ---------- التخزين ---------- */
const store = {
  get: async (k) => { try { return JSON.parse(await AsyncStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => AsyncStorage.setItem(k, JSON.stringify(v)),
};

/* ---------- Xtream API ---------- */
const normHost = (h) => {
  let x = h.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(x)) x = 'http://' + x;
  return x;
};
const call = async (a, action, q = '') => {
  const url = `${a.host}/player_api.php?username=${encodeURIComponent(a.user)}&password=${encodeURIComponent(a.pass)}${action ? `&action=${action}` : ''}${q}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const streamUrl = (a, type, id, ext) => `${a.host}/${type}/${encodeURIComponent(a.user)}/${encodeURIComponent(a.pass)}/${id}.${ext}`;

const K = {
  live: { cat: 'get_live_categories', list: 'get_live_streams', title: 'بث مباشر' },
  movie: { cat: 'get_vod_categories', list: 'get_vod_streams', title: 'الأفلام' },
  series: { cat: 'get_series_categories', list: 'get_series', title: 'المسلسلات' },
};

/* ---------- المشغّل ---------- */
function Player({ src, title, onClose }) {
  const player = useVideoPlayer(src, (p) => { p.play(); });
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <VideoView player={player} style={{ flex: 1 }} nativeControls allowsFullscreen allowsPictureInPicture contentFit="contain" />
        <SafeAreaView style={s.playerTop} pointerEvents="box-none">
          <Pressable onPress={onClose} style={s.closeBtn}><Text style={{ color: C.text, fontSize: 18 }}>✕</Text></Pressable>
          <Text style={s.playerTitle} numberOfLines={1}>{title}</Text>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

/* ---------- تفاصيل المسلسل والحلقات ---------- */
function Episodes({ acc, series, onPlay, onClose }) {
  const [info, setInfo] = useState(null);
  const [season, setSeason] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    call(acc, 'get_series_info', `&series_id=${series.series_id}`)
      .then((d) => { setInfo(d); setSeason(Object.keys(d.episodes || {})[0] ?? null); })
      .catch((e) => setErr(e.message));
  }, []);
  const seasons = Object.keys(info?.episodes || {});
  const eps = (season && info?.episodes?.[season]) || [];
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={s.header}>
          <Pressable onPress={onClose}><Text style={s.back}>‹</Text></Pressable>
          <Text style={s.title} numberOfLines={1}>{series.name}</Text>
        </View>
        {!info && !err && <ActivityIndicator color={C.gold} style={{ marginTop: 40 }} />}
        {!!err && <Text style={s.err}>تعذّر تحميل الحلقات: {err}</Text>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.chips}>
          {seasons.map((x) => (
            <Pressable key={x} onPress={() => setSeason(x)} style={[s.chip, season === x && s.chipOn]}>
              <Text style={[s.chipTx, season === x && { color: '#000' }]}>الموسم {x}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <FlatList
          data={eps}
          keyExtractor={(e) => String(e.id)}
          contentContainerStyle={{ padding: 12 }}
          renderItem={({ item: e }) => (
            <Pressable style={s.row} onPress={() => onPlay(streamUrl(acc, 'series', e.id, e.container_extension || 'mp4'), `${series.name} - ${e.title}`, series.cover)}>
              <Text style={s.rowTx} numberOfLines={2}>{e.episode_num}. {e.title}</Text>
              <Text style={{ color: C.gold, fontSize: 18 }}>▶</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

/* ---------- تصفح: مباشر / أفلام / مسلسلات ---------- */
function Browse({ acc, kind, onPlay, onSeries, liveExt }) {
  const k = K[kind];
  const [cats, setCats] = useState([]);
  const [cat, setCat] = useState(null);
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    call(acc, k.cat)
      .then((c) => { const l = Array.isArray(c) ? c : []; setCats(l); setCat(l[0]?.category_id ?? ''); })
      .catch((e) => setErr(e.message));
  }, []);
  useEffect(() => {
    if (cat === null) return;
    setBusy(true); setErr('');
    call(acc, k.list, cat ? `&category_id=${cat}` : '')
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  }, [cat]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((i) => i.name?.toLowerCase().includes(t)) : items;
  }, [items, q]);

  const open = (i) => {
    if (kind === 'series') return onSeries(i);
    if (kind === 'live') return onPlay(streamUrl(acc, 'live', i.stream_id, liveExt), i.name, i.stream_icon);
    onPlay(streamUrl(acc, 'movie', i.stream_id, i.container_extension || 'mp4'), i.name, i.stream_icon);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={s.header}><Text style={s.title}>{k.title}</Text></View>
      <TextInput value={q} onChangeText={setQ} placeholder="ابحث..." placeholderTextColor={C.mute} style={s.search} textAlign="right" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.chips}>
        {[{ category_id: '', category_name: 'الكل' }, ...cats].map((c) => (
          <Pressable key={String(c.category_id)} onPress={() => setCat(c.category_id)} style={[s.chip, cat === c.category_id && s.chipOn]}>
            <Text style={[s.chipTx, cat === c.category_id && { color: '#000' }]} numberOfLines={1}>{c.category_name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {busy && <ActivityIndicator color={C.gold} style={{ marginTop: 30 }} />}
      {!!err && <Text style={s.err}>تعذّر التحميل: {err}</Text>}
      <FlatList
        key={kind === 'live' ? 'list' : 'grid'}
        data={shown}
        numColumns={kind === 'live' ? 1 : 3}
        keyExtractor={(i, n) => String(i.stream_id ?? i.series_id ?? n)}
        initialNumToRender={18}
        windowSize={7}
        contentContainerStyle={{ padding: 10, paddingBottom: 110 }}
        ListEmptyComponent={!busy && !err ? <Text style={s.empty}>فارغ</Text> : null}
        renderItem={({ item: i }) =>
          kind === 'live' ? (
            <Pressable style={s.row} onPress={() => open(i)}>
              <Text style={s.rowTx} numberOfLines={1}>{i.name}</Text>
              {!!i.stream_icon && <Image source={{ uri: i.stream_icon }} style={s.logo} resizeMode="contain" />}
            </Pressable>
          ) : (
            <Pressable style={s.poster} onPress={() => open(i)}>
              <Image source={{ uri: i.stream_icon || i.cover }} style={s.posterImg} />
              <Text style={s.posterTx} numberOfLines={2}>{i.name}</Text>
            </Pressable>
          )
        }
      />
    </View>
  );
}

/* ---------- الرئيسية ---------- */
function Home({ acc, hist, onPlay, go }) {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <View style={s.header}><Text style={s.title}>{acc.name}</Text></View>
      <View style={s.tiles}>
        {[['live', '📡', 'بث مباشر'], ['movie', '🎬', 'الأفلام'], ['series', '📺', 'المسلسلات']].map(([id, ic, tx]) => (
          <Pressable key={id} style={s.tile} onPress={() => go(id)}>
            <Text style={{ fontSize: 30 }}>{ic}</Text>
            <Text style={s.tileTx}>{tx}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.section}>متابعة المشاهدة</Text>
      {hist.length === 0 && <Text style={s.empty}>لم تشاهد شيئاً بعد</Text>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
        {hist.map((h, n) => (
          <Pressable key={n} style={[s.poster, { width: 110, marginRight: 10 }]} onPress={() => onPlay(h.url, h.title, h.poster)}>
            <Image source={{ uri: h.poster }} style={s.posterImg} />
            <Text style={s.posterTx} numberOfLines={2}>{h.title}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </ScrollView>
  );
}

/* ---------- المزيد ---------- */
function More({ acc, info, liveExt, setLiveExt, onSwitch, onClearHist }) {
  const exp = info?.user_info?.exp_date ? Math.max(0, Math.ceil((info.user_info.exp_date * 1000 - Date.now()) / 864e5)) : null;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <View style={s.header}><Text style={s.title}>{acc.name}</Text></View>
      <View style={{ paddingHorizontal: 16 }}>
        {exp !== null && <Text style={s.info}>الأيام المتبقية: {exp}</Text>}
        {!!info?.user_info?.status && <Text style={s.info}>الحالة: {info.user_info.status}</Text>}
        {!!info?.user_info?.max_connections && <Text style={s.info}>الاتصالات المسموحة: {info.user_info.max_connections}</Text>}
      </View>
      <Pressable style={s.row} onPress={() => setLiveExt(liveExt === 'm3u8' ? 'ts' : 'm3u8')}>
        <Text style={s.rowTx}>صيغة البث المباشر</Text>
        <Text style={{ color: C.gold }}>{liveExt}</Text>
      </Pressable>
      <Pressable style={s.row} onPress={onClearHist}><Text style={s.rowTx}>مسح سجل المشاهدة</Text></Pressable>
      <Pressable style={s.row} onPress={onSwitch}><Text style={s.rowTx}>تغيير قائمة التشغيل</Text></Pressable>
    </ScrollView>
  );
}

/* ---------- شاشة الملفات الشخصية ---------- */
function Profiles({ list, setList, onEnter }) {
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', host: '', user: '', pass: '' });
  const [busy, setBusy] = useState(false);

  const login = async (a) => {
    setBusy(true);
    try {
      const d = await call(a, '');
      if (String(d?.user_info?.auth) !== '1') throw new Error('بيانات الدخول غير صحيحة');
      onEnter(a, d);
    } catch (e) {
      Alert.alert('تعذّر تسجيل الدخول', e.message);
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!f.host || !f.user || !f.pass) return Alert.alert('أكمل البيانات', 'الرابط واسم المستخدم وكلمة المرور مطلوبة');
    const a = { id: String(Date.now()), name: f.name.trim() || f.user, host: normHost(f.host), user: f.user.trim(), pass: f.pass.trim() };
    const next = [...list, a];
    setList(next); await store.set('accounts', next);
    setAdding(false); setF({ name: '', host: '', user: '', pass: '' });
    login(a);
  };
  const del = (a) => Alert.alert('حذف', `حذف "${a.name}"؟`, [
    { text: 'إلغاء' },
    { text: 'حذف', style: 'destructive', onPress: async () => { const n = list.filter((x) => x.id !== a.id); setList(n); await store.set('accounts', n); } },
  ]);

  return (
    <SafeAreaView style={s.screen}>
      <Text style={[s.title, { textAlign: 'center', marginTop: 40, fontSize: 26 }]}>أي مستخدم؟</Text>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {list.map((a) => (
          <Pressable key={a.id} style={s.row} onPress={() => login(a)} onLongPress={() => del(a)}>
            <View>
              <Text style={s.rowTx}>{a.name}</Text>
              <Text style={{ color: C.mute, fontSize: 12, textAlign: 'right' }}>{a.host.replace(/^https?:\/\//, '')}</Text>
            </View>
            <Text style={{ color: C.gold, fontSize: 22 }}>●</Text>
          </Pressable>
        ))}
        {adding ? (
          <View style={{ marginTop: 10 }}>
            {[['name', 'الاسم (اختياري)'], ['host', 'رابط السيرفر  http://example.com:8080'], ['user', 'اسم المستخدم'], ['pass', 'كلمة المرور']].map(([k, ph]) => (
              <TextInput key={k} value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} placeholder={ph} placeholderTextColor={C.mute}
                autoCapitalize="none" autoCorrect={false} secureTextEntry={k === 'pass'} style={s.input} textAlign="right" />
            ))}
            <Pressable style={s.btn} onPress={save}><Text style={s.btnTx}>حفظ ودخول</Text></Pressable>
            <Pressable onPress={() => setAdding(false)}><Text style={[s.empty, { marginTop: 12 }]}>إلغاء</Text></Pressable>
          </View>
        ) : (
          <Pressable style={[s.btn, { marginTop: 14 }]} onPress={() => setAdding(true)}><Text style={s.btnTx}>＋ أضف جديد</Text></Pressable>
        )}
        {list.length > 0 && <Text style={[s.empty, { marginTop: 16 }]}>اضغط مطوّلاً على المستخدم لحذفه</Text>}
      </ScrollView>
      {busy && <View style={s.loading}><ActivityIndicator size="large" color={C.gold} /></View>}
    </SafeAreaView>
  );
}

/* ---------- التطبيق ---------- */
const TABS = [['home', '🏠', 'الرئيسية'], ['live', '📡', 'مباشر'], ['movie', '🎬', 'الأفلام'], ['series', '📺', 'المسلسلات'], ['more', '☰', 'المزيد']];

export default function App() {
  const [ready, setReady] = useState(false);
  const [list, setList] = useState([]);
  const [acc, setAcc] = useState(null);
  const [info, setInfo] = useState(null);
  const [tab, setTab] = useState('home');
  const [hist, setHist] = useState([]);
  const [liveExt, setLiveExt] = useState('m3u8');
  const [player, setPlayer] = useState(null);
  const [series, setSeries] = useState(null);

  useEffect(() => {
    (async () => {
      setList((await store.get('accounts')) || []);
      setHist((await store.get('history')) || []);
      setLiveExt((await store.get('liveExt')) || 'm3u8');
      setReady(true);
    })();
  }, []);

  const play = (url, title, poster) => {
    setPlayer({ url, title });
    const next = [{ url, title, poster }, ...hist.filter((h) => h.url !== url)].slice(0, 20);
    setHist(next); store.set('history', next);
  };
  const changeExt = (v) => { setLiveExt(v); store.set('liveExt', v); };

  if (!ready) return <View style={[s.screen, { justifyContent: 'center' }]}><ActivityIndicator color={C.gold} /></View>;
  if (!acc) return (<><StatusBar barStyle="light-content" /><Profiles list={list} setList={setList} onEnter={(a, d) => { setAcc(a); setInfo(d); setTab('home'); }} /></>);

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1 }}>
        {tab === 'home' && <Home acc={acc} hist={hist} onPlay={play} go={setTab} />}
        {['live', 'movie', 'series'].includes(tab) && (
          <Browse key={tab} acc={acc} kind={tab} onPlay={play} onSeries={setSeries} liveExt={liveExt} />
        )}
        {tab === 'more' && (
          <More acc={acc} info={info} liveExt={liveExt} setLiveExt={changeExt}
            onSwitch={() => setAcc(null)} onClearHist={() => { setHist([]); store.set('history', []); }} />
        )}
      </View>
      <View style={s.tabbar}>
        {TABS.map(([id, ic, tx]) => (
          <Pressable key={id} style={s.tabBtn} onPress={() => setTab(id)}>
            <Text style={{ fontSize: 20, opacity: tab === id ? 1 : 0.5 }}>{ic}</Text>
            <Text style={[s.tabTx, tab === id && { color: C.gold }]}>{tx}</Text>
          </Pressable>
        ))}
      </View>
      {series && <Episodes acc={acc} series={series} onClose={() => setSeries(null)} onPlay={(u, t, p) => { play(u, t, p); }} />}
      {player && <Player key={player.url} src={player.url} title={player.title} onClose={() => setPlayer(null)} />}
    </SafeAreaView>
  );
}

/* ---------- الأنماط ---------- */
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 },
  title: { color: C.text, fontSize: 30, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  back: { color: C.gold, fontSize: 38, marginRight: 'auto' },
  section: { color: C.text, fontSize: 18, fontWeight: '700', textAlign: 'right', paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  search: { backgroundColor: C.card, color: C.text, borderRadius: 12, marginHorizontal: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
  chips: { paddingHorizontal: 12, paddingVertical: 12, gap: 8, flexDirection: 'row-reverse' },
  chip: { backgroundColor: C.card, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, maxWidth: 220 },
  chipOn: { backgroundColor: C.gold },
  chipTx: { color: C.text, fontSize: 14, fontWeight: '600' },
  row: { backgroundColor: C.card, borderRadius: 14, padding: 14, marginHorizontal: 4, marginVertical: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowTx: { color: C.text, fontSize: 16, fontWeight: '600', flex: 1, textAlign: 'right', marginHorizontal: 10 },
  logo: { width: 40, height: 40 },
  poster: { flex: 1 / 3, margin: 5 },
  posterImg: { width: '100%', aspectRatio: 2 / 3, borderRadius: 10, backgroundColor: C.card },
  posterTx: { color: C.text, fontSize: 12, textAlign: 'center', marginTop: 5 },
  tiles: { flexDirection: 'row-reverse', gap: 10, paddingHorizontal: 14, marginTop: 10 },
  tile: { flex: 1, backgroundColor: C.card, borderRadius: 16, paddingVertical: 22, alignItems: 'center', gap: 8 },
  tileTx: { color: C.text, fontWeight: '700' },
  info: { color: C.mute, fontSize: 15, textAlign: 'right', marginVertical: 3 },
  err: { color: '#ff7a6b', textAlign: 'center', margin: 20 },
  empty: { color: C.mute, textAlign: 'center', marginTop: 30 },
  input: { backgroundColor: C.card, color: C.text, borderRadius: 12, padding: 14, fontSize: 15, marginVertical: 6 },
  btn: { backgroundColor: C.gold, borderRadius: 14, padding: 15, alignItems: 'center', marginTop: 10 },
  btnTx: { color: '#000', fontWeight: '800', fontSize: 16 },
  loading: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000a', justifyContent: 'center' },
  tabbar: { position: 'absolute', left: 14, right: 14, bottom: 22, backgroundColor: '#221f12f2', borderRadius: 30, flexDirection: 'row-reverse', paddingVertical: 8 },
  tabBtn: { flex: 1, alignItems: 'center', gap: 2 },
  tabTx: { color: C.mute, fontSize: 10, fontWeight: '600' },
  playerTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  closeBtn: { backgroundColor: '#000a', width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  playerTitle: { color: C.text, fontSize: 15, fontWeight: '700', flex: 1, textShadowColor: '#000', textShadowRadius: 4 },
});
