import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { CarFront, MapPin, Navigation, Search, UserRound, X, Bike, Package, Banknote, CreditCard, Clock3 } from 'lucide-react-native';
import { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';
import { searchSidmapAddresses, SidmapAddress } from './src/lib/sidmap';
import { calculateFare, calculateRoute, cancelRide, createRideRequest, getActiveRide, RideCategory, RouteInfo, subscribeToRide } from './src/lib/rideService';
import RideChat from './src/lib/RideChat';

const GREEN = '#138A55';
const INITIAL = { latitude: -12.776, longitude: 15.734, latitudeDelta: 0.035, longitudeDelta: 0.035 };
type Place = { address: string; lat: number; lng: number };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [region, setRegion] = useState(INITIAL);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState('');
  const [results, setResults] = useState<SidmapAddress[]>([]);
  const [searching, setSearching] = useState(false);
  const [dest, setDest] = useState<Place | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [category, setCategory] = useState<RideCategory>('pop');
  const [passengers, setPassengers] = useState(1);
  const [payment, setPayment] = useState<'cash' | 'mcx'>('cash');
  const [ride, setRide] = useState<any>(null);
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [driverLocation, setDriverLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [driverDetails, setDriverDetails] = useState<any>(null);
  const [driverGpsLive, setDriverGpsLive] = useState(false);
  const [driverEta, setDriverEta] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;
      if (error) Alert.alert('Sessão', error.message);
      setSession(data.session);
      setLoading(false);
    }).catch(() => { if (alive) setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session) return;
    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') return;
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const place: Place = { address: 'Minha localização', lat: position.coords.latitude, lng: position.coords.longitude };
      setOrigin(place);
      setRegion({ latitude: place.lat, longitude: place.lng, latitudeDelta: 0.018, longitudeDelta: 0.018 });
    })().catch(() => Alert.alert('Localização', 'Não foi possível obter o GPS. Pode tentar novamente nas definições do dispositivo.'));
  }, [session]);

  useEffect(() => {
    if (!session?.user?.id) { setRide(null); return; }
    let alive = true;
    getActiveRide(session.user.id).then(activeRide => {
      if (alive && activeRide) setRide(activeRide);
    }).catch(error => console.warn('WIVO viagem activa:', error?.message));
    return () => { alive = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!ride?.id) return;
    return subscribeToRide(ride.id, next => setRide((current: any) =>
      current?.id === next?.id ? { ...current, ...next } : next
    ));
  }, [ride?.id]);

  useEffect(() => {
    if (!ride?.id || !ride?.driver_id || !['accepted','arriving','arrived','in_progress','completed'].includes(ride.status)) {
      setDriverDetails(null);
      return;
    }
    let alive = true;
    supabase.rpc('wivo_passenger_driver_details', { p_ride_id: ride.id }).then(({ data, error }) => {
      if (error) { console.warn('WIVO dados do motorista:', error.message); return; }
      if (alive && data) setDriverDetails(Array.isArray(data) ? data[0] || null : data);
    });
    return () => { alive = false; };
  }, [ride?.id, ride?.driver_id, ride?.status]);

  useEffect(() => {
    if (!ride?.driver_id || !['accepted','arriving','arrived','in_progress'].includes(ride.status)) {
      setDriverLocation(null);
      setDriverGpsLive(false);
      return;
    }
    let alive = true;
    const driverId = ride.driver_id;
    const applyLocation = (row: any) => {
      if (!alive || !row) return;
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      const updated = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      const age = Date.now() - updated;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !updated || age < 0 || age > 60000) {
        setDriverGpsLive(false);
        return;
      }
      setDriverLocation({ lat, lng });
      setDriverGpsLive(true);
    };
    const load = async () => {
      const { data, error } = await supabase.from('driver_locations')
        .select('latitude,longitude,updated_at').eq('driver_id', driverId).maybeSingle();
      if (error) { console.warn('WIVO localização do motorista:', error.message); return; }
      applyLocation(data);
    };
    load();
    const channel = supabase.channel('mobile-passenger-driver-' + driverId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_locations', filter: 'driver_id=eq.' + driverId },
        payload => applyLocation(payload.new))
      .subscribe();
    const refresh = setInterval(load, 12000);
    return () => { alive = false; clearInterval(refresh); supabase.removeChannel(channel); };
  }, [ride?.driver_id, ride?.status]);

  useEffect(() => {
    if (!driverLocation || !ride) { setDriverEta(null); return; }
    const target = ride.status === 'in_progress'
      ? { lat: Number(ride.dest_lat), lng: Number(ride.dest_lng) }
      : { lat: Number(ride.origin_lat), lng: Number(ride.origin_lng) };
    const rad = (v: number) => v * Math.PI / 180;
    const dLat = rad(target.lat - driverLocation.lat);
    const dLng = rad(target.lng - driverLocation.lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(driverLocation.lat)) * Math.cos(rad(target.lat)) * Math.sin(dLng / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    setDriverEta(Math.max(1, Math.round(km / 26 * 60)));
  }, [driverLocation?.lat, driverLocation?.lng, ride?.status]);

  const submitAuth = async () => {
    const clean = email.trim().toLowerCase();
    if (!isSupabaseConfigured) return Alert.alert('Configuração necessária', 'Configure as variáveis públicas do Supabase no ambiente Expo.');
    if (!clean || password.length < 6) return Alert.alert('Dados inválidos', 'Introduza um e-mail válido e uma palavra-passe com pelo menos 6 caracteres.');
    if (mode === 'signup' && name.trim().length < 2) return Alert.alert('Nome obrigatório', 'Introduza o seu nome completo.');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: clean, password, options: { data: { full_name: name.trim() } } });
        if (error) throw error;
        if (!data.session) { Alert.alert('Confirme o e-mail', 'A conta foi criada. Confirme o link enviado para o seu e-mail e depois entre.'); setMode('login'); }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: clean, password });
        if (error) throw error;
      }
    } catch (error: any) { Alert.alert('Autenticação', error?.message || 'Tente novamente.'); }
    finally { setBusy(false); }
  };

  const refreshOrigin = async () => {
    setGpsBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Permissão de localização', 'Permite o acesso à localização nas definições do dispositivo para actualizar o ponto de recolha.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const next: Place = {
        address: 'Minha localização',
        lat: position.coords.latitude,
        lng: position.coords.longitude
      };
      setOrigin(next);
      setRegion({ latitude: next.lat, longitude: next.lng, latitudeDelta: 0.018, longitudeDelta: 0.018 });
      if (dest) {
        const calculated = await calculateRoute(next, dest);
        setRoute(calculated);
      }
    } catch (error: any) {
      Alert.alert('GPS indisponível', error?.message || 'Não foi possível actualizar a localização. Verifica o GPS e tenta novamente.');
    } finally {
      setGpsBusy(false);
    }
  };

  const searchDestination = async () => {
    if (destination.trim().length < 2) return Alert.alert('Destino', 'Escreva um bairro, rua ou código SID.');
    setSearching(true); setResults([]);
    try {
      const found = await searchSidmapAddresses(destination);
      setResults(found);
      if (!found.length) Alert.alert('Sem resultados', 'Não encontrámos esse endereço SIDMAP. Confirme o código ou tente outro termo.');
    } catch (error: any) { Alert.alert('SIDMAP', error?.message || 'Pesquisa indisponível.'); }
    finally { setSearching(false); }
  };

  const selectDestination = async (item: SidmapAddress) => {
    const next = { address: item.display_name, lat: Number(item.lat), lng: Number(item.lon) };
    setDest(next); setDestination(item.display_name); setResults([]); setBusy(true);
    setRegion({ latitude: next.lat, longitude: next.lng, latitudeDelta: 0.018, longitudeDelta: 0.018 });
    try {
      if (!origin) throw new Error('A localização de recolha ainda não está disponível. Active o GPS e tente novamente.');
      const calculated = await calculateRoute(origin, next);
      setRoute(calculated);
    } catch (error: any) { Alert.alert('Rota', error?.message || 'Não foi possível calcular a rota.'); }
    finally { setBusy(false); }
  };

  const fare = useMemo(() => route ? calculateFare(route.distanceKm, category, category === 'moto' ? 1 : passengers) : 0, [route, category, passengers]);

  const requestRide = async () => {
    if (!session?.user?.id || !origin || !dest || !route) return;
    setRequesting(true);
    try {
      const created = await createRideRequest(session.user.id, { origin, destination: dest, route, category, passengers, paymentMethod: payment });
      setRide(created);
      setDest(null); setRoute(null); setResults([]);
      Alert.alert('Pedido enviado', 'O WIVO está à procura de um motorista para a tua viagem.');
    } catch (error: any) { Alert.alert('Não foi possível pedir a viagem', error?.message || 'Tente novamente.'); }
    finally { setRequesting(false); }
  };

  const shareTrip = async () => {
    if (!ride?.id || !session?.user?.id) return;
    try {
      setBusy(true);
      const { data, error } = await supabase.rpc('wivo_create_trip_share', { p_ride_id: ride.id });
      if (error) throw error;
      if (!data?.token) throw new Error('O WIVO não conseguiu gerar um link seguro.');
      const trackingUrl = 'https://wivo-passageiro.vercel.app/track/' + data.token;
      const expiresAt = data.expires_at
        ? new Date(data.expires_at).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })
        : 'daqui a 2 horas';
      const message = [
        'Estou a viajar com a WIVO.',
        'Acompanha a minha viagem e a localização do motorista neste link:',
        trackingUrl,
        'Este link é privado e temporário. Expira às ' + expiresAt + ' ou quando for revogado.',
        'Partilhado pela aplicação WIVO.'
      ].join('\n');
      await Share.share({ message, title: 'Acompanhar a minha viagem WIVO' });
    } catch (error: any) {
      Alert.alert('Partilha da viagem', error?.message || 'Não foi possível gerar o link de acompanhamento.');
    } finally {
      setBusy(false);
    }
  };

  const revokeTripShare = async () => {
    if (!ride?.id) return;
    Alert.alert('Parar partilha?', 'O link enviado deixará imediatamente de mostrar a viagem.', [
      { text: 'Manter activo', style: 'cancel' },
      { text: 'Revogar link', style: 'destructive', onPress: async () => {
        try {
          const { error } = await supabase.rpc('wivo_revoke_trip_share', { p_ride_id: ride.id });
          if (error) throw error;
          Alert.alert('Partilha revogada', 'O link de acompanhamento já não está acessível.');
        } catch (error: any) {
          Alert.alert('Não foi possível revogar', error?.message || 'Tente novamente.');
        }
      }}
    ]);
  };

  const triggerSOS = () => {
    if (!ride?.id || !session?.user?.id || !['accepted','arriving','arrived','in_progress'].includes(ride.status)) return;
    Alert.alert(
      'Accionar emergência?',
      'O WIVO vai registar um alerta SOS desta viagem e notificar a equipa de suporte e o outro participante. Se estiveres em perigo imediato, contacta também os serviços de emergência locais.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Confirmar SOS', style: 'destructive', onPress: async () => {
          setSosBusy(true);
          try {
            let lat: number | null = null;
            let lng: number | null = null;
            try {
              const permission = await Location.requestForegroundPermissionsAsync();
              if (permission.status === 'granted') {
                const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
                lat = position.coords.latitude;
                lng = position.coords.longitude;
              }
            } catch { /* O backend usa a localização da viagem como fallback. */ }
            const { data, error } = await supabase.rpc('wivo_create_sos_alert', {
              p_ride_id: ride.id, p_lat: lat, p_lng: lng,
              p_notes: 'Alerta accionado pela aplicação móvel do passageiro.'
            });
            if (error) throw error;
            Alert.alert('Alerta SOS registado', 'O alerta ' + (data?.code || '') + ' foi enviado para a equipa WIVO e para o outro participante da viagem. Isto não substitui uma chamada aos serviços de emergência.');
          } catch (error: any) {
            Alert.alert('Não foi possível enviar o SOS', error?.message || 'Verifica a ligação e tenta novamente.');
          } finally { setSosBusy(false); }
        }}
      ]
    );
  };

  const doCancel = async () => {
    if (!ride?.id || !session?.user?.id) return;
    Alert.alert('Cancelar viagem?', 'Pretende mesmo cancelar este pedido?', [
      { text: 'Manter viagem', style: 'cancel' },
      { text: 'Cancelar viagem', style: 'destructive', onPress: async () => {
        setCancelling(true);
        try { await cancelRide(ride.id, session.user.id, 'Cancelado pelo passageiro'); setRide(null); }
        catch (error: any) { Alert.alert('Cancelamento', error?.message || 'Não foi possível cancelar.'); }
        finally { setCancelling(false); }
      }},
    ]);
  };

  if (loading) return <View style={s.center}><ActivityIndicator color={GREEN} size="large" /><Text style={s.muted}>A preparar o WIVO…</Text></View>;
  if (!session) return <KeyboardAvoidingView style={s.auth} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><StatusBar style="dark" />
    <View style={s.brandMark}><CarFront color="#fff" size={34} /></View><Text style={s.brand}>WIVO</Text><Text style={s.tagline}>A tua cidade. A tua viagem.</Text>
    <View style={s.form}><Text style={s.heading}>{mode === 'login' ? 'Bem-vindo de volta' : 'Criar conta WIVO'}</Text>
      {mode === 'signup' && <TextInput style={s.input} placeholder="Nome completo" value={name} onChangeText={setName} />}
      <TextInput style={s.input} placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Palavra-passe" secureTextEntry value={password} onChangeText={setPassword} />
      <Pressable style={s.primary} onPress={submitAuth} disabled={busy}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{mode === 'login' ? 'Entrar' : 'Criar conta'}</Text>}</Pressable>
      <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')}><Text style={s.switchText}>{mode === 'login' ? 'Ainda não tens conta? Criar conta' : 'Já tens conta? Entrar'}</Text></Pressable>
      <Text style={s.footnote}>Autenticação protegida pelo Supabase WIVO.</Text>
    </View>
  </KeyboardAvoidingView>;

  const active = ride && ['requested','searching','accepted','arriving','arrived','in_progress'].includes(ride.status);
  return <View style={s.screen}><StatusBar style="dark" />
    <MapView provider={PROVIDER_DEFAULT} style={StyleSheet.absoluteFill} region={region} onRegionChangeComplete={setRegion} showsUserLocation showsMyLocationButton>
      {dest && <Marker coordinate={{ latitude: dest.lat, longitude: dest.lng }} title="Destino" description={dest.address} />}
      {route && <Polyline coordinates={route.coordinates.map(c => ({ latitude: c.lat, longitude: c.lng }))} strokeColor={GREEN} strokeWidth={5} />}
      {ride?.origin_lat != null && <Marker coordinate={{ latitude: Number(ride.origin_lat), longitude: Number(ride.origin_lng) }} title="Ponto de recolha" pinColor="#138A55" />}
      {ride?.dest_lat != null && <Marker coordinate={{ latitude: Number(ride.dest_lat), longitude: Number(ride.dest_lng) }} title="Destino da viagem" pinColor="#D97706" />}
      {driverLocation && <Marker coordinate={{ latitude: driverLocation.lat, longitude: driverLocation.lng }} title="Motorista WIVO" description={driverGpsLive ? "Localização em tempo real" : "Última localização recebida"}><View style={s.driverMarker}><CarFront color="#fff" size={20} /></View></Marker>}
    </MapView>
    <View style={s.topCard}><View><Text style={s.small}>Olá, vamos viajar?</Text><Text style={s.topTitle}>Para onde vamos?</Text></View><Pressable style={s.avatar} onPress={() => Alert.alert('Conta WIVO', session.user.email || '', [{ text: 'Fechar' }, { text: 'Terminar sessão', style: 'destructive', onPress: () => supabase.auth.signOut() }])}><UserRound color="#26332D" /></Pressable></View>
    {active ? <View style={s.bottomCard}>
      <Text style={s.heading}>{ride.status === 'requested' || ride.status === 'searching' ? 'A procurar motorista…' : ride.status === 'accepted' || ride.status === 'arriving' ? 'Motorista a caminho' : ride.status === 'arrived' ? 'Motorista chegou ao ponto' : ride.status === 'in_progress' ? 'Viagem em curso' : 'Estado da viagem'}</Text>
      <Text style={s.muted}>{ride.dest_address}</Text>
      <View style={s.infoRow}><Text style={s.infoLabel}>Serviço</Text><Text style={s.infoValue}>{ride.category === 'moto' ? 'MagnusMoto' : ride.category === 'express' ? 'MagnusExpress' : 'MagnusPop'}</Text></View>
      <View style={s.infoRow}><Text style={s.infoLabel}>Valor estimado</Text><Text style={s.infoValue}>{Number(ride.fare_amount || 0).toLocaleString('pt-AO')} Kz</Text></View>
      <View style={s.infoRow}><Text style={s.infoLabel}>Pagamento</Text><Text style={s.infoValue}>{ride.payment_method === 'mcx' ? 'Multicaixa Express' : 'Dinheiro'}</Text></View>
      {(driverDetails?.driver_name || ride.driver_name) ? <View style={s.driverCard}>
        <View style={s.driverAvatar}><UserRound color={GREEN} size={22} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.driverName}>{driverDetails?.driver_name || ride.driver_name}</Text>
          <Text style={s.driverMeta}>{[driverDetails?.vehicle_model || ride.vehicle_model, driverDetails?.vehicle_color || ride.vehicle_color, driverDetails?.vehicle_plate || ride.vehicle_plate].filter(Boolean).join(' · ') || 'Motorista atribuído'}</Text>
          {(driverDetails?.driver_rating || ride.driver_rating) ? <Text style={s.driverMeta}>★ {Number(driverDetails?.driver_rating || ride.driver_rating).toFixed(1)} · {driverDetails?.driver_total_rides || ride.driver_total_rides || 0} viagens</Text> : null}
        </View>
      </View> : null}
      {ride.driver_id && <View style={s.trackingRow}>
        <View style={[s.liveDot, driverGpsLive && s.liveDotActive]} />
        <Text style={s.trackingText}>{driverGpsLive ? 'Motorista em directo' : 'A aguardar localização do motorista'}{driverEta ? ' · cerca de ' + driverEta + ' min' : ''}</Text>
      </View>}
      {ride.driver_id && ['accepted','arriving','arrived','in_progress'].includes(ride.status) && <Pressable style={s.chatButton} onPress={()=>setChatOpen(true)}><Text style={s.chatButtonText}>Conversar com o motorista</Text></Pressable>}
      {ride.driver_id && ['accepted','arriving','arrived','in_progress'].includes(ride.status) && <Pressable style={s.shareButton} onPress={shareTrip}><Text style={s.shareButtonText}>Partilhar detalhes da viagem</Text></Pressable>
      <Pressable style={s.revokeShareButton} onPress={revokeTripShare}><Text style={s.revokeShareText}>Revogar link de acompanhamento</Text></Pressable>}
      {ride.driver_id && ['accepted','arriving','arrived','in_progress'].includes(ride.status) && <Pressable style={s.sosButton} onPress={triggerSOS} disabled={sosBusy}>{sosBusy ? <ActivityIndicator color="#fff"/> : <Text style={s.sosButtonText}>SOS · Emergência</Text>}</Pressable>}
      {!ride.driver_id && ['requested','searching'].includes(ride.status) && <Pressable style={s.cancel} onPress={doCancel} disabled={cancelling}>{cancelling ? <ActivityIndicator /> : <Text style={s.cancelText}>Cancelar pedido</Text>}</Pressable>}
    </View> : <View style={s.bottomCard}>
      <View style={s.searchRow}><MapPin color={GREEN} size={20} /><TextInput style={s.searchInput} placeholder="Pesquisar destino ou código SID" value={destination} onChangeText={setDestination} onSubmitEditing={searchDestination} returnKeyType="search" /><Pressable onPress={searchDestination}>{searching ? <ActivityIndicator color={GREEN} /> : <Search color="#68736D" />}</Pressable></View>
      {results.length > 0 && <ScrollView style={s.results} keyboardShouldPersistTaps="handled">{results.map(item => <Pressable key={item.place_id} style={s.resultItem} onPress={() => selectDestination(item)}><MapPin color={GREEN} size={17} /><Text style={s.resultTitle}>{item.display_name}</Text></Pressable>)}</ScrollView>}
      {route && dest && <View style={s.routeBox}><Text style={s.routeTitle}>{route.distanceKm.toFixed(1)} km · {Math.round(route.durationMin)} min{route.estimated ? ' · estimativa' : ''}</Text><Text style={s.muted}>Origem: {origin?.address}</Text><Text style={s.muted}>Destino: {dest.address}</Text>
        <View style={s.categoryRow}>{(['pop','moto','express'] as RideCategory[]).map(c => <Pressable key={c} style={[s.category, category === c && s.categoryActive]} onPress={() => setCategory(c)}><View style={s.categoryIcon}>{c === 'pop' ? <CarFront color={category === c ? '#fff' : GREEN} /> : c === 'moto' ? <Bike color={category === c ? '#fff' : GREEN} /> : <Package color={category === c ? '#fff' : GREEN} />}</View><Text style={[s.categoryText, category === c && s.categoryTextActive]}>{c === 'pop' ? 'MagnusPop' : c === 'moto' ? 'MagnusMoto' : 'MagnusExpress'}</Text><Text style={[s.price, category === c && s.categoryTextActive]}>{calculateFare(route.distanceKm,c, c === 'moto' ? 1 : passengers).toLocaleString('pt-AO')} Kz</Text></Pressable>)}</View>
        {category === 'pop' && <View style={s.passengers}><Text style={s.infoLabel}>Passageiros</Text>{[1,2,3,4].map(n=><Pressable key={n} style={[s.passenger,passengers===n&&s.passengerActive]} onPress={()=>setPassengers(n)}><Text style={[s.passengerText,passengers===n&&s.passengerTextActive]}>{n}</Text></Pressable>)}</View>}
        <View style={s.paymentRow}><Pressable style={[s.payment,s.paymentActive]} onPress={()=>setPayment('cash')}><Banknote color={payment==='cash'?'#fff':GREEN}/><Text style={[s.paymentText,payment==='cash'&&s.paymentTextActive]}>Dinheiro</Text></Pressable><Pressable style={[s.payment,payment==='mcx'&&s.paymentActive]} onPress={()=>setPayment('mcx')}><CreditCard color={payment==='mcx'?'#fff':GREEN}/><Text style={[s.paymentText,payment==='mcx'&&s.paymentTextActive]}>MCX</Text></Pressable></View>
        <Pressable style={s.primary} onPress={requestRide} disabled={requesting}>{requesting ? <ActivityIndicator color="#fff"/> : <Text style={s.primaryText}>Pedir agora · {fare.toLocaleString('pt-AO')} Kz</Text>}</Pressable>
      </View>}
      {!route && <View style={s.gpsRow}>
        <Text style={s.helper}>Ponto de recolha: {origin?.address || 'A obter localização GPS…'}</Text>
        <Pressable style={s.gpsButton} onPress={refreshOrigin} disabled={gpsBusy}>
          {gpsBusy ? <ActivityIndicator color={GREEN} size="small" /> : <Navigation color={GREEN} size={16} />}
          <Text style={s.gpsButtonText}>{gpsBusy ? 'A actualizar…' : 'Actualizar GPS'}</Text>
        </Pressable>
      </View>}
    </View>}
    {chatOpen && ride?.id && session?.user?.id && <RideChat rideId={ride.id} userId={session.user.id} driverName={driverDetails?.driver_name || ride.driver_name || 'motorista'} vehicle={[driverDetails?.vehicle_model || ride.vehicle_model, driverDetails?.vehicle_plate || ride.vehicle_plate].filter(Boolean).join(' · ')} onClose={()=>setChatOpen(false)} />}
  </View>;
}

const s=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#E8ECE8'},center:{flex:1,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:'#fff'},auth:{flex:1,backgroundColor:'#F7F9F7',justifyContent:'center',padding:24},brandMark:{width:64,height:64,borderRadius:20,backgroundColor:GREEN,alignItems:'center',justifyContent:'center',alignSelf:'center',marginBottom:12},brand:{fontSize:34,fontWeight:'900',letterSpacing:3,color:'#17231D',textAlign:'center'},tagline:{fontSize:14,color:'#748078',textAlign:'center',marginTop:4,marginBottom:34},form:{backgroundColor:'#fff',borderRadius:24,padding:22,gap:14},heading:{fontSize:21,fontWeight:'800',color:'#17231D'},muted:{color:'#7B8780',fontSize:12,marginTop:3},input:{height:52,borderRadius:14,backgroundColor:'#F4F6F4',paddingHorizontal:16,color:'#18231D'},primary:{height:52,borderRadius:15,backgroundColor:GREEN,alignItems:'center',justifyContent:'center',marginTop:10},primaryText:{color:'#fff',fontSize:15,fontWeight:'800'},switchText:{color:GREEN,textAlign:'center',fontWeight:'700',padding:8},footnote:{fontSize:11,color:'#87918B',lineHeight:16},topCard:{position:'absolute',top:58,left:16,right:16,backgroundColor:'#fff',borderRadius:20,padding:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',elevation:5},small:{fontSize:12,color:'#77837C'},topTitle:{fontSize:20,fontWeight:'800',color:'#17231D',marginTop:3},avatar:{width:42,height:42,borderRadius:21,backgroundColor:'#EFF4F0',alignItems:'center',justifyContent:'center'},bottomCard:{position:'absolute',bottom:18,left:12,right:12,backgroundColor:'#fff',borderRadius:23,padding:16,elevation:8,maxHeight:'70%'},searchRow:{height:52,borderRadius:15,backgroundColor:'#F4F7F4',paddingHorizontal:12,flexDirection:'row',alignItems:'center',gap:9},searchInput:{flex:1,fontSize:14,color:'#24312A'},results:{maxHeight:160,marginTop:8},resultItem:{minHeight:48,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#E6EBE7',flexDirection:'row',alignItems:'center',gap:9,paddingVertical:8},resultTitle:{fontSize:12,color:'#24312A',flex:1},routeBox:{marginTop:12},routeTitle:{fontSize:17,fontWeight:'800',color:'#18251D',marginBottom:4},categoryRow:{flexDirection:'row',gap:7,marginTop:10},category:{flex:1,borderWidth:1,borderColor:'#E4EAE5',borderRadius:13,padding:8,alignItems:'center'},categoryActive:{backgroundColor:GREEN,borderColor:GREEN},categoryIcon:{marginBottom:3},categoryText:{fontSize:10,fontWeight:'700',color:'#26332D'},categoryTextActive:{color:'#fff'},price:{fontSize:11,fontWeight:'800',color:'#26332D',marginTop:4},passengers:{flexDirection:'row',alignItems:'center',gap:9,marginTop:12},passenger:{width:32,height:32,borderRadius:16,borderWidth:1,borderColor:'#DCE5DE',alignItems:'center',justifyContent:'center'},passengerActive:{backgroundColor:'#1B2B22'},passengerText:{color:'#26332D',fontWeight:'700'},passengerTextActive:{color:'#fff'},paymentRow:{flexDirection:'row',gap:8,marginTop:12},payment:{flex:1,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center',padding:10,borderRadius:12,borderWidth:1,borderColor:'#E3EAE5'},paymentActive:{backgroundColor:'#1B2B22',borderColor:'#1B2B22'},paymentText:{fontSize:12,color:'#26332D',fontWeight:'700'},paymentTextActive:{color:'#fff'},helper:{fontSize:12,color:'#87918B',marginTop:12,flex:1},gpsRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8},gpsButton:{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:9,borderRadius:12,backgroundColor:'#EEF6F0'},gpsButtonText:{fontSize:11,fontWeight:'800',color:GREEN},infoRow:{flexDirection:'row',justifyContent:'space-between',marginTop:12},infoLabel:{fontSize:12,color:'#7B8780'},infoValue:{fontSize:13,fontWeight:'800',color:'#1C2A21'},driver:{marginTop:12,color:GREEN,fontWeight:'700'},driverCard:{marginTop:14,padding:11,borderRadius:14,backgroundColor:'#F3F7F4',flexDirection:'row',alignItems:'center',gap:10},driverAvatar:{width:40,height:40,borderRadius:20,backgroundColor:'#E3F0E8',alignItems:'center',justifyContent:'center'},driverName:{fontSize:13,fontWeight:'800',color:'#1C2A21'},driverMeta:{fontSize:11,color:'#718078',marginTop:3},trackingRow:{flexDirection:'row',alignItems:'center',gap:7,marginTop:11},liveDot:{width:8,height:8,borderRadius:4,backgroundColor:'#AAB4AE'},liveDotActive:{backgroundColor:'#16A05D'},trackingText:{fontSize:11,color:'#68756D'},chatButton:{marginTop:12,backgroundColor:GREEN,borderRadius:13,padding:13,alignItems:'center'},chatButtonText:{color:'#fff',fontSize:13,fontWeight:'800'},sosButton:{marginTop:8,backgroundColor:'#B42318',borderRadius:13,padding:13,alignItems:'center'},sosButtonText:{color:'#fff',fontSize:13,fontWeight:'900'},shareButton:{marginTop:8,borderWidth:1,borderColor:'#DCE7DF',backgroundColor:'#F5F8F5',borderRadius:13,padding:12,alignItems:'center'},shareButtonText:{color:'#176B43',fontSize:12,fontWeight:'800'},revokeShareButton:{marginTop:7,padding:9,alignItems:'center'},revokeShareText:{color:'#B42318',fontSize:11,fontWeight:'700'},driverMarker:{width:38,height:38,borderRadius:19,backgroundColor:GREEN,borderWidth:3,borderColor:'#fff',alignItems:'center',justifyContent:'center',elevation:5},cancel:{marginTop:15,borderWidth:1,borderColor:'#F1C8C8',borderRadius:13,padding:13,alignItems:'center'},cancelText:{color:'#C34444',fontWeight:'800'}
});
