import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import MapView, { Marker, PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { CarFront, MapPin, Navigation, Search, UserRound, X } from 'lucide-react-native';
import { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';
import { searchSidmapAddresses, SidmapAddress } from './src/lib/sidmap';

const WIVO_GREEN = '#138A55';
const INITIAL_REGION = { latitude: -12.776, longitude: 15.734, latitudeDelta: 0.035, longitudeDelta: 0.035 };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [region, setRegion] = useState(INITIAL_REGION);
  const [destination, setDestination] = useState('');
  const [results, setResults] = useState<SidmapAddress[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<SidmapAddress | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) Alert.alert('Sessão', error.message);
      setSession(data.session);
      setLoading(false);
    }).catch(() => { if (alive) setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session) return;
    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') return;
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setRegion((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude }));
    })().catch(() => undefined);
  }, [session]);

  const submitAuth = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured) return Alert.alert('Configuração necessária', 'Configure as variáveis públicas do Supabase no ambiente Expo.');
    if (!cleanEmail || password.length < 6) return Alert.alert('Dados inválidos', 'Introduza um e-mail válido e uma palavra-passe com pelo menos 6 caracteres.');
    if (mode === 'signup' && name.trim().length < 2) return Alert.alert('Nome obrigatório', 'Introduza o seu nome completo.');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: cleanEmail, password, options: { data: { full_name: name.trim() } } });
        if (error) throw error;
        if (!data.session) {
          Alert.alert('Confirme o e-mail', 'A conta foi criada. Confirme o link enviado para o seu e-mail e depois entre na aplicação.');
          setMode('login');
        } else {
          Alert.alert('Conta criada', 'A sua conta WIVO foi criada com sucesso.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
      }
    } catch (error: any) {
      Alert.alert(mode === 'signup' ? 'Não foi possível criar a conta' : 'Não foi possível entrar', error?.message || 'Tente novamente.');
    } finally { setBusy(false); }
  };

  const searchDestination = async () => {
    if (destination.trim().length < 2) return Alert.alert('Pesquisa', 'Escreva pelo menos 2 caracteres.');
    setSearching(true);
    setResults([]);
    try {
      const found = await searchSidmapAddresses(destination.trim());
      setResults(found);
      if (!found.length) Alert.alert('Sem resultados', 'Não encontrámos esse endereço. Tente pesquisar por bairro, rua ou código SID.');
    } catch (error: any) {
      Alert.alert('Pesquisa indisponível', error?.message || 'Não foi possível pesquisar endereços neste momento.');
    } finally { setSearching(false); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={WIVO_GREEN} /><Text style={styles.muted}>A preparar o WIVO…</Text></View>;

  if (!session) return (
    <KeyboardAvoidingView style={styles.auth} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="dark" />
      <View style={styles.brandMark}><CarFront color="#fff" size={34} /></View>
      <Text style={styles.brand}>WIVO</Text><Text style={styles.tagline}>A tua cidade. A tua viagem.</Text>
      <View style={styles.form}>
        <Text style={styles.heading}>{mode === 'login' ? 'Bem-vindo de volta' : 'Criar conta WIVO'}</Text>
        <Text style={styles.muted}>{mode === 'login' ? 'Entre para continuar a sua viagem.' : 'Preencha os seus dados para começar.'}</Text>
        {mode === 'signup' && <TextInput style={styles.input} placeholder="Nome completo" placeholderTextColor="#8A918D" value={name} onChangeText={setName} />}
        <TextInput style={styles.input} placeholder="E-mail" placeholderTextColor="#8A918D" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} />
        <TextInput style={styles.input} placeholder="Palavra-passe (mín. 6 caracteres)" placeholderTextColor="#8A918D" secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable style={styles.primary} onPress={submitAuth} disabled={busy}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{mode === 'login' ? 'Entrar' : 'Criar conta'}</Text>}</Pressable>
        <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')} style={styles.switchMode}><Text style={styles.switchText}>{mode === 'login' ? 'Ainda não tens conta? Criar conta' : 'Já tens conta? Entrar'}</Text></Pressable>
        <Text style={styles.footnote}>Acesso seguro através do Supabase WIVO. A chave privada SIDMAP nunca é guardada nesta aplicação.</Text>
      </View>
    </KeyboardAvoidingView>
  );

  return <View style={styles.screen}><StatusBar style="dark" />
    <MapView provider={PROVIDER_DEFAULT} style={StyleSheet.absoluteFill} region={region} onRegionChangeComplete={setRegion} showsUserLocation showsMyLocationButton />
    <View style={styles.topCard}><View><Text style={styles.small}>Olá, vamos viajar?</Text><Text style={styles.topTitle}>Para onde vamos?</Text></View><Pressable style={styles.avatar} onPress={() => Alert.alert('Conta', session.user.email || 'Conta WIVO', [{ text: 'Fechar' }, { text: 'Terminar sessão', style: 'destructive', onPress: () => supabase.auth.signOut() }])}><UserRound color="#26332D" size={22} /></Pressable></View>
    <View style={styles.bottomCard}>
      <View style={styles.searchRow}><MapPin color={WIVO_GREEN} size={21} /><TextInput style={styles.searchInput} placeholder="Pesquisar destino ou código SID" placeholderTextColor="#87918B" value={destination} onChangeText={setDestination} onSubmitEditing={searchDestination} returnKeyType="search" /><Pressable onPress={searchDestination} disabled={searching}>{searching ? <ActivityIndicator color={WIVO_GREEN} /> : <Search color="#68736D" size={20} />}</Pressable></View>
      {results.length > 0 && <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">{results.slice(0, 6).map((item, index) => <Pressable key={item.code || item.id || String(index)} style={styles.resultItem} onPress={() => { setSelected(item); setDestination(item.name || item.address || item.code || ''); setResults([]); if (item.latitude && item.longitude) setRegion({ latitude: Number(item.latitude), longitude: Number(item.longitude), latitudeDelta: 0.012, longitudeDelta: 0.012 }); }}><MapPin color={WIVO_GREEN} size={17} /><View style={{ flex: 1 }}><Text style={styles.resultTitle}>{item.name || item.address || item.code || 'Endereço SIDMAP'}</Text><Text style={styles.resultMeta}>{item.code || item.province || 'Endereço verificado SIDMAP'}</Text></View></Pressable>)}</ScrollView>}
      {selected && <View style={styles.selected}><Text style={styles.selectedText}>Destino seleccionado: {selected.name || selected.address || selected.code}</Text><Pressable onPress={() => setSelected(null)}><X color="#647168" size={18} /></Pressable></View>}
      <Text style={styles.helper}>Pesquise um endereço SIDMAP para definir o destino da viagem.</Text>
      <Pressable style={styles.primary} onPress={searchDestination}><Text style={styles.primaryText}>Pesquisar destino</Text></Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#E8ECE8'}, center:{flex:1,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:'#fff'}, auth:{flex:1,backgroundColor:'#F7F9F7',justifyContent:'center',padding:24}, brandMark:{width:64,height:64,borderRadius:20,backgroundColor:WIVO_GREEN,alignItems:'center',justifyContent:'center',alignSelf:'center',marginBottom:12}, brand:{fontSize:34,fontWeight:'900',letterSpacing:3,color:'#17231D',textAlign:'center'}, tagline:{fontSize:14,color:'#748078',textAlign:'center',marginTop:4,marginBottom:34}, form:{backgroundColor:'#fff',borderRadius:24,padding:22,gap:14}, heading:{fontSize:23,fontWeight:'800',color:'#17231D'}, muted:{color:'#7B8780',fontSize:13}, input:{height:54,borderRadius:14,backgroundColor:'#F4F6F4',paddingHorizontal:16,color:'#18231D',fontSize:15}, primary:{height:54,borderRadius:15,backgroundColor:WIVO_GREEN,alignItems:'center',justifyContent:'center',marginTop:4}, primaryText:{color:'#fff',fontSize:16,fontWeight:'800'}, footnote:{fontSize:11,color:'#87918B',lineHeight:16,marginTop:4}, switchMode:{alignItems:'center',paddingVertical:5},switchText:{fontSize:13,color:WIVO_GREEN,fontWeight:'700'}, topCard:{position:'absolute',top:58,left:18,right:18,backgroundColor:'#fff',borderRadius:20,padding:17,flexDirection:'row',alignItems:'center',justifyContent:'space-between',elevation:5}, small:{fontSize:12,color:'#77837C'}, topTitle:{fontSize:20,fontWeight:'800',color:'#17231D',marginTop:3}, avatar:{width:42,height:42,borderRadius:21,backgroundColor:'#EFF4F0',alignItems:'center',justifyContent:'center'}, bottomCard:{position:'absolute',bottom:26,left:14,right:14,backgroundColor:'#fff',borderRadius:24,padding:18,elevation:8,maxHeight:'62%'}, searchRow:{height:54,borderRadius:15,backgroundColor:'#F4F7F4',paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:10},searchInput:{flex:1,fontSize:14,color:'#24312A'}, helper:{fontSize:12,color:'#87918B',marginTop:12,marginBottom:12},results:{maxHeight:210,marginTop:8},resultItem:{minHeight:55,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#E6EBE7',flexDirection:'row',alignItems:'center',gap:10,paddingVertical:9},resultTitle:{fontSize:13,fontWeight:'700',color:'#24312A'},resultMeta:{fontSize:11,color:'#87918B',marginTop:3},selected:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:10,backgroundColor:'#EEF5F0',borderRadius:10,marginTop:8},selectedText:{fontSize:12,color:'#246A45',flex:1},logout:{position:'absolute',top:118,right:24,backgroundColor:'#fff',paddingHorizontal:13,paddingVertical:8,borderRadius:12},logoutText:{fontSize:12,color:'#445149',fontWeight:'700'}
});
