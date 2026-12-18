import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

test("stopping flushes the last partial microphone buffer before completion", async () => {
  const source = await Bun.file("public/recording-processor.js").text();
  const messages: (Int16Array | string)[] = [];
  class AudioWorkletProcessor {
    port = {
      onmessage: (_event: { data: string }) => {},
      postMessage: (data: Int16Array | string) => messages.push(structuredClone(data)),
    };
  }
  interface Processor extends AudioWorkletProcessor {
    process(inputs: Float32Array[][]): boolean;
  }
  const processor: Processor = runInNewContext(source, {
    AudioWorkletProcessor,
    registerProcessor: (_name: string, Type: new () => Processor) => new Type(),
  });
  const full = new Float32Array(4096);
  const last = Float32Array.of(1, 0, -1);

  processor.process([[last]]);
  processor.port.onmessage({ data: "start" });
  processor.process([[full]]);
  processor.process([[last]]);
  processor.port.onmessage({ data: "stop" });

  expect(messages).toEqual([new Int16Array(full.length), Int16Array.of(32767, 0, -32767), "done"]);
});
