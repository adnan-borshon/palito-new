import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Switch, Text, View, StyleSheet } from "react-native";
import * as Speech from "expo-speech";
import { useAudioPlayer } from "expo-audio";
import {
  ExpoSpeechRecognitionModule as microphone,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import {
  dictatedNumber,
  narrate,
  parseVoiceCommand,
} from "@palito/shared/bangla-voice";
import type { SpokenView } from "@palito/shared/bangla-voice";
import type { CareWorkspace } from "@palito/shared/care";

type Props = {
  workspace?: CareWorkspace;
  view: SpokenView;
  operations: boolean;
};
type Dictation = { label: string; numeric: boolean; onText: (value: string) => void };
let current: symbol | null = null;

function useListen(onText: (text: string) => void) {
  const owner = useRef(Symbol());
  const [status, setStatus] = useState("");
  useEffect(() => {
    const id = owner.current;
    return () => {
      if (current === id) {
        current = null;
        microphone.abort();
      }
    };
  }, []);
  useSpeechRecognitionEvent("result", (event) => {
    if (current !== owner.current || !event.isFinal) return;
    const transcript = event.results[0]?.transcript?.trim();
    if (transcript) {
      setStatus(transcript);
      onText(transcript);
    }
  });
  useSpeechRecognitionEvent("end", () => {
    if (current === owner.current) {
      current = null;
      setStatus((old) => (old === "বলুন…" ? "আবার চেষ্টা করুন" : old));
    }
  });
  useSpeechRecognitionEvent("error", () => {
    if (current === owner.current)
      setStatus("শোনা যায়নি। বাংলা ভাষা ও অনুমতি যাচাই করুন।");
  });
  async function begin(online: boolean) {
    if (current) return;
    current = owner.current;
    try {
      await Speech.stop();
      const permission = await microphone.requestPermissionsAsync();
      if (current !== owner.current) return;
      if (!permission.granted) {
        current = null;
        setStatus("মাইক্রোফোনের অনুমতি প্রয়োজন");
        return;
      }
      setStatus("বলুন…");
      microphone.start({
        lang: "bn-BD",
        requiresOnDeviceRecognition: !online,
        interimResults: false,
        continuous: false,
      });
    } catch {
      current = null;
      setStatus("কথা শনাক্ত করা যায়নি। হাতে লিখুন।");
    }
  }
  function listen() {
    if (current === owner.current) {
      microphone.stop();
      return;
    }
    Alert.alert(
      "বাংলায় বলুন",
      "অনলাইন বেছে নিলে আপনার কথা ফোনের ভাষা সেবায় পাঠানো হতে পারে।",
      [
        { text: "বাতিল", style: "cancel" },
        { text: "এই ফোনে", onPress: () => void begin(false) },
        { text: "অনলাইনে রাজি", onPress: () => void begin(true) },
      ],
    );
  }
  return { status, listen };
}

export function DictationButton({ label, numeric, onText }: Dictation) {
  const [error, setError] = useState("");
  const { listen, status } = useListen((text) => {
    const value = numeric ? dictatedNumber(text) : text;
    if (value) {
      onText(value);
      setError("যাচাই করুন");
    } else setError("সংখ্যাটি আবার বলুন।");
  });
  return (
    <View>
      <Button title="বলুন" accessibilityLabel={`বলুন — ${label}`} onPress={listen} />
      {!!status && (
        <Text accessibilityLiveRegion="polite">
          {status} {error}
        </Text>
      )}
    </View>
  );
}

let playId = 0;
function stop() {
  playId++;
  void Speech.stop();
}
export default function VoicePanel({ view, workspace, operations }: Props) {
  const help = useAudioPlayer(require("../../../assets/voice/help.wav"));
  const missing = useAudioPlayer(require("../../../assets/voice/no-voice.wav"));
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");
  const [auto, setAuto] = useState(false);
  const text = narrate(view);
  const [requested, requestRead] = useState<SpokenView["cards"]>();
  const play = useCallback(
    async (copy: string, speed: number) => {
      const id = ++playId;
      const fail = () => {
        if (id === playId)
          setMessage("বাংলা কণ্ঠ চালু হয়নি। ফোনের ভাষা সেটিংস যাচাই করুন।");
      };
      try {
        await Speech.stop();
        const voices = (await Speech.getAvailableVoicesAsync()).filter((v) =>
          /^bn\b/i.test(v.language),
        );
        if (id !== playId) return;
        const voice = voices.find((v) => v.language === "bn-BD") ?? voices[0];
        if (!voice) {
          fail();
          await missing.seekTo(0);
          if (id === playId) missing.play();
          return;
        }
        const parts = copy.match(/[\s\S]{1,190}(?:\s|$)|[\s\S]{1,190}/g) ?? [];
        setMessage("");
        function next() {
          if (id !== playId || !parts.length) return;
          Speech.speak(parts.shift()!, {
            voice: voice!.identifier,
            language: voice!.language,
            rate: speed,
            onDone: next,
            onError: fail,
          });
        }
        next();
      } catch {
        fail();
      }
    },
    [missing],
  );
  useEffect(() => {
    const timer = auto
      ? setTimeout(() => void play(text, rate), 300)
      : undefined;
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [text, rate, auto, play]);
  const lastRead = useRef<SpokenView["cards"] | undefined>(undefined);
  useEffect(() => {
    if (
      requested &&
      requested === view.cards &&
      lastRead.current !== requested &&
      !view.busy &&
      !view.form
    ) {
      const timer = setTimeout(() => {
        lastRead.current = requested;
        if (!auto) void play(text, rate);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [requested, view.cards, view.form, view.busy, auto, text, rate, play]);
  const { listen, status } = useListen((transcript) => {
    const command = parseVoiceCommand(transcript);
    if (command === "stop") {
      stop();
      setAuto(false);
    } else if (command === "read") void play(text, rate);
    else if (command && !view.form && !operations)
      void workspace?.spokenNavigation(command).then(() => {
        if (
          command === "inbox" &&
          workspace.view.cards !== view.cards &&
          !workspace.view.notice
        )
          requestRead(workspace.view.cards);
      });
    else setMessage("বলুন, আমার গরুগুলো দেখাও");
  });
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>বাংলা সহায়তা</Text>
      <View style={styles.row}>
        <Button
          title="সহায়তা"
          onPress={() => {
            stop();
            void help.seekTo(0).then(() => help.play());
          }}
        />
        <Button
          title="শুনুন / আবার শুনুন"
          onPress={() => void play(text, rate)}
        />
        <Button
          title="থামুন"
          onPress={() => {
            stop();
            help.pause();
            missing.pause();
            setAuto(false);
          }}
        />
        {!operations && !view.form && (
          <Button disabled={view.busy} title="নির্দেশ বলুন" onPress={listen} />
        )}
      </View>
      <View style={styles.row}>
        <Text>নিজে পড়ুন</Text>
        <Switch
          accessibilityLabel="নিজে পড়ুন"
          value={auto}
          onValueChange={setAuto}
        />
        <Button
          title={"গতি ×" + rate}
          onPress={() => setRate(rate === 1 ? 1.25 : rate === 1.25 ? 0.75 : 1)}
        />
      </View>
      <Text accessibilityLiveRegion="polite">
        {status} {message}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  panel: { backgroundColor: "#e4f5e9", padding: 12, borderRadius: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: "700", color: "#164833" },
});
