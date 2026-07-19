import React, { useState } from "react";
import { signInWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import { LogIn, Key, Mail, ShieldAlert } from "lucide-react";
import { motion } from "motion/react";

interface LoginScreenProps {
  onLoginSuccess: (user: any) => void;
}

export default function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await signInWithPopup(auth, googleProvider);
      onLoginSuccess(result.user);
    } catch (err: any) {
      console.error(err);
      setError("فشل تسجيل الدخول عبر جوجل. يرجى المحاولة مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      if (result.user.email !== "abbasultra350@gmail.com") {
        setError("هذا الحساب ليس لديه صلاحيات المسؤول.");
        await auth.signOut();
        return;
      }
      onLoginSuccess(result.user);
    } catch (err: any) {
      console.error(err);
      setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4" dir="rtl">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
      >
        {/* Banner with application details */}
        <div className="bg-indigo-900 p-8 text-center relative overflow-hidden shrink-0">
          <div className="absolute inset-0 bg-grid-pattern opacity-10"></div>
          <motion.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 100 }}
            className="w-16 h-16 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center mx-auto mb-4 border border-white/20"
          >
            <span className="text-3xl">🔔</span>
          </motion.div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">نظام التنبيهات الذكي</h1>
          <p className="text-indigo-200 text-sm mt-1">إرسال وتلقي التنبيهات الفورية الفعّالة</p>
          <div className="absolute -right-10 -bottom-10 w-32 h-32 bg-indigo-500/20 rounded-full blur-2xl"></div>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-slate-150">
          <button
            onClick={() => {
              setIsAdminMode(false);
              setError("");
            }}
            className={`flex-1 py-4 text-center font-bold text-sm transition-colors relative ${
              !isAdminMode ? "text-indigo-600" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              {!isAdminMode && <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>}
              حساب مستخدم
            </span>
            {!isAdminMode && (
              <motion.div
                layoutId="activeTabBorder"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-600"
              />
            )}
          </button>
          <button
            onClick={() => {
              setIsAdminMode(true);
              setError("");
            }}
            className={`flex-1 py-4 text-center font-bold text-sm transition-colors relative ${
              isAdminMode ? "text-indigo-600" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              {isAdminMode && <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>}
              لوحة المسؤول (الادمن)
            </span>
            {isAdminMode && (
              <motion.div
                layoutId="activeTabBorder"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-600"
              />
            )}
          </button>
        </div>

        {/* Form Body */}
        <div className="p-8">
          {error && (
            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className="mb-6 p-4 bg-rose-50 border-r-4 border-rose-500 text-rose-700 text-sm flex items-start gap-2 rounded-lg font-medium"
            >
              <ShieldAlert className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </motion.div>
          )}

          {!isAdminMode ? (
            <div className="space-y-6">
              <p className="text-slate-600 text-center text-sm leading-relaxed">
                سجل دخولك الآن لتلقي الإشعارات الهامة من لوحة التحكم والتنبيهات المنبثقة فور إرسالها على جهازك.
              </p>
              <button
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-250 py-3.5 px-4 rounded-xl font-bold shadow-sm transition-all hover:border-slate-350 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <img
                  src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                  alt="Google Logo"
                  className="w-5 h-5"
                />
                {loading ? "جاري الاتصال..." : "تسجيل الدخول عبر Google"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-5">
              <div className="space-y-1">
                <label className="block text-slate-700 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  البريد الإلكتروني للمسؤول
                </label>
                <div className="relative">
                  <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="abbasultra350@gmail.com"
                    className="w-full pr-11 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-slate-700 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  كلمة المرور
                </label>
                <div className="relative">
                  <Key className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pr-11 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-indigo-600 text-white font-bold py-3.5 rounded-lg hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-200 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <LogIn className="w-5 h-5" />
                {loading ? "جاري تسجيل الدخول..." : "دخول المسؤول الآن"}
              </button>

              <div className="mt-4 p-3 bg-slate-50 border border-slate-100 rounded-lg text-xs text-slate-500 leading-relaxed text-center font-medium">
                ملاحظة: حساب المسؤول تم إعداده مسبقاً وتأمينه في قاعدة البيانات.
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
