// Firebase Messaging Service Worker
importScripts("https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js");

// Initialize Firebase compat SDK inside Service Worker
firebase.initializeApp({
  apiKey: "AIzaSyAhd27Fv3AjmoaNMsno3IOmhx_ZGKKlmxM",
  authDomain: "abbas-notifications.firebaseapp.com",
  projectId: "abbas-notifications",
  storageBucket: "abbas-notifications.firebasestorage.app",
  messagingSenderId: "787767394762",
  appId: "1:787767394762:web:f6d6d5fc637648bb7bcf33"
});

const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log("[firebase-messaging-sw.js] Received background message: ", payload);

  const notificationTitle = payload.notification?.title || "تنبيه جديد";
  const notificationOptions = {
    body: payload.notification?.body || "لديك إشعار جديد في تطبيق عباس للأشعارات.",
    icon: "/icon.png",
    badge: "/icon.png",
    data: payload.data
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
