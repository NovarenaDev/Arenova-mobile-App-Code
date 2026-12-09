import React from 'react';
import { View, TouchableOpacity, Text, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface GlassTabBarProps {
  state: any;
  descriptors: Record<string, any>;
  navigation?: any;
  emitter?: any;
  navigateToTab?: (routeKey: string) => void;
  insets?: any;
}

export function GlassTabBar({ state, descriptors, navigation, emitter, navigateToTab }: GlassTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 12) : Math.max(insets.bottom, 10);

  return (
    <View
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.95)',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: 'rgba(226, 232, 240, 0.95)',
        paddingTop: 8,
        paddingBottom: bottomPad,
        paddingHorizontal: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        shadowColor: '#0B1E3D',
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
        elevation: 12,
      }}
    >
      {state.routes.map((route: any, index: number) => {
        const { options } = descriptors[route.key];
        if ((options as any).href === null) return null;

        const isFocused = state.index === index;
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;

        const onPress = () => {
          if (emitter && navigateToTab) {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          } else if (navigation) {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          }
        };

        const onLongPress = () => {
          if (emitter) {
            emitter.emit({ type: 'tabLongPress', target: route.key });
          } else if (navigation) {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          }
        };

        const iconColor = isFocused ? '#FF5100' : '#64748B';

        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={options.tabBarAccessibilityLabel}
            onPress={onPress}
            onLongPress={onLongPress}
            activeOpacity={0.75}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 2,
              minWidth: 0,
            }}
          >
            <View
              style={{
                paddingHorizontal: 14,
                paddingVertical: 5,
                borderRadius: 16,
                backgroundColor: isFocused ? 'rgba(255, 81, 0, 0.12)' : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 3,
              }}
            >
              {options.tabBarIcon
                ? options.tabBarIcon({
                    focused: isFocused,
                    color: iconColor,
                    size: 20,
                  })
                : null}
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              allowFontScaling={false}
              style={{
                fontSize: 10.5,
                fontWeight: isFocused ? '700' : '500',
                color: iconColor,
                textAlign: 'center',
                letterSpacing: -0.1,
              }}
            >
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
