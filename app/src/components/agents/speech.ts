import { createContext, useContext } from "react";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { Filesystem } from "@capacitor/filesystem";
import { CapacitorAudioRecorder } from "@capgo/capacitor-audio-recorder";
import type { StopRecordingResult } from "@capgo/capacitor-audio-recorder";
import type { SpeechToTextAdapter } from "../../lib/stt";
import { sttApi } from "../../lib/sttCommands";

export const MAX_CLIP_BYTES = 8 * 1024 * 1024;

const SpeechToTextContext = createContext<SpeechToTextAdapter | undefined>(undefined);

export const SpeechToTextProvider = SpeechToTextContext.Provider;

export function useSpeechToTextAdapter(): SpeechToTextAdapter | undefined {
  return useContext(SpeechToTextContext);
}

async function readClip(result: StopRecordingResult): Promise<Blob> {
  if (result.blob) return result.blob;
  if (!result.uri) throw new Error("No audio was recorded.");
  const response = await fetch(Capacitor.convertFileSrc(result.uri));
  if (!response.ok) throw new Error("Arc could not read the recording.");
  return response.blob();
}

async function removeClip(uri: string | undefined) {
  if (!uri || !Capacitor.isNativePlatform()) return;
  await Filesystem.deleteFile({ path: uri }).catch(() => undefined);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("Arc could not read the recording."));
    reader.readAsDataURL(blob);
  });
}

export function createMobileSpeechAdapter(): SpeechToTextAdapter {
  let recording = false;
  let errors: PluginListenerHandle | null = null;
  let meter: number | null = null;
  let metering = false;

  const finishRecording = async () => {
    recording = false;
    stopMeter();
    const listener = errors;
    errors = null;
    await listener?.remove();
  };

  const stopMeter = () => {
    if (meter !== null) {
      window.clearInterval(meter);
      meter = null;
    }
    metering = false;
  };

  const startMeter = (emit: (level: number) => void) => {
    stopMeter();
    let smooth = 0;
    meter = window.setInterval(() => {
      if (metering) return;
      metering = true;
      void CapacitorAudioRecorder.getCurrentAmplitude()
        .then((result) => {
          const value = Number.isFinite(result.value)
            ? Math.max(0, Math.min(1, result.value))
            : 0;
          smooth = Math.max(value, smooth * 0.52);
          emit(smooth);
        })
        .catch(() => undefined)
        .finally(() => {
          metering = false;
        });
    }, 65);
  };

  return {
    activation: "toggle",
    shortcut: "",
    start: async (onEvent) => {
      const permission = await CapacitorAudioRecorder.requestPermissions();
      if (permission.recordAudio !== "granted") {
        throw new Error(
          "Microphone access was denied. Allow Arc to use the microphone in system settings.",
        );
      }
      errors = await CapacitorAudioRecorder.addListener("recordingError", (event) => {
        void removeClip(event.uri);
        onEvent({ kind: "error", message: "Recording stopped unexpectedly." });
      });
      try {
        await CapacitorAudioRecorder.startRecording({
          sampleRate: 16_000,
          bitRate: 64_000,
          format: "m4a",
        });
      } catch (error) {
        await finishRecording();
        throw error;
      }
      recording = true;
      startMeter((level) => onEvent({ kind: "level", level }));
    },
    stop: async () => {
      if (!recording) return "";
      await finishRecording();
      const result = await CapacitorAudioRecorder.stopRecording();
      try {
        const clip = await readClip(result);
        if (clip.size === 0) return "";
        if (clip.size > MAX_CLIP_BYTES) throw new Error("The recording is too long.");
        const { text } = await sttApi.transcribe(await blobToBase64(clip));
        return text;
      } finally {
        await removeClip(result.uri);
      }
    },
    cancel: async () => {
      if (!recording) return;
      await finishRecording();
      await CapacitorAudioRecorder.cancelRecording().catch(() => undefined);
    },
  };
}
