"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface VoiceInputButtonProps {
  onTranscript: (text: string, isFinal: boolean) => void;
  disabled?: boolean;
}

export function VoiceInputButton({
  onTranscript,
  disabled = false,
}: VoiceInputButtonProps) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    const win = window as WindowWithSpeech;
    if (win.SpeechRecognition || win.webkitSpeechRecognition) {
      setSupported(true);
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleListening = () => {
    setErrorMsg(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as WindowWithSpeech;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg("Browser tidak mendukung input suara.");
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "id-ID";
      rec.continuous = false;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let combined = "";
        let hasFinal = false;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          combined += item[0].transcript;
          if (item.isFinal) hasFinal = true;
        }
        if (combined.trim()) {
          onTranscriptRef.current(combined.trim(), hasFinal);
        }
      };

      rec.onerror = (event) => {
        setListening(false);
        if (event.error === "not-allowed") {
          setErrorMsg("Izin mikrofon ditolak di browser.");
        } else if (event.error !== "no-speech" && event.error !== "aborted") {
          setErrorMsg("Gagal menangkap suara. Coba lagi.");
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setErrorMsg("Tidak dapat memulai mikrofon.");
    }
  };

  if (!supported) {
    return null;
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={toggleListening}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          listening
            ? "border-rose-300 bg-rose-50 text-rose-700"
            : "border-neutral-200/90 bg-white hover:bg-neutral-100 text-neutral-700"
        }`}
        title={listening ? "Hentikan rekaman suara" : "Catat dengan suara (Bahasa Indonesia)"}
      >
        {listening ? (
          <>
            <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
            <Square className="h-3 w-3 fill-current" />
            <span>Mendengarkan...</span>
          </>
        ) : (
          <>
            <Mic className="h-3.5 w-3.5 text-neutral-500" />
            <span>Suara</span>
          </>
        )}
      </button>
      {errorMsg && (
        <span className="text-[11px] text-rose-600">{errorMsg}</span>
      )}
    </div>
  );
}
