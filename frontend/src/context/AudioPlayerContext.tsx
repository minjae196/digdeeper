"use client";

import { createContext, useContext, useState, useRef, useCallback, ReactNode } from "react";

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
    play: (track: CurrentTrack) => void;
    pause: () => void;
    resume: () => void;
    stop: () => void;
    seek: (time: number) => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextType | null>(null);

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
    const [currentTrack, setCurrentTrack] = useState<CurrentTrack | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [duration, setDuration] = useState(0);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    const clearProgressInterval = () => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
    };

    const startProgressInterval = () => {
        clearProgressInterval();
        intervalRef.current = setInterval(() => {
            if (audioRef.current) {
                setProgress(audioRef.current.currentTime);
            }
        }, 100);
    };

    const play = useCallback((track: CurrentTrack) => {
        // Stop current audio if playing
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }
        clearProgressInterval();

        if (!track.preview_url) {
            console.warn("No preview URL available for this track");
            return;
        }

        // Create and play new audio
        const audio = new Audio(track.preview_url);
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

        audio.play();
        setCurrentTrack(track);
        setIsPlaying(true);
        setProgress(0);
        startProgressInterval();
    }, []);

    const pause = useCallback(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
            clearProgressInterval();
        }
    }, []);

    const resume = useCallback(() => {
        if (audioRef.current) {
            audioRef.current.play();
            setIsPlaying(true);
            startProgressInterval();
        }
    }, []);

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
    }, []);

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
                play,
                pause,
                resume,
                stop,
                seek,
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
