import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { Tabs, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { KleeOne_600SemiBold } from '@expo-google-fonts/klee-one/600SemiBold';
import { ShipporiMincho_700Bold } from '@expo-google-fonts/shippori-mincho/700Bold';
import { ZenKakuGothicNew_500Medium } from '@expo-google-fonts/zen-kaku-gothic-new/500Medium';
import { ZenKakuGothicNew_700Bold } from '@expo-google-fonts/zen-kaku-gothic-new/700Bold';
import { BottomBar, NAV_WIDTH, TopBar } from '../src/components/Navigation';
import { Panorama } from '../src/components/Scenery';
import { ShinkaiSeal } from '../src/components/ShinkaiMotifs';
import { AppProvider, useApp } from '../src/state/AppContext';
import { KATAWARE_DARK, TENKI_LIGHT, type ThemePalette } from '../src/theme/tokens';

const ROUTE_TITLES: Record<string, string> = {
  index: 'Daily — Japun',
  'daily-session': 'Daily session — Japun',
  practice: 'Practice — Japun',
  progress: 'Progress — Japun',
  kana: 'Kana practice — Japun',
  'kana-table': 'Kana tables — Japun',
  extra: 'Story quiz — Japun',
  words: 'Words — Japun',
  write: 'Write — Japun',
  unlimited: 'Unlimited writing — Japun',
  library: 'Library — Japun',
  settings: 'Settings — Japun',
};

function pathnameToRouteName(pathname: string): string {
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  if (!clean || clean === 'index') return 'index';
  return clean.split('/')[0] ?? 'index';
}

function syncInertHiddenScenes(root: HTMLElement): void {
  const nodes = root.querySelectorAll<HTMLElement>('[aria-hidden="true"], [data-shinkai-inert="true"]');
  nodes.forEach((el) => {
    const hidden = el.getAttribute('aria-hidden') === 'true';
    if (hidden) {
      if (!el.inert) el.inert = true;
      el.setAttribute('data-shinkai-inert', 'true');
      const active = document.activeElement;
      if (active instanceof HTMLElement && el.contains(active)) active.blur();
    } else if (el.hasAttribute('data-shinkai-inert')) {
      el.inert = false;
      el.removeAttribute('data-shinkai-inert');
    }
  });
}

function useWebRouteAccessibility(routeName: string): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = ROUTE_TITLES[routeName] ?? 'Japun — Japanese Reading & Writing';
  }, [routeName]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.getElementById('root') ?? document.body;
    if (!root) return;
    syncInertHiddenScenes(root);
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => syncInertHiddenScenes(root));
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['aria-hidden'],
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [routeName]);
}

function FontSplashScreen({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <View style={[styles.loading, { backgroundColor: palette.bg }]}>
      <ActivityIndicator size="large" color={palette.primary} />
    </View>
  );
}

function LoadingScreen({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <View style={[styles.loading, { backgroundColor: palette.bg }]}>
      <ShinkaiSeal char="書" palette={palette} size={52} />
      <ActivityIndicator size="small" color={palette.primary} />
    </View>
  );
}

function TabsShell(): React.JSX.Element {
  const { palette, ready } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const active = pathnameToRouteName(usePathname());
  useWebRouteAccessibility(active);
  if (!ready) return <LoadingScreen palette={palette} />;
  const mobile = width < NAV_WIDTH;
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <StatusBar style={active === 'index' || !mobile || palette.mode === 'dark' ? 'light' : 'dark'} />
      {active !== 'index' && <View style={{ paddingTop: insets.top, overflow: 'hidden' }}>
        {!mobile && <><Panorama /><TopBar current={active} /></>}
      </View>}
      <Tabs tabBar={() => null} screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: {
          backgroundColor: palette.bg,
          display: Platform.OS === 'web' && route.name !== active ? 'none' : 'flex',
        },
      })} />
      {mobile && <BottomBar current={active} bottom={insets.bottom} />}
    </View>
  );
}

export default function RootLayout(): React.JSX.Element {
  const systemScheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts({
    ShipporiMincho_700Bold,
    ZenKakuGothicNew_500Medium,
    ZenKakuGothicNew_700Bold,
    KleeOne_600SemiBold,
  });

  if (!fontsLoaded && !fontError) {
    const splashPalette = systemScheme === 'dark' ? KATAWARE_DARK : TENKI_LIGHT;
    return <FontSplashScreen palette={splashPalette} />;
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
    gap: 16,
  },
});
