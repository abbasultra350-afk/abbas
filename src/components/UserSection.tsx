import React, { useState, useEffect } from "react";
import { collection, onSnapshot, query, where, orderBy, doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db, handleFirestoreError, OperationType, messagingPromise } from "../firebase";
import { NotificationItem } from "../types";
import { Bell, BellRing, Check, CheckCircle2, Info, LogOut, ShieldAlert, Sparkles, AlertCircle } from "lucide-react";
import { getToken } from "firebase/messaging";
import { motion, AnimatePresence } from "motion/react";

interface UserSectionProps {
  user: any;
  onLogout: () => void;
}

export default function UserSection({ user, onLogout }: UserSectionProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>("default");
  const [fcmToken, setFcmToken] = useState<string>("");
  const [fcmLoading, setFcmLoading] = useState(false);
  const [fcmSuccess, setFcmSuccess] = useState(false);
  
  // Local active popup toast
  const [activePopup, setActivePopup] = useState<NotificationItem | null>(null);

  // Synchronize user profile in Firestore
  useEffect(() => {
    if (!user) return;
    const userRef = doc(db, "users", user.uid);
    setDoc(
      userRef,
      {
        displayName: user.displayName || "مستعمل",
        email: user.email,
        photoURL: user.photoURL || "",
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp() // set on first create (merge keeps it)
      },
      { merge: true }
    ).catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    });
  }, [user]);

  // Request Notification permission and load FCM Token
  useEffect(() => {
    if ("Notification" in window) {
      setPermissionStatus(Notification.permission);
    }
  }, []);

  // Fetch notifications targetting "all" or specific to this user in real-time
  useEffect(() => {
    if (!user) return;

    let isInitialLoad = true;
    const loadedNotifIds = new Set<string>();
    
    const publicNotifsMap = new Map<string, NotificationItem>();
    const privateNotifsMap = new Map<string, NotificationItem>();

    const updateNotificationsState = () => {
      const merged = [...publicNotifsMap.values(), ...privateNotifsMap.values()];
      // Sort by createdAt desc in JavaScript to avoid composite index requirements
      merged.sort((a, b) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeB - timeA;
      });
      setNotifications(merged);
    };

    // 1. Query for public notifications (targetType == "all")
    const qPublic = query(
      collection(db, "notifications"),
      where("targetType", "==", "all")
    );

    const unsubscribePublic = onSnapshot(
      qPublic,
      (snapshot) => {
        snapshot.forEach((docSnapshot) => {
          const notifId = docSnapshot.id;
          const data = docSnapshot.data() as Omit<NotificationItem, "id">;
          const item = { id: notifId, ...data } as NotificationItem;
          
          publicNotifsMap.set(notifId, item);

          // Trigger popup for new ones
          if (!isInitialLoad && !loadedNotifIds.has(notifId)) {
            triggerNotificationPopup(item);
          }
          loadedNotifIds.add(notifId);
        });
        
        snapshot.docChanges().forEach((change) => {
          if (change.type === "removed") {
            publicNotifsMap.delete(change.doc.id);
          }
        });

        updateNotificationsState();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "notifications/public");
      }
    );

    // 2. Query for private notifications targeted to this user
    const qPrivate = query(
      collection(db, "notifications"),
      where("targetUserId", "==", user.uid)
    );

    const unsubscribePrivate = onSnapshot(
      qPrivate,
      (snapshot) => {
        snapshot.forEach((docSnapshot) => {
          const notifId = docSnapshot.id;
          const data = docSnapshot.data() as Omit<NotificationItem, "id">;
          const item = { id: notifId, ...data } as NotificationItem;
          
          privateNotifsMap.set(notifId, item);

          // Trigger popup for new ones
          if (!isInitialLoad && !loadedNotifIds.has(notifId)) {
            triggerNotificationPopup(item);
          }
          loadedNotifIds.add(notifId);
        });

        snapshot.docChanges().forEach((change) => {
          if (change.type === "removed") {
            privateNotifsMap.delete(change.doc.id);
          }
        });

        updateNotificationsState();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "notifications/private");
      }
    );

    // Set isInitialLoad to false after a short delay
    const timer = setTimeout(() => {
      isInitialLoad = false;
    }, 1500);

    return () => {
      unsubscribePublic();
      unsubscribePrivate();
      clearTimeout(timer);
    };
  }, [user]);

  // Fetch read status for each notification
  useEffect(() => {
    if (!user || notifications.length === 0) return;

    const activeReadIds = new Set<string>();
    
    // Check read records for each notification in parallel
    const unsubscribes = notifications.map((notif) => {
      const readRef = doc(db, "notifications", notif.id, "reads", user.uid);
      return onSnapshot(readRef, (snap) => {
        if (snap.exists()) {
          setReadIds((prev) => {
            const copy = new Set(prev);
            copy.add(notif.id);
            return copy;
          });
        }
      });
    });

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [user, notifications]);

  // Handle active popup trigger
  const triggerNotificationPopup = (notif: NotificationItem) => {
    // 1. Show in-app visual popup card
    setActivePopup(notif);
    // Auto-dismiss after 6 seconds
    setTimeout(() => {
      setActivePopup(null);
    }, 6000);

    // 2. Play subtle notification sound
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5 note
      gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.15);
    } catch (e) {
      console.log("Audio feedback not allowed by user interaction policy.");
    }

    // 3. Trigger native HTML5 Desktop notification popup (even if browser is minimized)
    if (Notification.permission === "granted") {
      new Notification(notif.title, {
        body: notif.body,
        icon: "/icon.png"
      });
    }
  };

  // Register device for FCM Push tokens
  const setupPushNotifications = async () => {
    if (!("Notification" in window)) {
      alert("عذراً، هذا المتصفح لا يدعم الإشعارات المنبثقة.");
      return;
    }

    setFcmLoading(true);
    try {
      const permission = await Notification.requestPermission();
      setPermissionStatus(permission);

      if (permission === "granted") {
        const messaging = await messagingPromise;
        if (messaging) {
          // Standard VAPID public key
          const token = await getToken(messaging, {
            vapidKey: "BO8nF2NSST3uq2bNliWLZWL-8L61Rb82SdwxaeLBY51I1DFnEOjNO8MRy5op7dSYqPMdXVzUCT6NRSIKAS0ZJPQ"
          });

          if (token) {
            setFcmToken(token);
            // Save FCM token to user subcollection
            const tokenRef = doc(db, "users", user.uid, "tokens", token);
            await setDoc(tokenRef, {
              token,
              updatedAt: serverTimestamp()
            });

            setFcmSuccess(true);
            setTimeout(() => setFcmSuccess(false), 4000);
          } else {
            console.warn("No registration token available. Request permission first.");
          }
        } else {
          console.warn("FCM messaging is not supported in this frame context.");
        }
      }
    } catch (error) {
      console.error("Error setting up FCM background messaging:", error);
    } finally {
      setFcmLoading(false);
    }
  };

  // Automatically register token if permission is already granted
  useEffect(() => {
    if (user && permissionStatus === "granted") {
      setupPushNotifications();
    }
  }, [user, permissionStatus]);

  // Mark notification as read
  const handleMarkAsRead = async (notificationId: string) => {
    try {
      const readRef = doc(db, "notifications", notificationId, "reads", user.uid);
      await setDoc(readRef, {
        readAt: serverTimestamp(),
        userEmail: user.email,
        displayName: user.displayName || "مستخدم"
      });
      
      setReadIds((prev) => {
        const copy = new Set(prev);
        copy.add(notificationId);
        return copy;
      });
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, `notifications/${notificationId}/reads/${user.uid}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans pb-12" dir="rtl">
      
      {/* Active On-Screen Popup (Real-time Toast) */}
      <AnimatePresence>
        {activePopup && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-6 right-6 sm:left-auto sm:w-96 bg-indigo-950 text-white rounded-2xl shadow-2xl border border-indigo-900 p-5 z-50 overflow-hidden"
          >
            {/* Visual background ripple */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-800/20 rounded-full blur-3xl"></div>
            
            <div className="flex items-start gap-3.5 relative">
              <div className="w-10 h-10 bg-indigo-600 rounded-full flex items-center justify-center text-xl flex-shrink-0 animate-bounce">
                🔔
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider mb-0.5">تنبيه فوري عاجل</p>
                <h4 className="text-sm font-bold truncate">{activePopup.title}</h4>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed line-clamp-3">{activePopup.body}</p>
                
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[9px] text-indigo-400">من: {activePopup.sentBy}</span>
                  <button
                    onClick={() => {
                      handleMarkAsRead(activePopup.id);
                      setActivePopup(null);
                    }}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    تأكيد القراءة
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Profile Header */}
      <header className="bg-white border-b border-slate-200 py-4 px-8 sticky top-0 z-10 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-sm">
            A
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-800">نظام التنبيهات الذكي</h1>
            <p className="text-xs text-slate-500 font-medium">لوحة العميل • استلام التنبيهات الفورية</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-left hidden sm:block">
            <p className="text-[10px] text-slate-400 font-medium leading-none">مسجل دخول كـ</p>
            <p className="text-xs font-bold text-slate-700 mt-1">{user.email}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-slate-200 border-2 border-indigo-100 overflow-hidden shadow-sm flex-shrink-0">
            <img
              src={user.photoURL || "https://www.gravatar.com/avatar?d=mp"}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <button
            onClick={onLogout}
            className="p-2 text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 rounded-lg transition-colors border border-slate-100"
            title="تسجيل الخروج"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-6">
        
        {/* Permission Setup Board */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
          <div className="space-y-1 md:max-w-[65%]">
            <span className="bg-indigo-50 text-indigo-700 text-[10px] px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1 mb-2">
              <Sparkles className="w-3 h-3 animate-spin" /> ميزة الإشعارات المنبثقة
            </span>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-2 h-5 bg-indigo-500 rounded-full shrink-0"></span>
              تفعيل الإشعارات الفورية على جهازك
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              قم بالسماح للتطبيق بإرسال الإشعارات إليك. ستتلقى التنبيهات منبثقة على سطح المكتب والهاتف حتى في حال كنت خارج الموقع أو المتصفح مغلقاً تماماً، عبر تقنية الويب فلو اللاسلكية.
            </p>
          </div>

          <div className="flex flex-col items-center gap-2 flex-shrink-0">
            {permissionStatus === "granted" ? (
              <div className="space-y-1.5 text-center">
                <span className="bg-emerald-50 text-emerald-800 text-xs px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 border border-emerald-100">
                  <CheckCircle2 className="w-4 h-4" /> الإشعارات مفعلة بنجاح
                </span>
                <p className="text-[10px] text-slate-400">جاهز لاستلام إشعارات الخلفية</p>
              </div>
            ) : (
              <button
                onClick={setupPushNotifications}
                disabled={fcmLoading}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-3 px-5 rounded-xl shadow-md transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-2"
              >
                <BellRing className="w-4 h-4" />
                {fcmLoading ? "جاري التفعيل..." : "تفعيل الإشعارات الفورية"}
              </button>
            )}

            {fcmSuccess && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-xs text-emerald-600 font-semibold"
              >
                تم ربط وتسجيل جهازك بنجاح!
              </motion.p>
            )}
          </div>
        </div>

        {/* Notifications Feed */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="font-bold text-base text-slate-800 mb-6 flex items-center gap-2">
            <span className="w-2 h-6 bg-indigo-500 rounded-full"></span>
            صندوق الإشعارات الواردة
          </h2>

          <div className="space-y-4">
            {notifications.length === 0 ? (
              <div className="text-center py-16 text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                <div className="text-5xl mb-3">📬</div>
                <p className="text-sm font-bold text-slate-800">صندوق إشعاراتك فارغ الآن.</p>
                <p className="text-xs text-slate-400 mt-1">عند قيام الادمن بإرسال تنبيه لك، سيظهر فوراً هنا.</p>
              </div>
            ) : (
              notifications.map((notif) => {
                const isRead = readIds.has(notif.id);
                return (
                  <div
                    key={notif.id}
                    className={`p-5 rounded-xl border transition-all relative flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isRead 
                        ? "bg-slate-50 border-slate-100 text-slate-500" 
                        : "bg-indigo-50/50 border-indigo-200 shadow-sm"
                    }`}
                  >
                    {/* Unread indicator bullet */}
                    {!isRead && (
                      <div className="absolute top-5 right-2 w-2 h-2 rounded-full bg-indigo-600 animate-pulse"></div>
                    )}

                    <div className="space-y-1.5 flex-1 pr-3">
                      <div className="flex items-center gap-2.5 flex-wrap mb-1">
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                          notif.targetType === "all" ? "bg-indigo-100 text-indigo-700" : "bg-purple-100 text-purple-700"
                        }`}>
                          {notif.targetType === "all" ? "إعلان عام" : "خاص لك"}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {notif.createdAt ? new Date(notif.createdAt.seconds * 1000).toLocaleString("ar-EG") : "قيد الوصول"}
                        </span>
                      </div>
                      
                      <h4 className={`text-sm font-extrabold ${isRead ? "text-slate-700 font-semibold" : "text-slate-900"}`}>
                        {notif.title}
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{notif.body}</p>
                    </div>

                    <div className="flex-shrink-0 self-end md:self-center">
                      {isRead ? (
                        <span className="bg-slate-100 text-slate-500 font-bold text-xs py-2 px-4 rounded-xl inline-flex items-center gap-1">
                          <Check className="w-4 h-4 text-slate-400" />
                          تمت القراءة لدى الادمن
                        </span>
                      ) : (
                        <button
                          onClick={() => handleMarkAsRead(notif.id)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-2 px-4.5 rounded-xl shadow-md shadow-indigo-200/50 transition-all hover:scale-[1.02] active:scale-[0.98]"
                        >
                          تأكيد القراءة
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </main>
    </div>
  );
}
