import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import MapView, { PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { MapPin, Navigation, UserRound, CarFront } from 'lucide-react-native';
import { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';

const WIVO_GREEN = '#138A55';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [region, setRegion] = useState({ latitude: -12.776, longitude: 15.734, latitudeDelta: 0.035, longitudeDelta: 0.035 });

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) Alert.alert('Sessão', error.message);
      setSession(data.session);
      setLoading(false);
    });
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

  const signIn = async () => {
    if (!email.trim() || !password) return Alert.alert('Dados em falta', 'Introduza o email e a palavra-passe.');
    if (!isSupabaseConfigured) return Alert.alert('Configuração necessária', 'Adicione as variáveis EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY ao ambiente Expo.');
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) Alert.alert('Não foi possível entrar', error.message);
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={WIVO_GREEN} /><Text style={styles.muted}>A preparar o WIVO…</Text></View>;

  if (!session) return (
    <KeyboardAvoidingView style={styles.auth} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="dark" />
      <View style={styles.brandMark}><CarFront color="#fff" size={34} /></View>
      <Text style={styles.brand}>WIVO</Text><Text style={styles.tagline}>A tua cidade. A tua viagem.</Text>
      <View style={styles.form}>
        <Text style={styles.heading}>Bem-vindo de volta</Text><Text style={styles.muted}>Entre para continuar a sua viagem.</Text>
        <TextInput style={styles.input} placeholder="Email" placeholderTextColor="#8A918D" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={styles.input} placeholder="Palavra-passe" placeholderTextColor="#8A918D" secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable style={styles.primary} onPress={signIn} disabled={busy}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Entrar</Text>}</Pressable>
        <Text style={styles.footnote}>A autenticação usa o Supabase do WIVO. O registo e os métodos adicionais serão ligados ao fluxo oficial existente na próxima etapa.</Text>
      </View>
    </KeyboardAvoidingView>
  );

  return <View style={styles.screen}><StatusBar style="dark" />
    <MapView provider={PROVIDER_DEFAULT} style={StyleSheet.absoluteFill} initialRegion={region} region={region} showsUserLocation showsMyLocationButton={false} />
    <View style={styles.topCard}><View><Text style={styles.small}>Olá, vamos viajar?</Text><Text style={styles.topTitle}>Para onde vamos?</Text></View><Pressable style={styles.avatar} onPress={() => Alert.alert('Conta', 'A área de perfil será ligada na próxima etapa.')}><UserRound color="#26332D" size={22} /></Pressable></View>
    <View style={styles.bottomCard}><View style={styles.searchRow}><MapPin color={WIVO_GREEN} size={21} /><Text style={styles.searchText}>Escolher destino</Text><Navigation color="#68736D" size={19} /></View><Text style={styles.helper}>Defina o destino para ver opções de viagem.</Text><Pressable style={styles.primary} onPress={() => Alert.alert('Destino', 'A pesquisa de destinos e integração SIDMAP serão implementadas nesta etapa.')}><Text style={styles.primaryText}>Onde quer ir?</Text></Pressable></View>
    <Pressable style={styles.logout} onPress={() => supabase.auth.signOut()}><Text style={styles.logoutText}>Sair</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({ screen:{flex:1,backgroundColor:'#E8ECE8'}, center:{flex:1,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:'#fff'}, auth:{flex:1,backgroundColor:'#F7F9F7',justifyContent:'center',padding:24}, brandMark:{width:64,height:64,borderRadius:20,backgroundColor:WIVO_GREEN,alignItems:'center',justifyContent:'center',alignSelf:'center',marginBottom:12}, brand:{fontSize:34,fontWeight:'900',letterSpacing:3,color:'#17231D',textAlign:'center'}, tagline:{fontSize:14,color:'#748078',textAlign:'center',marginTop:4,marginBottom:34}, form:{backgroundColor:'#fff',borderRadius:24,padding:22,gap:14}, heading:{fontSize:23,fontWeight:'800',color:'#17231D'}, muted:{color:'#7B8780',fontSize:13}, input:{height:54,borderRadius:14,backgroundColor:'#F4F6F4',paddingHorizontal:16,color:'#18231D',fontSize:15}, primary:{height:54,borderRadius:15,backgroundColor:WIVO_GREEN,alignItems:'center',justifyContent:'center',marginTop:4}, primaryText:{color:'#fff',fontSize:16,fontWeight:'800'}, footnote:{fontSize:11,color:'#87918B',lineHeight:16,marginTop:4}, topCard:{position:'absolute',top:58,left:18,right:18,backgroundColor:'#fff',borderRadius:20,padding:17,flexDirection:'row',alignItems:'center',justifyContent:'space-between',elevation:5}, small:{fontSize:12,color:'#77837C'}, topTitle:{fontSize:20,fontWeight:'800',color:'#17231D',marginTop:3}, avatar:{width:42,height:42,borderRadius:21,backgroundColor:'#EFF4F0',alignItems:'center',justifyContent:'center'}, bottomCard:{position:'absolute',bottom:26,left:14,right:14,backgroundColor:'#fff',borderRadius:24,padding:18,elevation:8}, searchRow:{height:54,borderRadius:15,backgroundColor:'#F4F7F4',paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:10}, searchText:{flex:1,fontSize:15,fontWeight:'700',color:'#24312A'}, helper:{fontSize:12,color:'#87918B',marginTop:12,marginBottom:12}, logout:{position:'absolute',top:118,right:24,backgroundColor:'#fff',paddingHorizontal:13,paddingVertical:8,borderRadius:12},logoutText:{fontSize:12,color:'#445149',fontWeight:'700'} });
