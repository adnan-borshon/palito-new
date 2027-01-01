import { useEffect } from "react";
import { router } from "expo-router";
import { isMobileAuthEnabled } from "@/lib/mobile-session";
import { loadNotifications } from "./load-notifications.native";

export default function NotificationEntry() {
  useEffect(() => {
    if (!isMobileAuthEnabled() ||
      (process.env.EXPO_PUBLIC_PUSH_ENABLED !== "true" && process.env.EXPO_PUBLIC_PUSH_PILOT !== "true")) return;
    let live=true;
    let unsubscribe:(()=>void)|undefined;
    void loadNotifications().then(notifications=>{
      if(!live)return;
      notifications.setNotificationHandler({ handleNotification: async (notification) => {
        const inbox = notification.request.content.data?.route === "inbox";
        return { shouldShowBanner: inbox, shouldShowList: inbox, shouldPlaySound: inbox, shouldSetBadge: false };
      } });
      let lastOpened: string | undefined;
      const open=(response: ReturnType<typeof notifications.getLastNotificationResponse>)=>{
        if(!live||response?.notification.request.content.data?.route!=="inbox")return;
        const id = response.notification.request.identifier;
        if (id && id === lastOpened) return;
        lastOpened = id;
        notifications.clearLastNotificationResponse();
        router.push("/inbox");
      };
      open(notifications.getLastNotificationResponse());
      const listener=notifications.addNotificationResponseReceivedListener(open);
      unsubscribe=()=>{listener.remove();notifications.setNotificationHandler(null);};
    }).catch(()=>{ /* The inbox remains available without a push-capable build. */ });
    return ()=>{live=false;unsubscribe?.();};
  },[]);
  return null;
}
