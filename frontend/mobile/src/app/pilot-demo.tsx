import { useState } from "react";
import { Button, Text, ScrollView, View, StyleSheet } from "react-native";
import { Link } from "expo-router";
import { pilotStories, sampleView } from "@palito/shared/pilot-sample";
import Voice from "../features/care/sample-voice";

export default function Sample() {
  const [index, select] = useState(0);
  const [after, change] = useState(false);
  const story = pilotStories[index];
  const view = sampleView(index, after);
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Link href="/demo">← নমুনা কর্মক্ষেত্র · Demo</Link>
      <Text accessibilityRole="header" style={styles.title}>
        নমুনা খামার · Sample farm
      </Text>
      <Text>কাল্পনিক তথ্য। কোনো লেনদেন বা সতর্কতা পাঠানো হয় না।</Text>
      {pilotStories.map((s, i) => (
        <Button
          key={s.en}
          color={index === i ? "#115943" : "#337767"}
          title={s.title + " · " + s.en}
          onPress={() => {
            select(i);
            change(false);
          }}
        />
      ))}
      <View style={styles.card}>
        <Text style={styles.title}>{story.name}</Text>
        {view.cards[0].lines.map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        <Button
          title={after ? "আগের অবস্থায় ফিরুন" : story.next}
          onPress={() => change(!after)}
        />
      </View>
      <Voice view={view} />
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  body: { padding: 24, paddingTop: 52, gap: 12, backgroundColor: "#edf8f0" },
  title: { fontSize: 22, fontWeight: "700", color: "#145734" },
  card: { padding: 18, gap: 12, backgroundColor: "white", borderRadius: 16 },
});
