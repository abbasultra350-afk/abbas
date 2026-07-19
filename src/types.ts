export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  targetType: "all" | "specific";
  targetUserId?: string;
  createdAt: any;
  sentBy: string;
  // Locally injected read status or other UI properties
  isReadByMe?: boolean;
}

export interface ReadReceipt {
  userId: string;
  userEmail: string;
  displayName: string;
  readAt: any;
}
