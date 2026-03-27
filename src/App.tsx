import React, { useState, useEffect, useRef } from 'react';
import { 
  MessageSquare, 
  Sparkles, 
  User, 
  Send, 
  Image as ImageIcon, 
  Mic, 
  Search, 
  Plus, 
  ChevronLeft, 
  LogOut, 
  Bot,
  Loader2,
  Volume2,
  BrainCircuit,
  Settings,
  MoreVertical,
  Phone,
  Video as VideoIcon,
  X,
  Forward,
  Lock,
  UserX,
  ShieldAlert,
  Trash2,
  Trash
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  updateProfile as updateProfileAuth,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  serverTimestamp, 
  doc, 
  setDoc, 
  getDocs,
  limit,
  Timestamp,
  getDocFromServer,
  deleteField
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { 
  generateImage, 
  generateVideo, 
  textToSpeech, 
  chatWithGemini 
} from './services/geminiService';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

import { VideoCall } from './components/VideoCall';
import * as Crypto from './lib/crypto';

// --- Types ---

interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  status?: string;
  lastSeen?: any;
  isOnline?: boolean;
  publicKey?: string;
  blockedUsers?: string[];
}

interface Chat {
  id: string;
  type: 'one-on-one' | 'group';
  participants: string[];
  name?: string;
  lastMessage?: string;
  lastMessageTimestamp?: any;
  participantProfiles?: UserProfile[];
  creatorUid?: string;
  admins?: string[];
  groupKeys?: Record<string, string>; // userId -> wrapped symmetric key
}

interface Message {
  id: string;
  chatId: string;
  senderUid: string;
  text: string;
  timestamp: any;
  type: 'text' | 'image' | 'video' | 'audio';
  mediaUrl?: string;
  reactions?: Record<string, string[]>;
  edited?: boolean;
  forwarded?: boolean;
  isGenerating?: boolean;
  isEncrypted?: boolean;
  iv?: string;
  wrappedKey?: string; // For one-on-one: symmetric key wrapped with recipient's public key
  deletedFor?: string[]; // Array of UIDs who deleted this message for themselves
  isDeleted?: boolean; // True if deleted for everyone
}

// --- Components ---

const Button = ({ children, onClick, className, disabled, variant = 'primary' }: any) => {
  const variants: any = {
    primary: 'bg-emerald-500 text-white hover:bg-emerald-600',
    secondary: 'bg-gray-100 text-gray-700 hover:bg-gray-200',
    ghost: 'bg-transparent text-gray-500 hover:bg-gray-100',
    danger: 'bg-red-500 text-white hover:bg-red-600',
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'px-4 py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
};

const Input = ({ value, onChange, placeholder, className, onKeyPress }: any) => (
  <input
    type="text"
    value={value}
    onChange={onChange}
    onKeyPress={onKeyPress}
    placeholder={placeholder}
    className={cn(
      'w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all',
      className
    )}
  />
);

const Avatar = ({ src, name, size = 'md', isOnline }: any) => {
  const sizes: any = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-24 h-24 text-2xl',
  };

  return (
    <div className="relative inline-block">
      <div className={cn('rounded-full overflow-hidden bg-emerald-100 flex items-center justify-center font-bold text-emerald-700 border-2 border-white shadow-sm', sizes[size])}>
        {src ? (
          <img src={src} alt={name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span>{name?.charAt(0).toUpperCase()}</span>
        )}
      </div>
      {isOnline !== undefined && (
        <div className={cn(
          "absolute bottom-0 right-0 rounded-full border-2 border-white",
          size === 'sm' ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5',
          isOnline ? "bg-emerald-500" : "bg-gray-300"
        )} />
      )}
    </div>
  );
};

const LiveVoice = ({ onClose }: { onClose: () => void }) => {
  const [isConnecting, setIsConnecting] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sessionRef = useRef<any>(null);

  useEffect(() => {
    const startLive = async () => {
      try {
        const { connectLive } = await import('./services/geminiService');
        
        audioContextRef.current = new AudioContext({ sampleRate: 16000 });
        
        sessionRef.current = await connectLive({
          onopen: () => {
            setIsConnecting(false);
            // Start microphone capture
            navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
              const source = audioContextRef.current!.createMediaStreamSource(stream);
              const processor = audioContextRef.current!.createScriptProcessor(4096, 1, 1);
              
              processor.onaudioprocess = (e) => {
                const inputData = e.inputBuffer.getChannelData(0);
                const pcmData = new Int16Array(inputData.length);
                for (let i = 0; i < inputData.length; i++) {
                  pcmData[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
                }
                const base64Data = btoa(String.fromCharCode(...new Uint8Array(pcmData.buffer)));
                sessionRef.current.sendRealtimeInput({
                  audio: { data: base64Data, mimeType: 'audio/pcm;rate=16000' }
                });
              };
              
              source.connect(processor);
              processor.connect(audioContextRef.current!.destination);
            });
          },
          onmessage: async (message: any) => {
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              setIsSpeaking(true);
              const binary = atob(base64Audio);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
              const pcmData = new Int16Array(bytes.buffer);
              const floatData = new Float32Array(pcmData.length);
              for (let i = 0; i < pcmData.length; i++) floatData[i] = pcmData[i] / 0x7FFF;
              
              const buffer = audioContextRef.current!.createBuffer(1, floatData.length, 16000);
              buffer.getChannelData(0).set(floatData);
              const source = audioContextRef.current!.createBufferSource();
              source.buffer = buffer;
              source.connect(audioContextRef.current!.destination);
              source.onended = () => setIsSpeaking(false);
              source.start();
            }
          },
          onerror: (err: any) => setError(err.message),
          onclose: () => onClose(),
        });
      } catch (err: any) {
        setError(err.message);
      }
    };

    startLive();

    return () => {
      sessionRef.current?.close();
      audioContextRef.current?.close();
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-emerald-900/90 backdrop-blur-xl z-[100] flex flex-col items-center justify-center p-8 text-center">
      <div className="relative">
        <div className={cn(
          "w-32 h-32 rounded-full bg-emerald-500 flex items-center justify-center shadow-2xl transition-all duration-500",
          isSpeaking ? "scale-125 ring-8 ring-emerald-400/50" : "scale-100"
        )}>
          <Mic className="w-12 h-12 text-white" />
        </div>
        {isSpeaking && (
          <div className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-20" />
        )}
      </div>
      
      <h2 className="text-2xl font-bold text-white mt-12 mb-2">
        {isConnecting ? "Connecting..." : isSpeaking ? "Gemini is speaking" : "Listening..."}
      </h2>
      <p className="text-emerald-200 mb-12 max-w-xs">
        {error || "Have a real-time conversation with Gemini. Speak naturally."}
      </p>
      
      <Button onClick={onClose} variant="ghost" className="text-white hover:bg-white/10 px-8 py-3 rounded-2xl border border-white/20">
        End Conversation
      </Button>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'chats' | 'ai' | 'profile'>('chats');
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const activeChatRef = useRef<Chat | null>(null);
  
  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<UserProfile[]>([]);
  const [showLiveVoice, setShowLiveVoice] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [statusInput, setStatusInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [photoURLInput, setPhotoURLInput] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [isEditingGroupName, setIsEditingGroupName] = useState(false);
  const [newGroupNameInput, setNewGroupNameInput] = useState('');
  const [showChatPlusMenu, setShowChatPlusMenu] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [reactionPicker, setReactionPicker] = useState<string | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');
  const [showFullEmojiPicker, setShowFullEmojiPicker] = useState<string | null>(null);
  const [customEmoji, setCustomEmoji] = useState('');
  const [showImageReactionPicker, setShowImageReactionPicker] = useState<string | null>(null);
  const [customImageReaction, setCustomImageReaction] = useState('');
  const [activeCall, setActiveCall] = useState<any>(null);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [deleteMenu, setDeleteMenu] = useState<string | null>(null); // messageId
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState<any[]>([]);
  
  // AI State
  const [aiMessages, setAiMessages] = useState<{ role: 'user' | 'model'; text: string; type?: string; url?: string }[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState<number | null>(null);
  const [thinkingMode, setThinkingMode] = useState(false);
  const [aiMode, setAiMode] = useState<'chat' | 'image' | 'video' | 'tts'>('chat');
  
  // Crypto State
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const [groupKeys, setGroupKeys] = useState<Record<string, CryptoKey>>({}); // chatId -> group symmetric key
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [blockedBy, setBlockedBy] = useState<string[]>([]); // Users who have blocked the current user
  const [blockedProfiles, setBlockedProfiles] = useState<UserProfile[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      // Once online, the messages in the queue have already been attempted to be sent to Firestore.
      // Firestore persistence handles the actual sync.
      // We can clear our local "queued" state.
      setOfflineQueue([]);
    }
  }, [isOnline, offlineQueue]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);
        // Ensure user profile exists in Firestore and set online
        const userRef = doc(db, 'users', u.uid);
        await setDoc(userRef, {
          uid: u.uid,
          displayName: u.displayName,
          email: u.email,
          photoURL: u.photoURL,
          lastSeen: serverTimestamp(),
          isOnline: true,
        }, { merge: true });

        // E2EE Key Management
        const storedPrivateKey = localStorage.getItem(`lamborchat_private_key_${u.uid}`);
        if (storedPrivateKey) {
          try {
            const importedKey = await Crypto.importPrivateKey(storedPrivateKey);
            setPrivateKey(importedKey);
          } catch (e) {
            console.error("Failed to import private key", e);
            // If import fails, generate new keys
            const { publicKey, privateKey: newPriv } = await Crypto.generateKeyPair();
            const exportedPriv = await Crypto.exportPrivateKey(newPriv);
            localStorage.setItem(`lamborchat_private_key_${u.uid}`, exportedPriv);
            setPrivateKey(newPriv);
            await setDoc(userRef, { publicKey }, { merge: true });
          }
        } else {
          // Generate new keys
          const { publicKey, privateKey: newPriv } = await Crypto.generateKeyPair();
          const exportedPriv = await Crypto.exportPrivateKey(newPriv);
          localStorage.setItem(`lamborchat_private_key_${u.uid}`, exportedPriv);
          setPrivateKey(newPriv);
          await setDoc(userRef, { publicKey }, { merge: true });
        }
        
        // Listen to user profile changes
        onSnapshot(userRef, (doc) => {
          if (doc.exists()) {
            const profile = doc.data() as UserProfile;
            setUserProfile(profile);
            setStatusInput(profile.status || '');
            setDisplayNameInput(profile.displayName || '');
            setPhotoURLInput(profile.photoURL || '');
            setBlockedUsers(profile.blockedUsers || []);
          }
        });

        // Handle presence on tab close
        const handlePresence = () => {
          setDoc(userRef, { isOnline: false, lastSeen: serverTimestamp() }, { merge: true });
        };
        window.addEventListener('beforeunload', handlePresence);

        // Test connection
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
        } catch (e) {}

        return () => {
          window.removeEventListener('beforeunload', handlePresence);
          handlePresence();
        };
      } else {
        setUser(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const fetchBlockedProfiles = async () => {
      if (blockedUsers.length === 0) {
        setBlockedProfiles([]);
        return;
      }
      const profiles = await Promise.all(blockedUsers.map(async (uid) => {
        const userDoc = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
        return userDoc.docs[0]?.data() as UserProfile;
      }));
      setBlockedProfiles(profiles.filter(p => !!p));
    };
    fetchBlockedProfiles();
  }, [blockedUsers]);

  // Fetch Chats
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', user.uid),
      orderBy('lastMessageTimestamp', 'desc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const chatData = await Promise.all(snapshot.docs.map(async (d) => {
        const data = d.data() as Chat;
        data.id = d.id;
        
        // Fetch participant profiles
        const profiles = await Promise.all(data.participants.map(async (uid) => {
          const userDoc = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
          return userDoc.docs[0]?.data() as UserProfile;
        }));
        data.participantProfiles = profiles;
        return data;
      }));
      setChats(chatData);
      
      // Update activeChat if it's currently open
      if (activeChatRef.current) {
        const updatedActiveChat = chatData.find(c => c.id === activeChatRef.current?.id);
        if (updatedActiveChat) {
          setActiveChat(updatedActiveChat);
        } else {
          // If the user was removed from the chat, close it
          setActiveChat(null);
        }
      }
    });
    return unsubscribe;
  }, [user]);

  // Fetch Messages
  useEffect(() => {
    if (!activeChat) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chats', activeChat.id, 'messages'),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const msgs = await Promise.all(snapshot.docs.map(async (d) => {
        const data = d.data() as Message;
        data.id = d.id;

        if (data.isEncrypted && privateKey) {
          try {
            if (activeChat.type === 'one-on-one' && data.wrappedKey) {
              const symmetricKey = await Crypto.unwrapKey(data.wrappedKey, privateKey);
              data.text = await Crypto.decryptData(data.text, data.iv!, symmetricKey);
            } else if (activeChat.type === 'group' && activeChat.groupKeys?.[user!.uid]) {
              let groupKey = groupKeys[activeChat.id];
              if (!groupKey) {
                groupKey = await Crypto.unwrapKey(activeChat.groupKeys[user!.uid], privateKey);
                setGroupKeys(prev => ({ ...prev, [activeChat.id]: groupKey }));
              }
              data.text = await Crypto.decryptData(data.text, data.iv!, groupKey);
            }
          } catch (e) {
            console.error("Decryption failed for message", data.id, e);
            data.text = "🔒 Decryption failed";
          }
        }
        return data;
      }));
      setMessages(msgs);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    });
    return unsubscribe;
  }, [activeChat]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed:', error);
    }
  };

  const handleLogout = async () => {
    if (user) {
      await setDoc(doc(db, 'users', user.uid), { isOnline: false, lastSeen: serverTimestamp() }, { merge: true });
    }
    await signOut(auth);
    setActiveChat(null);
  };

  const updateStatus = async () => {
    if (!user) return;
    setIsUpdatingStatus(true);
    try {
      await setDoc(doc(db, 'users', user.uid), {
        status: statusInput
      }, { merge: true });
    } catch (error) {
      console.error('Update status failed:', error);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const updateProfile = async () => {
    if (!user) return;
    setIsUpdatingProfile(true);
    try {
      // Update Firestore
      await setDoc(doc(db, 'users', user.uid), {
        displayName: displayNameInput,
        photoURL: photoURLInput
      }, { merge: true });
      
      // Update Firebase Auth
      await updateProfileAuth(user, {
        displayName: displayNameInput,
        photoURL: photoURLInput
      });
      
    } catch (error) {
      console.error('Update profile failed:', error);
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  // Listen for incoming calls
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'calls'),
      where('receiverUid', '==', user.uid),
      where('status', '==', 'ringing'),
      limit(1)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty && !activeCall) {
        const callData = snapshot.docs[0].data();
        setActiveCall({ id: snapshot.docs[0].id, ...callData });
      }
    });

    return unsubscribe;
  }, [user, activeCall]);

  const startVideoCall = async () => {
    if (!user || !activeChat || activeChat.type === 'group') return;
    const receiverUid = activeChat.participants.find(uid => uid !== user.uid);
    if (!receiverUid) return;

    try {
      const callRef = await addDoc(collection(db, 'calls'), {
        callerUid: user.uid,
        receiverUid: receiverUid,
        type: 'video',
        status: 'ringing',
        timestamp: serverTimestamp(),
      });
      setActiveCall({
        id: callRef.id,
        callerUid: user.uid,
        receiverUid: receiverUid,
        type: 'video',
        status: 'ringing',
      });
    } catch (error) {
      console.error('Start call failed:', error);
    }
  };

  useEffect(() => {
    let interval: any;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isRecording]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size > 0 && isRecording) {
          await sendVoiceMessage(audioBlob);
        }
        stream.getTracks().forEach(track => track.stop());
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);
      setRecordingDuration(0);
    } catch (err) {
      console.error("Error accessing microphone:", err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
      setIsRecording(false);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = () => {
        const stream = mediaRecorder.stream;
        stream.getTracks().forEach(track => track.stop());
      };
      mediaRecorder.stop();
      setIsRecording(false);
      audioChunksRef.current = [];
    }
  };

  const sendVoiceMessage = async (blob: Blob) => {
    if (!user || !activeChat) return;

    const reader = new FileReader();
    reader.readAsDataURL(blob);
    reader.onloadend = async () => {
      const base64Audio = reader.result as string;
      
      try {
        await addDoc(collection(db, 'chats', activeChat.id, 'messages'), {
          chatId: activeChat.id,
          senderUid: user.uid,
          text: '',
          timestamp: serverTimestamp(),
          type: 'audio',
          mediaUrl: base64Audio
        });

        await setDoc(doc(db, 'chats', activeChat.id), {
          lastMessage: 'Voice message',
          lastMessageTimestamp: serverTimestamp()
        }, { merge: true });
      } catch (error) {
        console.error("Error sending voice message:", error);
      }
    };
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const sendMessage = async () => {
    if (!newMessage.trim() || !activeChat || !user || !privateKey) return;
    
    // Check if blocked
    if (activeChat.type === 'one-on-one') {
      const otherParticipant = activeChat.participantProfiles?.find(p => p.uid !== user.uid);
      if (otherParticipant && (blockedUsers.includes(otherParticipant.uid) || otherParticipant.blockedUsers?.includes(user.uid))) {
        console.warn("Cannot send message: User is blocked or has blocked you.");
        return;
      }
    }

    const text = newMessage;
    setNewMessage('');
    
    const messageData: any = {
      chatId: activeChat.id,
      senderUid: user.uid,
      text: text,
      timestamp: serverTimestamp(),
      type: 'text',
    };

    if (!isOnline) {
      // Add to offline queue for manual tracking if needed, 
      // but Firestore persistence will handle the actual sync.
      setOfflineQueue(prev => [...prev, { ...messageData, id: `offline-${Date.now()}`, status: 'queued' }]);
    }

    try {
      let encryptedText = text;
      let iv = '';
      let wrappedKey = '';
      let isEncrypted = false;

      if (activeChat.type === 'one-on-one') {
        const receiverProfile = activeChat.participantProfiles?.find(p => p.uid !== user.uid);
        if (receiverProfile?.publicKey) {
          const receiverPubKey = await Crypto.importPublicKey(receiverProfile.publicKey);
          const symmetricKey = await Crypto.generateSymmetricKey();
          const encrypted = await Crypto.encryptData(text, symmetricKey);
          encryptedText = encrypted.ciphertext;
          iv = encrypted.iv;
          wrappedKey = await Crypto.wrapKey(symmetricKey, receiverPubKey);
          isEncrypted = true;
        }
      } else if (activeChat.type === 'group' && activeChat.groupKeys?.[user.uid]) {
        let groupKey = groupKeys[activeChat.id];
        if (!groupKey) {
          // Unwrap the group key
          groupKey = await Crypto.unwrapKey(activeChat.groupKeys[user.uid], privateKey);
          setGroupKeys(prev => ({ ...prev, [activeChat.id]: groupKey }));
        }
        const encrypted = await Crypto.encryptData(text, groupKey);
        encryptedText = encrypted.ciphertext;
        iv = encrypted.iv;
        isEncrypted = true;
      }

      const finalMessageData = {
        ...messageData,
        text: encryptedText,
        isEncrypted,
        iv,
        wrappedKey,
      };

      await addDoc(collection(db, 'chats', activeChat.id, 'messages'), finalMessageData);

      await setDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: isEncrypted ? '🔒 Encrypted Message' : text,
        lastMessageTimestamp: serverTimestamp(),
      }, { merge: true });

      // If it was in the offline queue, it will be handled by Firestore sync.
      // We can clear the local queue once online.
    } catch (error) {
      console.error('Send failed:', error);
      // If failed due to network, it's already in Firestore's internal queue if persistence is on.
    }
  };

  const startNewChat = async (targetUser: UserProfile) => {
    if (!user) return;
    
    // Check if chat already exists
    const existing = chats.find(c => c.type === 'one-on-one' && c.participants.includes(targetUser.uid));
    if (existing) {
      setActiveChat(existing);
      setShowNewChat(false);
      return;
    }

    try {
      const newChatRef = await addDoc(collection(db, 'chats'), {
        type: 'one-on-one',
        participants: [user.uid, targetUser.uid],
        lastMessage: '',
        lastMessageTimestamp: serverTimestamp(),
      });
      
      setActiveChat({
        id: newChatRef.id,
        type: 'one-on-one',
        participants: [user.uid, targetUser.uid],
      });
      setShowNewChat(false);
    } catch (error) {
      console.error('Create chat failed:', error);
    }
  };

  const createGroupChat = async () => {
    if (!user || selectedUsers.length < 1 || !groupName.trim()) return;
    setIsCreatingGroup(true);
    try {
      const participants = [user.uid, ...selectedUsers];
      
      // E2EE: Generate Group Symmetric Key
      const groupSymmetricKey = await Crypto.generateSymmetricKey();
      
      // Wrap group key for each participant
      const groupKeys: Record<string, string> = {};
      
      // Fetch all participant profiles to get their public keys
      const participantProfiles = await Promise.all(participants.map(async (uid) => {
        const userDoc = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
        return userDoc.docs[0]?.data() as UserProfile;
      }));

      for (const profile of participantProfiles) {
        if (profile.publicKey) {
          const pubKey = await Crypto.importPublicKey(profile.publicKey);
          const wrapped = await Crypto.wrapKey(groupSymmetricKey, pubKey);
          groupKeys[profile.uid] = wrapped;
        }
      }

      const newChatRef = await addDoc(collection(db, 'chats'), {
        type: 'group',
        name: groupName,
        participants: participants,
        creatorUid: user.uid,
        admins: [user.uid],
        lastMessage: '',
        lastMessageTimestamp: serverTimestamp(),
        groupKeys: groupKeys,
      });
      
      // Store the symmetric key locally
      setGroupKeys(prev => ({ ...prev, [newChatRef.id]: groupSymmetricKey }));

      setActiveChat({
        id: newChatRef.id,
        type: 'group',
        name: groupName,
        participants: participants,
        creatorUid: user.uid,
        admins: [user.uid],
        groupKeys: groupKeys,
      });
      setShowNewChat(false);
      setSelectedUsers([]);
      setGroupName('');
    } catch (error) {
      console.error('Create group chat failed:', error);
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const fetchUsers = async () => {
    if (!user) return;
    const q = query(collection(db, 'users'), limit(20));
    const snapshot = await getDocs(q);
    setAvailableUsers(snapshot.docs.map(d => d.data() as UserProfile).filter(u => u.uid !== user.uid));
    setShowNewChat(true);
  };

  const handleReaction = async (message: Message, emoji: string) => {
    if (!user || !activeChat) return;
    
    const reactions = { ...(message.reactions || {}) };
    const currentReactions = reactions[emoji] || [];
    
    let newReactions: string[];
    if (currentReactions.includes(user.uid)) {
      newReactions = currentReactions.filter(uid => uid !== user.uid);
    } else {
      newReactions = [...currentReactions, user.uid];
    }
    
    if (newReactions.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = newReactions;
    }
    
    try {
      await setDoc(doc(db, 'chats', activeChat.id, 'messages', message.id), {
        reactions: reactions
      }, { merge: true });
    } catch (error) {
      console.error('Reaction failed:', error);
    }
  };

  const handleEditMessage = async () => {
    if (!user || !activeChat || !editingMessage || !editText.trim()) return;
    
    try {
      await setDoc(doc(db, 'chats', activeChat.id, 'messages', editingMessage.id), {
        text: editText,
        edited: true
      }, { merge: true });
      setEditingMessage(null);
      setEditText('');
    } catch (error) {
      console.error('Edit failed:', error);
    }
  };

  // --- AI Logic ---

  const handleAiAction = async () => {
    if (!aiInput.trim()) return;
    const prompt = aiInput;
    setAiInput('');
    setAiMessages(prev => [...prev, { role: 'user', text: prompt }]);
    setIsAiLoading(true);

    try {
      let responseText = '';
      let type = 'text';
      let url = '';

      if (aiMode === 'chat') {
        responseText = await chatWithGemini(prompt, aiMessages.map(m => ({ role: m.role, parts: [{ text: m.text }] })), thinkingMode);
      } else if (aiMode === 'image') {
        const imageUrl = await generateImage(prompt);
        responseText = `Generated image for: "${prompt}"`;
        type = 'image';
        url = imageUrl;
      } else if (aiMode === 'video') {
        const videoUrl = await generateVideo(prompt);
        responseText = `Generated video for: "${prompt}"`;
        type = 'video';
        url = videoUrl;
      } else if (aiMode === 'tts') {
        const audioUrl = await textToSpeech(prompt);
        responseText = `Generated audio for: "${prompt}"`;
        type = 'audio';
        url = audioUrl;
      }

      setAiMessages(prev => [...prev, { role: 'model', text: responseText, type, url }]);
    } catch (error) {
      console.error('AI Error:', error);
      setAiMessages(prev => [...prev, { role: 'model', text: 'Sorry, I encountered an error. Please try again.' }]);
    } finally {
      setIsAiLoading(false);
    }
  };

  const speakAiMessage = async (index: number, text: string) => {
    if (isSpeaking !== null) return;
    setIsSpeaking(index);
    try {
      const audioUrl = await textToSpeech(text);
      setAiMessages(prev => {
        const newMessages = [...prev];
        newMessages[index] = { ...newMessages[index], type: 'audio', url: audioUrl };
        return newMessages;
      });
    } catch (error) {
      console.error('TTS Error:', error);
    } finally {
      setIsSpeaking(null);
    }
  };

  const shareAiContent = async (msg: any) => {
    if (!user || !activeChat || !msg.url) return;
    try {
      await addDoc(collection(db, 'chats', activeChat.id, 'messages'), {
        chatId: activeChat.id,
        senderUid: user.uid,
        text: msg.text || '',
        timestamp: serverTimestamp(),
        type: msg.type || 'text',
        mediaUrl: msg.url
      });
      
      // Update chat last message
      await setDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: `Shared ${msg.type}`,
        lastMessageTimestamp: serverTimestamp()
      }, { merge: true });
      
      setActiveTab('chats');
    } catch (error) {
      console.error('Share failed:', error);
    }
  };

  const handleForwardMessage = async (targetChatId: string) => {
    if (!user || !forwardingMessage) return;

    try {
      const messageData: any = {
        senderUid: user.uid,
        senderName: user.displayName || 'Anonymous',
        timestamp: serverTimestamp(),
        type: forwardingMessage.type,
        text: forwardingMessage.text || '',
        forwarded: true,
      };

      if (forwardingMessage.mediaUrl) {
        messageData.mediaUrl = forwardingMessage.mediaUrl;
      }

      await addDoc(collection(db, 'chats', targetChatId, 'messages'), messageData);
      
      // Update chat last message
      let lastMsg = forwardingMessage.text || `Forwarded ${forwardingMessage.type}`;
      if (forwardingMessage.type !== 'text') {
        lastMsg = `Forwarded ${forwardingMessage.type}`;
      }

      await setDoc(doc(db, 'chats', targetChatId), {
        lastMessage: lastMsg,
        lastMessageTimestamp: serverTimestamp()
      }, { merge: true });

      setForwardingMessage(null);
      
      // Switch to the target chat
      const targetChat = chats.find(c => c.id === targetChatId);
      if (targetChat) {
        setActiveChat(targetChat);
        setActiveTab('chats');
      }
    } catch (error) {
      console.error('Forward failed:', error);
    }
  };

  const deleteMessageForMe = async (msg: Message) => {
    if (!user || !activeChat) return;
    try {
      const msgRef = doc(db, 'chats', activeChat.id, 'messages', msg.id);
      const currentDeletedFor = msg.deletedFor || [];
      if (!currentDeletedFor.includes(user.uid)) {
        await setDoc(msgRef, {
          deletedFor: [...currentDeletedFor, user.uid]
        }, { merge: true });
      }
    } catch (error) {
      console.error('Delete for me failed:', error);
    }
  };

  const deleteMessageForEveryone = async (msg: Message) => {
    if (!user || !activeChat || msg.senderUid !== user.uid) return;
    try {
      const msgRef = doc(db, 'chats', activeChat.id, 'messages', msg.id);
      await setDoc(msgRef, {
        isDeleted: true,
        text: 'This message was deleted',
        mediaUrl: deleteField(),
        type: 'text',
        isEncrypted: false // No longer encrypted
      }, { merge: true });

      // Update chat last message if this was the last one
      // We check if the chat's lastMessage matches the message we are deleting
      // This is a bit heuristic but usually works for the sender
      await setDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: 'This message was deleted'
      }, { merge: true });
    } catch (error) {
      console.error('Delete for everyone failed:', error);
    }
  };

  const unblockUser = async (targetUid: string) => {
    if (!user) return;
    const userRef = doc(db, 'users', user.uid);
    const newBlockedUsers = blockedUsers.filter(uid => uid !== targetUid);
    try {
      await setDoc(userRef, { blockedUsers: newBlockedUsers }, { merge: true });
    } catch (error) {
      console.error('Unblock failed:', error);
    }
  };

  const blockUser = async (targetUid: string) => {
    if (!user) return;
    const userRef = doc(db, 'users', user.uid);
    const newBlockedUsers = [...blockedUsers, targetUid];
    try {
      await setDoc(userRef, { blockedUsers: newBlockedUsers }, { merge: true });
      // If there's an active chat with this user, maybe close it or just let the UI handle it.
      if (activeChat?.type === 'one-on-one' && activeChat.participants.includes(targetUid)) {
        setActiveChat(null);
      }
    } catch (error) {
      console.error('Block failed:', error);
    }
  };

  const updateGroupName = async () => {
    if (!activeChat || !newGroupNameInput.trim() || !user) return;
    try {
      await setDoc(doc(db, 'chats', activeChat.id), {
        name: newGroupNameInput.trim()
      }, { merge: true });
      setIsEditingGroupName(false);
      setNewGroupNameInput('');
    } catch (error) {
      console.error('Update group name failed:', error);
    }
  };

  const removeParticipant = async (participantUid: string) => {
    if (!activeChat || !user) return;
    const isAdmin = activeChat.admins?.includes(user.uid);
    if (!isAdmin) return;

    try {
      const newParticipants = activeChat.participants.filter(uid => uid !== participantUid);
      const newAdmins = activeChat.admins?.filter(uid => uid !== participantUid) || [];
      
      await setDoc(doc(db, 'chats', activeChat.id), {
        participants: newParticipants,
        admins: newAdmins
      }, { merge: true });
    } catch (error) {
      console.error('Remove participant failed:', error);
    }
  };

  const toggleAdminStatus = async (participantUid: string) => {
    if (!activeChat || !user) return;
    const isCreator = activeChat.creatorUid === user.uid;
    const isAdmin = activeChat.admins?.includes(user.uid);
    
    // Only admins can promote others, only creator can demote admins
    if (!isAdmin) return;

    try {
      let newAdmins = [...(activeChat.admins || [])];
      if (newAdmins.includes(participantUid)) {
        // Demote (only creator can demote admins, and cannot demote self)
        if (isCreator && participantUid !== user.uid) {
          newAdmins = newAdmins.filter(uid => uid !== participantUid);
        }
      } else {
        // Promote
        newAdmins.push(participantUid);
      }
      
      await setDoc(doc(db, 'chats', activeChat.id), {
        admins: newAdmins
      }, { merge: true });
    } catch (error) {
      console.error('Toggle admin status failed:', error);
    }
  };

  const generateAndSendAiContent = async (type: 'image' | 'video' | 'audio') => {
    if (!user || !activeChat || !newMessage.trim()) return;
    const prompt = newMessage;
    setNewMessage('');
    setShowChatPlusMenu(false);
    
    // Add a temporary "generating" message
    const tempMsgRef = await addDoc(collection(db, 'chats', activeChat.id, 'messages'), {
      chatId: activeChat.id,
      senderUid: user.uid,
      text: `Generating ${type}: "${prompt}"...`,
      timestamp: serverTimestamp(),
      type: 'text',
      isGenerating: true
    });

    try {
      let url = '';
      if (type === 'image') url = await generateImage(prompt);
      else if (type === 'video') url = await generateVideo(prompt);
      else if (type === 'audio') url = await textToSpeech(prompt);

      // Update the message with the generated content
      await setDoc(tempMsgRef, {
        text: prompt,
        type: type,
        mediaUrl: url,
        isGenerating: false
      }, { merge: true });

      // Update chat last message
      await setDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: `Sent ${type}`,
        lastMessageTimestamp: serverTimestamp()
      }, { merge: true });

    } catch (error) {
      console.error('Generation failed:', error);
      await setDoc(tempMsgRef, {
        text: `Failed to generate ${type}.`,
        isGenerating: false
      }, { merge: true });
    }
  };

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-gray-50">
        <Loader2 className="w-12 h-12 text-emerald-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-emerald-50 p-6 text-center">
        <div className="w-24 h-24 bg-emerald-500 rounded-3xl flex items-center justify-center mb-8 shadow-xl rotate-12">
          <MessageSquare className="w-12 h-12 text-white -rotate-12" />
        </div>
        <h1 className="text-4xl font-black text-emerald-900 mb-4 tracking-tight">GeminiChat</h1>
        <p className="text-emerald-700 mb-12 max-w-xs text-lg font-medium">
          The next generation of social messaging powered by Gemini AI.
        </p>
        <Button onClick={handleLogin} className="w-full max-w-xs py-4 text-lg rounded-2xl shadow-lg">
          <Sparkles className="w-5 h-5" />
          Sign in with Google
        </Button>
      </div>
    );
  }

  return (
    <div className="h-screen w-full bg-white flex flex-col overflow-hidden max-w-md mx-auto border-x border-gray-100 shadow-2xl relative">
      
      {/* --- Header --- */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-gray-100 bg-white/80 backdrop-blur-md sticky top-0 z-10">
        {activeChat ? (
          <div className="flex items-center gap-4">
            <button onClick={() => setActiveChat(null)} className="p-2 -ml-2 hover:bg-gray-100 rounded-full transition-colors">
              <ChevronLeft className="w-6 h-6 text-gray-600" />
            </button>
            <div className="flex items-center gap-3">
              <Avatar 
                src={activeChat.type === 'group' ? undefined : activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.photoURL} 
                name={activeChat.type === 'group' ? activeChat.name : activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.displayName || 'Chat'} 
                isOnline={
                  activeChat.type === 'group' 
                    ? undefined 
                    : (activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.blockedUsers?.includes(user.uid) 
                        ? false 
                        : activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.isOnline)
                }
              />
              <div className="min-w-0">
                <h2 className="font-bold text-gray-900 leading-tight truncate flex items-center gap-1">
                  {activeChat.type === 'group' ? activeChat.name : activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.displayName || 'Chat'}
                  <Lock className="w-3 h-3 text-emerald-500" />
                </h2>
                <span className="text-xs text-emerald-500 font-medium truncate block">
                  {activeChat.type === 'group' 
                    ? `${activeChat.participants.length} participants` 
                    : (activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.status || 'Online')}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={startVideoCall}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-emerald-500"
              >
                <VideoIcon className="w-5 h-5" />
              </button>
              <button className="p-2 hover:bg-gray-100 rounded-full transition-colors text-emerald-500">
                <Phone className="w-5 h-5" />
              </button>
              {activeChat.type === 'one-on-one' && (
                <button 
                  onClick={() => {
                    const other = activeChat.participantProfiles?.find(p => p.uid !== user.uid);
                    if (other) blockUser(other.uid);
                  }}
                  className="p-2 hover:bg-red-50 rounded-full transition-colors text-red-400"
                  title="Block User"
                >
                  <UserX className="w-5 h-5" />
                </button>
              )}
              <button 
                onClick={() => activeChat.type === 'group' ? setShowGroupInfo(true) : null}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <MoreVertical className="w-5 h-5 text-gray-500" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-black text-emerald-600 tracking-tighter">GeminiChat</h1>
            <div className="flex items-center gap-2">
              <button className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                <Search className="w-5 h-5 text-gray-500" />
              </button>
              <button className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                <MoreVertical className="w-5 h-5 text-gray-500" />
              </button>
            </div>
          </>
        )}
      </header>

      {/* --- Group Info Modal --- */}
      <AnimatePresence>
        {showGroupInfo && activeChat && activeChat.type === 'group' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-emerald-500 text-white">
                <h3 className="text-xl font-bold">Group Info</h3>
                <button onClick={() => setShowGroupInfo(false)} className="p-2 hover:bg-white/20 rounded-full transition-colors">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                <div className="flex flex-col items-center gap-4">
                  <Avatar name={activeChat.name} size="xl" />
                  <div className="text-center w-full">
                    {isEditingGroupName ? (
                      <div className="flex items-center gap-2">
                        <Input 
                          value={newGroupNameInput}
                          onChange={(e: any) => setNewGroupNameInput(e.target.value)}
                          placeholder="Enter new group name"
                          className="text-center font-bold text-xl"
                        />
                        <button onClick={updateGroupName} className="p-2 bg-emerald-500 text-white rounded-lg">
                          Save
                        </button>
                        <button onClick={() => setIsEditingGroupName(false)} className="p-2 bg-gray-200 text-gray-600 rounded-lg">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2">
                        <h4 className="text-2xl font-bold text-gray-900">{activeChat.name}</h4>
                        {(activeChat.admins?.includes(user?.uid || '') || activeChat.creatorUid === user?.uid) && (
                          <button 
                            onClick={() => {
                              setIsEditingGroupName(true);
                              setNewGroupNameInput(activeChat.name || '');
                            }}
                            className="p-1 text-gray-400 hover:text-emerald-500"
                          >
                            <Settings className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-gray-500 mt-1">{activeChat.participants.length} Participants</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <h5 className="font-bold text-gray-700 uppercase text-xs tracking-wider">Participants</h5>
                  <div className="space-y-3">
                    {activeChat.participantProfiles?.map(p => (
                      <div key={p.uid} className="flex items-center justify-between group">
                        <div className="flex items-center gap-3">
                          <Avatar src={p.photoURL} name={p.displayName} isOnline={p.isOnline} />
                          <div>
                            <p className="font-bold text-gray-900 text-sm">
                              {p.displayName} {p.uid === user?.uid && '(You)'}
                            </p>
                            <div className="flex gap-1">
                              {activeChat.creatorUid === p.uid && (
                                <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-bold uppercase">Creator</span>
                              )}
                              {activeChat.admins?.includes(p.uid) && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-bold uppercase">Admin</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Admin Controls */}
                        {user && (activeChat.admins?.includes(user.uid) || activeChat.creatorUid === user.uid) && p.uid !== user.uid && (
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => toggleAdminStatus(p.uid)}
                              className="p-2 text-gray-400 hover:text-emerald-500 transition-colors"
                              title={activeChat.admins?.includes(p.uid) ? "Demote from Admin" : "Promote to Admin"}
                            >
                              <BrainCircuit className="w-4 h-4" />
                            </button>
                            <button 
                              onClick={() => removeParticipant(p.uid)}
                              className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                              title="Remove from Group"
                            >
                              <LogOut className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- Offline Indicator --- */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div 
            initial={{ y: -50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -50, opacity: 0 }}
            className="fixed top-0 left-0 right-0 bg-amber-500 text-white text-xs font-bold py-1 px-4 z-[200] flex items-center justify-center gap-2 shadow-md"
          >
            <Loader2 className="w-3 h-3 animate-spin" />
            Offline. Messages will be sent when you're back online.
            {offlineQueue.length > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-full ml-2">
                {offlineQueue.length} pending
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- Forward Message Modal --- */}
      <AnimatePresence>
        {forwardingMessage && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-emerald-500 text-white">
                <h3 className="text-xl font-bold">Forward Message</h3>
                <button onClick={() => setForwardingMessage(null)} className="p-2 hover:bg-white/20 rounded-full transition-colors">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-4 bg-gray-50 border-b border-gray-100">
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider mb-2">Message Preview</p>
                <div className="bg-white p-3 rounded-xl border border-gray-200 text-sm italic text-gray-600 truncate">
                  {forwardingMessage.type === 'text' ? forwardingMessage.text : `[${forwardingMessage.type}] ${forwardingMessage.text || ''}`}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider mb-2">Select Chat</p>
                {chats.map(chat => (
                  <button 
                    key={chat.id}
                    onClick={() => handleForwardMessage(chat.id)}
                    className="w-full flex items-center gap-3 p-3 hover:bg-emerald-50 rounded-2xl transition-all group"
                  >
                    <Avatar name={chat.name} size="sm" />
                    <div className="flex-1 text-left">
                      <p className="font-bold text-gray-900 group-hover:text-emerald-600 transition-colors">{chat.name}</p>
                      <p className="text-xs text-gray-500 truncate">{chat.lastMessage}</p>
                    </div>
                    <Forward className="w-4 h-4 text-gray-300 group-hover:text-emerald-500" />
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- Main Content --- */}
      <main className="flex-1 overflow-hidden relative flex flex-col">
        <AnimatePresence mode="wait">
          {activeChat ? (
            <motion.div 
              key="chat-window"
              initial={{ x: 300, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 300, opacity: 0 }}
              className="flex-1 flex flex-col bg-[#f0f2f5]"
            >
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.filter(msg => !msg.deletedFor?.includes(user.uid)).map((msg) => (
                  <div key={msg.id} className={cn('flex flex-col', msg.senderUid === user.uid ? 'items-end' : 'items-start')}>
                    <div className="flex items-end gap-1 group">
                      {msg.senderUid === user.uid && (
                        <div className="flex flex-col items-end opacity-0 group-hover:opacity-100 transition-all">
                          {!msg.isDeleted && (
                            <>
                              <button 
                                onClick={() => { setEditingMessage(msg); setEditText(msg.text); }}
                                className="p-1 text-gray-400 hover:text-emerald-500"
                                title="Edit"
                              >
                                <Settings className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => setForwardingMessage(msg)}
                                className="p-1 text-gray-400 hover:text-emerald-500"
                                title="Forward"
                              >
                                <Forward className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button 
                            onClick={() => setDeleteMenu(msg.id)}
                            className="p-1 text-gray-400 hover:text-red-500"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {!msg.isDeleted && (
                            <button 
                              onClick={() => {
                                if (reactionPicker === msg.id) {
                                  setReactionPicker(null);
                                  setShowFullEmojiPicker(null);
                                  setShowImageReactionPicker(null);
                                } else {
                                  setReactionPicker(msg.id);
                                }
                              }}
                              className="p-1 text-gray-400 hover:text-emerald-500"
                              title="React"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                      <div className={cn(
                        'max-w-[100%] px-4 py-2 rounded-2xl shadow-sm text-sm relative',
                        msg.senderUid === user.uid 
                          ? 'bg-emerald-500 text-white rounded-tr-none' 
                          : 'bg-white text-gray-800 rounded-tl-none',
                        msg.isDeleted && 'opacity-60 italic'
                      )}>
                        {msg.isDeleted ? (
                          <div className="flex items-center gap-2 py-1">
                            <Trash className="w-3 h-3" />
                            <span>This message was deleted</span>
                          </div>
                        ) : (
                          <>
                            {msg.isGenerating && (
                              <div className="flex items-center gap-2 mb-1 opacity-80">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span className="text-[10px] font-medium italic">AI is working...</span>
                              </div>
                            )}
                            {msg.type === 'text' && msg.text}
                            {msg.type === 'image' && msg.mediaUrl && (
                              <div className="space-y-2">
                                <img src={msg.mediaUrl} alt="Sent" className="rounded-lg w-full max-h-60 object-cover" referrerPolicy="no-referrer" />
                                {msg.text && <p>{msg.text}</p>}
                              </div>
                            )}
                            {msg.type === 'video' && msg.mediaUrl && (
                              <div className="space-y-2">
                                <video src={msg.mediaUrl} controls className="rounded-lg w-full max-h-60" />
                                {msg.text && <p>{msg.text}</p>}
                              </div>
                            )}
                            {msg.type === 'audio' && msg.mediaUrl && (
                              <div className="space-y-2">
                                <audio src={msg.mediaUrl} controls className="w-full h-8" />
                                {msg.text && <p>{msg.text}</p>}
                              </div>
                            )}
                          </>
                        )}
                        <div className={cn('flex items-center justify-end gap-1 mt-1 opacity-70')}>
                          {msg.isEncrypted && !msg.isDeleted && <Lock className="w-2.5 h-2.5 text-emerald-500" />}
                          {msg.forwarded && !msg.isDeleted && <span className="text-[8px] italic flex items-center gap-0.5"><Forward className="w-2 h-2" /> forwarded</span>}
                          {msg.edited && !msg.isDeleted && <span className="text-[8px] italic">edited</span>}
                          <span className="text-[10px]">
                            {msg.timestamp ? format(msg.timestamp.toDate(), 'HH:mm') : '...'}
                          </span>
                        </div>
                      </div>
                      {msg.senderUid !== user.uid && (
                        <div className="flex flex-col items-start opacity-0 group-hover:opacity-100 transition-all">
                          {!msg.isDeleted && (
                            <button 
                              onClick={() => setForwardingMessage(msg)}
                              className="p-1 text-gray-400 hover:text-emerald-500"
                              title="Forward"
                            >
                              <Forward className="w-4 h-4" />
                            </button>
                          )}
                          <button 
                            onClick={() => setDeleteMenu(msg.id)}
                            className="p-1 text-gray-400 hover:text-red-500"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {!msg.isDeleted && (
                            <button 
                              onClick={() => {
                                if (reactionPicker === msg.id) {
                                  setReactionPicker(null);
                                  setShowFullEmojiPicker(null);
                                  setShowImageReactionPicker(null);
                                } else {
                                  setReactionPicker(msg.id);
                                }
                              }}
                              className="p-1 text-gray-400 hover:text-emerald-500"
                              title="React"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Delete Menu */}
                    <AnimatePresence>
                      {deleteMenu === msg.id && (
                        <motion.div 
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          className={cn(
                            "flex flex-col bg-white rounded-2xl shadow-2xl border border-gray-100 mt-1 z-50 p-2 min-w-[150px]",
                            msg.senderUid === user.uid ? "mr-2" : "ml-2"
                          )}
                        >
                          <button 
                            onClick={() => { deleteMessageForMe(msg); setDeleteMenu(null); }}
                            className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 rounded-xl transition-colors flex items-center gap-2"
                          >
                            <Trash className="w-4 h-4 text-gray-400" />
                            Delete for me
                          </button>
                          {msg.senderUid === user.uid && !msg.isDeleted && (
                            <button 
                              onClick={() => { deleteMessageForEveryone(msg); setDeleteMenu(null); }}
                              className="w-full text-left px-4 py-2 text-sm text-red-500 hover:bg-red-50 rounded-xl transition-colors flex items-center gap-2"
                            >
                              <Trash2 className="w-4 h-4" />
                              Delete for everyone
                            </button>
                          )}
                          <button 
                            onClick={() => setDeleteMenu(null)}
                            className="w-full text-center px-4 py-1 text-xs text-gray-400 hover:text-gray-600"
                          >
                            Cancel
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Reaction Picker */}
                    <AnimatePresence>
                      {reactionPicker === msg.id && (
                        <motion.div 
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          className={cn(
                            "flex flex-col bg-white rounded-2xl shadow-2xl border border-gray-100 mt-1 z-50 p-2 min-w-[200px]",
                            msg.senderUid === user.uid ? "mr-2" : "ml-2"
                          )}
                        >
                          <div className="flex gap-2 justify-around p-1 border-b border-gray-50 mb-2">
                            {['👍', '❤️', '😂', '😮', '😢', '🔥'].map(emoji => (
                              <button 
                                key={emoji} 
                                onClick={() => { handleReaction(msg, emoji); setReactionPicker(null); }}
                                className="text-xl hover:scale-125 transition-transform"
                              >
                                {emoji}
                              </button>
                            ))}
                            <button 
                              onClick={() => { setShowFullEmojiPicker(msg.id); setShowImageReactionPicker(null); }}
                              className={cn("p-1 hover:bg-gray-100 rounded-full", showFullEmojiPicker === msg.id ? "text-emerald-500 bg-emerald-50" : "text-gray-400")}
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                            <button 
                              onClick={() => { setShowImageReactionPicker(msg.id); setShowFullEmojiPicker(null); }}
                              className={cn("p-1 hover:bg-gray-100 rounded-full", showImageReactionPicker === msg.id ? "text-emerald-500 bg-emerald-50" : "text-gray-400")}
                            >
                              <ImageIcon className="w-5 h-5" />
                            </button>
                          </div>
                          
                          {showFullEmojiPicker === msg.id && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-6 gap-2 p-2 max-h-40 overflow-y-auto scrollbar-hide">
                                {['👏', '🎉', '🙏', '✨', '💯', '🚀', '🤔', '👀', '✅', '❌', '🙌', '💪', '🥳', '🤩', '🤯', '😴', '😎', '🥺', '💩', '🌈', '🍕', '🍺', '🎸', '🎮'].map(emoji => (
                                  <button 
                                    key={emoji} 
                                    onClick={() => { handleReaction(msg, emoji); setReactionPicker(null); setShowFullEmojiPicker(null); }}
                                    className="text-xl hover:scale-125 transition-transform"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                              <div className="flex gap-2 p-2 border-t border-gray-50">
                                <Input 
                                  value={customEmoji}
                                  onChange={(e: any) => setCustomEmoji(e.target.value)}
                                  placeholder="Custom emoji..."
                                  className="text-xs py-1 h-8"
                                  onKeyPress={(e: any) => {
                                    if (e.key === 'Enter' && customEmoji.trim()) {
                                      handleReaction(msg, customEmoji.trim());
                                      setReactionPicker(null);
                                      setShowFullEmojiPicker(null);
                                      setCustomEmoji('');
                                    }
                                  }}
                                />
                                <Button 
                                  onClick={() => {
                                    if (customEmoji.trim()) {
                                      handleReaction(msg, customEmoji.trim());
                                      setReactionPicker(null);
                                      setShowFullEmojiPicker(null);
                                      setCustomEmoji('');
                                    }
                                  }}
                                  className="py-1 px-3 text-xs h-8"
                                >
                                  Add
                                </Button>
                              </div>
                            </div>
                          )}
                          {showImageReactionPicker === msg.id && (
                            <div className="space-y-2 p-2 border-t border-gray-50">
                              <div className="grid grid-cols-4 gap-2">
                                {[
                                  'https://picsum.photos/seed/happy/100/100',
                                  'https://picsum.photos/seed/love/100/100',
                                  'https://picsum.photos/seed/wow/100/100',
                                  'https://picsum.photos/seed/sad/100/100'
                                ].map(url => (
                                  <button 
                                    key={url}
                                    onClick={() => { handleReaction(msg, url); setReactionPicker(null); setShowImageReactionPicker(null); }}
                                    className="w-10 h-10 rounded-lg overflow-hidden border border-gray-100 hover:scale-110 transition-transform"
                                  >
                                    <img src={url} alt="sticker" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  </button>
                                ))}
                              </div>
                              <div className="flex gap-2">
                                <Input 
                                  value={customImageReaction}
                                  onChange={(e: any) => setCustomImageReaction(e.target.value)}
                                  placeholder="Image URL..."
                                  className="text-xs py-1 h-8"
                                  onKeyPress={(e: any) => {
                                    if (e.key === 'Enter' && customImageReaction.trim()) {
                                      handleReaction(msg, customImageReaction.trim());
                                      setReactionPicker(null);
                                      setShowImageReactionPicker(null);
                                      setCustomImageReaction('');
                                    }
                                  }}
                                />
                                <Button 
                                  onClick={() => {
                                    if (customImageReaction.trim()) {
                                      handleReaction(msg, customImageReaction.trim());
                                      setReactionPicker(null);
                                      setShowImageReactionPicker(null);
                                      setCustomImageReaction('');
                                    }
                                  }}
                                  className="py-1 px-3 text-xs h-8"
                                >
                                  Add
                                </Button>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Reactions Display */}
                    {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                      <div className={cn(
                        "flex flex-wrap gap-1 mt-1",
                        msg.senderUid === user.uid ? "justify-end mr-2" : "justify-start ml-2"
                      )}>
                        {Object.entries(msg.reactions).map(([emoji, uids]) => (
                          <button 
                            key={emoji}
                            onClick={() => handleReaction(msg, emoji)}
                            className={cn(
                              "px-2 py-0.5 rounded-full text-xs flex items-center gap-1 border transition-all",
                              uids.includes(user.uid) 
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700" 
                                : "bg-white border-gray-100 text-gray-500"
                            )}
                          >
                            {emoji.startsWith('http') ? (
                              <img 
                                src={emoji} 
                                alt="reaction" 
                                className="w-4 h-4 object-cover rounded-sm" 
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span>{emoji}</span>
                            )}
                            <span className="font-bold">{uids.length}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
              
              <div className="p-4 bg-white border-t border-gray-100 flex flex-col gap-2">
                {editingMessage && (
                  <div className="flex items-center justify-between px-4 py-2 bg-emerald-50 rounded-lg text-xs text-emerald-700">
                    <span className="truncate">Editing: {editingMessage.text}</span>
                    <button onClick={() => { setEditingMessage(null); setEditText(''); }} className="font-bold">Cancel</button>
                  </div>
                )}
                <div className="flex items-center gap-3 relative">
                  {activeChat.type === 'one-on-one' && (activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.blockedUsers?.includes(user.uid) || blockedUsers.includes(activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.uid || '')) ? (
                    <div className="flex-1 bg-gray-100 rounded-full px-6 py-3 text-center text-xs font-bold text-gray-500 flex items-center justify-center gap-2">
                      <ShieldAlert className="w-4 h-4" />
                      {blockedUsers.includes(activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.uid || '') 
                        ? "You have blocked this user" 
                        : "You cannot send messages to this user"}
                    </div>
                  ) : isRecording ? (
                    <div className="flex-1 flex items-center gap-3 bg-red-50 rounded-full px-4 py-2 border border-red-100">
                      <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                      <span className="text-sm font-bold text-red-600 flex-1">
                        Recording... {formatDuration(recordingDuration)}
                      </span>
                      <button 
                        onClick={cancelRecording}
                        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button 
                        onClick={() => setShowChatPlusMenu(!showChatPlusMenu)}
                        className={cn("p-2 text-gray-400 hover:text-emerald-500 transition-colors", showChatPlusMenu && "text-emerald-500 rotate-45")}
                      >
                        <Plus className="w-6 h-6" />
                      </button>

                      <AnimatePresence>
                        {showChatPlusMenu && (
                          <motion.div 
                            initial={{ opacity: 0, y: 10, scale: 0.9 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10, scale: 0.9 }}
                            className="absolute bottom-full left-0 mb-4 bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden min-w-[180px] z-50"
                          >
                            <div className="p-2 space-y-1">
                              <button 
                                onClick={() => generateAndSendAiContent('image')}
                                className="w-full flex items-center gap-3 p-3 hover:bg-emerald-50 rounded-xl transition-all text-left group"
                              >
                                <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                                  <ImageIcon className="w-4 h-4" />
                                </div>
                                <span className="text-sm font-bold text-gray-700">AI Image</span>
                              </button>
                              <button 
                                onClick={() => generateAndSendAiContent('video')}
                                className="w-full flex items-center gap-3 p-3 hover:bg-emerald-50 rounded-xl transition-all text-left group"
                              >
                                <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                                  <VideoIcon className="w-4 h-4" />
                                </div>
                                <span className="text-sm font-bold text-gray-700">AI Video</span>
                              </button>
                              <button 
                                onClick={() => generateAndSendAiContent('audio')}
                                className="w-full flex items-center gap-3 p-3 hover:bg-emerald-50 rounded-xl transition-all text-left group"
                              >
                                <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                                  <Volume2 className="w-4 h-4" />
                                </div>
                                <span className="text-sm font-bold text-gray-700">AI Audio</span>
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <Input 
                        value={editingMessage ? editText : newMessage} 
                        onChange={(e: any) => editingMessage ? setEditText(e.target.value) : setNewMessage(e.target.value)}
                        onKeyPress={(e: any) => e.key === 'Enter' && (editingMessage ? handleEditMessage() : sendMessage())}
                        placeholder={editingMessage ? "Edit message..." : "Type a message..."}
                        className="rounded-full bg-gray-100 border-none"
                      />
                    </>
                  )}
                  
                  {!(activeChat.type === 'one-on-one' && (activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.blockedUsers?.includes(user.uid) || blockedUsers.includes(activeChat.participantProfiles?.find(p => p.uid !== user.uid)?.uid || ''))) && (
                    <button 
                      onClick={isRecording ? stopRecording : (newMessage.trim() || editingMessage ? (editingMessage ? handleEditMessage : sendMessage) : startRecording)}
                      className={cn(
                        "p-3 rounded-full shadow-lg transition-all active:scale-90",
                        isRecording ? "bg-red-500 text-white animate-pulse" : "bg-emerald-500 text-white hover:bg-emerald-600"
                      )}
                    >
                      {isRecording ? <Mic className="w-5 h-5" /> : (newMessage.trim() || editingMessage ? (editingMessage ? <Plus className="w-5 h-5 rotate-45" /> : <Send className="w-5 h-5" />) : <Mic className="w-5 h-5" />)}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          ) : activeTab === 'chats' ? (
            <motion.div 
              key="chat-list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col"
            >
              <div className="flex-1 overflow-y-auto">
                {chats.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-12 text-center opacity-50">
                    <MessageSquare className="w-16 h-16 mb-4" />
                    <p className="text-lg font-medium">No conversations yet</p>
                    <p className="text-sm">Start a new chat to begin messaging</p>
                  </div>
                ) : (
                  chats.map((chat) => (
                    <button 
                      key={chat.id}
                      onClick={() => setActiveChat(chat)}
                      className="w-full px-6 py-4 flex items-center gap-4 hover:bg-gray-50 transition-colors border-b border-gray-50 text-left"
                    >
                      <Avatar 
                        src={chat.type === 'group' ? undefined : chat.participantProfiles?.find(p => p.uid !== user.uid)?.photoURL} 
                        name={chat.type === 'group' ? chat.name : chat.participantProfiles?.find(p => p.uid !== user.uid)?.displayName || 'Chat'} 
                        size="md"
                        isOnline={
                          chat.type === 'group' 
                            ? undefined 
                            : (chat.participantProfiles?.find(p => p.uid !== user.uid)?.blockedUsers?.includes(user.uid) 
                                ? false 
                                : chat.participantProfiles?.find(p => p.uid !== user.uid)?.isOnline)
                        }
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <h3 className="font-bold text-gray-900 truncate">
                            {chat.type === 'group' ? chat.name : chat.participantProfiles?.find(p => p.uid !== user.uid)?.displayName || 'Chat'}
                          </h3>
                          <span className="text-xs text-gray-400">
                            {chat.lastMessageTimestamp ? format(chat.lastMessageTimestamp.toDate(), 'HH:mm') : ''}
                          </span>
                        </div>
                        <p className="text-sm text-gray-500 truncate">
                          {chat.type === 'group' 
                            ? `${chat.participants.length} participants` 
                            : (chat.participantProfiles?.find(p => p.uid !== user.uid)?.status || chat.lastMessage || 'No messages yet')}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
              
              <button 
                onClick={fetchUsers}
                className="absolute bottom-6 right-6 w-14 h-14 bg-emerald-500 text-white rounded-full shadow-2xl flex items-center justify-center hover:bg-emerald-600 transition-all active:scale-90 z-20"
              >
                <Plus className="w-8 h-8" />
              </button>
            </motion.div>
          ) : activeTab === 'ai' ? (
            <motion.div 
              key="ai-assistant"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col bg-slate-50"
            >
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="bg-emerald-100 p-4 rounded-2xl text-emerald-800 text-sm font-medium flex items-start gap-3">
                  <Sparkles className="w-5 h-5 shrink-0" />
                  <p>I'm your Gemini Assistant. I can chat, generate images, videos, and even speak!</p>
                </div>
                
                {aiMessages.map((msg, i) => (
                  <div key={i} className={cn('flex flex-col', msg.role === 'user' ? 'items-end' : 'items-start')}>
                    <div className={cn(
                      'max-w-[90%] px-4 py-3 rounded-2xl shadow-sm text-sm relative group',
                      msg.role === 'user' ? 'bg-emerald-500 text-white' : 'bg-white text-gray-800'
                    )}>
                      {msg.text}
                      {msg.type === 'image' && msg.url && (
                        <img src={msg.url} alt="Generated" className="mt-2 rounded-lg w-full" referrerPolicy="no-referrer" />
                      )}
                      {msg.type === 'video' && msg.url && (
                        <video src={msg.url} controls className="mt-2 rounded-lg w-full" />
                      )}
                      {msg.type === 'audio' && msg.url && (
                        <audio src={msg.url} autoPlay controls className="mt-2 w-full h-8" />
                      )}
                      
                      {msg.role === 'model' && msg.url && (
                        <button 
                          onClick={() => shareAiContent(msg)}
                          className="absolute -right-10 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-emerald-500 transition-all opacity-0 group-hover:opacity-100"
                          title="Share to active chat"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      )}
                      
                      {msg.role === 'model' && !msg.url && (
                        <button 
                          onClick={() => speakAiMessage(i, msg.text)}
                          disabled={isSpeaking !== null}
                          className="absolute -right-10 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-emerald-500 transition-all opacity-0 group-hover:opacity-100 disabled:opacity-50"
                        >
                          {isSpeaking === i ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {isAiLoading && (
                  <div className="flex items-center gap-2 text-emerald-500 text-sm font-medium">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Gemini is thinking...
                  </div>
                )}
              </div>

              <div className="p-4 bg-white border-t border-gray-100 space-y-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
                  <button 
                    onClick={() => setAiMode('chat')}
                    className={cn('px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all', aiMode === 'chat' ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-500')}
                  >
                    <Bot className="w-3 h-3 inline mr-1" /> Chat
                  </button>
                  <button 
                    onClick={() => setAiMode('image')}
                    className={cn('px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all', aiMode === 'image' ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-500')}
                  >
                    <ImageIcon className="w-3 h-3 inline mr-1" /> Image
                  </button>
                  <button 
                    onClick={() => setAiMode('video')}
                    className={cn('px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all', aiMode === 'video' ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-500')}
                  >
                    <VideoIcon className="w-3 h-3 inline mr-1" /> Video
                  </button>
                  <button 
                    onClick={() => setAiMode('tts')}
                    className={cn('px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all', aiMode === 'tts' ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-500')}
                  >
                    <Volume2 className="w-3 h-3 inline mr-1" /> TTS
                  </button>
                  <button 
                    onClick={() => setThinkingMode(!thinkingMode)}
                    className={cn('px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border', thinkingMode ? 'border-emerald-500 text-emerald-500 bg-emerald-50' : 'border-gray-200 text-gray-400')}
                  >
                    <BrainCircuit className="w-3 h-3 inline mr-1" /> Thinking
                  </button>
                  <button 
                    onClick={() => setShowLiveVoice(true)}
                    className="px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all bg-emerald-100 text-emerald-600 hover:bg-emerald-200"
                  >
                    <Mic className="w-3 h-3 inline mr-1" /> Live Voice
                  </button>
                </div>
                
                <div className="flex items-center gap-3">
                  <Input 
                    value={aiInput} 
                    onChange={(e: any) => setAiInput(e.target.value)}
                    onKeyPress={(e: any) => e.key === 'Enter' && handleAiAction()}
                    placeholder={aiMode === 'chat' ? "Ask anything..." : `Prompt for ${aiMode}...`}
                    className="rounded-full bg-gray-100 border-none"
                  />
                  <button 
                    onClick={handleAiAction}
                    disabled={isAiLoading}
                    className="p-3 bg-emerald-500 text-white rounded-full shadow-lg hover:bg-emerald-600 transition-all active:scale-90"
                  >
                    <Sparkles className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="profile"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 p-8 flex flex-col items-center text-center overflow-y-auto"
            >
              <Avatar src={userProfile?.photoURL || user.photoURL} name={userProfile?.displayName || user.displayName} size="xl" />
              <h2 className="text-2xl font-bold mt-6 text-gray-900">{userProfile?.displayName || user.displayName}</h2>
              <p className="text-gray-500 mb-4">{user.email}</p>
              
              <div className="w-full space-y-6 text-left max-w-md mx-auto">
                <div className="bg-emerald-50 p-4 rounded-2xl shadow-sm">
                  <label className="text-[10px] font-black uppercase tracking-widest text-emerald-600 mb-2 block">Your Status</label>
                  <div className="flex gap-2">
                    <Input 
                      value={statusInput} 
                      onChange={(e: any) => setStatusInput(e.target.value)}
                      placeholder="What's on your mind?"
                      className="bg-white border-none shadow-sm"
                    />
                    <Button 
                      onClick={updateStatus} 
                      disabled={isUpdatingStatus || statusInput === (userProfile?.status || '')}
                      className="shrink-0 rounded-xl"
                    >
                      {isUpdatingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
                    </Button>
                  </div>
                </div>

                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
                  <h3 className="text-sm font-bold text-gray-900 border-b border-gray-50 pb-2">Profile Settings</h3>
                  
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Display Name</label>
                    <Input 
                      value={displayNameInput} 
                      onChange={(e: any) => setDisplayNameInput(e.target.value)}
                      placeholder="Display Name"
                      className="bg-gray-50 border-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Profile Picture URL</label>
                    <Input 
                      value={photoURLInput} 
                      onChange={(e: any) => setPhotoURLInput(e.target.value)}
                      placeholder="Photo URL"
                      className="bg-gray-50 border-none"
                    />
                  </div>

                  <Button 
                    onClick={updateProfile} 
                    disabled={isUpdatingProfile || (displayNameInput === (userProfile?.displayName || '') && photoURLInput === (userProfile?.photoURL || ''))}
                    className="w-full bg-emerald-500 hover:bg-emerald-600 mt-2"
                  >
                    {isUpdatingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Profile Changes'}
                  </Button>
                </div>

                {blockedProfiles.length > 0 && (
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
                    <h3 className="text-sm font-bold text-gray-900 border-b border-gray-50 pb-2 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-red-400" />
                      Blocked Users
                    </h3>
                    <div className="space-y-3">
                      {blockedProfiles.map(p => (
                        <div key={p.uid} className="flex items-center justify-between group">
                          <div className="flex items-center gap-3">
                            <Avatar src={p.photoURL} name={p.displayName} size="sm" />
                            <span className="text-sm font-medium text-gray-700">{p.displayName}</span>
                          </div>
                          <button 
                            onClick={() => unblockUser(p.uid)}
                            className="text-xs font-bold text-emerald-500 hover:text-emerald-600 opacity-0 group-hover:opacity-100 transition-all"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <Button onClick={handleLogout} variant="danger" className="w-full py-4 rounded-2xl mt-4">
                  <LogOut className="w-5 h-5" />
                  Logout
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* --- Navigation --- */}
      {!activeChat && (
        <nav className="px-6 py-3 flex items-center justify-around border-t border-gray-100 bg-white/80 backdrop-blur-md sticky bottom-0 z-10">
          <button 
            onClick={() => setActiveTab('chats')}
            className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'chats' ? 'text-emerald-500' : 'text-gray-400')}
          >
            <MessageSquare className={cn('w-6 h-6', activeTab === 'chats' && 'fill-emerald-500')} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Chats</span>
          </button>
          <button 
            onClick={() => setActiveTab('ai')}
            className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'ai' ? 'text-emerald-500' : 'text-gray-400')}
          >
            <Sparkles className={cn('w-6 h-6', activeTab === 'ai' && 'fill-emerald-500')} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Gemini</span>
          </button>
          <button 
            onClick={() => setActiveTab('profile')}
            className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'profile' ? 'text-emerald-500' : 'text-gray-400')}
          >
            <User className={cn('w-6 h-6', activeTab === 'profile' && 'fill-emerald-500')} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Profile</span>
          </button>
        </nav>
      )}

      {/* --- New Chat Modal --- */}
      <AnimatePresence>
        {showNewChat && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
          >
            <motion.div 
              initial={{ y: 100 }}
              animate={{ y: 0 }}
              exit={{ y: 100 }}
              className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-xl font-bold">New Chat</h2>
                <button onClick={() => { setShowNewChat(false); setSelectedUsers([]); setGroupName(''); }} className="p-2 hover:bg-gray-100 rounded-full">
                  <ChevronLeft className="w-6 h-6 rotate-270" />
                </button>
              </div>

              {/* Group Chat Header */}
              {selectedUsers.length > 0 && (
                <div className="p-4 bg-emerald-50 border-b border-emerald-100 space-y-3">
                  <Input 
                    value={groupName} 
                    onChange={(e: any) => setGroupName(e.target.value)}
                    placeholder="Enter Group Name"
                    className="bg-white border-emerald-200"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-600 uppercase tracking-widest">
                      {selectedUsers.length} Users Selected
                    </span>
                    <Button 
                      onClick={createGroupChat} 
                      disabled={!groupName.trim() || isCreatingGroup}
                      className="py-1 px-4 text-xs rounded-full"
                    >
                      {isCreatingGroup ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Create Group'}
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {availableUsers.map((u) => (
                  <div 
                    key={u.uid}
                    className="flex items-center gap-3"
                  >
                    <button 
                      onClick={() => {
                        if (selectedUsers.length > 0) {
                          setSelectedUsers(prev => prev.includes(u.uid) ? prev.filter(id => id !== u.uid) : [...prev, u.uid]);
                        } else {
                          startNewChat(u);
                        }
                      }}
                      className="flex-1 p-3 flex items-center gap-4 hover:bg-emerald-50 rounded-2xl transition-all text-left group"
                    >
                      <Avatar src={u.photoURL} name={u.displayName} isOnline={u.isOnline} />
                      <div className="flex-1">
                        <p className="font-bold text-gray-900 group-hover:text-emerald-700">{u.displayName}</p>
                        <p className="text-xs text-gray-500">{u.email}</p>
                      </div>
                    </button>
                    <button 
                      onClick={() => setSelectedUsers(prev => prev.includes(u.uid) ? prev.filter(id => id !== u.uid) : [...prev, u.uid])}
                      className={cn(
                        "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                        selectedUsers.includes(u.uid) ? "bg-emerald-500 border-emerald-500 text-white" : "border-gray-200"
                      )}
                    >
                      {selectedUsers.includes(u.uid) && <Plus className="w-4 h-4 rotate-45" />}
                    </button>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- Live Voice Overlay --- */}
      {showLiveVoice && <LiveVoice onClose={() => setShowLiveVoice(false)} />}

      {/* --- Video Call Overlay --- */}
      <AnimatePresence>
        {activeCall && (
          <VideoCall 
            user={user} 
            activeCall={activeCall} 
            onClose={() => setActiveCall(null)} 
          />
        )}
      </AnimatePresence>
    </div>
  );
}
