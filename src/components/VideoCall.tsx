import React, { useEffect, useRef, useState } from 'react';
import { 
  Phone, 
  PhoneOff, 
  Video, 
  VideoOff, 
  Mic, 
  MicOff, 
  Maximize2, 
  Minimize2,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  doc, 
  setDoc, 
  onSnapshot, 
  collection, 
  addDoc, 
  serverTimestamp, 
  deleteDoc,
  updateDoc
} from 'firebase/firestore';
import { db } from '../firebase';

interface VideoCallProps {
  user: any;
  activeCall: any;
  onClose: () => void;
}

const servers = {
  iceServers: [
    {
      urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'],
    },
  ],
  iceCandidatePoolSize: 10,
};

export const VideoCall: React.FC<VideoCallProps> = ({ user, activeCall, onClose }) => {
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isAccepted, setIsAccepted] = useState(activeCall.status === 'accepted');
  const [isRinging, setIsRinging] = useState(activeCall.status === 'ringing' && activeCall.receiverUid === user.uid);
  
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const init = async () => {
      try {
        pc.current = new RTCPeerConnection(servers);
        
        localStream.current = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });

        localStream.current.getTracks().forEach((track) => {
          if (localStream.current) {
            pc.current?.addTrack(track, localStream.current);
          }
        });

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStream.current;
        }

        pc.current.ontrack = (event) => {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = event.streams[0];
          }
        };

        if (activeCall.callerUid === user.uid) {
          const callDoc = doc(db, 'calls', activeCall.id);
          const callerCandidates = collection(callDoc, 'callerCandidates');
          const receiverCandidates = collection(callDoc, 'receiverCandidates');

          pc.current.onicecandidate = (event) => {
            if (event.candidate) {
              addDoc(callerCandidates, event.candidate.toJSON());
            }
          };

          const offerDescription = await pc.current.createOffer();
          await pc.current.setLocalDescription(offerDescription);

          const offer = {
            sdp: offerDescription.sdp,
            type: offerDescription.type,
          };

          await updateDoc(callDoc, { offer });

          onSnapshot(callDoc, (snapshot) => {
            const data = snapshot.data();
            if (!pc.current?.currentRemoteDescription && data?.answer) {
              const answerDescription = new RTCSessionDescription(data.answer);
              pc.current?.setRemoteDescription(answerDescription);
            }
            if (data?.status === 'accepted') {
              setIsAccepted(true);
            }
            if (data?.status === 'ended' || data?.status === 'rejected') {
              cleanup();
            }
          });

          onSnapshot(receiverCandidates, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const data = change.doc.data();
                const candidate = new RTCIceCandidate(data);
                pc.current?.addIceCandidate(candidate);
              }
            });
          });
        } else if (activeCall.status === 'accepted') {
          setupReceiver();
        }
      } catch (err) {
        console.error('Video call init error:', err);
        cleanup();
      }
    };

    init();

    return () => {
      cleanup();
    };
  }, []);

  const setupReceiver = async () => {
    if (!pc.current) return;
    
    try {
      const callDoc = doc(db, 'calls', activeCall.id);
      const callerCandidates = collection(callDoc, 'callerCandidates');
      const receiverCandidates = collection(callDoc, 'receiverCandidates');

      pc.current.onicecandidate = (event) => {
        if (event.candidate) {
          addDoc(receiverCandidates, event.candidate.toJSON());
        }
      };

      const callData = (await getDocFromServer(callDoc)).data() as any;
      if (!callData) return;

      const offerDescription = callData.offer;
      await pc.current.setRemoteDescription(new RTCSessionDescription(offerDescription));

      const answerDescription = await pc.current.createAnswer();
      await pc.current.setLocalDescription(answerDescription);

      const answer = {
        type: answerDescription.type,
        sdp: answerDescription.sdp,
      };

      await updateDoc(callDoc, { answer, status: 'accepted' });

      onSnapshot(callerCandidates, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            const candidate = new RTCIceCandidate(data);
            pc.current?.addIceCandidate(candidate);
          }
        });
      });

      onSnapshot(callDoc, (snapshot) => {
        const data = snapshot.data();
        if (data?.status === 'ended') {
          cleanup();
        }
      });
    } catch (err) {
      console.error('Receiver setup error:', err);
      cleanup();
    }
  };

  const handleAccept = () => {
    setIsRinging(false);
    setIsAccepted(true);
    setupReceiver();
  };

  const handleReject = async () => {
    try {
      await updateDoc(doc(db, 'calls', activeCall.id), { status: 'rejected' });
    } finally {
      cleanup();
    }
  };

  const handleEnd = async () => {
    try {
      await updateDoc(doc(db, 'calls', activeCall.id), { status: 'ended' });
    } finally {
      cleanup();
    }
  };

  const cleanup = () => {
    localStream.current?.getTracks().forEach(track => track.stop());
    pc.current?.close();
    onClose();
  };

  const toggleMute = () => {
    if (localStream.current) {
      const audioTrack = localStream.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  const toggleFullScreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
      setIsFullScreen(true);
    } else {
      document.exitFullscreen();
      setIsFullScreen(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black z-[100] flex flex-col items-center justify-center p-0 sm:p-4"
    >
      <div 
        ref={containerRef}
        className="relative w-full h-full sm:max-w-4xl sm:aspect-video bg-gray-900 sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
      >
        {/* Remote Video */}
        <div className="flex-1 relative bg-black">
          <video 
            ref={remoteVideoRef} 
            autoPlay 
            playsInline 
            className="w-full h-full object-contain sm:object-cover"
          />
          
          {/* Local Video Overlay */}
          <div className="absolute top-4 right-4 w-32 sm:w-48 aspect-video bg-gray-800 rounded-xl overflow-hidden shadow-lg border-2 border-white/20 z-10">
            <video 
              ref={localVideoRef} 
              autoPlay 
              playsInline 
              muted 
              className="w-full h-full object-cover"
            />
            {isVideoOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
                <VideoOff className="w-6 h-6 text-gray-500" />
              </div>
            )}
          </div>

          {/* Call Status Overlay */}
          {!isAccepted && !isRinging && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm text-white z-20">
              <div className="w-20 h-20 bg-emerald-500 rounded-full flex items-center justify-center animate-pulse mb-6">
                <Video className="w-10 h-10" />
              </div>
              <h2 className="text-xl font-bold mb-2">Calling...</h2>
              <p className="opacity-70 text-sm">Waiting for answer</p>
            </div>
          )}

          {isRinging && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md text-white z-20">
              <div className="w-20 h-20 bg-emerald-500 rounded-full flex items-center justify-center animate-bounce mb-6">
                <Phone className="w-10 h-10" />
              </div>
              <h2 className="text-xl font-bold mb-2">Incoming Video Call</h2>
              <p className="opacity-70 mb-8 text-sm">Someone is calling you</p>
              <div className="flex gap-6">
                <button 
                  onClick={handleReject}
                  className="w-14 h-14 bg-red-500 rounded-full flex items-center justify-center hover:bg-red-600 transition-all active:scale-90 shadow-lg"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
                <button 
                  onClick={handleAccept}
                  className="w-14 h-14 bg-emerald-500 rounded-full flex items-center justify-center hover:bg-emerald-600 transition-all active:scale-90 shadow-lg"
                >
                  <Phone className="w-6 h-6" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Controls Bar */}
        <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-col items-center gap-4 bg-gradient-to-t from-black/80 to-transparent">
          <div className="flex items-center gap-4 px-6 py-3 bg-white/10 backdrop-blur-2xl rounded-full border border-white/10 shadow-2xl">
            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={toggleMute}
                className={cn(
                  "p-3 rounded-full transition-all active:scale-90",
                  isMuted ? "bg-red-500 text-white" : "bg-white/10 text-white hover:bg-white/20"
                )}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
                {isMuted ? 'Unmute' : 'Mute'}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={toggleVideo}
                className={cn(
                  "p-3 rounded-full transition-all active:scale-90",
                  isVideoOff ? "bg-red-500 text-white" : "bg-white/10 text-white hover:bg-white/20"
                )}
              >
                {isVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
                {isVideoOff ? 'Video On' : 'Video Off'}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={toggleFullScreen}
                className="p-3 bg-white/10 text-white rounded-full hover:bg-white/20 transition-all active:scale-90"
              >
                {isFullScreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
              </button>
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
                {isFullScreen ? 'Exit' : 'Full'}
              </span>
            </div>

            <div className="w-px h-8 bg-white/10 mx-2" />

            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={handleEnd}
                className="p-4 bg-red-500 text-white rounded-full hover:bg-red-600 transition-all active:scale-90 shadow-xl ring-4 ring-red-500/20"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
              <span className="text-[10px] font-bold uppercase tracking-widest text-red-400">End</span>
            </div>
          </div>
        </div>

        {/* Close Button (Mobile/Non-Fullscreen) */}
        {!isAccepted && !isRinging && (
          <button 
            onClick={onClose}
            className="absolute top-4 left-4 p-2 bg-white/10 text-white rounded-full hover:bg-white/20 transition-all z-30"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>
    </motion.div>
  );
};

function cn(...inputs: any[]) {
  return inputs.filter(Boolean).join(' ');
}

async function getDocFromServer(docRef: any) {
  const { getDocFromServer: getDoc } = await import('firebase/firestore');
  return getDoc(docRef);
}
