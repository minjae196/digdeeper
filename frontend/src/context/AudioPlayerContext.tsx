"use client";

import {
    createContext,
    useCallback,
    useContext,
    useRef,
    useState,
} from "react";
import type { ReactNode } from "react";

export interface CurrentTrack {
    id?: string;
    name: string;
    artist: string;
    preview_url?: string;
    album_cover_url?: string;
    image?: string;
}

interface AudioPlayerContextType {
    currentTrack: CurrentTrack | null;
    isPlaying: boolean;
    progress: number;
    duration: number;
    volume: number;
    play: (track: CurrentTrack) => void;
    pause: () => void;
    resume: () => void;
    stop: () => void;
    seek: (time: number) => void;
    setVolume: (nextVolume: number) => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextType | null>(null);
const VOLUME_STORAGE_KEY = "preview_volume_v1";

function clampVolume(value: number): number {
    if (!Number.isFinite(value)) return 0.8;
    return Math.min(1, Math.max(0, value));
}

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
    const [currentTrack, setCurrentTrack] = useState<CurrentTrack | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [duration, setDuration] = useState(0);
    const [volume, setVolumeState] = useState(() => {
        if (typeof window === "undefined") return 0.8;
        const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
        if (!raw) return 0.8;
        return clampVolume(Number(raw));
    });
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    const setVolume = useCallback((nextVolume: number) => {
        const clamped = clampVolume(nextVolume);
        setVolumeState(clamped);

        if (audioRef.current) {
            audioRef.current.volume = clamped;
        }

        if (typeof window !== "undefined") {
            window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
        }
    }, []);

    const clearProgressInterval = useCallback(() => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
    }, []);

    const startProgressInterval = useCallback(() => {
        clearProgressInterval();
        intervalRef.current = setInterval(() => {
            if (audioRef.current) {
                setProgress(audioRef.current.currentTime);
            }
        }, 100);
    }, [clearProgressInterval]);

    const play = useCallback((track: CurrentTrack) => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }
        clearProgressInterval();

        if (!track.preview_url) {
            console.warn("No preview URL available for this track");
            return;
        }

        const audio = new Audio(track.preview_url);
        audio.volume = volume;
        audioRef.current = audio;

        audio.addEventListener("loadedmetadata", () => {
            setDuration(audio.duration);
        });

        audio.addEventListener("ended", () => {
            setIsPlaying(false);
            setProgress(0);
            clearProgressInterval();
        });

        audio.addEventListener("error", (e) => {
            console.error("Audio playback error:", e);
            setIsPlaying(false);
            setCurrentTrack(null);
        });

        void audio.play();
        setCurrentTrack(track);
        setIsPlaying(true);
        setProgress(0);
        startProgressInterval();
    }, [clearProgressInterval, startProgressInterval, volume]);

    const pause = useCallback(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
            clearProgressInterval();
        }
    }, [clearProgressInterval]);

    const resume = useCallback(() => {
        if (audioRef.current) {
            void audioRef.current.play();
            setIsPlaying(true);
            startProgressInterval();
        }
    }, [startProgressInterval]);

    const stop = useCallback(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }
        clearProgressInterval();
        setCurrentTrack(null);
        setIsPlaying(false);
        setProgress(0);
        setDuration(0);
    }, [clearProgressInterval]);

    const seek = useCallback((time: number) => {
        if (audioRef.current) {
            audioRef.current.currentTime = time;
            setProgress(time);
        }
    }, []);

    return (
        <AudioPlayerContext.Provider
            value={{
                currentTrack,
                isPlaying,
                progress,
                duration,
                volume,
                play,
                pause,
                resume,
                stop,
                seek,
                setVolume,
            }}
        >
            {children}
        </AudioPlayerContext.Provider>
    );
}

export function useAudioPlayer() {
    const context = useContext(AudioPlayerContext);
    if (!context) {
        throw new Error("useAudioPlayer must be used within AudioPlayerProvider");
    }
    return context;
}
