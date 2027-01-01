import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Send, X } from 'lucide-react-native';
import { supabase } from './supabase';

type Message = { id: string; ride_id: string; sender_id: string | null; sender_role: 'passenger' | 'driver'; body: string; created_at: string };

const QUICK = ['Estou no ponto de encontro', 'Estou de t-shirt preta', 'Pode buzinar quando chegar?'];

export default function RideChat({ rideId, userId, driverName, vehicle, onClose }: {
  rideId: string; userId: string; driverName: string; vehicle: string; onClose: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.from('ride_messages').select('id,ride_id,sender_id,sender_role,body,created_at')
        .eq('ride_id', rideId).order('created_at', { ascending: true }).limit(200);
      if (!alive) return;
      if (error) console.warn('WIVO chat:', error.message);
      else setMessages((data || []) as Message[]);
      setLoading(false);
    };
    load();
    const channel = supabase.channel('passenger-chat-' + rideId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_messages', filter: 'ride_id=eq.' + rideId }, payload => {
        const msg = payload.new as Message;
        setMessages(current => current.some(item => item.id === msg.id) ? current : [...current, msg]);
      }).subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [rideId]);

  const send = async (value: string) => {
    const body = value.trim();
    if (!body || sending || body.length > 1000) return;
    setSending(true);
    const { data, error } = await supabase.from('ride_messages').insert({
      ride_id: rideId, sender_id: userId, sender_role: 'passenger', body
    }).select('id,ride_id,sender_id,sender_role,body,created_at').single();
    if (error) {
      console.warn('WIVO envio de mensagem:', error.message);
    } else if (data) {
      setMessages(current => current.some(item => item.id === data.id) ? current : [...current, data as Message]);
      setDraft('');
    }
    setSending(false);
  };

  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.panel}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}><Text style={styles.title}>Chat com {driverName || 'o motorista'}</Text><Text style={styles.subtitle}>{vehicle || 'Viagem WIVO'}</Text></View>
          <Pressable onPress={onClose} style={styles.close}><X color="#344239" size={20}/></Pressable>
        </View>
        {loading ? <View style={styles.loading}><ActivityIndicator color="#138A55"/><Text style={styles.empty}>A carregar mensagens…</Text></View> :
          <FlatList ref={list} data={messages} keyExtractor={item=>item.id} contentContainerStyle={styles.messages}
            onContentSizeChange={()=>list.current?.scrollToEnd({animated:true})}
            ListEmptyComponent={<Text style={styles.empty}>Diz olá ao teu motorista.</Text>}
            renderItem={({item})=><View style={[styles.line,item.sender_role==='passenger'?styles.right:styles.left]}>
              <View style={[styles.bubble,item.sender_role==='passenger'?styles.mine:styles.theirs]}>
                <Text style={[styles.body,item.sender_role==='passenger'&&styles.white]}>{item.body}</Text>
                <Text style={[styles.time,item.sender_role==='passenger'&&styles.timeMine]}>{new Date(item.created_at).toLocaleTimeString('pt-AO',{hour:'2-digit',minute:'2-digit'})}</Text>
              </View>
            </View>}/>}
        <View style={styles.quick}>{QUICK.map(q=><Pressable key={q} style={styles.quickItem} onPress={()=>send(q)} disabled={sending}><Text style={styles.quickText}>{q}</Text></Pressable>)}</View>
        <View style={styles.composer}><TextInput value={draft} onChangeText={setDraft} placeholder="Escreve uma mensagem…" style={styles.input} maxLength={1000} onSubmitEditing={()=>send(draft)} returnKeyType="send"/>
          <Pressable style={styles.send} onPress={()=>send(draft)} disabled={sending||!draft.trim()}>{sending?<ActivityIndicator color="#fff"/>:<Send color="#fff" size={19}/>}</Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles=StyleSheet.create({
 overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(0,0,0,0.42)'},panel:{height:'82%',backgroundColor:'#fff',borderTopLeftRadius:26,borderTopRightRadius:26,paddingBottom:Platform.OS==='ios'?22:12},
 header:{padding:18,borderBottomWidth:1,borderBottomColor:'#EDF0ED',flexDirection:'row',alignItems:'center'},title:{fontSize:17,fontWeight:'800',color:'#1C2A21'},subtitle:{fontSize:11,color:'#849087',marginTop:4},close:{width:38,height:38,borderRadius:19,backgroundColor:'#F1F4F1',alignItems:'center',justifyContent:'center'},
 loading:{flex:1,alignItems:'center',justifyContent:'center',gap:8},empty:{textAlign:'center',color:'#89948D',fontSize:13,marginTop:22},messages:{padding:14,gap:10,flexGrow:1},line:{width:'100%',flexDirection:'row'},right:{justifyContent:'flex-end'},left:{justifyContent:'flex-start'},bubble:{maxWidth:'82%',borderRadius:17,paddingHorizontal:13,paddingVertical:9},mine:{backgroundColor:'#138A55',borderBottomRightRadius:5},theirs:{backgroundColor:'#F0F3F0',borderBottomLeftRadius:5},body:{fontSize:14,color:'#243129'},white:{color:'#fff'},time:{fontSize:9,color:'#89948D',textAlign:'right',marginTop:4},timeMine:{color:'#D5EBDD'},
 quick:{flexDirection:'row',gap:7,paddingHorizontal:12,paddingVertical:8},quickItem:{borderWidth:1,borderColor:'#E1E8E2',borderRadius:15,paddingHorizontal:10,paddingVertical:8,maxWidth:150},quickText:{fontSize:10,color:'#526258'},composer:{borderTopWidth:1,borderTopColor:'#EDF0ED',padding:12,flexDirection:'row',alignItems:'center',gap:9},input:{flex:1,height:46,backgroundColor:'#F3F6F3',borderRadius:23,paddingHorizontal:16,color:'#1D2A22'},send:{width:44,height:44,borderRadius:22,backgroundColor:'#138A55',alignItems:'center',justifyContent:'center'}
});