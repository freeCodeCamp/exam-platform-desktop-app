function wave(samples: Blob, sampleRate: number) {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const tag = (offset: number, name: string) => {
    for (let i = 0; i < name.length; i++) view.setUint8(offset + i, name.charCodeAt(i));
  };

  tag(0, "RIFF");
  view.setUint32(4, header.byteLength - 8 + samples.size, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples.size, true);
  return new Blob([header, samples], { type: "audio/wav" });
}

export async function pcmRecorder(stream: MediaStream) {
  const context = new AudioContext();
  try {
    await context.audioWorklet.addModule("/recording-processor.js");
    const node = new AudioWorkletNode(context, "recording", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    context.createMediaStreamSource(stream).connect(node);
    node.connect(context.destination);
    await context.resume();
    return {
      start(finish: (blob: Blob) => void, fail: () => void) {
        const chunks: BlobPart[] = [];
        node.onprocessorerror = fail;
        node.port.onmessage = ({ data }) => {
          if (data === "done") {
            if (!chunks.length) return fail();
            finish(wave(new Blob(chunks), context.sampleRate));
          } else {
            chunks.push(data);
          }
        };
        node.port.postMessage("start");
      },
      stop() {
        node.port.postMessage("stop");
      },
      dispose() {
        node.port.close();
        void context.close();
      },
    };
  } catch (error) {
    void context.close();
    throw error;
  }
}
