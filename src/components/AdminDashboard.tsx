import React, { useState, useEffect } from "react";
import { collection, onSnapshot, query, orderBy, addDoc, serverTimestamp, doc, getDocs } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { UserProfile, NotificationItem, ReadReceipt } from "../types";
import { Send, Users, User, Bell, Clock, CheckCircle2, ChevronDown, ChevronUp, AlertCircle, HelpCircle } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? ""
  : "https://abbas-n6ls.onrender.com";

interface AdminDashboardProps {
  adminUser: any;
  onLogout: () => void;
}

export default function AdminDashboard({ adminUser, onLogout }: AdminDashboardProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readReceipts, setReadReceipts] = useState<{ [notificationId: string]: ReadReceipt[] }>({});
  
  // Form states
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetType, setTargetType] = useState<"all" | "specific">("all");
  const [targetUserId, setTargetUserId] = useState("");
  
  // UI states
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fcmStatus, setFcmStatus] = useState<any>({ loaded: false, message: "" });
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showFCMGuide, setShowFCMGuide] = useState(false);

  // Fetch registered users
  useEffect(() => {
    const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const usersList: UserProfile[] = [];
        snapshot.forEach((doc) => {
          usersList.push({ uid: doc.id, ...doc.data() } as UserProfile);
        });
        setUsers(usersList);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "users");
      }
    );

    return () => unsubscribe();
  }, []);

  // Fetch sent notifications
  useEffect(() => {
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const notifList: NotificationItem[] = [];
        snapshot.forEach((doc) => {
          notifList.push({ id: doc.id, ...doc.data() } as NotificationItem);
        });
        setNotifications(notifList);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "notifications");
      }
    );

    return () => unsubscribe();
  }, []);

  // Fetch backend status
  useEffect(() => {
    fetch(`${API_BASE}/api/health`)
      .then((res) => res.json())
      .then((data) => {
        setFcmStatus({ loaded: data.firebaseAdminLoaded, message: data.firebaseAdminLoaded ? "جاهز لإرسال الإشعارات الخلفية" : "يعمل بالوضع المحلي / مستمع قاعدة البيانات" });
      })
      .catch(() => {
        setFcmStatus({ loaded: false, message: "فشل التحقق من حالة خادم الدفع" });
      });
  }, []);

  // Watch reads subcollection for expanded notification
  useEffect(() => {
    if (!expandedNotificationId) return;

    const readsRef = collection(db, "notifications", expandedNotificationId, "reads");
    const unsubscribe = onSnapshot(
      readsRef,
      (snapshot) => {
        const receipts: ReadReceipt[] = [];
        snapshot.forEach((doc) => {
          receipts.push({ userId: doc.id, ...doc.data() } as ReadReceipt);
        });
        setReadReceipts((prev) => ({ ...prev, [expandedNotificationId]: receipts }));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `notifications/${expandedNotificationId}/reads`);
      }
    );

    return () => unsubscribe();
  }, [expandedNotificationId]);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    if (targetType === "specific" && !targetUserId) {
      setErrorMsg("يرجى اختيار مستخدم محدد لإرسال الإشعار إليه.");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      // 1. Add notification to Firestore (Real-time DB)
      const newNotif = {
        title,
        body,
        targetType,
        targetUserId: targetType === "specific" ? targetUserId : null,
        createdAt: serverTimestamp(),
        sentBy: adminUser.email
      };

      const docRef = await addDoc(collection(db, "notifications"), newNotif);

      // 2. Fetch FCM tokens for target users to dispatch background push notifications
      let targetTokens: string[] = [];
      if (targetType === "all") {
        // Fetch all tokens from all users
        for (const u of users) {
          const tokensSnap = await getDocs(collection(db, "users", u.uid, "tokens"));
          tokensSnap.forEach((tDoc) => {
            const data = tDoc.data();
            if (data.token) targetTokens.push(data.token);
          });
        }
      } else if (targetType === "specific") {
        // Fetch tokens for the chosen user
        const tokensSnap = await getDocs(collection(db, "users", targetUserId, "tokens"));
        tokensSnap.forEach((tDoc) => {
          const data = tDoc.data();
          if (data.token) targetTokens.push(data.token);
        });
      }

      // 3. Dispatch to Server FCM Relay API
      const apiResponse = await fetch(`${API_BASE}/api/send-fcm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          tokens: targetTokens
        })
      });

      const apiResult = await apiResponse.json();

      if (apiResult.status === "success") {
        setSuccessMsg(`تم إرسال الإشعار بنجاح! وتم توزيعه لعدد ${apiResult.successCount} أجهزة عبر FCM.`);
      } else {
        setSuccessMsg(`تم إرسال الإشعار في قاعدة البيانات بنجاح! (${apiResult.message})`);
      }

      // Reset form
      setTitle("");
      setBody("");
    } catch (err: any) {
      console.error(err);
      setErrorMsg("حدث خطأ أثناء إرسال الإشعار.");
    } finally {
      setLoading(false);
    }
  };

  const getTargetName = (notif: NotificationItem) => {
    if (notif.targetType === "all") return "جميع المستخدمين";
    const foundUser = users.find((u) => u.uid === notif.targetUserId);
    return foundUser ? foundUser.displayName : "مستخدم محدد";
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans" dir="rtl">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10 px-8 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-sm">
            👑
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-800">نظام التنبيهات الذكي</h1>
            <p className="text-xs text-slate-500 font-medium">لوحة المسؤول • التحكم وتتبع الإشعارات الفورية</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* FCM Status Badge */}
          <div className={`hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold ${
            fcmStatus.loaded 
              ? "bg-green-50 text-green-700 border border-green-200" 
              : "bg-amber-50 text-amber-700 border border-amber-200"
          }`}>
            <span className={`w-2 h-2 rounded-full ${fcmStatus.loaded ? "bg-green-500" : "bg-amber-500 animate-pulse"}`}></span>
            {fcmStatus.message}
          </div>

          <button
            onClick={() => setShowFCMGuide(!showFCMGuide)}
            className="p-2 text-slate-500 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 rounded-lg transition-colors"
            title="شرح إعدادات الإشعارات الخلفية"
          >
            <HelpCircle className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 border-r border-slate-200 pr-4 mr-2">
            <div className="text-left hidden sm:block">
              <p className="text-[10px] text-slate-400 font-medium leading-none">مسجل دخول كـ</p>
              <p className="text-xs font-bold text-slate-700 mt-1">{adminUser.email}</p>
            </div>
            <button
              onClick={onLogout}
              className="bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 px-4 py-2 rounded-lg text-xs font-bold transition-all active:scale-95"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Expanded FCM Integration Guide */}
        <AnimatePresence>
          {showFCMGuide && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:col-span-12 overflow-hidden mb-2"
            >
              <div className="bg-indigo-900 text-white p-6 rounded-2xl shadow-lg border border-indigo-950 relative overflow-hidden shrink-0">
                <div className="absolute top-4 left-4 text-3xl opacity-20">🚀</div>
                <h2 className="text-lg font-bold mb-3 flex items-center gap-2">
                  <span className="w-2 h-5 bg-indigo-400 rounded-full"></span>
                  تحديثات وإعدادات Firebase Cloud Messaging
                </h2>
                <p className="text-indigo-200 text-sm max-w-4xl leading-relaxed mb-4">
                  النظام مربوط الآن بـ Google Firebase لإرسال التنبيهات الفورية حتى في حال إغلاق المتصفح تماماً. لتشغيل الإشعارات الخلفية الحقيقية على جهازك أو هواتف عملائك، تأكد من إعداد رمز حساب الخدمة.
                </p>
                <div className="bg-slate-950/40 p-4 rounded-xl text-xs font-mono text-indigo-200 leading-relaxed mb-3 space-y-1">
                  <div>1. اذهب لكونسول Firebase للمشروع الخاص بك.</div>
                  <div>2. ادخل إلى (إعدادات المشروع Project Settings) ثم علامة التبويب (حسابات الخدمة Service Accounts).</div>
                  <div>3. انقر على زر (إنشاء مفتاح خاص جديد Generate New Private Key).</div>
                  <div>4. انسخ محتوى ملف الـ JSON المُنزل كاملاً، ثم أضفه كمتغير بيئة باسم <strong className="text-green-400">FIREBASE_SERVICE_ACCOUNT</strong>.</div>
                </div>
                <p className="text-[10px] text-indigo-300">
                  * الإشعارات داخل التطبيق (Real-time in-app Notifications) تعمل بشكل مثالي ومباشر الآن عبر Firestore فوراً عند التشغيل!
                </p>
                <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-indigo-500/20 rounded-full blur-3xl"></div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Column Left: Send Notification & User List (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Create Notification Form */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-base text-slate-800 mb-4 flex items-center gap-2">
              <span className="w-2 h-6 bg-amber-500 rounded-full"></span>
              إرسال تنبيه جديد
            </h2>

            {successMsg && (
              <div className="mb-4 p-3 bg-emerald-50 border-r-4 border-emerald-500 text-emerald-800 text-xs rounded-lg font-medium">
                {successMsg}
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3 bg-rose-50 border-r-4 border-rose-500 text-rose-800 text-xs rounded-lg flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4" />
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSendNotification} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">عنوان الإشعار</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="أدخل العنوان هنا..."
                  maxLength={100}
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">محتوى الرسالة</label>
                <textarea
                  required
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="اكتب تفاصيل التنبيه الفوري..."
                  maxLength={1000}
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none transition-all"
                ></textarea>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">الجمهور المستهدف</label>
                <div className="flex gap-4 p-2 bg-slate-50 rounded-lg border border-slate-100">
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="targetType"
                      checked={targetType === "all"}
                      onChange={() => {
                        setTargetType("all");
                        setTargetUserId("");
                      }}
                      className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    جميع المسجلين
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="targetType"
                      checked={targetType === "specific"}
                      onChange={() => setTargetType("specific")}
                      className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    مستخدم محدد
                  </label>
                </div>

                {targetType === "specific" && (
                  <div className="pt-2">
                    <select
                      required
                      value={targetUserId}
                      onChange={(e) => setTargetUserId(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="">اختر مستخدماً من القائمة...</option>
                      {users.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-indigo-600 text-white font-bold py-3 rounded-lg hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-200 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {loading ? "جاري الإرسال والربط..." : "إرسال التنبيه للجميع الآن (FCM Push)"}
              </button>
            </form>
          </div>

          {/* Registered Users Section */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm flex flex-col overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="font-bold text-base text-slate-800 flex items-center gap-2">
                <span className="w-2 h-6 bg-indigo-500 rounded-full"></span>
                إدارة المستخدمين المسجلين
              </h2>
              <span className="bg-indigo-100 text-indigo-700 text-[11px] font-bold px-3 py-1 rounded-full">
                {users.length} مستخدم نشط
              </span>
            </div>

            <div className="max-h-[350px] overflow-y-auto divide-y divide-slate-100">
              {users.length === 0 ? (
                <p className="text-slate-400 text-xs text-center py-8">لا يوجد مستخدمون مسجلون بعد.</p>
              ) : (
                users.map((u) => (
                  <div
                    key={u.uid}
                    className="flex items-center justify-between p-4 bg-white hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={u.photoURL || "https://www.gravatar.com/avatar?d=mp"}
                        alt={u.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border-2 border-indigo-50"
                      />
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 leading-tight">{u.displayName}</h4>
                        <p className="text-[10px] text-slate-400 mt-0.5">{u.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[9px] font-bold">
                        متصل الآن
                      </span>
                      <p className="text-[9px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {u.createdAt ? new Date(u.createdAt.seconds * 1000).toLocaleDateString("ar-EG") : "قيد التسجيل"}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Column Right: Sent Notifications Feed (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-base text-slate-800 mb-5 flex items-center gap-2">
              <span className="w-2 h-6 bg-indigo-500 rounded-full"></span>
              أرشيف الإشعارات وتتبع القراءة الفورية
            </h2>

            <div className="space-y-4">
              {notifications.length === 0 ? (
                <div className="text-center py-16 text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  <div className="text-4xl mb-3">📭</div>
                  <p className="text-xs font-medium">لم يتم إرسال أي إشعار حتى الآن.</p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const isExpanded = expandedNotificationId === notif.id;
                  const receipts = readReceipts[notif.id] || [];
                  
                  return (
                    <div
                      key={notif.id}
                      className="border border-slate-200 rounded-xl bg-white overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                    >
                      {/* Notification Header Card */}
                      <div
                        onClick={() => setExpandedNotificationId(isExpanded ? null : notif.id)}
                        className="p-4 flex items-center justify-between hover:bg-slate-50/50 cursor-pointer select-none"
                      >
                        <div className="space-y-1.5 max-w-[85%]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                              notif.targetType === "all" ? "bg-indigo-50 text-indigo-700" : "bg-purple-50 text-purple-700"
                            }`}>
                              {getTargetName(notif)}
                            </span>
                            <span className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                              <Clock className="w-3.5 h-3.5" />
                              {notif.createdAt ? new Date(notif.createdAt.seconds * 1000).toLocaleString("ar-EG") : "قيد المعالجة"}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900">{notif.title}</h4>
                          <p className="text-xs text-slate-500 leading-relaxed truncate">{notif.body}</p>
                        </div>
                        <div>
                          {isExpanded ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
                        </div>
                      </div>

                      {/* Expandable Read Receipt Area */}
                      <AnimatePresence>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0 }}
                            animate={{ height: "auto" }}
                            exit={{ height: 0 }}
                            className="overflow-hidden bg-slate-50 border-t border-slate-150"
                          >
                            <div className="p-4 space-y-3">
                              <h5 className="text-xs font-bold text-slate-700 flex items-center gap-2.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                تقرير قراءة الإشعار ({receipts.length} مستخدمين قرأوه)
                              </h5>

                              <div className="space-y-2.5">
                                {receipts.length === 0 ? (
                                  <p className="text-[11px] text-slate-400 bg-white p-3 rounded-lg border border-slate-200">
                                    لم يقم أي مستخدم بالنقر على "تمت القراءة" حتى الآن لهذا الإشعار.
                                  </p>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {receipts.map((rcpt) => (
                                      <div
                                        key={rcpt.userId}
                                        className="flex items-center justify-between p-2.5 bg-white rounded-lg border border-slate-200 text-[11px]"
                                      >
                                        <div className="space-y-0.5">
                                          <p className="font-semibold text-slate-800">{rcpt.displayName}</p>
                                          <p className="text-[10px] text-slate-400">{rcpt.userEmail}</p>
                                        </div>
                                        <div className="text-[9px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                                          <span>مقروء</span>
                                          <span>{rcpt.readAt ? new Date(rcpt.readAt.seconds * 1000).toLocaleTimeString("ar-EG", { hour: '2-digit', minute: '2-digit' }) : ""}</span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
