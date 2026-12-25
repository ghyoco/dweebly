import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  KleeOne_400Regular,
  KleeOne_600SemiBold,
  useFonts,
} from '@expo-google-fonts/klee-one';
import { BookOpen, Home, Layers, PenTool, Settings } from 'lucide-react-native';
import { AppProvider, useApp } from '../src/state/AppContext';

function TabsShell(): React.JSX.Element {
  const { palette, ready } = useApp();
  const insets = useSafeAreaInsets();

  if (!ready) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.bg }]}>
        <ActivityIndicator size="large" color={palette.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.inkMuted,
          tabBarStyle: {
            backgroundColor: palette.surface,
            borderTopColor: palette.border,
            borderTopWidth: 1,
            height: 64 + insets.bottom,
            paddingBottom: Math.max(8, insets.bottom),
            paddingTop: 6,
          },
          tabBarIconStyle: {
            height: 22,
            width: 22,
            flexGrow: 0,
          },
          tabBarItemStyle: {
            paddingVertical: 0,
            justifyContent: 'center',
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
            lineHeight: 14,
            marginTop: 2,
          },
          sceneStyle: {
            backgroundColor: palette.bg,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Today',
            tabBarIcon: ({ color }) => <Home size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="words"
          options={{
            title: 'Words',
            tabBarIcon: ({ color }) => <BookOpen size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="write"
          options={{
            title: 'Write',
            tabBarIcon: ({ color }) => <PenTool size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: 'Library',
            tabBarIcon: ({ color }) => <Layers size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarIcon: ({ color }) => <Settings size={20} color={color} />,
          }}
        />
      </Tabs>
    </>
  );
}

export default function RootLayout(): React.JSX.Element {
  const [fontsLoaded] = useFonts({
    KleeOne_400Regular,
    KleeOne_600SemiBold,
  });

  if (!fontsLoaded) {
    return (
      <View style={[styles.loading, { backgroundColor: '#F7F4EC' }]}>
        <ActivityIndicator size="large" color="#C83E2B" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppProvider>
        <TabsShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
