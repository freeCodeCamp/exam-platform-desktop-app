import type { Turn } from "../model";
import { pcmRecorder } from "./pcm.js";

export type Phase =
  | { kind: "preparing"; until: number }
  | { kind: "recording"; until: number; stop: () => void };

function mediaRecorder(stream: MediaStream) {
  const mic = new MediaRecorder(stream);
  return {
    start(finish: (blob: Blob) => void, fail: () => void) {
      const chunks: Blob[] = [];
      mic.onerror = fail;
      mic.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      mic.onstop = () => {
        if (!chunks.length) return fail();
        finish(new Blob(chunks, { type: mic.mimeType || chunks[0]!.type }));
      };
      mic.start();
    },
    stop() {
      if (mic.state === "recording") mic.stop();
    },
    dispose() {
      this.stop();
    },
  };
}

export async function captureTurn(
  turn: Turn,
  signal: AbortSignal,
  change: (phase: Phase) => void,
): Promise<Blob> {
  const linux = navigator.userAgent.includes("Linux");
  if (!navigator.mediaDevices?.getUserMedia || (!linux && typeof MediaRecorder === "undefined")) {
    throw new Error("Recording is unavailable on this device.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let recorder: ReturnType<typeof mediaRecorder> | undefined;
  let abort: () => void = () => {};
  try {
    signal.throwIfAborted();
    const mic = linux ? await pcmRecorder(stream) : mediaRecorder(stream);
    recorder = mic;
    signal.throwIfAborted();
    return await new Promise<Blob>((resolve, reject) => {
      const fail = () => reject(new Error("Recording interrupted. Check your microphone."));
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      for (const track of stream.getAudioTracks()) track.onended = fail;
      const start = () => {
        try {
          mic.start(resolve, fail);
          const seconds = turn.answerSeconds ?? turn.targetSeconds * 3;
          let stopped = false;
          const stop = () => {
            if (stopped) return;
            stopped = true;
            clearTimeout(timer);
            mic.stop();
          };
          timer = setTimeout(stop, seconds * 1000);
          change({ kind: "recording", until: performance.now() + seconds * 1000, stop });
        } catch {
          fail();
        }
      };
      if (turn.preparationSeconds) {
        const delay = turn.preparationSeconds * 1000;
        change({ kind: "preparing", until: performance.now() + delay });
        timer = setTimeout(start, delay);
      } else start();
    });
  } finally {
    signal.removeEventListener("abort", abort);
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    recorder?.dispose();
  }
}
