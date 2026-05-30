import { useState, useEffect, useRef } from 'react';
import { Mic, Square, AlertCircle } from 'lucide-react';

interface AudioRecorderProps {
  onRecordComplete: (audioBlob: Blob) => void;
  isTranscribing: boolean;
  hasApiKey: boolean;
}

export default function AudioRecorder({ onRecordComplete, isTranscribing, hasApiKey }: AudioRecorderProps) {
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingTime, setRecordingTime] = useState<number>(0);
  const [error, setError] = useState<string>('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // Web Audio API refs for visualization
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isRecordingRef = useRef<boolean>(false);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    if (isRecording && streamRef.current) {
      setupVisualizer(streamRef.current);
    }
    return () => {
      // Cleanup is handled by stopRecordingCleanup called during unmount
      // or stopRecording which resets states.
    };
  }, [isRecording]);

  useEffect(() => {
    return () => {
      stopRecordingCleanup();
    };
  }, []);

  const startRecording = async () => {
    setError('');
    audioChunksRef.current = [];
    setRecordingTime(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      let mimeType = 'audio/webm';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/ogg';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/mp4';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = '';
      }

      const options = mimeType ? { mimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType || mimeType || 'audio/webm' });
        onRecordComplete(audioBlob);
        stopRecordingCleanup();
      };

      mediaRecorder.start(250);
      setIsRecording(true);
      
      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);

    } catch (err) {
      console.error('Error starting audio recording:', err);
      setError('Could not access microphone. Please verify browser permissions.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const stopRecordingCleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  };

  const setupVisualizer = (stream: MediaStream) => {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const audioContext = new AudioContextClass();
    audioContextRef.current = audioContext;

    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    analyserRef.current = analyser;

    const source = audioContext.createMediaStreamSource(stream);
    sourceRef.current = source;
    source.connect(analyser);

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    dataArrayRef.current = dataArray;

    drawVisualizer();
  };

  const drawVisualizer = () => {
    if (!isRecordingRef.current || !canvasRef.current || !analyserRef.current || !dataArrayRef.current) return;

    const canvas = canvasRef.current;
    const canvasCtx = canvas.getContext('2d');
    if (!canvasCtx) return;

    const analyser = analyserRef.current;
    const dataArray = dataArrayRef.current;
    const bufferLength = analyser.frequencyBinCount;

    const width = canvas.width;
    const height = canvas.height;

    animationFrameRef.current = requestAnimationFrame(drawVisualizer);

    analyser.getByteFrequencyData(dataArray as any);

    canvasCtx.fillStyle = 'rgba(15, 23, 42, 0.4)';
    canvasCtx.fillRect(0, 0, width, height);

    const barWidth = (width / bufferLength) * 1.5;
    let barHeight;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      barHeight = (dataArray[i] / 255) * height * 0.8;

      const gradient = canvasCtx.createLinearGradient(0, height - barHeight, 0, height);
      gradient.addColorStop(0, '#a855f7');
      gradient.addColorStop(1, '#c084fc');

      canvasCtx.fillStyle = gradient;
      
      const yPos = (height - barHeight) / 2;
      canvasCtx.beginPath();
      // Draw rounded rect inside canvas using modern typings fallback
      if (typeof canvasCtx.roundRect === 'function') {
        canvasCtx.roundRect(x, yPos, barWidth - 2, barHeight, 4);
      } else {
        canvasCtx.rect(x, yPos, barWidth - 2, barHeight);
      }
      canvasCtx.fill();

      x += barWidth;
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="audio-recorder-container">
      <div className={`record-card glassmorphism ${isRecording ? 'recording' : ''}`}>
        
        {isRecording ? (
          <div className="recording-active-view">
            <div className="live-header">
              <span className="recording-dot"></span>
              <span className="live-status">Recording Voice...</span>
              <span className="live-timer font-mono">{formatDuration(recordingTime)}</span>
            </div>
            
            <canvas 
              ref={canvasRef} 
              width={350} 
              height={80} 
              className="wave-canvas"
            />
            
            <button 
              className="record-action-btn stop-btn animate-pulse" 
              onClick={stopRecording}
              title="Stop Recording"
            >
              <Square className="btn-icon" />
            </button>
          </div>
        ) : (
          <div className="recording-idle-view">
            <button 
              className={`record-action-btn start-btn ${isTranscribing ? 'disabled' : ''}`}
              onClick={startRecording}
              disabled={isTranscribing}
              title="Start Voice Recording"
            >
              <Mic className="btn-icon" />
            </button>
            <p className="record-instructions">
              {isTranscribing ? (
                <span className="flex items-center gap-2 justify-center text-violet-400">
                  <span className="spinner-border animate-spin"></span>
                  Transcribing your audio...
                </span>
              ) : (
                'Click microphone to ask in plain English'
              )}
            </p>
            {!hasApiKey && (
              <span className="warn-badge">
                <AlertCircle className="mini-icon" /> OpenAI API Key needed for Whisper translation
              </span>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="status-message error mt-3 justify-center">
          <AlertCircle className="mini-icon" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
