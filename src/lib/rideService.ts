import { supabase } from './supabase';

export type Coordinates = { lat: number; lng: number };
export type RouteInfo = { distanceKm: number; durationMin: number; coordinates: Coordinates[]; estimated?: boolean };
export type RideCategory = 'pop' | 'moto' | 'express';
export type PaymentMethod = 'cash' | 'mcx';
export type RideRequest = {
  origin: Coordinates & { address: string };
  destination: Coordinates & { address: string };
  route: RouteInfo;
  category: RideCategory;
  passengers: number;
  paymentMethod: PaymentMethod;
};

export function calculateFare(distanceKm: number, category: RideCategory, passengers = 1) {
  const extraDistance = Math.max(0, distanceKm - 2.5);
  const extraPassengers = category === 'pop' ? Math.max(0, passengers - 2) * 450 : 0;
  const base = Math.ceil(900 + extraDistance * 190 + extraPassengers);
  return category === 'moto' ? Math.ceil(base * 0.7) : base;
}

export async function calculateRoute(origin: Coordinates, destination: Coordinates): Promise<RouteInfo> {
  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  try {
    const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
    if (!response.ok) throw new Error('Route unavailable');
    const payload = await response.json();
    const route = payload.routes?.[0];
    if (!route) throw new Error('No route');
    return {
      distanceKm: route.distance / 1000,
      durationMin: route.duration / 60,
      coordinates: (route.geometry?.coordinates || []).map(([lng, lat]: number[]) => ({ lat, lng })),
    };
  } catch {
    const rad = (v: number) => v * Math.PI / 180;
    const dLat = rad(destination.lat - origin.lat);
    const dLng = rad(destination.lng - origin.lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(origin.lat)) * Math.cos(rad(destination.lat)) * Math.sin(dLng / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.3;
    return { distanceKm: km, durationMin: km / 25 * 60, coordinates: [origin, destination], estimated: true };
  }
}

export async function createRideRequest(userId: string, request: RideRequest) {
  const fare = calculateFare(request.route.distanceKm, request.category, request.passengers);
  const payload = {
    passenger_id: userId,
    origin_address: request.origin.address,
    origin_lat: request.origin.lat,
    origin_lng: request.origin.lng,
    dest_address: request.destination.address,
    dest_lat: request.destination.lat,
    dest_lng: request.destination.lng,
    distance_km: Number(request.route.distanceKm.toFixed(2)),
    duration_min: Math.round(request.route.durationMin),
    fare_amount: fare,
    estimated_fare: fare,
    payment_method: request.paymentMethod,
    category: request.category,
    passengers: request.category === 'moto' ? 1 : Math.max(1, Math.min(4, request.passengers)),
    status: 'requested',
  };
  const { data, error } = await supabase.from('rides').insert(payload).select('*').single();
  if (error) throw error;
  return data;
}

export async function getActiveRide(userId: string) {
  const { data, error } = await supabase.from('rides').select('*').eq('passenger_id', userId)
    .in('status', ['requested', 'searching', 'accepted', 'arriving', 'arrived', 'in_progress'])
    .order('requested_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export function subscribeToRide(rideId: string, onUpdate: (ride: any) => void) {
  const channel = supabase.channel('mobile-passenger-ride-' + rideId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rides', filter: 'id=eq.' + rideId }, payload => {
      if (payload.new) onUpdate(payload.new);
    }).subscribe();
  const timer = setInterval(async () => {
    const { data, error } = await supabase.from('rides').select('*').eq('id', rideId).maybeSingle();
    if (!error && data) onUpdate(data);
  }, 10000);
  return () => { clearInterval(timer); supabase.removeChannel(channel); };
}

export async function cancelRide(rideId: string, passengerId: string, reason: string) {
  const { data, error } = await supabase.from('rides').update({
    status: 'cancelled',
    cancelled_at: new Date().toISOString(),
    cancellation_reason: reason,
  }).eq('id', rideId).eq('passenger_id', passengerId).is('driver_id', null).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível cancelar. A viagem pode já ter sido atribuída a um motorista.');
}
