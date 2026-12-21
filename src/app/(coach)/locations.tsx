import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, Modal, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter } from 'expo-router';
import { safeGoBack } from '@/utils/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { getMapHtml } from '@/utils/mapHtml';
import { extractBaseLocation, formatCoords } from '@/utils/baseLocationHelpers';

interface LocationItem {
  _id: string;
  id?: string;
  name: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  radius?: number;
  status?: string;
}

export default function LocationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLocationId, setSelectedLocationId, user } = useAuthStore();

  const [screenMode, setScreenMode] = useState<'list' | 'add' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);
  const [tempMapData, setTempMapData] = useState<any>(null);
  const [mapInitCoords, setMapInitCoords] = useState<{lat: number, lng: number} | null>(null);
  const [isChangingBaseLocation, setIsChangingBaseLocation] = useState(false);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState('50');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const { data: profileData } = useQuery({
    queryKey: ['coachProfile'],
    queryFn: async () => {
      try {
        const res = await api.get('/coaches/my/profile');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    }
  });

  const fallbackCity = profileData?.city || profileData?.address?.city || profileData?.location || user?.location || 'Hyderabad, Telangana';

  const { data: baseLocationData, refetch: refetchBase } = useQuery({
    queryKey: ['coachBaseLocation'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/base');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    }
  });

  const { data: baseChangesData, refetch: refetchBaseChanges } = useQuery({
    queryKey: ['coachBaseChanges'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/base-changes');
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    }
  });

  const requestBaseChangeMutation = useMutation({
    mutationFn: async ({ lat, lng, address, city }: { lat: number; lng: number; address?: string; city?: string }) => {
      const payload: any = { lat, lng };
      if (address) payload.address = address;
      if (city) payload.city = city;
      try {
        const res = await api.post('/coach-app/v2/base-changes', payload);
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 400 || err?.response?.status === 422) {
          const fallbackRes = await api.post('/coach-app/v2/base-changes', { lat, lng });
          return fallbackRes.data;
        }
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachBaseLocation'] });
      queryClient.invalidateQueries({ queryKey: ['coachBaseChanges'] });
      Alert.alert('Request Submitted', 'Your base location change request has been submitted to admin for review. Your current approved base remains active during review.');
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to submit base change request');
    }
  });

  const { data: locationsResponse, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['coachLocations'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/locations');
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 404) {
          return { data: [] };
        }
        throw err;
      }
    }
  });

  const locations: LocationItem[] = locationsResponse?.data || [];

  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      try {
        const res = await api.post('/coach-app/locations', payload);
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 404 && payload?.latitude && payload?.longitude) {
          const baseRes = await api.post('/coach-app/v2/base-changes', {
            lat: Number(payload.latitude),
            lng: Number(payload.longitude),
          });
          return baseRes.data;
        }
        throw err;
      }
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['coachLocations'] });
      const newLocId = data?.data?._id || data?.data?.id || data?._id || data?.id;
      if (!selectedLocationId && newLocId) {
        setSelectedLocationId(newLocId);
      }
      setSubmitError(null);
      closeForm();
      Alert.alert('Success', 'Coaching location created successfully!');
    },
    onError: (err: any) => {
      setSubmitError(err.response?.data?.message || err.message || 'Failed to create location');
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: any }) => {
      const res = await api.put(`/coach-app/locations/${id}`, payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachLocations'] });
      setSubmitError(null);
      closeForm();
      Alert.alert('Success', 'Coaching location updated successfully!');
    },
    onError: (err: any) => {
      setSubmitError(err.response?.data?.message || err.message || 'Failed to update location');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/coach-app/locations/${id}`);
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['coachLocations'] });
      if (selectedLocationId === id) {
        setSelectedLocationId(null);
      }
      setListError(null);
      Alert.alert('Success', 'Location deactivated successfully.');
    },
    onError: (err: any) => {
      setListError(err.response?.data?.message || err.message || 'Failed to deactivate location');
    }
  });

  const openAddScreen = () => {
    resetFields();
    setScreenMode('add');
  };

  const openEditScreen = (loc: LocationItem) => {
    resetFields();
    setEditingId(loc._id || loc.id || null);
    setName(loc.name);
    setAddress(loc.address);
    setCity(loc.city);
    setLatitude(loc.latitude?.toString() || '0');
    setLongitude(loc.longitude?.toString() || '0');
    setRadius(loc.radius?.toString() || '50');
    setScreenMode('edit');
  };

  const closeForm = () => {
    setScreenMode('list');
    resetFields();
  };

  const resetFields = () => {
    setName('');
    setAddress('');
    setCity('');
    setLatitude('');
    setLongitude('');
    setRadius('50');
    setErrors({});
    setTempMapData(null);
    setSubmitError(null);
    setListError(null);
    setMapInitCoords(null);
    setEditingId(null);
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!name.trim()) newErrors.name = 'Location name is required';
    if (!address.trim()) newErrors.address = 'Address is required';
    if (!city.trim()) newErrors.city = 'City is required';
    
    if (latitude.trim() && isNaN(Number(latitude))) newErrors.latitude = 'Latitude must be a number';
    if (longitude.trim() && isNaN(Number(longitude))) newErrors.longitude = 'Longitude must be a number';
    if (radius.trim() && isNaN(Number(radius))) newErrors.radius = 'Radius must be a number';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    const payload = {
      name: name.trim(),
      address: address.trim(),
      city: city.trim(),
      latitude: parseFloat(latitude) || 0,
      longitude: parseFloat(longitude) || 0,
      radius: parseFloat(radius) || 50,
      status: 'active'
    };

    if (screenMode === 'edit' && editingId) {
      updateMutation.mutate({ id: editingId, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleDelete = (id: string) => {
    Alert.alert(
      'Deactivate Location',
      'Deactivating this location will cancel future availability slots booked here. Are you sure you want to deactivate it?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Deactivate', 
          style: 'destructive',
          onPress: () => deleteMutation.mutate(id)
        }
      ]
    );
  };

  const handleSelectLocation = (id: string) => {
    setSelectedLocationId(id);
    Alert.alert('Live Location Updated', 'Your active coaching location has been set!');
  };

  const openMapPicker = async (customLat?: number, customLng?: number) => {
    let initialLat = customLat ?? (parseFloat(latitude) || 0);
    let initialLng = customLng ?? (parseFloat(longitude) || 0);

    if (!initialLat || !initialLng || initialLat === 0) {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (loc?.coords?.latitude && loc?.coords?.longitude) {
            initialLat = loc.coords.latitude;
            initialLng = loc.coords.longitude;
          }
        }
      } catch (err) {
        console.log('Could not get GPS location for map:', err);
      }
    }

    if (!initialLat || initialLat === 0) {
      initialLat = 17.3850;
      initialLng = 78.4867;
    }

    setMapInitCoords({
      lat: initialLat,
      lng: initialLng
    });
    setMapModalVisible(true);
  };

  const handleMapMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data && data.latitude) {
        setTempMapData(data);
      }
    } catch (e) {
      console.error('Failed to parse map data:', e);
    }
  };

  const confirmMapSelection = () => {
    const picked = tempMapData || (mapInitCoords ? {
      latitude: mapInitCoords.lat,
      longitude: mapInitCoords.lng,
      name: '',
      city: fallbackCity || '',
      address: fallbackCity || '',
    } : null);
    if (picked) {
      if (isChangingBaseLocation) {
        const lat = parseFloat(String(picked.latitude));
        const lng = parseFloat(String(picked.longitude));
        if (!isNaN(lat) && !isNaN(lng)) {
          requestBaseChangeMutation.mutate({ 
            lat, 
            lng,
            address: picked.address || picked.name || '',
            city: picked.city || ''
          });
        }
        setIsChangingBaseLocation(false);
      } else {
        setName(picked.name || '');
        setCity(picked.city || '');
        setAddress(picked.address || '');
        setLatitude(picked.latitude?.toString() || '0');
        setLongitude(picked.longitude?.toString() || '0');
      }
      setMapModalVisible(false);
      setTempMapData(null);
    }
  };

  if (screenMode === 'list') {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
        <View className="px-4 py-4 flex-row items-center bg-white border-b border-gray-100 shadow-sm z-10">
          <TouchableOpacity onPress={() => safeGoBack('/(coach)/(coach-tabs)/coach-dashboard')} className="p-2 -ml-2 mr-4">
            <Ionicons name="arrow-back" size={24} color="#0F2C59" />
          </TouchableOpacity>
          <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
            Coaching Locations
          </Typography>
        </View>

        <ScrollView 
          showsVerticalScrollIndicator={false} 
          className="flex-1 px-4 pt-4"
          contentContainerStyle={{ paddingBottom: 100 }}
        >
          {listError && (
            <View className="mb-5 bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-start shadow-sm">
              <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
              <View className="flex-1">
                <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                  Deactivation Failed
                </Typography>
                <Typography variant="caption" className="font-outfit text-red-600 mt-0.5">
                  {listError}
                </Typography>
              </View>
              <TouchableOpacity onPress={() => setListError(null)} className="p-1 -mr-1 -mt-1">
                <Ionicons name="close" size={16} color="#EF4444" />
              </TouchableOpacity>
            </View>
          )}

          {/* Registered Base Location (Section 4) */}
          {(() => {
            const approvedBase = extractBaseLocation(baseLocationData, fallbackCity);
            const approvedCoords = formatCoords(approvedBase.lat, approvedBase.lng);
            const changesList = Array.isArray(baseChangesData) ? baseChangesData : (baseChangesData?.data || []);
            const pendingChange = changesList.find((c: any) => (c?.status || c?.decision || '').toString().toUpperCase() === 'PENDING');

            return (
              <View className="bg-white rounded-2xl p-4 mb-5 border border-gray-100 shadow-sm">
                <View className="flex-row items-center justify-between mb-2">
                  <View className="flex-row items-center flex-1 mr-2">
                    <View className="w-8 h-8 rounded-full bg-blue-50 items-center justify-center mr-2.5">
                      <Ionicons name="navigate" size={16} color="#3B82F6" />
                    </View>
                    <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-[#0F2C59]">
                      Registered Base Location
                    </Typography>
                  </View>
                  <View className="px-2.5 py-0.5 rounded-full bg-green-50 border border-green-200">
                    <Typography variant="caption" weight="bold" className="text-emerald-700 text-[10px]">
                      {baseLocationData?.status || 'APPROVED'}
                    </Typography>
                  </View>
                </View>

                <View className="mb-3">
                  <Typography variant="body2" weight="bold" className="font-outfit-bold text-[#0F2C59] text-sm">
                    {approvedBase.displayName}
                  </Typography>
                  {approvedCoords ? (
                    <Typography variant="caption" color="muted" className="font-outfit text-gray-500 mt-0.5">
                      Coordinates: {approvedCoords}
                    </Typography>
                  ) : null}
                </View>

                {pendingChange ? (() => {
                  const pendingBase = extractBaseLocation(pendingChange, fallbackCity);
                  const pendingCoords = formatCoords(pendingBase.lat, pendingBase.lng);
                  return (
                    <View className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-3">
                      <Typography variant="caption" weight="bold" className="text-amber-800 font-outfit-bold">
                        Base Change Request Pending Review
                      </Typography>
                      <Typography variant="caption" className="text-amber-900 font-outfit-medium mt-1">
                        {pendingBase.displayName}
                      </Typography>
                      {pendingCoords ? (
                        <Typography variant="caption" className="text-amber-700 font-outfit text-[11px] mt-0.5">
                          Coordinates: {pendingCoords}
                        </Typography>
                      ) : null}
                      <Typography variant="caption" className="text-amber-600 font-outfit text-[11px] mt-1">
                        Your current approved base remains active during admin review.
                      </Typography>
                    </View>
                  );
                })() : null}

                <TouchableOpacity
                  onPress={() => {
                    setIsChangingBaseLocation(true);
                    openMapPicker(approvedBase.lat || 17.43, approvedBase.lng || 78.45);
                  }}
                  activeOpacity={0.8}
                  className="py-2.5 px-4 bg-[#0F2C59] rounded-xl flex-row items-center justify-center"
                >
                  <Ionicons name="location-outline" size={16} color="#FFFFFF" className="mr-1.5" />
                  <Typography variant="caption" weight="bold" className="text-white font-outfit-bold">
                    Request Base Location Change
                  </Typography>
                </TouchableOpacity>
              </View>
            );
          })()}

          <View className="bg-orange-50 border border-orange-100 rounded-2xl p-4 mb-5 flex-row">
            <Ionicons name="information-circle" size={20} color="#FF5100" className="mr-3 mt-0.5" />
            <Typography variant="body2" color="text" className="flex-1 leading-5 font-outfit-medium">
              Tap a location below to set it as your active <Typography variant="body2" color="primary" weight="bold">Live Location</Typography>. Your current live location displays on your dashboard.
            </Typography>
          </View>

          {isLoading ? (
            <View className="py-20 items-center justify-center">
              <ActivityIndicator size="large" color="#FF5100" />
            </View>
          ) : locations.length === 0 ? (
            <View className="items-center justify-center py-16 px-6 bg-white rounded-2xl border border-gray-100 shadow-sm">
              <View className="w-16 h-16 bg-gray-50 rounded-full items-center justify-center mb-4">
                <Ionicons name="location-outline" size={32} color="#9CA3AF" />
              </View>
              <Typography variant="subtitle1" color="secondary" weight="semibold" className="mb-1 font-outfit-semibold">
                No Locations Added
              </Typography>
              <Typography variant="body2" color="muted" align="center" className="mb-6">
                Add the fields, courts, or stadiums where you actively coach so clients can book you there.
              </Typography>
              <Button title="Add Location" onPress={openAddScreen} variant="primary" size="sm" fullWidth={false} className="px-6" />
            </View>
          ) : (
            locations.map((loc) => {
              const isSelected = selectedLocationId === loc._id || selectedLocationId === loc.id;
              return (
                <TouchableOpacity
                  key={loc._id || loc.id}
                  onPress={() => handleSelectLocation(loc._id || loc.id || '')}
                  activeOpacity={0.8}
                  className={`bg-white rounded-2xl p-4 mb-4 shadow-sm border-2 flex-row items-center justify-between ${
                    isSelected ? 'border-primary' : 'border-transparent'
                  }`}
                >
                  <View className="flex-row items-center flex-1 mr-4">
                    <View className="mr-3">
                      <Ionicons 
                        name={isSelected ? "checkbox-sharp" : "square-outline"} 
                        size={24} 
                        color={isSelected ? "#FF5100" : "#9CA3AF"} 
                      />
                    </View>

                    <View className="flex-1">
                      <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mb-1">
                        {loc.name}
                      </Typography>
                      <Typography variant="body2" color="text" className="font-outfit mb-0.5">
                        {loc.address}
                      </Typography>
                      <Typography variant="caption" color="muted" className="font-outfit">
                        {loc.city}{formatCoords(loc.latitude, loc.longitude) ? ` (${formatCoords(loc.latitude, loc.longitude)})` : ''}
                      </Typography>
                    </View>
                  </View>

                  <View className="flex-row items-center gap-1">
                    <TouchableOpacity 
                      onPress={() => openEditScreen(loc)}
                      className="p-2 bg-gray-50 rounded-full"
                    >
                      <Ionicons name="create-outline" size={18} color="#0F2C59" />
                    </TouchableOpacity>
                    <TouchableOpacity 
                      onPress={() => handleDelete(loc._id || loc.id || '')}
                      className="p-2 bg-red-50 rounded-full ml-1"
                    >
                      <Ionicons name="trash-outline" size={18} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>

        {locations.length > 0 && (
          <View className="absolute left-4 right-4 z-10 shadow-md" style={{ bottom: Math.max(insets.bottom + 16, 24) }}>
            <Button 
              title="Add New Location" 
              onPress={openAddScreen} 
              leftIcon={<Ionicons name="add" size={20} color="white" />}
            />
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <View className="px-4 py-4 flex-row items-center justify-between border-b border-gray-100 shadow-sm z-10 bg-white">
        <View className="flex-row items-center">
          <TouchableOpacity onPress={closeForm} className="p-2 -ml-2 mr-4">
            <Ionicons name="arrow-back" size={24} color="#0F2C59" />
          </TouchableOpacity>
          <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
            {screenMode === 'edit' ? 'Edit Location' : 'Add Location'}
          </Typography>
        </View>
        <TouchableOpacity 
          onPress={closeForm} 
          className="p-1.5 bg-gray-100 rounded-full active:opacity-75"
        >
          <Ionicons name="close" size={20} color="#0F2C59" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 bg-white"
      >
        <ScrollView 
          showsVerticalScrollIndicator={false} 
          keyboardShouldPersistTaps="handled"
          className="flex-1 px-5 pt-6"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 80, 100) }}
        >
          {submitError && (
            <View className="mb-5 bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-start shadow-sm animate-fade-in">
              <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
              <View className="flex-1">
                <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                  Save Failed
                </Typography>
                <Typography variant="caption" className="font-outfit text-red-600 mt-0.5">
                  {submitError}
                </Typography>
              </View>
              <TouchableOpacity onPress={() => setSubmitError(null)} className="p-1 -mr-1 -mt-1">
                <Ionicons name="close" size={16} color="#EF4444" />
              </TouchableOpacity>
            </View>
          )}

          <View className="bg-blue-50 border border-blue-100 rounded-2xl p-4 mb-6 flex-row">
            <Ionicons name="map" size={20} color="#3B82F6" className="mr-3 mt-0.5" />
            <Typography variant="body2" color="text" className="flex-1 leading-5 font-outfit-medium">
              We recommend using <Typography variant="body2" color="primary" weight="bold">Pin Location on Map</Typography> first. Selecting your stadium or field on the map will automatically geocode and fill in the fields below.
            </Typography>
          </View>

          <View className="mb-6">
            <Button 
              title="Pin Location on Map" 
              variant="outline" 
              size="md"
              leftIcon={<Ionicons name="map-outline" size={18} color="#FF5100" />}
              onPress={() => openMapPicker()}
            />
          </View>

          <TextInput
            label="Location Name (e.g. Eldorado Court)"
            placeholder="Enter location name (auto-filled from map)"
            value={name}
            onChangeText={setName}
            error={errors.name}
          />

          <TextInput
            label="Address (e.g. 101 Stadium Road)"
            placeholder="Enter street address (auto-filled from map)"
            value={address}
            onChangeText={setAddress}
            error={errors.address}
          />

          <TextInput
            label="City"
            placeholder="Enter city (auto-filled from map)"
            value={city}
            onChangeText={setCity}
            error={errors.city}
          />

          <View className="flex-row gap-3">
            <View className="flex-1">
              <TextInput
                label="Latitude"
                placeholder="0.0"
                keyboardType="numeric"
                value={latitude}
                onChangeText={setLatitude}
                error={errors.latitude}
                editable={false}
                className="opacity-70"
                  />
                </View>
            <View className="flex-1">
              <TextInput
                label="Longitude"
                placeholder="0.0"
                keyboardType="numeric"
                value={longitude}
                onChangeText={setLongitude}
                error={errors.longitude}
                editable={false}
                className="opacity-70"
              />
            </View>
          </View>

          {screenMode === 'edit' && (
            <TextInput
              label="Radius (Meters)"
              placeholder="50"
              keyboardType="numeric"
              value={radius}
              onChangeText={setRadius}
              error={errors.radius}
            />
          )}

          <View className="mt-8">
            <Button 
              title={screenMode === 'edit' ? 'Save Changes' : 'Create Location'} 
              onPress={handleSubmit} 
              isLoading={createMutation.isPending || updateMutation.isPending}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        animationType="slide"
        visible={mapModalVisible}
        onRequestClose={() => {
          setMapModalVisible(false);
          setIsChangingBaseLocation(false);
        }}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top', 'bottom']}>
          <View className="px-4 py-4 flex-row items-center justify-between border-b border-gray-100 shadow-sm z-10 bg-white">
            <TouchableOpacity 
              onPress={() => {
                setMapModalVisible(false);
                setIsChangingBaseLocation(false);
              }} 
              className="p-2 -ml-2 mr-4"
            >
              <Ionicons name="arrow-back" size={24} color="#0F2C59" />
            </TouchableOpacity>
            <Typography variant="subtitle1" color="secondary" weight="bold" className="flex-1 font-outfit-bold">
              Pin Venue on Map
            </Typography>
          </View>

          <View style={{ flex: 1, position: 'relative' }}>
            {mapInitCoords && (
              <WebView
                key={`map_${mapInitCoords.lat}_${mapInitCoords.lng}`}
                source={{ 
                  html: getMapHtml(mapInitCoords.lat, mapInitCoords.lng),
                  baseUrl: 'https://arenova.app'
                }}
                style={{ flex: 1, backgroundColor: '#F3F4F6' }}
                containerStyle={{ flex: 1 }}
                onMessage={handleMapMessage}
                geolocationEnabled={true}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                originWhitelist={['*']}
                mixedContentMode="always"
                allowFileAccess={true}
                allowUniversalAccessFromFileURLs={true}
                startInLoadingState={true}
                renderLoading={() => (
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F4F6' }}>
                    <ActivityIndicator size="large" color="#FF5100" />
                    <Typography variant="caption" className="font-outfit text-gray-500 mt-2">
                      Loading Map...
                    </Typography>
                  </View>
                )}
                onError={(e) => console.warn('Map WebView error:', e.nativeEvent)}
                onHttpError={(e) => console.warn('Map WebView HTTP error:', e.nativeEvent)}
              />
            )}

            <View className="absolute left-4 right-4 bg-white rounded-2xl p-4 shadow-lg border border-gray-100 z-20" style={{ bottom: Math.max(insets.bottom + 16, 24) }}>
              <View className="flex-row items-start mb-4">
                <Ionicons name="location-sharp" size={20} color="#FF5100" className="mr-2 mt-0.5" />
                <View className="flex-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mb-1">
                    {tempMapData && tempMapData.address !== 'Fetching address details...' ? tempMapData.name : 'Selected Location'}
                  </Typography>
                  <Typography variant="caption" color="text" className="font-outfit text-gray-500 leading-4" numberOfLines={2}>
                    {tempMapData?.address || "Tap map or search to select venue..."}
                  </Typography>
                </View>
              </View>

              <Button 
                title="Confirm Venue Selection" 
                onPress={confirmMapSelection} 
                disabled={!tempMapData || tempMapData.address === 'Fetching address details...'}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
