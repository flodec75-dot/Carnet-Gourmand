import { useEffect, useRef } from "react";
import { Pressable, ScrollView, Text, type ScrollViewInstance } from "react-native";

import { fonts, spacing } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

type Props = { labels: string[]; index: number; onChange: (index: number) => void };

/** Onglets des parties de la recette. La ligne défile pour garder l'onglet ouvert visible. */
export function SectionTabs({ labels, index, onChange }: Props) {
  const styles = useStyles();
  const scroll = useRef<ScrollViewInstance>(null);
  const positions = useRef<number[]>([]);

  useEffect(() => {
    scroll.current?.scrollTo({ x: Math.max(0, (positions.current[index] ?? 0) - spacing.xl), animated: true });
  }, [index]);

  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={styles.row} accessibilityRole="tablist">
      {labels.map((label, i) => {
        const active = i === index;
        return (
          <Pressable
            key={i}
            testID={`recipe-section-tab-${i}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(i)}
            onLayout={(e) => {
              positions.current[i] = e.nativeEvent.layout.x;
            }}
            style={[styles.tab, active && styles.tabActive]}
          >
            <Text style={[styles.text, active && styles.textActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexGrow: 0, marginTop: spacing.xl, borderBottomWidth: 1, borderBottomColor: c.divider },
  tab: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  tabActive: { borderBottomColor: c.brandPrimary },
  text: { fontFamily: fonts.medium, fontSize: 16, color: c.muted },
  textActive: { fontFamily: fonts.bold, color: c.brandPrimary },
}));
