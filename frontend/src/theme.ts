// Design tokens for this app: a light and a dark theme.
//
// The keys match the "color" block of /app/design_guidelines.json. Fill the
// values from that file (or from the user's brand colors). Keep every key; do
// not add a second theme or colors file; do not write color literals in
// components.
//
// How the names work: a plain key is a background, and its `on` partner is the
// text or icon color that sits on top of it. Always use them as a pair.
//   <View style={{ backgroundColor: colors.brandPrimary }}>
//     <Text style={{ color: colors.onBrandPrimary }}>Continue</Text>
//   </View>
//
// Styling a screen or component: build the sheet with makeStyles so colors
// and layout live together and follow the active scheme:
//   const useStyles = makeStyles((colors) => ({
//     card: { backgroundColor: colors.surfaceSecondary, padding: 16 },
//     title: { color: colors.onSurfaceSecondary, fontSize: 16 },
//   }));
//   function Screen() {
//     const styles = useStyles();
//     return <View style={styles.card}><Text style={styles.title}>Hi</Text></View>;
//   }
// For color props that are not styles (icon color, placeholderTextColor,
// ActivityIndicator) read useTheme().colors inside the component.
// Never call StyleSheet.create with color values at module level; it cannot
// follow the scheme.
//
// The person picks the theme on the profile screen (src/preferences.ts).
// Feel free to add as many new colors as you need to support the design guidelines.

import { useMemo } from "react";
import { StyleSheet, useColorScheme } from "react-native";

import { usePreferences } from "@/src/preferences";

export type ColorScheme = "light" | "dark";

const light = {
  // ---------------------------------------------------------------------------
  // Surfaces: backgrounds, from the screen down to small fills.
  // Each `on` key is the text and icon color for that background.
  // ---------------------------------------------------------------------------
  surface: "#FAFAF8", // primary canvas, most of every screen
  onSurface: "#1C1B1A", // text and icons on the canvas
  surfaceSecondary: "#FFFFFF", // cards, sheets, list rows
  onSurfaceSecondary: "#1C1B1A", // text and icons on cards, sheets, rows
  surfaceTertiary: "#F0EFEA", // input backgrounds, chips, deepest nesting
  onSurfaceTertiary: "#1C1B1A", // text on inputs and chips; also muted text
  surfaceInverse: "#1C1B1A", // tooltips, snackbars, anything popping against the theme
  onSurfaceInverse: "#FAFAF8", // text and icons on the inverse surface
  overlay: "#1C1B1A", // dark veil over photos, the same in both themes
  onOverlay: "#FAFAF8", // text and icons on that veil
  muted: "#858482", // subdued text on surface: captions, timestamps, placeholders

  // ---------------------------------------------------------------------------
  // Brand: the identity color and the fills built from it.
  // Neutral by default; replace with the design guidelines values.
  // ---------------------------------------------------------------------------
  brand: "#D46B53", // base hue, anchor only; Primary, Secondary, Tertiary are weights of it
  onBrand: "#FFFFFF", // text and icons placed directly on brand
  brandPrimary: "#D46B53", // primary CTA, active tab indicator, selected states
  onBrandPrimary: "#FFFFFF", // text and icons on brandPrimary
  brandSecondary: "#E28C78", // secondary CTA, less prominent accents
  onBrandSecondary: "#FFFFFF", // text and icons on brandSecondary
  brandTertiary: "#F4E4E1", // chips, tags, badges, subtle brand moments
  onBrandTertiary: "#D46B53", // text and icons on brandTertiary

  // ---------------------------------------------------------------------------
  // Status: semantic only, never decorative. Fill for badges, banners and
  // toasts; the `on` key is text on that fill. The plain key is also safe as
  // text on `surface`.
  // ---------------------------------------------------------------------------
  success: "#4A775C",
  onSuccess: "#FFFFFF",
  warning: "#D99A45",
  onWarning: "#FFFFFF",
  error: "#B04F4F",
  onError: "#FFFFFF",
  info: "#736F68",
  onInfo: "#FFFFFF",

  // ---------------------------------------------------------------------------
  // Lines
  // ---------------------------------------------------------------------------
  border: "#E8E7E3", // hairline outline, 0.5pt or 1pt max: inputs, cards
  borderStrong: "#D0CFCA", // focus rings, selected outlines, 1.5pt max
  divider: "#E8E7E3", // subtle list separators
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  surface: "#151413",
  onSurface: "#F3F1EC",
  surfaceSecondary: "#201E1D",
  onSurfaceSecondary: "#F3F1EC",
  surfaceTertiary: "#2B2927",
  onSurfaceTertiary: "#F3F1EC",
  surfaceInverse: "#F3F1EC",
  onSurfaceInverse: "#1C1B1A",
  overlay: light.overlay,
  onOverlay: light.onOverlay,
  muted: "#A3A09A",
  brand: "#D46B53",
  onBrand: "#FFFFFF",
  brandPrimary: "#D46B53",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#E28C78",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#3D2822",
  onBrandTertiary: "#F0A08E",
  success: "#7DB492",
  onSuccess: "#151413",
  warning: "#D99A45",
  onWarning: "#151413",
  error: "#D96868",
  onError: "#FFFFFF",
  info: "#A3A09A",
  onInfo: "#151413",
  border: "#383532",
  borderStrong: "#4E4A46",
  divider: "#2E2B29",
};

const themes: Record<ColorScheme, ThemeColors> = { light, dark };

/** Thème choisi dans le profil. Suit aussi la langue : tous les écrans se redessinent quand elle change (src/i18n). */
export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const { theme } = usePreferences();
  const scheme: ColorScheme = theme === "auto" ? (system === "dark" ? "dark" : "light") : theme;
  return { scheme, colors: themes[scheme] };
}

// Themed StyleSheet: returns a hook that builds the sheet from the active
// scheme's colors and memoizes it until the scheme changes.
export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}


