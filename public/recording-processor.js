class RecordingProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(4096);
    this.used = 0;
    this.recording = false;
    this.port.onmessage = ({ data }) => {
      this.recording = data === "start";
      if (data === "stop") {
        if (this.used) this.port.postMessage(this.samples.slice(0, this.used));
        this.port.postMessage("done");
      }
    };
  }

  process(inputs) {
    const channel = inputs[0][0];
    if (this.recording && channel) {
      for (const sample of channel) {
        this.samples[this.used++] = Math.max(-1, Math.min(1, sample)) * 32767;
        if (this.used === this.samples.length) {
          this.port.postMessage(this.samples);
          this.used = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("recording", RecordingProcessor);
