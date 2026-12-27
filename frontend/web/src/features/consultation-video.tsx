"use client";

import { useEffect, useRef, useState } from "react";
import { ConnectionState, Room, RoomEvent, Track } from "livekit-client";
import type { CareVideoCall } from "@palito/shared/care";
import { Button } from "@/components/ui";

export default function ConsultationVideo({ call, leave }: { call: CareVideoCall; leave: (notice?: string) => void }) {
  const activeRoom = useRef<Room | null>(null);
  const remote = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [connection, setConnection] = useState(ConnectionState.Connecting);
  const [partner, setPartner] = useState(false);
  const [camera, setCamera] = useState(false);
  const [microphone, setMicrophone] = useState(false);
  const [needsAudio, setNeedsAudio] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const room = new Room({ adaptiveStream: true, dynacast: true });
    activeRoom.current = room;
    let mounted = true;
    const remotePanel = remote.current;
    const previewPanel = preview.current;
    function attach(track: Track, local: boolean) {
      const panel = local ? previewPanel : remotePanel;
      if (!panel || (local && track.kind !== Track.Kind.Video)) return;
      const element = track.attach();
      element.className = track.kind === Track.Kind.Video ? "h-full w-full object-cover" : "sr-only";
      if (local) element.muted = true;
      panel.appendChild(element);
    }
    function detach(track: Track) {
      for (const element of track.detach()) element.remove();
    }
    const updatePartner = () => setPartner(room.remoteParticipants.size > 0);
    room.on(RoomEvent.TrackSubscribed, track => attach(track, false))
      .on(RoomEvent.TrackUnsubscribed, detach)
      .on(RoomEvent.LocalTrackPublished, ({ track }) => { if (track) attach(track, true); })
      .on(RoomEvent.LocalTrackUnpublished, ({ track }) => { if (track) detach(track); })
      .on(RoomEvent.ConnectionStateChanged, setConnection)
      .on(RoomEvent.ParticipantConnected, updatePartner)
      .on(RoomEvent.ParticipantDisconnected, updatePartner)
      .on(RoomEvent.AudioPlaybackStatusChanged, playing => setNeedsAudio(!playing))
      .on(RoomEvent.Disconnected, () => { if (mounted) leave("ভিডিও শেষ · The video session ended."); });
    void room.connect(call.serverUrl, call.token).then(() => {
      if (mounted) updatePartner();
    }).catch(() => {
      if (mounted) leave("ভিডিওতে সংযোগ হয়নি · Could not connect to this video session.");
    });
    return () => {
      mounted = false;
      activeRoom.current = null;
      room.removeAllListeners();
      void room.disconnect().catch(() => {});
      remotePanel?.replaceChildren();
      previewPanel?.replaceChildren();
    };
  }, [call, leave]);

  async function toggle(device: "camera" | "microphone") {
    const room = activeRoom.current;
    if (!room) return;
    setPending(true);
    setNotice("");
    try {
      if (device === "camera") {
        await room.localParticipant.setCameraEnabled(!camera);
        setCamera(room.localParticipant.isCameraEnabled);
      } else {
        await room.localParticipant.setMicrophoneEnabled(!microphone);
        setMicrophone(room.localParticipant.isMicrophoneEnabled);
      }
    } catch {
      setNotice("অনুমতি পরীক্ষা করুন · Check your device permissions and try again.");
    } finally {
      setPending(false);
    }
  }

  const connected = connection === ConnectionState.Connected;
  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">ভিডিও পরামর্শ · Video consultation</h1>
      <p role="status">{connected
        ? partner ? "সংযুক্ত · Connected" : "অপেক্ষায় · Waiting for the other participant"
        : "সংযোগ হচ্ছে · Connecting…"}</p>
      {notice && <p role="alert">{notice}</p>}
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-slate-950">
        <div ref={remote} className="absolute inset-0" aria-label="Remote video" />
        <div ref={preview} className="absolute bottom-2 right-2 aspect-video w-1/4 overflow-hidden rounded-lg" aria-label="Your video" />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button disabled={!connected || pending} aria-pressed={microphone} onClick={() => void toggle("microphone")}>
          {microphone ? "মাইক বন্ধ · Turn microphone off" : "মাইক চালু · Turn microphone on"}
        </Button>
        <Button disabled={!connected || pending} aria-pressed={camera} onClick={() => void toggle("camera")}>
          {camera ? "ক্যামেরা বন্ধ · Turn camera off" : "ক্যামেরা চালু · Turn camera on"}
        </Button>
        {needsAudio && <Button onClick={() => void activeRoom.current?.startAudio().catch(() => setNotice("Tap to enable call audio."))}>Enable audio</Button>}
        <Button variant="outline" onClick={() => leave()}>কল ছাড়ুন · Leave call</Button>
      </div>
    </main>
  );
}
