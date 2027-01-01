import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AudioSession, LiveKitRoom, VideoTrack, isTrackReference, registerGlobals,
  useConnectionState, useLocalParticipant, useRemoteParticipants, useTracks,
} from "@livekit/react-native";
import { ConnectionState, Track } from "livekit-client";
import type { CareVideoCall } from "@palito/shared/care";
import { AppText, Badge, Button } from "@/components/ui";
import { colors, radii, spacing } from "@/theme";

registerGlobals();
const roomOptions = { adaptiveStream: { pixelDensity: "screen" as const }, dynacast: true };

function CallControls({ leave }: { leave: () => void }) {
  const state = useConnectionState();
  const peers = useRemoteParticipants();
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  const tracks = useTracks([Track.Source.Camera]).filter(isTrackReference);
  const other = tracks.find(track => !track.participant.isLocal);
  const self = tracks.find(track => track.participant.isLocal);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const connected = state === ConnectionState.Connected;
  async function toggle(device: "camera" | "microphone") {
    setNotice("");
    setBusy(true);
    try {
      if (device === "camera") await localParticipant.setCameraEnabled(!isCameraEnabled);
      else await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      setNotice("অনুমতি পরীক্ষা করুন · Check your device permissions and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Badge tone={connected && peers.length ? "success" : "warning"}>
        {connected
          ? peers.length
            ? "সংযুক্ত · Connected"
            : "অপেক্ষায় · Waiting for the other participant"
          : "সংযোগ হচ্ছে · Connecting…"}
      </Badge>
      <View style={styles.video}>
        {other && <VideoTrack trackRef={other} style={styles.remote} />}
        {self && <VideoTrack trackRef={self} mirror style={styles.preview} />}
      </View>
      {notice ? (
        <AppText accessibilityRole="alert" color="#F5CCD3">
          {notice}
        </AppText>
      ) : null}
      <View style={styles.controls}>
        <Button
          variant={isMicrophoneEnabled ? "primary" : "secondary"}
          icon={isMicrophoneEnabled ? "mic-outline" : "mic-off-outline"}
          disabled={busy || !connected}
          onPress={() => void toggle("microphone")}
          title={
            isMicrophoneEnabled
              ? "মাইক বন্ধ · Turn microphone off"
              : "মাইক চালু · Turn microphone on"
          }
        />
        <Button
          variant={isCameraEnabled ? "primary" : "secondary"}
          icon={isCameraEnabled ? "videocam-outline" : "videocam-off-outline"}
          disabled={busy || !connected}
          onPress={() => void toggle("camera")}
          title={
            isCameraEnabled
              ? "ক্যামেরা বন্ধ · Turn camera off"
              : "ক্যামেরা চালু · Turn camera on"
          }
        />
        <Button
          variant="danger"
          icon="call-outline"
          onPress={leave}
          title="কল ছাড়ুন · Leave call"
        />
      </View>
    </>
  );
}

export default function ConsultationVideo({ call, leave }: { call: CareVideoCall; leave: (notice?: string) => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    const audio = AudioSession.startAudioSession();
    void audio.then(() => {
      if (mounted) setReady(true);
    }, () => {
      if (mounted) leave("অডিও চালু হয়নি · Could not start the call audio session.");
    });
    return () => {
      mounted = false;
      void audio.then(() => AudioSession.stopAudioSession()).catch(() => {});
    };
  }, [leave]);
  return (
    <View style={styles.page}>
      <AppText variant="title" accessibilityRole="header" color={colors.surface}>
        ভিডিও পরামর্শ · Video consultation
      </AppText>
      {ready ? (
        <LiveKitRoom serverUrl={call.serverUrl} token={call.token} connect options={roomOptions}
          onError={() => leave("ভিডিওতে সংযোগ হয়নি · Could not connect to this video session.")}
          onDisconnected={() => leave("ভিডিও শেষ · The video session ended.")}>
          <CallControls leave={() => leave()} />
        </LiveKitRoom>
      ) : (
        <Button variant="secondary" title="Cancel video connection" onPress={() => leave()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0F172A", padding: spacing.md, gap: spacing.md },
  video: { flex: 1, minHeight: 160, backgroundColor: "#020617", overflow: "hidden", borderRadius: radii.lg, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  remote: { flex: 1 },
  preview: { position: "absolute", width: "30%", aspectRatio: 3 / 4, right: spacing.sm, bottom: spacing.sm, borderRadius: radii.sm },
  controls: { gap: spacing.sm },
});
