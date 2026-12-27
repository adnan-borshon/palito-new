import { useEffect } from "react";
import { router } from "expo-router";

export default function NotificationEntry() {
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== "true" ||
      (process.env.EXPO_PUBLIC_PUSH_ENABLED !== "true" && process.env.EXPO_PUBLIC_PUSH_PILOT !== "true")) return;
    let live=true;
    let unsubscribe:(()=>void)|undefined;
    void import("expo-notifications").then(notifications=>{
      if(!live)return;
      notifications.setNotificationHandler({ handleNotification: async (notification) => {
        const inbox = notification.request.content.data?.route === "inbox";
        return { shouldShowBanner: inbox, shouldShowList: inbox, shouldPlaySound: inbox, shouldSetBadge: false };
      } });
      const open=(response: ReturnType<typeof notifications.getLastNotificationResponse>)=>{
        if(!live||response?.notification.request.content.data?.route!=="inbox")return;
        notifications.clearLastNotificationResponse();
        router.push({pathname:"/care",params:{inbox:response.notification.request.identifier}});
      };
      open(notifications.getLastNotificationResponse());
      const listener=notifications.addNotificationResponseReceivedListener(open);
      unsubscribe=()=>{listener.remove();notifications.setNotificationHandler(null);};
    }).catch(()=>{ /* The inbox remains available without a push-capable build. */ });
    return ()=>{live=false;unsubscribe?.();};
  },[]);
  return null;
}
