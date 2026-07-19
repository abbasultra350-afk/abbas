import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { initializeApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Enable CORS for Firebase Hosting domains
app.use((req, res, next) => {
  const allowedOrigins = [
    "https://abbas-notifications.web.app",
    "https://abbas-notifications.firebaseapp.com"
  ];
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }
  next();
});

import fs from "fs";

// Initialize Firebase Admin safely if local config file or env variable is provided
let isFirebaseAdminInitialized = false;
let messagingInstance: any = null;

try {
  let serviceAccount: any = null;
  const localServiceAccountPath = path.join(process.cwd(), "firebase-service-account.json");

  if (fs.existsSync(localServiceAccountPath)) {
    console.log("Found local firebase-service-account.json. Initializing Firebase Admin...");
    const fileContent = fs.readFileSync(localServiceAccountPath, "utf8");
    serviceAccount = JSON.parse(fileContent);
  } else {
    const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (serviceAccountEnv) {
      console.log("Initializing Firebase Admin from FIREBASE_SERVICE_ACCOUNT env var...");
      serviceAccount = JSON.parse(serviceAccountEnv);
    }
  }

  if (serviceAccount) {
    const adminApp = initializeApp({
      credential: cert(serviceAccount)
    });
    messagingInstance = getMessaging(adminApp);
    isFirebaseAdminInitialized = true;
    console.log("Firebase Admin SDK successfully initialized.");
  } else {
    console.log("No Firebase Service Account key found (neither local file nor env var). FCM will operate in client-simulation/db-listener mode.");
  }
} catch (error) {
  console.error("Error initializing Firebase Admin SDK:", error);
}

// API Routes
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    firebaseAdminLoaded: isFirebaseAdminInitialized,
    env: process.env.NODE_ENV || "development"
  });
});

// Route to send FCM notifications
app.post("/api/send-fcm", async (req, res, next) => {
  try {
    const { title, body, tokens } = req.body;

    if (!title || !body) {
      res.status(400).json({ error: "Title and body are required." });
      return;
    }

    if (!tokens || !Array.isArray(tokens) || tokens.length === 0) {
      res.json({
        status: "db-only",
        message: "No active FCM tokens registered for target user(s). Notification is saved in Firestore."
      });
      return;
    }

    if (!isFirebaseAdminInitialized || !messagingInstance) {
      res.json({
        status: "db-only",
        message: "Push simulated. Save the FIREBASE_SERVICE_ACCOUNT env variable to enable real FCM dispatching.",
        tokensCount: tokens.length
      });
      return;
    }

    // Prepare FCM messages
    const messages = tokens.map((token: string) => ({
      token,
      notification: {
        title,
        body
      },
      webpush: {
        headers: {
          Urgency: "high"
        },
        notification: {
          icon: "/icon.png",
          badge: "/icon.png",
          click_action: "/"
        }
      }
    }));

    const response = await messagingInstance.sendEach(messages);
    console.log(`FCM Delivery Stats: Success=${response.successCount}, Failure=${response.failureCount}`);

    res.json({
      status: "success",
      successCount: response.successCount,
      failureCount: response.failureCount
    });
  } catch (error) {
    console.error("FCM Send Error:", error);
    res.status(500).json({
      error: "Internal server error during FCM dispatch",
      details: error instanceof Error ? error.message : String(error)
    });
  }
});


// Setup Vite or Serve Static Files
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
