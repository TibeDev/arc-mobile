import { invoke } from "./transport";

export const sttApi = {
  transcribe: (audio: string) =>
    invoke<{ text: string }>("stt_transcribe", { audio, format: "m4a" }),
};
